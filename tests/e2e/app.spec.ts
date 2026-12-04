import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const SHOTS = process.env.E2E_SHOTS ?? "test-results/shots";
const EMAIL = process.env.E2E_EMAIL ?? "founder@northwind.demo";
mkdirSync(SHOTS, { recursive: true });

async function axe(page: Page, label: string) {
  // Let entrance fades finish: mid-fade text is blended with the background and reads as low contrast.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => undefined))
    )
  );
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  const serious = result.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  for (const v of serious) console.log(`[axe] ${label}: ${v.id} (${v.impact}) ${v.nodes.length}× ${v.nodes[0]?.target.join(" ")}`);
  return serious;
}

async function shot(page: Page, name: string) {
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: true });
}

function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error" && !/Failed to load resource|EventSource|net::ERR/.test(m.text())) errors.push(`console: ${m.text()}`);
  });
  return errors;
}

async function signIn(page: Page): Promise<string> {
  await page.goto("/sign-in");
  await page.getByLabel("Your name").fill("Founder");
  await page.getByLabel("Email").fill(EMAIL);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.waitForURL(/\/c\/[^/]+$/);
  return page.url().match(/\/c\/([^/?]+)/)![1]!;
}

test("public pages render and pass axe", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Eight departments do the work");
  await shot(page, "landing-light");
  expect(await axe(page, "landing")).toEqual([]);
  await page.goto("/sign-in");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  expect(await axe(page, "sign-in")).toEqual([]);
  await page.goto("/c/nope");
  await expect(page).toHaveURL(/\/sign-in\?next=/);
  expect(errors).toEqual([]);
});

test("every workspace screen renders, in both themes, without errors or serious axe issues", async ({ page }) => {
  const errors = watchErrors(page);
  const companyId = await signIn(page);
  const screens: Array<[string, string, RegExp | string]> = [
    ["today", `/c/${companyId}`, /Northwind|Needs you/],
    ["inbox", `/c/${companyId}/inbox`, "Inbox"],
    ["work", `/c/${companyId}/work`, "Work"],
    ["plans", `/c/${companyId}/plans`, "Plans"],
    ["outputs", `/c/${companyId}/outputs?view=all`, "Outputs"],
    ["canvas", `/c/${companyId}/canvas`, "Canvas"],
    ["team", `/c/${companyId}/team`, "Team"],
    ["department", `/c/${companyId}/team/marketing`, "Marketing"],
    ["cofounder", `/c/${companyId}/cofounder`, "Cofounder"],
    ["settings", `/c/${companyId}/settings`, "Settings"],
    ["usage", `/c/${companyId}/settings/usage`, "Usage"]
  ];
  const violations: string[] = [];
  for (const theme of ["light", "dark"] as const) {
    await page.evaluate((t) => localStorage.setItem("steve-theme", t), theme);
    for (const [name, path, heading] of screens) {
      await page.goto(path);
      await expect(page.locator("h1").first()).toContainText(heading);
      await page.waitForLoadState("networkidle").catch(() => undefined);
      await shot(page, `${name}-${theme}`);
      for (const v of await axe(page, `${name}/${theme}`)) violations.push(`${name}/${theme}: ${v.id}`);
    }
  }
  // Open the first run and the first output, if the seed made any.
  await page.evaluate(() => localStorage.setItem("steve-theme", "light"));
  await page.goto(`/c/${companyId}/work`);
  const firstRun = page.locator("main ul li a").first();
  if (await firstRun.count()) {
    await firstRun.click();
    await page.waitForURL(/\/work\/[^/]+$/);
    await expect(page.getByRole("toolbar", { name: "Filter the trace" })).toBeVisible();
    await shot(page, "run-light");
    for (const v of await axe(page, "run")) violations.push(`run: ${v.id}`);
  }
  await page.goto(`/c/${companyId}/outputs?view=all`);
  const firstOutput = page.locator("main ul li a").first();
  if (await firstOutput.count()) {
    await firstOutput.click();
    await page.waitForURL(/\/outputs\/[^/]+$/);
    await shot(page, "output-light");
    for (const v of await axe(page, "output")) violations.push(`output: ${v.id}`);
  }
  expect(errors).toEqual([]);
  expect(violations).toEqual([]);
});

test("phone width: bottom bar, no horizontal scroll", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const companyId = await signIn(page);
  for (const path of ["", "/inbox", "/work", "/outputs", "/team", "/plans", "/settings"]) {
    await page.goto(`/c/${companyId}${path}`);
    await page.locator("h1").first().waitFor();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `horizontal overflow on ${path || "/"}`).toBeLessThanOrEqual(0);
    await shot(page, `mobile${path.replace(/\//g, "-") || "-today"}`);
  }
  await expect(page.getByRole("navigation", { name: "Main" }).last()).toBeVisible();
});

test("hand off work to a department and watch the trace", async ({ page }) => {
  const errors = watchErrors(page);
  const companyId = await signIn(page);
  await page.getByRole("radio", { name: "Marketing" }).click();
  await page.getByLabel("What should the team do?").fill("Write three taglines for the launch page");
  await page.getByRole("button", { name: "Hand off", exact: true }).click();
  await page.waitForURL(new RegExp(`/c/${companyId}/work/[^/]+$`));
  await expect(page.locator("h1")).toContainText("taglines", { ignoreCase: true });
  // The worker picks it up; the trace fills in live.
  await expect(page.locator("main ol li").first()).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(/^(Done|Needs approval|Failed|Waiting on teammates)$/).first()).toBeVisible({ timeout: 90_000 });
  await shot(page, "run-live");
  expect(errors).toEqual([]);
});

test("command palette opens with Ctrl+K and navigates", async ({ page }) => {
  const companyId = await signIn(page);
  await page.keyboard.press("Control+k");
  const box = page.getByRole("combobox", { name: "Command" });
  await expect(box).toBeVisible();
  await box.fill("outputs");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/c/${companyId}/outputs`));
  await page.keyboard.press("g");
  await page.keyboard.press("i");
  await expect(page).toHaveURL(new RegExp(`/c/${companyId}/inbox`));
});
