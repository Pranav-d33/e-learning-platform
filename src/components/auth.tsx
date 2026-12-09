"use client";

import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  type UserCredential,
} from "@firebase/auth";
import Link from "next/link";
import { createContext, useContext, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { Skeleton } from "@/components/ui/spinner";
import { api } from "@/lib/client/api";
import { clientAuth } from "@/lib/client/firebase";
import { useAction, useLoad } from "@/lib/client/hooks";

export interface SessionUser {
  uid: string;
  email: string;
  role: "teacher" | "student";
  emailVerified: boolean;
}

const UserContext = createContext<SessionUser | null>(null);

export function useUser(): SessionUser {
  const user = useContext(UserContext);
  if (!user) throw new Error("useUser must be used inside AuthGate");
  return user;
}

/** Firebase's own messages are codes; say what to do instead. */
function explain(error: unknown): string {
  const code = (error as { code?: string }).code ?? "";
  if (/invalid-credential|wrong-password|user-not-found/.test(code)) return "That email and password don't match.";
  if (code.endsWith("email-already-in-use")) return "There is already an account for that email. Sign in instead.";
  if (code.endsWith("weak-password")) return "Use a password of at least 6 characters.";
  if (code.endsWith("invalid-email")) return "That email address isn't valid.";
  if (code.endsWith("popup-closed-by-user")) return "The Google window was closed before signing in.";
  if (code.endsWith("too-many-requests")) return "Too many tries. Wait a few minutes and try again.";
  return error instanceof Error && !code ? error.message : "Couldn't sign in. Please try again.";
}

function SignIn({ onSignedIn }: { onSignedIn: () => Promise<void> }) {
  const [creating, setCreating] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [sent, setSent] = useState(false);
  const action = useAction<"email" | "google" | "reset">();

  const finish = async (credential: UserCredential) => {
    await api("/api/session", { method: "POST", json: { idToken: await credential.user.getIdToken() } });
    await onSignedIn();
  };

  const withEmail = () =>
    action.run("email", async () => {
      const auth = clientAuth();
      if (!creating) return finish(await signInWithEmailAndPassword(auth, email, password));
      const credential = await createUserWithEmailAndPassword(auth, email, password);
      await sendEmailVerification(credential.user);
      await finish(credential);
    });

  return (
    <div className="mx-auto max-w-sm space-y-4 rounded-3xl border border-line bg-surface p-6 shadow-soft sm:p-8">
      <h1 className="font-display text-2xl font-semibold">{creating ? "Create your account" : "Sign in"}</h1>
      <Button
        variant="secondary"
        className="w-full"
        loading={action.busy === "google"}
        disabled={!!action.busy}
        onClick={() => action.run("google", async () => finish(await signInWithPopup(clientAuth(), new GoogleAuthProvider())))}
      >
        Continue with Google
      </Button>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          void withEmail();
        }}
      >
        <Field label="Email" htmlFor="auth-email">
          <Input id="auth-email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Password" htmlFor="auth-password">
          <Input
            id="auth-password"
            type="password"
            autoComplete={creating ? "new-password" : "current-password"}
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
        <Button type="submit" className="w-full" loading={action.busy === "email"} disabled={!!action.busy}>
          {creating ? "Create account" : "Sign in"}
        </Button>
      </form>
      {action.failure && <Notice tone="bad">{explain(action.failure.error)}</Notice>}
      {sent && <Notice tone="ok">If that account exists, a reset link is on its way.</Notice>}
      <div className="flex flex-wrap justify-between gap-2 text-sm font-semibold text-accent-ink">
        <button type="button" className="underline" onClick={() => { setCreating(!creating); action.reset(); }}>
          {creating ? "I already have an account" : "Create an account"}
        </button>
        {!creating && (
          <button
            type="button"
            className="underline"
            onClick={() =>
              action.run("reset", async () => {
                if (!email) throw new Error("Type your email first.");
                await sendPasswordResetEmail(clientAuth(), email);
                setSent(true);
              })
            }
          >
            Forgot password?
          </button>
        )}
      </div>
    </div>
  );
}

/** Shows its children only to a signed-in user. The API enforces the same rules; this is just the screen. */
export function AuthGate({ children }: { children: React.ReactNode }) {
  const { state, reload } = useLoad("session", () => api<{ user: SessionUser | null }>("/api/session"), "Couldn't check your sign-in.");
  const signingOut = useAction<"out">();

  if (state.status === "loading") return <Skeleton className="h-80 rounded-3xl" />;
  if (state.status === "error")
    return (
      <Notice tone="bad" title="Sign-in unavailable" action={<Button size="sm" variant="secondary" onClick={reload}>Retry</Button>}>
        {state.error}
      </Notice>
    );
  const { user } = state.data;
  if (!user) return <SignIn onSignedIn={reload} />;

  return (
    <UserContext value={user}>
      <div className="mb-4 flex flex-wrap items-center justify-end gap-2 text-sm text-ink-3 print:hidden">
        <span>
          {user.email} · {user.role === "teacher" ? "Teacher" : "Student"}
        </span>
        <Link href="/tutor/account" className="font-semibold text-accent-ink underline">
          Account
        </Link>
        <button
          type="button"
          className="font-semibold text-accent-ink underline"
          onClick={() =>
            signingOut.run("out", async () => {
              await api("/api/session", { method: "DELETE" });
              window.location.reload(); // drops everything loaded for this user
            })
          }
        >
          Sign out
        </button>
      </div>
      {!user.emailVerified && (
        <Notice tone="info" className="mb-4">
          Teachers: open the verification link we emailed you, then sign out and sign in again.
        </Notice>
      )}
      {children}
    </UserContext>
  );
}
