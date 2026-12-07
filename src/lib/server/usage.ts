import "server-only";
import { getKV } from "@/lib/store/kv";
import type { User } from "./auth";

export const LIMIT_MESSAGE = "You've used today's AI allowance. It resets tomorrow.";

/** Asked before spending money on a model. Without one (tests, internal calls) the answer is yes. */
export type MayUseAi = () => Promise<boolean>;

const limit = (name: string, fallback: number) => {
  const value = process.env[name];
  return value && Number.isFinite(Number(value)) ? Number(value) : fallback;
};

/**
 * Takes one AI action (a quiz, a set of notes, a question, a marking run) from today's allowance.
 * The shared total is what bounds the bill: signing up again gets a new personal allowance, not a new total.
 */
export async function takeAiCredit(user: Pick<User, "uid" | "role">): Promise<boolean> {
  const day = new Date().toISOString().slice(0, 10);
  const own = user.role === "teacher" ? limit("AI_DAILY_LIMIT_TEACHER", 200) : limit("AI_DAILY_LIMIT_STUDENT", 30);
  if ((await getKV().increment(`usage:${day}:${user.uid}`)) > own) return false;
  return (await getKV().increment(`usage:${day}:all`)) <= limit("AI_DAILY_LIMIT_TOTAL", 1000);
}
