import { getAuth } from "firebase-admin/auth";
import { z } from "zod";
import { SESSION_COOKIE, currentUser, requireAuthConfig } from "@/lib/server/auth";
import { adminApp } from "@/lib/server/firebase";
import { HttpError, handle, rateLimit, readJson } from "@/lib/server/http";

const DAYS = 5;
const cookie = (value: string, maxAge: number) =>
  `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${process.env.NODE_ENV === "production" ? "; Secure" : ""}`;

/** GET — who is signed in. */
export const GET = handle(async (req: Request) => {
  const user = await currentUser(req);
  return Response.json({ user: user && { uid: user.uid, email: user.email, role: user.role, emailVerified: user.emailVerified } });
});

/** POST { idToken } — swaps a fresh Firebase sign-in for an HTTP-only session cookie. */
export const POST = handle(async (req: Request) => {
  rateLimit(req, "session", 20);
  requireAuthConfig();
  const body = z.object({ idToken: z.string().min(1) }).safeParse(await readJson(req));
  if (!body.success) throw new HttpError(400, "Send { idToken }.");
  const auth = getAuth(adminApp());
  let session: string;
  try {
    const claims = await auth.verifyIdToken(body.data.idToken, true);
    // Only a sign-in from the last 5 minutes may start a long session, so a stolen old token can't.
    if (Date.now() / 1000 - claims.auth_time > 300) throw new Error("stale sign-in");
    session = await auth.createSessionCookie(body.data.idToken, { expiresIn: DAYS * 86_400_000 });
  } catch {
    throw new HttpError(401, "That sign-in couldn't be verified. Please sign in again.");
  }
  return Response.json({ ok: true }, { headers: { "set-cookie": cookie(session, DAYS * 86_400) } });
});

/** DELETE — sign out. */
export const DELETE = handle(async () => Response.json({ ok: true }, { headers: { "set-cookie": cookie("", 0) } }));
