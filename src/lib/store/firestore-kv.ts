import "server-only";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { adminApp } from "@/lib/server/firebase";
import type { KV } from "./kv";

/** One Firestore document per key. Only the server's Admin SDK touches these collections (see firestore.rules). */
export class FirestoreKV implements KV {
  readonly kind = "firestore" as const;
  readonly durable = true;
  constructor(private db: Firestore = getFirestore(adminApp())) {}
  // "/" is a path separator in Firestore ids
  private ref(key: string, collection = "kv") {
    return this.db.collection(collection).doc(encodeURIComponent(key));
  }
  async get<T>(key: string) {
    const raw = (await this.ref(key).get()).get("v") as string | undefined;
    return raw === undefined ? null : (JSON.parse(raw) as T);
  }
  async set(key: string, value: unknown) {
    await this.ref(key).set({ k: key, v: JSON.stringify(value) });
  }
  async del(keys: string[]) {
    await Promise.all(keys.map((k) => this.ref(k).delete()));
  }
  async keys(prefix: string) {
    const found = await this.db.collection("kv").where("k", ">=", prefix).where("k", "<", `${prefix}\uf8ff`).select("k").get();
    return found.docs.map((d) => d.get("k") as string);
  }
  // shortcut: the shared daily total is one document, good for about one write a second; shard it if traffic outgrows that
  async increment(key: string, expireAfterSeconds?: number) {
    const ref = this.ref(key, "counters");
    return this.db.runTransaction(async (tx) => {
      const next = (((await tx.get(ref)).get("n") as number | undefined) ?? 0) + 1;
      // Firestore deletes the document after `expireAt` once a TTL policy is on (README, "Accounts and database")
      tx.set(ref, { n: next, ...(expireAfterSeconds && { expireAt: new Date(Date.now() + expireAfterSeconds * 1000) }) });
      return next;
    });
  }
  async acquire(key: string, ttlSeconds: number) {
    const ref = this.ref(key, "locks");
    return this.db.runTransaction(async (tx) => {
      if (((await tx.get(ref)).get("until") ?? 0) > Date.now()) return false;
      tx.set(ref, { until: Date.now() + ttlSeconds * 1000 });
      return true;
    });
  }
  async release(key: string) {
    await this.ref(key, "locks").delete();
  }
}
