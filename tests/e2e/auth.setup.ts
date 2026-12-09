import { test as setup } from "@playwright/test";
import { TEACHER, createAccount, signIn } from "./accounts";

setup("sign in as a teacher", async ({ page }) => {
  await createAccount(TEACHER.email, TEACHER.password, true);
  await page.goto("/tutor");
  await signIn(page, TEACHER.email, TEACHER.password);
  await page.context().storageState({ path: "test-results/teacher.json" });
});
