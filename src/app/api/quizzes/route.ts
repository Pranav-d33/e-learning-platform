import { requireUser } from "@/lib/server/auth";
import { handle } from "@/lib/server/http";
import { listAttemptsFor, listQuizzesFor } from "@/lib/store/repo";

/** GET /api/quizzes — summaries for the teacher dashboard. */
export const GET = handle(async (req: Request) => {
  const user = await requireUser(req);
  const quizzes = await listQuizzesFor(user.uid);
  const attempts = await Promise.all(quizzes.map((q) => listAttemptsFor(q.id)));
  return Response.json({
    quizzes: quizzes.map((q, i) => {
      const done = attempts[i];
      const last = done[0];
      return {
        id: q.id,
        documentIds: q.documentIds,
        title: q.title,
        createdAt: q.createdAt,
        status: q.status,
        grade: q.grade,
        subject: q.subject,
        difficulty: q.difficulty,
        questionCount: q.questions.length,
        needsReview: q.questions.filter((x) => x.groundingStatus !== "verified").length,
        generator: q.generator,
        attempts: done.length,
        lastAttempt: last ? { id: last.id, totalScore: last.totalScore, maxScore: last.maxScore, submittedAt: last.submittedAt } : null,
      };
    }),
  });
});
