import "server-only";
import { getAuth } from "firebase-admin/auth";
import { adminApp, firebaseProjectId } from "./firebase";
import { HttpError, limitInMemory } from "./http";

export const SESSION_COOKIE = "__session";

export interface Identity {
  uid: string;
  email: string;
  emailVerified: boolean;
}
export type Role = "teacher" | "student";
export type User = Identity & { role: Role };

/** Teachers are the verified emails listed in TEACHER_EMAILS. Checked on every request, so removing one takes effect at once. */
export function roleFor(identity: Identity): Role {
  const teachers = (process.env.TEACHER_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  return identity.emailVerified && teachers.includes(identity.email.toLowerCase()) ? "teacher" : "student";
}

export function requireAuthConfig() {
  if (!firebaseProjectId()) throw new HttpError(503, "Sign-in isn't configured on this server (FIREBASE_PROJECT_ID).");
}

async function fromCookie(req: Request): Promise<Identity | null> {
  requireAuthConfig();
  const cookie = req.headers
    .get("cookie")
    ?.split(/;\s*/)
    .find((c) => c.startsWith(`${SESSION_COOKIE}=`))
    ?.slice(SESSION_COOKIE.length + 1);
  if (!cookie) return null;
  try {
    const claims = await getAuth(adminApp()).verifySessionCookie(cookie, true);
    return { uid: claims.uid, email: claims.email ?? "", emailVerified: !!claims.email_verified };
  } catch {
    return null; // expired, revoked or forged
  }
}

let identify = fromCookie;
/** Test hook. */
export function setIdentify(fn: typeof fromCookie | null) {
  identify = fn ?? fromCookie;
}

let removeIdentity = (uid: string) => getAuth(adminApp()).deleteUser(uid);
/** Test hook. */
export function setDeleteIdentity(fn: (uid: string) => Promise<void>) {
  removeIdentity = fn;
}
export const deleteIdentity = (uid: string) => removeIdentity(uid);

export const sessionCookie = (value: string, maxAge: number) =>
  `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${process.env.NODE_ENV === "production" ? "; Secure" : ""}`;

export async function currentUser(req: Request): Promise<User | null> {
  const identity = await identify(req);
  return identity && { ...identity, role: roleFor(identity) };
}

export async function requireUser(req: Request): Promise<User> {
  const user = await currentUser(req);
  if (!user) throw new HttpError(401, "Please sign in to continue.");
  limitInMemory(`user:${user.uid}`, 120); // generous: a page makes a handful of requests
  return user;
}

export async function requireTeacher(req: Request): Promise<User> {
  const user = await requireUser(req);
  if (user.role !== "teacher") throw new HttpError(403, "Only a teacher account can do that.");
  return user;
}
