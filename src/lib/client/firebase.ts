"use client";

import { getApps, initializeApp } from "@firebase/app";
import { connectAuthEmulator, inMemoryPersistence, initializeAuth, browserPopupRedirectResolver, getAuth, type Auth } from "@firebase/auth";

let auth: Auth | null = null;

/** Firebase is only used to prove who you are; the app's own HTTP-only cookie is the session. */
export function clientAuth(): Auth {
  if (auth) return auth;
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  if (!apiKey) throw new Error("Sign-in isn't configured on this server (NEXT_PUBLIC_FIREBASE_API_KEY).");
  const existing = getApps()[0];
  const app =
    existing ??
    initializeApp({
      apiKey,
      authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
      projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    });
  auth = existing ? getAuth(app) : initializeAuth(app, { persistence: inMemoryPersistence, popupRedirectResolver: browserPopupRedirectResolver });
  const emulator = process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST;
  if (emulator) connectAuthEmulator(auth, `http://${emulator}`, { disableWarnings: true });
  return auth;
}
