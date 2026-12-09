import { ownAttempt } from "@/lib/server/access";
import { requireUser } from "@/lib/server/auth";
import type { NextRequest } from "next/server";
import { handle } from "@/lib/server/http";
import { getStudentAttempt } from "@/lib/server/attempts";

/** GET /api/attempts/:id — student view of an attempt (no answer keys). */
export const GET = handle(async (req: NextRequest, ctx: RouteContext<"/api/attempts/[id]">) => {
  const user = await requireUser(req);
  const { id } = await ctx.params;
  await ownAttempt(user, id);
  return Response.json(await getStudentAttempt(id));
});
