import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as account from "@/app/api/account/route";
import * as submit from "@/app/api/attempts/[id]/submit/route";
import * as attempts from "@/app/api/quizzes/[id]/attempts/route";
import * as generate from "@/app/api/quizzes/generate/route";
import { setDeleteIdentity, setIdentify, type Identity } from "@/lib/server/auth";
import { reportError } from "@/lib/server/report";
import { MemoryKV, setKV } from "@/lib/store/kv";
import { addToSources, saveDocument, savePagesAndChunks } from "@/lib/store/repo";
import { demoDocument } from "@/lib/tutor/demo-textbook";

const teacher: Identity = { uid: "t1", email: "teacher@school.test", emailVerified: true };
const student: Identity = { uid: "s1", email: "kid@home.test", emailVerified: true };
let who: Identity;
let kv: MemoryKV;
const deleted = vi.fn(async () => {});

const req = (method: string, body?: unknown) =>
  new NextRequest("http://test/x", { method, ...(body ? { body: JSON.stringify(body), headers: { "content-type": "application/json" } } : {}) });
const p = (id: string) => ({ params: Promise.resolve({ id }) });
const everything = async () => (await kv.keys("")).sort();

async function makeQuiz() {
  const res = await generate.POST(
    req("POST", {
      documentId: "demo-reader",
      grade: 1,
      subject: "English",
      scope: { chapter: null, pageFrom: null, pageTo: null },
      questionCount: 3,
      difficulty: "easy",
      questionTypes: ["mcq"],
      learningObjective: "",
    }),
  );
  return (await res.text()).trim().split("\n").map((l) => JSON.parse(l)).at(-1).quizId as string;
}

async function take(quizId: string, finish = true) {
  const { attempt } = await (await attempts.POST(req("POST"), p(quizId))).json();
  if (finish) await submit.POST(req("POST", { answers: {} }), p(attempt.id));
  return attempt.id as string;
}

async function teacherUpload() {
  const doc = { ...demoDocument(), id: "mine", isDemo: false, ownerId: teacher.uid };
  const parts = await savePagesAndChunks(doc, [{ page: 1, text: "x", chapter: null }], []);
  await saveDocument({ ...doc, parts });
  await kv.set("study:mine:summary:book", { data: {}, source: "ai" });
  await addToSources(teacher.uid, "lib-shared");
}

beforeEach(() => {
  kv = new MemoryKV();
  setKV(kv);
  deleted.mockClear();
  vi.stubEnv("TEACHER_EMAILS", teacher.email);
  setIdentify(async () => who);
  setDeleteIdentity(deleted);
});

describe("deleting an account", () => {
  it("needs the account's email typed back", async () => {
    who = student;
    expect((await account.DELETE(req("DELETE", { email: "someone@else.test" }))).status).toBe(400);
    expect(deleted).not.toHaveBeenCalled();
  });

  it("removes a student's answers and nothing of the teacher's", async () => {
    who = teacher;
    const quizId = await makeQuiz();
    const before = await everything();
    who = student;
    await take(quizId);
    await take(quizId, false);

    const res = await account.DELETE(req("DELETE", { email: student.email }));
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toContain("Max-Age=0");
    expect(deleted).toHaveBeenCalledWith(student.uid);
    // Only the quiz's "ready" state changed; every record the student created is gone.
    expect(await everything()).toEqual(before);
  });

  it("removes a teacher's uploads, quizzes and the attempts on them", async () => {
    who = teacher;
    await teacherUpload();
    const quizId = await makeQuiz();
    who = student;
    await take(quizId);

    who = teacher;
    expect((await account.DELETE(req("DELETE", { email: teacher.email }))).status).toBe(200);
    expect(await everything()).toEqual([]);
  });
});

describe("error alerts", () => {
  it("does nothing without a webhook", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const send = vi.fn();
    vi.stubGlobal("fetch", send);
    await reportError(new Error("boom"), "api");
    expect(send).not.toHaveBeenCalled();
  });

  it("sends where and what, and never throws if the webhook is down", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("ERROR_WEBHOOK_URL", "https://hooks.test/x");
    const send = vi.fn<typeof fetch>(async () => {
      throw new Error("down");
    });
    vi.stubGlobal("fetch", send);
    await expect(reportError(new Error("boom for kid@home.test"), "api /x")).resolves.toBeUndefined();
    const body = String(send.mock.calls[0][1]?.body);
    expect(body).toContain("api /x");
    expect(body).toContain("boom");
    expect(body).not.toContain("kid@home.test");
  });
});
