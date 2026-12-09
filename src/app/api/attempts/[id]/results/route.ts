import { assertCanSeeResults } from "@/lib/server/access";
import { requireUser } from "@/lib/server/auth";
import type { NextRequest } from "next/server";
import { handle } from "@/lib/server/http";
import { getResults } from "@/lib/server/attempts";

/** GET /api/attempts/:id/results — score, per-question feedback and source references. */
export const GET = handle(async (req: NextRequest, ctx: RouteContext<"/api/attempts/[id]/results">) => {
  const user = await requireUser(req);
  const { id } = await ctx.params;
  await assertCanSeeResults(user, id);
  return Response.json(await getResults(id));
});
