import { requireUser } from "@/lib/server/auth";
import type { NextRequest } from "next/server";
import { handle } from "@/lib/server/http";
import { startAttempt } from "@/lib/server/attempts";

/** POST /api/quizzes/:id/attempts — creates an attempt; returns student questions WITHOUT answer keys. */
export const POST = handle(async (req: NextRequest, ctx: RouteContext<"/api/quizzes/[id]/attempts">) => {
  const user = await requireUser(req);
  const { id } = await ctx.params;
  return Response.json(await startAttempt(id, user.uid), { status: 201 });
});
