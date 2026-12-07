import { expect, test, type Page } from "@playwright/test";

/** The desktop sidebar floats: hidden until the pointer reaches the left edge (or keyboard focus enters it). */

async function signIn(page: Page) {
  await page.goto("/sign-in");
  await page.getByLabel("Your name").fill("Founder");
  await page.getByLabel("Email").fill("founder@northwind.demo");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.waitForURL(/\/c\/[^/]+$/);
  await page.locator("h1").first().waitFor();
}

test("floating sidebar: opens at the edge, stays while used, closes when left", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => (m.type() === "error" ? errors.push(m.text()) : undefined));
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page);
  const panel = page.locator('aside[aria-label="Sidebar"]');

  // Hidden by default; the page uses the full width.
  await page.mouse.move(640, 400);
  await expect(panel).toHaveAttribute("data-state", "closed");
  expect((await page.locator("main").boundingBox())?.x).toBe(0);

  // Flicking past the edge does not open it; resting there does.
  await page.mouse.move(2, 300);
  await page.mouse.move(300, 300);
  await page.waitForTimeout(300);
  await expect(panel).toHaveAttribute("data-state", "closed");
  await page.mouse.move(4, 400);
  await expect(panel).toHaveAttribute("data-state", "open");

  // Switching tabs keeps it open while the pointer is on it, and moves the current-page mark.
  await panel.getByRole("link", { name: "Work" }).click();
  await page.waitForURL(/\/work$/);
  await expect(panel.getByRole("link", { name: "Work" })).toHaveAttribute("aria-current", "page");
  await expect(panel).toHaveAttribute("data-state", "open");

  // A menu (rendered outside the panel) holds it open.
  await panel.getByRole("button", { name: /Founder/ }).click();
  await page.getByRole("menuitem", { name: "Usage" }).hover();
  await page.waitForTimeout(600);
  await expect(panel).toHaveAttribute("data-state", "open");
  await page.keyboard.press("Escape");

  // Leaving closes it after a short grace period.
  await page.mouse.move(800, 400);
  await page.waitForTimeout(120);
  await expect(panel).toHaveAttribute("data-state", "open");
  await expect(panel).toHaveAttribute("data-state", "closed");

  // Keyboard: tabbing in opens it, Escape closes it and returns focus to the page.
  await page.locator('a[href="#main"]').focus();
  await page.keyboard.press("Tab");
  await expect(panel).toHaveAttribute("data-state", "open");
  await page.keyboard.press("Escape");
  await expect(panel).toHaveAttribute("data-state", "closed");
  await expect(page.locator("main")).toBeFocused();

  expect(errors).toEqual([]);
});
