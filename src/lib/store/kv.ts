import "server-only";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { FirestoreKV } from "./firestore-kv";

export interface KV {
  readonly kind: "file" | "firestore" | "memory";
  /** False when data may disappear between requests or deploys (serverless /tmp). */
  readonly durable: boolean;
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown): Promise<void>;
  del(keys: string[]): Promise<void>;
  keys(prefix: string): Promise<string[]>;
  /** Takes an exclusive lock that expires by itself; false if someone else holds it. */
  acquire(key: string, ttlSeconds: number): Promise<boolean>;
  release(key: string): Promise<void>;
  /** Adds one to a counter and returns the new value, without losing concurrent additions. */
  increment(key: string, expireAfterSeconds?: number): Promise<number>;
}

export class MemoryKV implements KV {
  readonly kind = "memory" as const;
  readonly durable = false;
  private map = new Map<string, string>();
  private locks = new Map<string, number>();
  private counters = new Map<string, number>();
  async increment(key: string) {
    const next = (this.counters.get(key) ?? 0) + 1;
    this.counters.set(key, next);
    return next;
  }
  async acquire(key: string, ttlSeconds: number) {
    if ((this.locks.get(key) ?? 0) > Date.now()) return false;
    this.locks.set(key, Date.now() + ttlSeconds * 1000);
    return true;
  }
  async release(key: string) {
    this.locks.delete(key);
  }
  async get<T>(key: string) {
    const v = this.map.get(key);
    return v === undefined ? null : (JSON.parse(v) as T);
  }
  async set(key: string, value: unknown) {
    this.map.set(key, JSON.stringify(value));
  }
  async del(keys: string[]) {
    for (const k of keys) this.map.delete(k);
  }
  async keys(prefix: string) {
    return [...this.map.keys()].filter((k) => k.startsWith(prefix));
  }
}

/** One JSON file per key. Writes are atomic (temp file + rename). */
export class FileKV implements KV {
  readonly kind = "file" as const;
  constructor(
    private dir: string,
    readonly durable: boolean,
  ) {}
  private file(key: string) {
    return path.join(this.dir, `${encodeURIComponent(key)}.json`);
  }
  private queue: Promise<unknown> = Promise.resolve();
  // shortcut: serialised within one process only; use Firestore when running more than one instance
  increment(key: string): Promise<number> {
    const next = this.queue.then(async () => {
      const value = ((await this.get<number>(key)) ?? 0) + 1;
      await this.set(key, value);
      return value;
    });
    this.queue = next.catch(() => undefined);
    return next;
  }
  private lockFile(key: string) {
    return path.join(this.dir, `${encodeURIComponent(key)}.lock`);
  }
  async acquire(key: string, ttlSeconds: number): Promise<boolean> {
    await mkdir(this.dir, { recursive: true });
    const file = this.lockFile(key);
    const take = () =>
      writeFile(file, String(Date.now() + ttlSeconds * 1000), { flag: "wx" }).then(
        () => true,
        (err: NodeJS.ErrnoException) => {
          if (err.code === "EEXIST") return false;
          throw err;
        },
      );
    if (await take()) return true;
    // shortcut: two processes can both reclaim a stale lock; use Firestore when running more than one instance
    if (Number(await readFile(file, "utf8").catch(() => 0)) > Date.now()) return false;
    await rm(file, { force: true });
    return take();
  }
  async release(key: string) {
    await rm(this.lockFile(key), { force: true });
  }
  async get<T>(key: string) {
    try {
      return JSON.parse(await readFile(this.file(key), "utf8")) as T;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw err;
    }
  }
  async set(key: string, value: unknown) {
    await mkdir(this.dir, { recursive: true });
    const tmp = `${this.file(key)}.${process.pid}.${Date.now()}.tmp`;
    await writeFile(tmp, JSON.stringify(value));
    await rename(tmp, this.file(key));
  }
  async del(keys: string[]) {
    await Promise.all(keys.map((k) => rm(this.file(k), { force: true })));
  }
  async keys(prefix: string) {
    try {
      return (await readdir(this.dir))
        .filter((f) => f.endsWith(".json"))
        .map((f) => decodeURIComponent(f.slice(0, -5)))
        .filter((k) => k.startsWith(prefix));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw err;
    }
  }
}

let instance: KV | null = null;

export function getKV(): KV {
  if (instance) return instance;
  if (process.env.FIREBASE_PROJECT_ID) instance = new FirestoreKV();
  else if (process.env.VERCEL) instance = new FileKV(process.env.DATA_DIR || "/tmp/alp-data", false);
  else instance = new FileKV(process.env.DATA_DIR || path.join(process.cwd(), ".data"), true);
  return instance;
}

/** Test hook. */
export function setKV(kv: KV | null) {
  instance = kv;
}

export function storageStatus() {
  const kv = getKV();
  return {
    kind: kv.kind,
    durable: kv.durable,
    label:
      kv.kind === "firestore"
        ? "Firebase Firestore (persistent)"
        : kv.kind === "memory"
          ? "In-memory (temporary)"
          : kv.durable
            ? "Local files (.data/)"
            : "Serverless temp storage (cleared when the instance recycles)",
  };
}
