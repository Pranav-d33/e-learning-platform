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

  await student.getByRole("button", { name: "Sign out" }).click();
  await expect(student.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await context.close();
});
