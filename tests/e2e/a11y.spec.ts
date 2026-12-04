import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { login, USERS } from "./helpers";

const ROLES = Object.keys(USERS) as (keyof typeof USERS)[];
const VIEWPORTS = [
  { name: "1440", width: 1440, height: 900 },
  { name: "390", width: 390, height: 844 },
];

test.describe("dashboard accessibility (axe)", () => {
  for (const role of ROLES) {
    for (const vp of VIEWPORTS) {
      test(`${role} @ ${vp.name}: no serious/critical axe violations`, async ({ page }) => {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await login(page, role);
        await page.goto("/dashboard");
        await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
        const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
        const bad = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
        expect(bad.map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
      });
    }
  }
});

test.describe("dashboard keyboard flows", () => {
  test("Ctrl+K opens the palette, arrows+Enter navigate, Esc closes and restores focus", async ({ page }) => {
    await login(page, "admin");
    await page.goto("/dashboard");
    const trigger = page.getByRole("button", { name: /command palette/ });
    await trigger.focus();
    await page.keyboard.press("Control+k");
    const dialog = page.getByRole("dialog", { name: "Command palette" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("combobox")).toBeFocused();
    await expect(dialog.getByRole("listbox")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();

    await page.keyboard.press("Control+k");
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Control+k");
    await expect(dialog).toBeHidden();

    await page.keyboard.press("Control+k");
    await dialog.getByRole("combobox").fill("Patients");
    await page.keyboard.press("ArrowDown");
    await expect(dialog.getByRole("option", { selected: true })).toHaveCount(1);
    await page.keyboard.press("Enter");
    await expect(dialog).toBeHidden();
    await page.waitForURL(/\/(patients|appointments|billing)/);
  });

  test("collapsed sections toggle with Enter and Space and expose expanded state", async ({ page }) => {
    await login(page, "admin");
    await page.goto("/dashboard");
    const fold = page.locator("main details").first();
    const summary = fold.locator("summary");
    await expect(fold).not.toHaveAttribute("open", /.*/);
    await summary.focus();
    await page.keyboard.press("Enter");
    await expect(fold).toHaveAttribute("open", "");
    await page.keyboard.press("Space");
    await expect(fold).not.toHaveAttribute("open", /.*/);
    await page.keyboard.press("Space");
    await expect(fold).toHaveAttribute("open", "");
  });

  test("sidebar More opens by keyboard and Tab never traps", async ({ page }) => {
    await login(page, "admin");
    await page.goto("/dashboard");
    const summary = page.locator('nav[aria-label="Main"] details summary');
    await summary.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator('nav[aria-label="Main"] details')).toHaveAttribute("open", "");
    const seen = new Set<string>();
    for (let i = 0; i < 80; i++) {
      await page.keyboard.press("Tab");
      seen.add(await page.evaluate(() => `${document.activeElement?.tagName}:${document.activeElement?.textContent?.trim().slice(0, 20)}:${(document.activeElement as HTMLAnchorElement)?.href ?? ""}`));
    }
    expect(seen.size).toBeGreaterThan(10);
  });

  test("focus is visible on tabbed controls", async ({ page }) => {
    await login(page, "admin");
    await page.goto("/dashboard");
    await page.keyboard.press("Tab");
    for (let i = 0; i < 8; i++) {
      const outline = await page.evaluate(() => {
        const cs = getComputedStyle(document.activeElement as Element);
        return `${cs.outlineStyle}|${cs.outlineWidth}`;
      });
      expect(outline).not.toMatch(/^none|\|0px/);
      await page.keyboard.press("Tab");
    }
  });

  test("mobile: closed off-canvas menu is not tabbable", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await login(page, "admin");
    await page.goto("/dashboard");
    await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Reception desk" })).toBeHidden();
    await page.getByRole("button", { name: "Open menu" }).click();
    await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Reception desk" })).toBeVisible();
  });

  test("prefers-reduced-motion disables transitions", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await login(page, "admin");
    await page.goto("/dashboard");
    const d = await page.evaluate(() => getComputedStyle(document.querySelector("main details summary svg")!).transitionDuration);
    expect(parseFloat(d)).toBeLessThan(0.01);
  });
});
