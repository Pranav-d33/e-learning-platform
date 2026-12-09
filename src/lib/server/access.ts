import "server-only";
import { getAttempt, getDocument, getQuiz } from "@/lib/store/repo";
import type { Attempt, Quiz, SourceDocument } from "@/lib/tutor/types";
import type { User } from "./auth";
import { HttpError } from "./http";

// "Not yours" and "not there" answer the same way, so ids can't be probed.

/** The demo reader and library chapters are shared; uploads belong to whoever uploaded them. */
export const canSeeDocument = (user: User, doc: SourceDocument) => doc.isDemo || doc.id.startsWith("lib-") || doc.ownerId === user.uid;

export async function assertCanSeeDocument(user: User, id: string) {
  const doc = await getDocument(id);
  // A missing library chapter is allowed through: the route re-imports it.
  if (doc ? !canSeeDocument(user, doc) : !id.startsWith("lib-"))
    throw new HttpError(404, "Document not found. It may have been deleted, or temporary storage was cleared.");
}

export async function ownQuiz(user: User, id: string): Promise<Quiz> {
  const quiz = await getQuiz(id);
  if (!quiz || quiz.ownerId !== user.uid) throw new HttpError(404, "Quiz not found. It may have been deleted, or temporary storage was cleared.");
  return quiz;
}

export async function ownAttempt(user: User, id: string): Promise<Attempt> {
  const attempt = await getAttempt(id);
  if (!attempt || attempt.ownerId !== user.uid) throw new HttpError(404, "This quiz attempt was not found.");
  return attempt;
}

export async function assertCanSeeResults(user: User, attemptId: string) {
  const attempt = await getAttempt(attemptId);
  if (attempt && (attempt.ownerId === user.uid || (await getQuiz(attempt.quizId))?.ownerId === user.uid)) return;
  throw new HttpError(404, "These results were not found.");
}
