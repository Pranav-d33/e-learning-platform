import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as study from "@/app/api/documents/[id]/study/route";
import * as generate from "@/app/api/quizzes/generate/route";
import { setIdentify } from "@/lib/server/auth";
import { takeAiCredit } from "@/lib/server/usage";
import { FileKV, MemoryKV, setKV } from "@/lib/store/kv";

const json = (body: unknown) => new NextRequest("http://test/x", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } });
const student = { uid: "s1", role: "student" as const };
const chapter = { params: Promise.resolve({ id: "demo-reader" }) } as never;

beforeEach(() => {
  setKV(new MemoryKV());
  setIdentify(async () => ({ uid: "s1", email: "kid@home.test", emailVerified: true }));
});

describe("daily AI allowance", () => {
  it("stops one account at its limit without affecting others", async () => {
    vi.stubEnv("AI_DAILY_LIMIT_STUDENT", "2");
    expect([await takeAiCredit(student), await takeAiCredit(student), await takeAiCredit(student)]).toEqual([true, true, false]);
    expect(await takeAiCredit({ ...student, uid: "s2" })).toBe(true);
    expect(await takeAiCredit({ uid: "t1", role: "teacher" })).toBe(true);
  });

  it("caps everyone together, so new accounts can't get round the limit", async () => {
    vi.stubEnv("AI_DAILY_LIMIT_TOTAL", "2");
    const results = [];
    for (const uid of ["a", "b", "c"]) results.push(await takeAiCredit({ uid, role: "student" }));
    expect(results).toEqual([true, true, false]);
  });

  it("starts again the next day", async () => {
    vi.stubEnv("AI_DAILY_LIMIT_STUDENT", "1");
    vi.useFakeTimers({ now: new Date("2026-12-08T10:00:00Z") });
    expect([await takeAiCredit(student), await takeAiCredit(student)]).toEqual([true, false]);
    vi.setSystemTime(new Date("2026-12-09T10:00:00Z"));
    expect(await takeAiCredit(student)).toBe(true);
    vi.useRealTimers();
  });

  it("counts correctly in file storage when requests arrive together", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "kv-"));
    const kv = new FileKV(dir, true);
    const counts = await Promise.all(Array.from({ length: 5 }, () => kv.increment("usage:x")));
    expect(counts.sort()).toEqual([1, 2, 3, 4, 5]);
    await rm(dir, { recursive: true, force: true });
  });
});

describe("with a live model and the allowance used up", () => {
  const model = vi.fn(async () => new Response("{}", { status: 500 }));
  beforeEach(() => {
    vi.stubEnv("LLM_API_KEY", "gsk_test");
    vi.stubEnv("AI_DAILY_LIMIT_STUDENT", "0");
    model.mockClear();
    vi.stubGlobal("fetch", model);
  });

  it("refuses to write a quiz but offers the built-in writer", async () => {
    const res = await generate.POST(
      json({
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
    const last = (await res.text()).trim().split("\n").map((l) => JSON.parse(l)).at(-1);
    expect(last).toMatchObject({ stage: "error", canUseDemo: true });
    expect(last.message).toMatch(/today/);
    expect(model).not.toHaveBeenCalled();
  });

  it("gives basic study notes instead of calling the model", async () => {
    const res = await study.POST(json({ kind: "summary" }), chapter);
    expect((await res.json()).source).toBe("basic");
    expect(model).not.toHaveBeenCalled();
  });
});
