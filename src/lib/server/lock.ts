import "server-only";
import { getKV } from "@/lib/store/kv";
import { HttpError } from "./http";

/** Longer than the slowest route (maxDuration 120s), so a lock never expires under a live request. */
const TTL_SECONDS = 150;

/** Runs one state change at a time per name; a concurrent one is refused with 409 rather than overwriting. */
export async function withLock<T>(name: string, busyMessage: string, fn: () => Promise<T>): Promise<T> {
  const kv = getKV();
  if (!(await kv.acquire(`lock:${name}`, TTL_SECONDS))) throw new HttpError(409, busyMessage);
  try {
    return await fn();
  } finally {
    await kv.release(`lock:${name}`);
  }
}

export const withQuizLock = <T>(quizId: string, fn: () => Promise<T>) =>
  withLock(`quiz:${quizId}`, "This quiz is being changed right now. Wait a moment and try again.", fn);
