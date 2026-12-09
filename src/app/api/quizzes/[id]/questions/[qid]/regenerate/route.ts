import { limitUser } from "@/lib/server/usage";
import { takeAiCredit } from "@/lib/server/usage";
import { ownQuiz } from "@/lib/server/access";
import { requireUser } from "@/lib/server/auth";
import type { NextRequest } from "next/server";
import { handle } from "@/lib/server/http";
import { regenerateQuestion } from "@/lib/server/generate";
import { quizStartProblems } from "@/lib/tutor/validate";

export const maxDuration = 90;

/** POST — replaces one question with a freshly generated, re-validated one of the same type. */
export const POST = handle(async (req: NextRequest, ctx: RouteContext<"/api/quizzes/[id]/questions/[qid]/regenerate">) => {
  const user = await requireUser(req);
  await limitUser(user, "regenerate", 20);
  const { id, qid } = await ctx.params;
  await ownQuiz(user, id);
  const quiz = await regenerateQuestion(id, qid, () => takeAiCredit(user));
  return Response.json({ quiz, startProblems: quizStartProblems(quiz.questions) });
});
