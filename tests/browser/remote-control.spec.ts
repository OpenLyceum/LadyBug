import { expect, test } from "@playwright/test";

test("keyboard control on the remote pad starts recording motion", async ({ page }) => {
  await page.goto("/?ea");
  await expect(page.getByRole("button", { name: "Play", exact: true })).toBeVisible();
  const pad = page.locator('div[tabindex="0"]').filter({ hasText: /^Remote Control$/ });
  await pad.focus();
  await expect(pad).toBeFocused();
  await pad.press("ArrowRight");
  await expect(page.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
});

test("holding an arrow key on the ladybug moves it steadily", async ({ page }) => {
  await page.goto("/?ea");
  await expect(page.getByRole("button", { name: "Play", exact: true })).toBeVisible();
  const ladybug = page.locator('div[tabindex="0"]').filter({ hasText: /^Ladybug$/ });
  await ladybug.focus();
  await page.keyboard.down("ArrowRight");
  const distance = async (): Promise<number> => {
    const details = await page.locator("p", { hasText: "right of" }).textContent();
    return Number(details?.match(/is ([\d.]+) centimeters right of/)?.[1]);
  };
  await expect.poll(distance, { timeout: 10_000 }).toBeGreaterThan(1);
  await page.keyboard.up("ArrowRight");
});

test("pressing the pad away from the knob sets the velocity", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/?ea");
  await expect(page.getByRole("button", { name: "Play", exact: true })).toBeVisible();
  await page.getByRole("radio", { name: "Velocity", exact: true }).focus();
  await page.keyboard.press("Space");
  // A point in the right half of the pad at this viewport; the PDOM element of the pad
  // is not laid out over the drawing, so it cannot supply the coordinates.
  await page.mouse.click(1160, 503);
  await expect(page.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  await expect(page.getByText(/moving at 0\.3 centimeters per second/)).toHaveCount(1);
});
