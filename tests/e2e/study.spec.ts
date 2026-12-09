import { expect, test } from "@playwright/test";
import { collectErrors } from "./helpers";

test("chapter hub: notes, flashcards, ask and a quiz through to results", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto("/tutor/learn/demo-reader");
  await page.getByRole("tab", { name: /flashcard/i }).click();
  await expect(page.getByText(/Card 1 of/)).toBeVisible();
  await page.getByRole("button", { name: "I know this" }).click();
  await expect(page.getByText(/Card 2 of .* 1\/\d+ known/)).toBeVisible();

  await page.getByRole("tab", { name: /ask/i }).click();
  await page.getByLabel("Your question").fill("What does the chapter say?");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(page.getByLabel("Your question")).toHaveValue("");

  await page.getByRole("tab", { name: /quiz/i }).click();
  await page.getByRole("button", { name: "Start quiz" }).click();
  await page.waitForURL(/\/tutor\/quiz\//);
  await page.getByRole("navigation", { name: "Questions" }).getByRole("button").last().click();
  await page.getByRole("button", { name: "Review answers" }).click();
  await page.getByRole("button", { name: "Submit answers" }).click();
  await page.getByRole("button", { name: "Submit anyway" }).click();
  await page.waitForURL(/\/tutor\/results\//);
  errors.expectNone();
});

test("twin match: every pair found wins the round", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto("/early/games");
  await page.getByRole("tab", { name: /Twins/ }).click();
  const tiles = page.locator("section button.aspect-square");
  await expect(tiles).toHaveCount(8);
  const letters = await tiles.allInnerTexts();
  const top = letters.slice(0, 4);
  const bottom = letters.slice(4);

  // A wrong pair clears itself and does not count.
  await tiles.nth(0).click();
  await tiles.nth(4 + bottom.findIndex((b) => b.trim().toUpperCase() !== top[0].trim())).click();
  await page.waitForTimeout(600);

  for (const [i, letter] of top.entries()) {
    await tiles.nth(i).click();
    await tiles.nth(4 + bottom.findIndex((b) => b.trim().toUpperCase() === letter.trim())).click();
  }
  for (let i = 0; i < 8; i++) await expect(tiles.nth(i)).toBeDisabled();
  errors.expectNone();
});
