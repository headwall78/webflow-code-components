import { expect, test } from "@playwright/test";

// Runs once per project in playwright.config.ts (desktop and mobile).
test("every component renders without errors or sideways scrolling", async ({ page }, testInfo) => {
  // Collect anything the browser complains about: console errors and warnings
  // (React reports mistakes like missing keys as console errors) and crashes.
  const problems: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error" || msg.type() === "warning") problems.push(`${msg.type()}: ${msg.text()}`);
  });
  page.on("pageerror", (err) => problems.push(`page crash: ${err.message}`));

  // The preview uses fake data; any request off this machine is a mistake.
  const external: string[] = [];
  await page.route(
    (url) => url.hostname !== "localhost" && url.hostname !== "127.0.0.1",
    (route) => {
      external.push(route.request().url());
      return route.abort();
    },
  );

  await page.goto("/");

  await expect(page.getByText("Haunted").first()).toBeVisible();
  await expect(page.getByRole("list", { name: "Hourly forecast" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Overnight" })).toBeVisible();

  // The toggles respond to clicks in a real browser too.
  const alpine = page.getByRole("button", { name: "Alpine", exact: true });
  await alpine.click();
  await expect(alpine).toHaveAttribute("aria-pressed", "true");

  // Nothing should make the page wider than the screen (a common mobile bug).
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, "the page scrolls sideways").toBeLessThanOrEqual(0);

  // Saved for a human (or Claude) to look at: test-results/screenshots/<project>.png
  await page.screenshot({ path: `test-results/screenshots/${testInfo.project.name}.png`, fullPage: true });

  expect(problems, "browser console errors or warnings").toEqual([]);
  expect(external, "requests that left this machine").toEqual([]);
});
