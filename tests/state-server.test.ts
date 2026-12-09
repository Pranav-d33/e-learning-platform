import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { notFound } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getResults, getStudentAttempt, startAttempt, submitAttempt } from "@/lib/server/attempts";
import { generateQuiz, regenerateQuestion } from "@/lib/server/generate";
import { handle, ndjson } from "@/lib/server/http";
import { deleteQuestion, updateQuestion } from "@/lib/server/review";
import { FileKV, MemoryKV, setKV, type KV } from "@/lib/store/kv";
import { getQuiz } from "@/lib/store/repo";
import type { Quiz } from "@/lib/tutor/types";

const makeQuiz = () =>
  generateQuiz(
    {
      documentId: "demo-reader",
      grade: 1,
      subject: "English",
      scope: { chapter: null, pageFrom: null, pageTo: null },
      questionCount: 3,
      difficulty: "easy",
      questionTypes: ["mcq"],
      learningObjective: "",
    },
    () => undefined,
  );

const rightAnswers = (quiz: Quiz) => Object.fromEntries(quiz.questions.map((q) => [q.id, { optionId: q.correctOptionId! }]));

beforeEach(() => setKV(new MemoryKV()));

describe("attempt: in progress → scoring → submitted", () => {
  it("scores only once when submitted twice at the same time", async () => {
    const quiz = await makeQuiz();
    const { attempt } = await startAttempt(quiz.id);
    const both = await Promise.allSettled([submitAttempt(attempt.id, rightAnswers(quiz)), submitAttempt(attempt.id, {})]);
    expect(both.map((r) => r.status)).toEqual(["fulfilled", "rejected"]);
    expect((both[1] as PromiseRejectedResult).reason.status).toBe(409);
    expect((await getResults(attempt.id)).attempt.totalScore).toBe(3);
  });

  it("returns the stored result on a later resubmit", async () => {
    const quiz = await makeQuiz();
    const { attempt } = await startAttempt(quiz.id);
    await submitAttempt(attempt.id, rightAnswers(quiz));
    expect((await submitAttempt(attempt.id, {})).attempt.totalScore).toBe(3);
  });

  it("keeps the questions the student saw when the teacher edits or deletes afterwards", async () => {
    const quiz = await makeQuiz();
    const [first, second] = quiz.questions;
    const { attempt } = await startAttempt(quiz.id);
    await updateQuestion(quiz.id, first.id, { questionText: "Changed after the student started?" });
    await deleteQuestion(quiz.id, second.id);

    expect((await getStudentAttempt(attempt.id)).questions.map((q) => q.questionText)).toEqual(quiz.questions.map((q) => q.questionText));
    const result = await submitAttempt(attempt.id, rightAnswers(quiz));
    expect(result.attempt).toMatchObject({ totalScore: 3, maxScore: 3 });
    expect(result.items.map((i) => i.question.questionText)).toEqual(quiz.questions.map((q) => q.questionText));
  });
});

describe("quiz: draft ⇄ ready", () => {
  it("goes back to draft when a question is regenerated", async () => {
    const quiz = await makeQuiz();
    await startAttempt(quiz.id);
    expect((await getQuiz(quiz.id))!.status).toBe("ready");
    expect((await regenerateQuestion(quiz.id, quiz.questions[0].id)).status).toBe("draft");
  });

  it("does not lose a change made while another is being saved", async () => {
    const quiz = await makeQuiz();
    const [first, second] = quiz.questions;
    const both = await Promise.allSettled([
      updateQuestion(quiz.id, first.id, { questionText: "First edit wins?" }),
      deleteQuestion(quiz.id, second.id),
    ]);
    expect(both.map((r) => r.status)).toEqual(["fulfilled", "rejected"]);
    expect((both[1] as PromiseRejectedResult).reason.status).toBe(409);
    expect((await getQuiz(quiz.id))!.questions[0].questionText).toBe("First edit wins?");
  });
});

describe.each([
  ["memory", async () => ({ kv: new MemoryKV() as KV, done: async () => {} })],
  [
    "file",
    async () => {
      const dir = await mkdtemp(path.join(tmpdir(), "kv-"));
      return { kv: new FileKV(dir, true) as KV, done: () => rm(dir, { recursive: true, force: true }) };
    },
  ],
])("%s lock", (_name, make) => {
  it("is exclusive until released or expired", async () => {
    const { kv, done } = await make();
    const now = vi.spyOn(Date, "now").mockReturnValue(1_000);
    expect(await kv.acquire("lock:a", 10)).toBe(true);
    expect(await kv.acquire("lock:a", 10)).toBe(false);
    await kv.release("lock:a");
    expect(await kv.acquire("lock:a", 10)).toBe(true);
    now.mockReturnValue(12_000);
    expect(await kv.acquire("lock:a", 10)).toBe(true);
    expect(await kv.keys("lock:")).toEqual([]);
    await done();
  });
});

describe("progress stream", () => {
  it("does not crash when the client disconnects mid-run", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    let go!: () => void;
    const gate = new Promise<void>((r) => (go = r));
    let finished = false;
    const res = ndjson(async (emit) => {
      await gate;
      emit({ stage: "generating" });
      finished = true;
      return {};
    });
    await res.body!.cancel();
    go();
    await new Promise((r) => setTimeout(r, 10));
    expect(finished).toBe(true);
    expect(error).not.toHaveBeenCalled();
  });
});

describe("route error handler", () => {
  it("lets Next.js's own control-flow signals through instead of answering 500", async () => {
    await expect(handle(async () => notFound())()).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK");
  });
});
