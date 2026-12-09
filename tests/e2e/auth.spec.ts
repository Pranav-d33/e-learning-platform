import { expect, test } from "@playwright/test";
import { createAccount, signIn } from "./accounts";

test("a student takes a teacher's shared quiz but can't see its answer key or upload", async ({ page, browser }) => {
  // Teacher (signed in by the setup project) builds a quiz.
  await page.goto("/tutor/generate?doc=demo-reader");
  await page.getByRole("button", { name: /Generate/ }).click();
  await expect(page).toHaveURL(/\/tutor\/review\//, { timeout: 30_000 });
  const quizId = page.url().split("/").pop()!;

  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const student = await context.newPage();
  const email = `kid${Date.now()}@home.test`;
  await createAccount(email, "e2e-only-password");
  await student.goto(`/tutor/take/${quizId}`);
  await signIn(student, email, "e2e-only-password");
  await student.getByRole("button", { name: "Start quiz" }).click();
  await expect(student).toHaveURL(/\/tutor\/quiz\//);

  await student.goto(`/tutor/review/${quizId}`);
  await expect(student.getByText("Quiz unavailable")).toBeVisible();
  await student.goto("/tutor");
  await expect(student.getByRole("heading", { name: "Sources" })).toBeVisible();
  await expect(student.getByRole("heading", { name: "Add a textbook" })).toHaveCount(0);

  // Deleting the account needs the email typed back, and the sign-in stops working afterwards.
  await student.getByRole("link", { name: "Account" }).click();
  await student.getByRole("button", { name: "Delete account" }).click();
  const confirm = student.getByRole("button", { name: "Delete everything" });
  await expect(confirm).toBeDisabled();
  await student.getByLabel(/to confirm/).fill(email);
  await confirm.click();
  await expect(student).toHaveURL(/\/$/);
  await student.goto("/tutor");
  await student.getByLabel("Email").fill(email);
  await student.getByLabel("Password").fill("e2e-only-password");
  await student.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(student.getByText("That email and password don't match.")).toBeVisible();

  await student.getByRole("link", { name: "Privacy" }).click();
  await expect(student.getByRole("heading", { name: "Privacy" })).toBeVisible();
  await context.close();
});
