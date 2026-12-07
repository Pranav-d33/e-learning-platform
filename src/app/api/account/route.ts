import { z } from "zod";
import { deleteIdentity, requireUser, sessionCookie } from "@/lib/server/auth";
import { HttpError, handle, rateLimit, readJson } from "@/lib/server/http";
import { deleteUserData } from "@/lib/store/repo";

export const maxDuration = 60;

/** DELETE { email } — permanently removes the signed-in account and its data. */
export const DELETE = handle(async (req: Request) => {
  rateLimit(req, "account-delete", 5);
  const user = await requireUser(req);
  const body = z.object({ email: z.string() }).safeParse(await readJson(req));
  if (!body.success || body.data.email.trim().toLowerCase() !== user.email.toLowerCase())
    throw new HttpError(400, "Type your account's email address exactly to confirm.");
  // Data first: if this fails part-way the account still exists, and the person can try again.
  await deleteUserData(user.uid);
  await deleteIdentity(user.uid);
  return Response.json({ deleted: true }, { headers: { "set-cookie": sessionCookie("", 0) } });
});
