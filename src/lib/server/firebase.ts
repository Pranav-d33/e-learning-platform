import "server-only";
import { applicationDefault, cert, getApps, initializeApp } from "firebase-admin/app";

export const firebaseProjectId = () => process.env.FIREBASE_PROJECT_ID || "";

/** One Admin app per process. Against the emulators no credentials are needed. */
export function adminApp() {
  const existing = getApps()[0];
  if (existing) return existing;
  const projectId = firebaseProjectId();
  const account = process.env.FIREBASE_SERVICE_ACCOUNT;
  const emulated = process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST;
  if (account) return initializeApp({ credential: cert(JSON.parse(account)), projectId });
  return initializeApp(emulated ? { projectId } : { credential: applicationDefault(), projectId });
}
