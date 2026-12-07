import { ownQuiz } from "@/lib/server/access";
import { requireUser } from "@/lib/server/auth";
import type { NextRequest } from "next/server";
import { handle } from "@/lib/server/http";
import { withQuizLock } from "@/lib/server/lock";
import { deleteQuiz, getDocument } from "@/lib/store/repo";
import { quizStartProblems } from "@/lib/tutor/validate";

/** GET /api/quizzes/:id — teacher view, including answer keys and evidence. */
export const GET = handle(async (req: NextRequest, ctx: RouteContext<"/api/quizzes/[id]">) => {
  const user = await requireUser(req);
  const { id } = await ctx.params;
  const quiz = await ownQuiz(user, id);
  const doc = await getDocument(quiz.documentIds[0]);
  return Response.json({
    quiz,
    source: doc ? { id: doc.id, title: doc.title, isDemo: doc.isDemo, pageCount: doc.pageCount } : null,
    startProblems: quizStartProblems(quiz.questions),
  });
});

export const DELETE = handle(async (req: NextRequest, ctx: RouteContext<"/api/quizzes/[id]">) => {
  const user = await requireUser(req);
  const { id } = await ctx.params;
  await withQuizLock(id, async () => {
    await ownQuiz(user, id);
    await deleteQuiz(id);
  });
  return Response.json({ deleted: id });
});
