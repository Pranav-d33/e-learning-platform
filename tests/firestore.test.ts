import { beforeEach, describe, expect, it, vi } from "vitest";
import { getFirestore } from "firebase-admin/firestore";
import { adminApp } from "@/lib/server/firebase";
import { FirestoreKV } from "@/lib/store/firestore-kv";

// Runs only inside the emulator (`npm run test:e2e`).
describe.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)("Firestore storage", () => {
  beforeEach(() => void vi.stubEnv("FIREBASE_PROJECT_ID", "demo-alp"));
  const run = `t${Date.now()}`;

  it("stores, lists by prefix and deletes", async () => {
    const kv = new FirestoreKV();
    await kv.set(`${run}:a/1`, { n: 1 });
    await kv.set(`${run}:a/2`, { n: 2 });
    await kv.set(`${run}:b`, { n: 3 });
    expect((await kv.keys(`${run}:a`)).sort()).toEqual([`${run}:a/1`, `${run}:a/2`]);
    expect(await kv.get(`${run}:a/1`)).toEqual({ n: 1 });
    await kv.del([`${run}:a/1`]);
    expect(await kv.get(`${run}:a/1`)).toBeNull();
  });

  it("marks counters to expire", async () => {
    const kv = new FirestoreKV();
    await kv.increment(`${run}:ttl`, 300);
    const stored = await getFirestore(adminApp()).collection("counters").doc(encodeURIComponent(`${run}:ttl`)).get();
    expect(stored.get("expireAt").toMillis()).toBeGreaterThan(Date.now() + 200_000);
  });

  it("counts concurrent additions and holds a lock exclusively", async () => {
    const kv = new FirestoreKV();
    const counts = await Promise.all(Array.from({ length: 5 }, () => kv.increment(`${run}:n`)));
    expect(counts.sort()).toEqual([1, 2, 3, 4, 5]);
    const both = await Promise.all([kv.acquire(`${run}:l`, 30), kv.acquire(`${run}:l`, 30)]);
    expect(both.sort()).toEqual([false, true]);
    await kv.release(`${run}:l`);
    expect(await kv.acquire(`${run}:l`, 30)).toBe(true);
  }, 30_000);
});
