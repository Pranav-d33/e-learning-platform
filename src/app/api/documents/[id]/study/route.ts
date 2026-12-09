import { limitUser } from "@/lib/server/usage";
import { takeAiCredit } from "@/lib/server/usage";
import { assertCanSeeDocument } from "@/lib/server/access";
import { requireUser } from "@/lib/server/auth";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { HttpError, handle, readJson } from "@/lib/server/http";
import { getCards, getSummary, getTerms } from "@/lib/server/study";

export const maxDuration = 90;
const Body = z.object({ kind: z.enum(["summary", "terms", "cards"]), lang: z.enum(["book", "en", "mr"]).default("book") });

/** POST /api/documents/:id/study — { kind, lang } → AI (or rule-based) summary / key terms / flashcards for one chapter. */
export const POST = handle(async (req: NextRequest, ctx: RouteContext<"/api/documents/[id]/study">) => {
  const user = await requireUser(req);
  await limitUser(user, "study", 30);
  const { id } = await ctx.params;
  await assertCanSeeDocument(user, id);
  const body = Body.safeParse(await readJson(req));
  if (!body.success) throw new HttpError(400, "Send { kind: summary | terms | cards }.");
  const { kind, lang } = body.data;
  const make = kind === "summary" ? getSummary : kind === "terms" ? getTerms : getCards;
  const result = await make(id, lang, () => takeAiCredit(user));
  return Response.json(result);
});
