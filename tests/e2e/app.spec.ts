import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

/**
 * The new UI against a running app: `pnpm db:migrate && pnpm db:seed && pnpm demo`, then `DEMO_MODEL=scripted pnpm dev`
 * and `E2E_BASE_URL=http://localhost:3000 pnpm test:e2e`. Screenshots go to E2E_SHOTS (default test-results/shots).
 */
const SHOTS = process.env.E2E_SHOTS ?? "test-results/shots";
const EMAIL = process.env.E2E_EMAIL ?? "founder@northwind.demo";
mkdirSync(SHOTS, { recursive: true });

async function settle(page: Page) {
  // Let entrance fades finish: mid-fade text is blended with the background and reads as low contrast.
  // In development the first visit to a page can reload it once after compiling; then wait again.
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await page.waitForLoadState("load");
      await page.evaluate(() =>
        Promise.all(
          document
            .getAnimations()
            .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
            .map((a) => a.finished.catch(() => undefined))
        )
      );
      return;
    } catch (error) {
      if (!String(error).includes("Execution context was destroyed")) throw error;
    }
  }
}

async function axe(page: Page, label: string) {
  await settle(page);
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  const serious = result.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  for (const v of serious) console.log(`[axe] ${label}: ${v.id} (${v.impact}) ${v.nodes.length}× ${v.nodes[0]?.target.join(" ")}`);
  return serious;
}

async function shot(page: Page, name: string) {
  await settle(page);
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

/** Wait until no loading placeholder is left on the page (skeletons, busy regions). */
async function waitForData(page: Page) {
  await expect(page.locator("main .skeleton")).toHaveCount(0, { timeout: 20_000 });
}

/** Press and hold for longer than the hold time, as a person would. */
async function hold(page: Page, name: RegExp) {
  const button = page.getByRole("button", { name });
  await button.scrollIntoViewIfNeeded();
  await button.hover();
  await page.mouse.down();
  await page.waitForTimeout(1000);
  await page.mouse.up();
}

test("public pages render and pass axe", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Eight departments do the work");
  await shot(page, "landing-light");
  expect(await axe(page, "landing")).toEqual([]);
  await page.goto("/sign-in");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await shot(page, "sign-in-light");
  expect(await axe(page, "sign-in")).toEqual([]);
  await page.goto("/sign-in?error=github_not_configured");
  await expect(page.getByText("GitHub sign-in is not set up on this server.")).toBeVisible();
  await page.goto("/c/nope");
  await expect(page).toHaveURL(/\/sign-in\?next=/);
  expect(errors).toEqual([]);
});

const SCREENS = (id: string): Array<[string, string, RegExp | string]> => [
  ["home", `/c/${id}`, /Northwind|Needs you/],
  ["inbox", `/c/${id}/inbox`, "Inbox"],
  ["work", `/c/${id}/work`, "Work"],
  ["outputs", `/c/${id}/work?tab=outputs&view=all`, "Work"],
  ["team", `/c/${id}/team`, "Team"],
  ["department", `/c/${id}/team/marketing`, "Marketing"],
  ["settings", `/c/${id}/settings`, "Settings"],
  ["integrations", `/c/${id}/settings/integrations`, "Integrations"],
  ["memory", `/c/${id}/settings/memory`, "Memory"],
  ["usage", `/c/${id}/settings/usage`, "Usage"],
  // Last: the panel stays open (remembered) once opened.
  ["cofounder", `/c/${id}?chat=1`, /Northwind|Needs you/]
];

for (const theme of ["light", "dark"] as const) {
  test(`every workspace screen renders in ${theme} without errors or serious axe issues`, async ({ page }) => {
    test.setTimeout(240_000);
    const errors = watchErrors(page);
    const companyId = await signIn(page);
    await page.evaluate((t) => localStorage.setItem("steve-theme", t), theme);
    const violations: string[] = [];
    for (const [name, path, heading] of SCREENS(companyId)) {
      await page.goto(path);
      await expect(page.locator("h1").first()).toContainText(heading);
      await waitForData(page);
      await shot(page, `${name}-${theme}`);
      for (const v of await axe(page, `${name}/${theme}`)) violations.push(`${name}/${theme}: ${v.id}`);
    }
    if (theme === "light") {
      // The first run and the first output, opened from their lists.
      await page.goto(`/c/${companyId}/work`);
      await page.locator("main ul li a").first().click();
      await page.waitForURL(/\/work\/[^/]+$/);
      await expect(page.getByRole("toolbar", { name: "Filter the trace" })).toBeVisible();
      await shot(page, "run-light");
      for (const v of await axe(page, "run")) violations.push(`run: ${v.id}`);
      await page.goto(`/c/${companyId}/work?tab=outputs&view=all`);
      await page.locator("main ul li a").first().click();
      await page.waitForURL(/\/outputs\/[^/]+$/);
      await shot(page, "output-light");
      for (const v of await axe(page, "output")) violations.push(`output: ${v.id}`);
      await page.goto(`/c/${companyId}`);
      await page.locator("#plans ul li a").first().click();
      await page.waitForURL(/\/plans\/[^/]+$/);
      await shot(page, "plan-light");
      for (const v of await axe(page, "plan")) violations.push(`plan: ${v.id}`);
    }
    expect(errors).toEqual([]);
    expect(violations).toEqual([]);
  });
}

for (const width of [360, 375]) {
  test(`phone width ${width}px: bottom bar, no horizontal scroll`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    const companyId = await signIn(page);
    for (const path of ["", "/inbox", "/work", "/work?tab=outputs", "/team", "/settings", "/settings/integrations", "/settings/memory", "?chat=1"]) {
      await page.goto(`/c/${companyId}${path}`);
      await page.locator("h1").first().waitFor();
      await waitForData(page);
      await settle(page);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `horizontal overflow on ${path || "/"}`).toBeLessThanOrEqual(0);
      if (width === 360) await shot(page, `mobile${path.replace(/[^\w-]/g, "-") || "-home"}`);
    }
    await expect(page.getByRole("navigation", { name: "Main" }).last()).toBeVisible();
  });
}

test("hand off work to a department and watch the trace", async ({ page }) => {
  const errors = watchErrors(page);
  const companyId = await signIn(page);
  await page.getByRole("radio", { name: "Marketing" }).click();
  await page.getByLabel("What should the team do?").fill("Write three taglines for the launch page");
  await page.getByRole("button", { name: "Hand off", exact: true }).click();
  await page.waitForURL(new RegExp(`/c/${companyId}/work/[^/]+$`));
  await expect(page.locator("h1")).toContainText("taglines", { ignoreCase: true });
  await expect(page.locator("main ol li").first()).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(/^(Done|Needs approval|Failed|Waiting on teammates)$/).first()).toBeVisible({ timeout: 90_000 });
  await shot(page, "run-live");
  expect(errors).toEqual([]);
});

test("an outside action waits for the founder, who approves it in the Inbox, and it is recorded in sandbox", async ({ page }) => {
  test.setTimeout(180_000);
  const errors = watchErrors(page);
  const companyId = await signIn(page);
  // 1. Ask Sales to email a prospect: the run parks itself on an approval.
  await page.getByRole("radio", { name: "Sales" }).click();
  await page.getByLabel("What should the team do?").fill("Email our first prospect a short intro");
  await page.getByRole("button", { name: "Hand off", exact: true }).click();
  await page.waitForURL(new RegExp(`/c/${companyId}/work/[^/]+$`));
  const runUrl = page.url();
  await expect(page.getByText("Needs approval").first()).toBeVisible({ timeout: 90_000 });
  await shot(page, "approval-waiting-run");

  // 2. The Inbox shows it; a single click never sends: it needs a deliberate hold.
  await page.goto(`/c/${companyId}/inbox`);
  await expect(page.getByText(/Send an email to ops-lead@prospect\.example/).first()).toBeVisible();
  await page.getByText(/Send an email to ops-lead@prospect\.example/).first().click();
  await shot(page, "approval-inbox");
  expect(await axe(page, "inbox-with-approval")).toEqual([]);
  await page.getByRole("button", { name: /Hold to approve/ }).click();
  await page.waitForTimeout(500);
  await expect(page.getByRole("button", { name: /Hold to approve/ })).toBeVisible(); // still waiting
  await hold(page, /Hold to approve/);
  await expect(page.getByText(/^Approved: Send an email/).first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Nothing needs you.")).toBeVisible();

  // 3. The run carries on and finishes; the send is a labelled sandbox record, not a real email.
  await page.goto(runUrl);
  await expect(page.getByText(/^Done$/).first()).toBeVisible({ timeout: 90_000 });
  await expect(page.getByText("Sandbox · not sent").first()).toBeVisible();
  await shot(page, "approval-run-done");
  await page.goto(`/c/${companyId}/settings/integrations`);
  await page.getByRole("button", { name: /Email \(Resend\)/ }).click();
  await expect(page.getByText("Sandbox: not sent").first()).toBeVisible();
  await shot(page, "integrations-email-open");
  expect(errors).toEqual([]);
});

test("the founder accepts a fact an agent learned, and teaches one", async ({ page }) => {
  const errors = watchErrors(page);
  const companyId = await signIn(page);
  await page.goto(`/c/${companyId}/settings/memory`);
  await expect(page.locator("h1")).toContainText("Memory");
  const toCheck = page.getByRole("radio", { name: /To check/ });
  await toCheck.click();
  const accept = page.getByRole("button", { name: "Accept" }).first();
  if (await accept.count()) {
    await accept.click();
    await expect(page.getByText(/Accepted\. Agents use it/)).toBeVisible();
  }
  const key = `e2e-fact-${Date.now()}`;
  await page.getByLabel("Name").fill(key);
  await page.getByLabel("Fact").fill("Our launch date is the first Tuesday of next month.");
  await page.getByRole("button", { name: "Save fact" }).click();
  await expect(page.getByText(/Saved\. Agents use it/)).toBeVisible();
  await page.getByRole("radio", { name: /In use/ }).click();
  await expect(page.getByText(key)).toBeVisible();
  await shot(page, "memory-in-use");
  expect(errors).toEqual([]);
});

test("a goal becomes a plan the founder approves; the departments carry it out", async ({ page }) => {
  test.setTimeout(240_000);
  const errors = watchErrors(page);
  const companyId = await signIn(page);
  await page.getByRole("radio", { name: "Plan a goal" }).click();
  await page.getByLabel("What should the team do?").fill("Get ready for a small private beta");
  await page.getByRole("button", { name: "Plan this goal" }).click();
  await page.waitForURL(new RegExp(`/c/${companyId}/plans/[^/]+$`));
  const planUrl = page.url();
  const approve = page.getByRole("button", { name: /Approve and start/ });
  await expect(approve).toBeVisible({ timeout: 90_000 });
  await shot(page, "plan-proposed");
  expect(await axe(page, "plan-proposed")).toEqual([]);
  await approve.click();
  await expect(page.getByText(/Approved\. The first steps are starting/)).toBeVisible();
  // Sales' step asks to email a prospect: approve it from the Inbox so the plan can finish.
  await page.goto(`/c/${companyId}/inbox`);
  await expect(page.getByText(/Send an email to ops-lead@prospect\.example/).first()).toBeVisible({ timeout: 120_000 });
  await page.getByText(/Send an email to ops-lead@prospect\.example/).first().click();
  await hold(page, /Hold to approve/);
  await expect(page.getByText(/^Approved: Send an email/).first()).toBeVisible({ timeout: 20_000 });
  // This plan (not an older one) finishes: every step done and the report written.
  await page.goto(planUrl);
  await expect(page.locator("header").getByText(/^Done$/)).toBeVisible({ timeout: 150_000 });
  await expect(page.getByText(/^Done$/)).toHaveCount(9, { timeout: 30_000 }); // the plan + its eight steps
  await shot(page, "plan-done");
  expect(errors).toEqual([]);
});

test("the cofounder panel sees the page, keeps the conversation across pages, and offers commands", async ({ page }) => {
  const errors = watchErrors(page);
  const companyId = await signIn(page);
  // On a run's trace, open the panel: it says what it is looking at.
  await page.goto(`/c/${companyId}/work`);
  await page.locator("main ul li a").first().click();
  await page.waitForURL(/\/work\/[^/]+$/);
  await page.getByRole("button", { name: "Open Cofounder" }).click();
  const panel = page.getByRole("complementary", { name: "Cofounder" });
  await expect(panel).toHaveAttribute("data-state", "open");
  await expect(panel.getByRole("button", { name: /^Run · / })).toBeVisible();
  // A starter fits the page; the reply (scripted model) shows the page reached the server.
  await panel.getByRole("button", { name: "What did this run do, in plain words?" }).click();
  await expect(panel.getByText(/I can see you are on a run.s trace/)).toBeVisible({ timeout: 60_000 });
  await expect(panel.getByRole("button", { name: /\/goal .*Plan it/ })).toBeVisible();
  await shot(page, "cofounder-run");

  // Moving to Home keeps the panel and the conversation; the next message carries the new page.
  await page.mouse.move(4, 400); // the floating sidebar opens at the left edge
  await page.getByRole("complementary", { name: "Sidebar" }).getByRole("link", { name: "Home" }).click();
  await page.waitForURL(new RegExp(`/c/${companyId}$`));
  await expect(panel).toHaveAttribute("data-state", "open");
  await expect(panel.locator("p", { hasText: "What did this run do, in plain words?" })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Home" })).toBeVisible();
  await panel.getByPlaceholder(/Ask about this page/).fill("And here?");
  await panel.getByRole("button", { name: "Send" }).click();
  await expect(panel.getByText(/I can see you are on Home/)).toBeVisible({ timeout: 60_000 });
  await shot(page, "cofounder-home");

  // Escape closes it; the button brings it back with the same conversation.
  await page.keyboard.press("Escape");
  await expect(panel).toHaveAttribute("data-state", "closed");
  await page.getByRole("button", { name: "Open Cofounder" }).click();
  await expect(panel.locator("p", { hasText: "And here?" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("command palette opens with Ctrl+K and navigates", async ({ page }) => {
  const companyId = await signIn(page);
  await page.keyboard.press("Control+k");
  const box = page.getByRole("combobox", { name: "Command" });
  await expect(box).toBeVisible();
  await box.fill("team");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/c/${companyId}/team`));
  await page.keyboard.press("g");
  await page.keyboard.press("i");
  await expect(page).toHaveURL(new RegExp(`/c/${companyId}/inbox`));
});

test("reduced motion: nothing animates longer than a blink", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const companyId = await signIn(page);
  for (const path of ["", "/work?tab=outputs", "/work", "?chat=1"]) {
    await page.goto(`/c/${companyId}${path}`);
    await page.locator("h1").first().waitFor();
    const long = await page.evaluate(() =>
      document
        .getAnimations()
        .map((a) => a.effect?.getComputedTiming())
        .filter((t) => t && (t.iterations === Infinity || Number(t.duration) > 50)).length
    );
    expect(long, `animations under reduced motion on ${path || "/"}`).toBe(0);
  }
});
