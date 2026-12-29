import { expect, test, type Page } from "@playwright/test";

const html = (page: Page) => page.locator("html");
const toggle = (page: Page) => page.getByRole("button", { name: /theme/ });

test("the toggle flips the theme, names the next action and remembers it", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  await expect(html(page)).not.toHaveClass(/\bdark\b/);
  await expect(toggle(page)).toHaveAccessibleName("Switch to dark theme");

  await toggle(page).click();
  await expect(html(page)).toHaveClass(/\bdark\b/);
  await expect(toggle(page)).toHaveAccessibleName("Switch to light theme");
  expect(await page.evaluate(() => localStorage.getItem("theme"))).toBe("dark");

  await page.reload();
  await expect(html(page)).toHaveClass(/\bdark\b/);
  await expect(toggle(page)).toHaveAccessibleName("Switch to light theme");
});

test("a choice made in another tab is picked up", async ({ context }) => {
  const first = await context.newPage();
  const second = await context.newPage();
  for (const page of [first, second]) {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/");
    // The label changes from the generic one once hydrated; clicking earlier does nothing
    await expect(toggle(page)).toHaveAccessibleName("Switch to dark theme");
  }

  // The storage event reaches the other tab asynchronously, and background tabs
  // are throttled, so bring the watching tab forward and give it a little longer.
  const crossTab = { timeout: 10_000 };

  await toggle(first).click();
  await second.bringToFront();
  await expect(html(second)).toHaveClass(/\bdark\b/, crossTab);
  await expect(toggle(second)).toHaveAccessibleName("Switch to light theme");

  await toggle(second).click();
  await first.bringToFront();
  await expect(html(first)).not.toHaveClass(/\bdark\b/, crossTab);
  await expect(toggle(first)).toHaveAccessibleName("Switch to dark theme");
});

test("with no stored choice the theme follows the OS setting live", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  await expect(html(page)).toHaveClass(/\bdark\b/);
  await expect(toggle(page)).toHaveAccessibleName("Switch to light theme");

  await page.emulateMedia({ colorScheme: "light" });
  await expect(html(page)).not.toHaveClass(/\bdark\b/);
  await expect(toggle(page)).toHaveAccessibleName("Switch to dark theme");
});
