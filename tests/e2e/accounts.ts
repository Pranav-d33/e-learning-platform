import { expect, type Page } from "@playwright/test";

export const TEACHER = { email: "teacher@school.test", password: "e2e-only-password" };
const AUTH = "http://127.0.0.1:9099";

/** Creates an account in the Auth emulator, optionally with a verified email. */
export async function createAccount(email: string, password: string, verified = false) {
  const call = async (path: string, body: unknown, headers: Record<string, string> = {}) => {
    const res = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
    return (await res.json()) as { localId?: string; error?: { message: string } };
  };
  const made = await call("accounts:signUp?key=demo", { email, password });
  if (made.localId && verified)
    await call("projects/demo-alp/accounts:update", { localId: made.localId, emailVerified: true }, { authorization: "Bearer owner" });
}

export async function signIn(page: Page, email: string, password: string) {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
}
