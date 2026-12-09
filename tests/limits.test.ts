import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as study from "@/app/api/documents/[id]/study/route";
import * as quizzes from "@/app/api/quizzes/route";
import { requireUser, setIdentify, type Identity } from "@/lib/server/auth";
import { limitUser } from "@/lib/server/usage";
import { MemoryKV, setKV } from "@/lib/store/kv";

const kid = (n: number): Identity => ({ uid: `s${n}`, email: `kid${n}@home.test`, emailVerified: true });
let who: Identity;
const req = () => new NextRequest("http://test/x");
const ask = () => study.POST(new NextRequest("http://test/x", { method: "POST", body: JSON.stringify({ kind: "summary" }), headers: { "content-type": "application/json" } }), { params: Promise.resolve({ id: "demo-reader" }) } as never);

beforeEach(() => {
  setKV(new MemoryKV());
  who = kid(1);
  setIdentify(async () => who);
});

describe("per-user limit", () => {
  it("counts each user separately and starts again the next minute", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-09T10:00:10Z") });
    const take = (user: Identity) => limitUser(user, "x", 2);
    await take(kid(1));
    await take(kid(1));
    await expect(take(kid(1))).rejects.toMatchObject({ status: 429 });
    await take(kid(2));
    vi.setSystemTime(new Date("2026-12-09T10:01:10Z"));
    await take(kid(1));
    vi.useRealTimers();
  });

  it("does not block a class that shares one network address", async () => {
    // Every request here has the same (absent) address; the old per-address limit allowed 30 a minute for all of them.
    for (let n = 1; n <= 31; n++) {
      who = kid(n);
      expect((await ask()).status).toBe(200);
    }
    who = kid(1);
    for (let i = 0; i < 29; i++) expect((await ask()).status).toBe(200);
    expect((await ask()).status).toBe(429);
    who = kid(2);
    expect((await ask()).status).toBe(200);
  });
});

describe("general limit on signed-in routes", () => {
  it("stops one user flooding any route, but not other users", async () => {
    who = kid(500); // a fresh user: the in-memory counts are shared by the tests in this file
    for (let i = 0; i < 120; i++) await requireUser(req());
    await expect(requireUser(req())).rejects.toMatchObject({ status: 429 });
    expect((await quizzes.GET(req())).status).toBe(429);
    who = kid(2);
    expect((await quizzes.GET(req())).status).toBe(200);
  });
});
