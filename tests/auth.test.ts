import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as submit from "@/app/api/attempts/[id]/submit/route";
import * as results from "@/app/api/attempts/[id]/results/route";
import * as attemptById from "@/app/api/attempts/[id]/route";
import * as documentById from "@/app/api/documents/[id]/route";
import * as documents from "@/app/api/documents/route";
import * as attempts from "@/app/api/quizzes/[id]/attempts/route";
import * as questionById from "@/app/api/quizzes/[id]/questions/[qid]/route";
import * as quizById from "@/app/api/quizzes/[id]/route";
import * as generate from "@/app/api/quizzes/generate/route";
import * as quizzes from "@/app/api/quizzes/route";
import { roleFor, setIdentify, type Identity } from "@/lib/server/auth";
import { MemoryKV, setKV } from "@/lib/store/kv";
import { saveDocument, splitParts } from "@/lib/store/repo";
import { demoDocument } from "@/lib/tutor/demo-textbook";

const teacher: Identity = { uid: "t1", email: "teacher@school.test", emailVerified: true };
const otherTeacher: Identity = { uid: "t2", email: "other@school.test", emailVerified: true };
const student: Identity = { uid: "s1", email: "kid@home.test", emailVerified: true };
const otherStudent: Identity = { uid: "s2", email: "kid2@home.test", emailVerified: true };

let who: Identity | null;
const as = (identity: Identity | null) => (who = identity);

const req = (method = "GET", body?: unknown) =>
  new NextRequest("http://test/x", { method, ...(body ? { body: JSON.stringify(body), headers: { "content-type": "application/json" } } : {}) });
const p = <T extends Record<string, string>>(v: T) => ({ params: Promise.resolve(v) });

const config = {
  documentId: "demo-reader",
  grade: 1,
  subject: "English",
  scope: { chapter: null, pageFrom: null, pageTo: null },
  questionCount: 3,
  difficulty: "easy",
  questionTypes: ["mcq"],
  learningObjective: "",
};

async function makeQuiz(documentId = "demo-reader") {
  const res = await generate.POST(req("POST", { ...config, documentId }));
  return (await res.text()).trim().split("\n").map((l) => JSON.parse(l)).at(-1);
}

beforeEach(() => {
  setKV(new MemoryKV());
  vi.stubEnv("TEACHER_EMAILS", "teacher@school.test, Other@School.test");
  setIdentify(async () => who);
  as(null);
});

describe("roles", () => {
  it("makes a teacher only of a verified, listed email", () => {
    expect(roleFor(teacher)).toBe("teacher");
    expect(roleFor(otherTeacher)).toBe("teacher");
    expect(roleFor({ ...teacher, emailVerified: false })).toBe("student");
    expect(roleFor(student)).toBe("student");
  });
});

describe("signed out", () => {
  it("is refused everywhere in the tutor", async () => {
    const calls = [
      documents.GET(req()),
      documentById.GET(req(), p({ id: "demo-reader" })),
      generate.POST(req("POST", config)),
      quizzes.GET(req()),
      quizById.GET(req(), p({ id: "q" })),
      attempts.POST(req("POST"), p({ id: "q" })),
      attemptById.GET(req(), p({ id: "a" })),
    ];
    expect((await Promise.all(calls)).map((r) => r.status)).toEqual(calls.map(() => 401));
  });
});

describe("students", () => {
  it("cannot upload or delete documents", async () => {
    as(student);
    expect((await documents.POST(req("POST"))).status).toBe(403);
    expect((await documentById.DELETE(req("DELETE"), p({ id: "x" }))).status).toBe(403);
  });

  it("cannot read or change a teacher's answer key, but can take the quiz", async () => {
    as(teacher);
    const { quizId } = await makeQuiz();
    const quiz = (await (await quizById.GET(req(), p({ id: quizId }))).json()).quiz;
    const qid = quiz.questions[0].id;

    as(student);
    expect((await quizById.GET(req(), p({ id: quizId }))).status).toBe(404);
    expect((await quizById.DELETE(req("DELETE"), p({ id: quizId }))).status).toBe(404);
    expect((await questionById.DELETE(req("DELETE"), p({ id: quizId, qid }))).status).toBe(404);

    const started = await (await attempts.POST(req("POST"), p({ id: quizId }))).json();
    const id = started.attempt.id;
    expect(JSON.stringify(started)).not.toContain("correctOptionId");

    as(otherStudent);
    expect((await attemptById.GET(req(), p({ id }))).status).toBe(404);
    expect((await submit.POST(req("POST", { answers: {} }), p({ id }))).status).toBe(404);

    as(student);
    expect((await submit.POST(req("POST", { answers: {} }), p({ id }))).status).toBe(200);

    as(otherStudent);
    expect((await results.GET(req(), p({ id }))).status).toBe(404);
    as(teacher);
    expect((await results.GET(req(), p({ id }))).status).toBe(200);
    const list = (await (await quizzes.GET(req())).json()).quizzes;
    expect(list).toMatchObject([{ id: quizId, attempts: 1 }]);
    as(otherTeacher);
    expect((await (await quizzes.GET(req())).json()).quizzes).toEqual([]);
  });
});

describe("a teacher's documents", () => {
  it("are invisible to everyone else", async () => {
    await saveDocument({ ...demoDocument(), id: "mine", isDemo: false, ownerId: teacher.uid });
    const ids = async () => (await (await documents.GET(req())).json()).documents.map((d: { id: string }) => d.id);

    as(teacher);
    expect(await ids()).toContain("mine");
    for (const outsider of [student, otherTeacher]) {
      as(outsider);
      expect(await ids()).toEqual(["demo-reader"]);
      expect((await documentById.GET(req(), p({ id: "mine" }))).status).toBe(404);
      expect(await makeQuiz("mine")).toMatchObject({ stage: "error" });
    }
    as(otherTeacher);
    expect((await documentById.DELETE(req("DELETE"), p({ id: "mine" }))).status).toBe(404);
  });
});

describe("stored parts", () => {
  it("are limited by bytes, not characters (Firestore caps a document at 1 MiB)", () => {
    const hindi = Array.from({ length: 10 }, () => "क".repeat(100_000));
    for (const part of splitParts(hindi)) expect(Buffer.byteLength(JSON.stringify(part))).toBeLessThanOrEqual(700_000);
  });
});

describe("listing", () => {
  it("never reads other people's records", async () => {
    const kv = new MemoryKV();
    setKV(kv);
    as(teacher);
    await saveDocument({ ...demoDocument(), id: "mine", isDemo: false, ownerId: teacher.uid });
    const { quizId } = await makeQuiz();
    const { attempt } = await (await attempts.POST(req("POST"), p({ id: quizId }))).json();
    await submit.POST(req("POST", { answers: {} }), p({ id: attempt.id }));

    as(otherTeacher);
    const read = vi.spyOn(kv, "get");
    await documents.GET(req());
    await quizzes.GET(req());
    expect(read.mock.calls.map(([key]) => key)).toEqual([]);

    as(teacher);
    expect((await (await quizzes.GET(req())).json()).quizzes).toMatchObject([{ id: quizId, attempts: 1, lastAttempt: { id: attempt.id } }]);
    await quizById.DELETE(req("DELETE"), p({ id: quizId }));
    expect((await (await quizzes.GET(req())).json()).quizzes).toEqual([]);
  });
});
