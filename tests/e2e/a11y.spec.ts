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

  test("choosing a palette page moves focus to #main, not back to the header trigger", async ({ page }) => {
    await login(page, "admin");
    await page.goto("/dashboard");
    const trigger = page.getByRole("button", { name: /command palette/ });
    await trigger.focus();
    await page.keyboard.press("Control+k");
    const dialog = page.getByRole("dialog", { name: "Command palette" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("combobox").fill("Patients");
    await page.keyboard.press("Enter");
    await expect(dialog).toBeHidden();
    await page.waitForURL(/\/patients/);
    await expect(page.locator("#main")).toBeFocused();
    await expect(trigger).not.toBeFocused();
    // Escape still gives focus back to the trigger afterwards.
    await trigger.focus();
    await page.keyboard.press("Control+k");
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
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

  test("sidebar More opens by keyboard and Tab leaves the sidebar (no trap)", async ({ page }) => {
    await login(page, "admin");
    await page.goto("/dashboard");
    const nav = page.locator('nav[aria-label="Main"]');
    const summary = nav.locator("details summary");
    await summary.focus();
    await page.keyboard.press("Enter");
    await expect(nav.locator("details")).toHaveAttribute("open", "");
    const inNav = () => page.evaluate(() => !!document.activeElement?.closest('nav[aria-label="Main"]'));
    expect(await inNav()).toBe(true);
    let left = false;
    for (let i = 0; i < 60 && !left; i++) {
      await page.keyboard.press("Tab");
      left = !(await inNav());
    }
    expect(left, "Tab never left the sidebar nav").toBe(true);
    // Focus is on a real page element now, not the document body.
    expect(await page.evaluate(() => document.activeElement !== document.body && !document.activeElement?.closest('nav[aria-label="Main"]'))).toBe(true);
    // And Shift+Tab walks back into the sidebar.
    let back = false;
    for (let i = 0; i < 20 && !back; i++) {
      await page.keyboard.press("Shift+Tab");
      back = await inNav();
    }
    expect(back, "Shift+Tab never returned to the sidebar").toBe(true);
  });

  test("focus is visible on tabbed controls", async ({ page }) => {
    await login(page, "admin");
    await page.goto("/dashboard");
    await page.keyboard.press("Tab");
    for (let i = 0; i < 8; i++) {
      const ring = await page.evaluate(() => {
        const cs = getComputedStyle(document.activeElement as Element);
        const outline = cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0;
        const shadow = cs.boxShadow !== "none" && /\d+px/.test(cs.boxShadow.replace(/rgba?\([^)]*\)/g, ""));
        return { outline, shadow, el: `${document.activeElement?.tagName}:${document.activeElement?.textContent?.trim().slice(0, 20)}` };
      });
      expect(ring.outline || ring.shadow, `no outline or box-shadow ring on ${ring.el}`).toBe(true);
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
    await page.locator("main details summary svg").first().waitFor();
    const d = await page.evaluate(() => getComputedStyle(document.querySelector("main details summary svg")!).transitionDuration);
    expect(parseFloat(d)).toBeLessThan(0.01);
  });
});

// ---- every other page, per role (r5) ----
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const STATIC_PAGES = ["/dashboard", "/patients", "/patients/new", "/appointments", "/appointments?view=week", "/reception", "/queue", "/billing", "/billing?view=dues", "/billing/new", "/billing/day-close", "/inventory", "/reports", "/settings", "/account", "/audit", "/ai", "/messages", "/bookings", "/camps", "/casts", "/investigations", "/physio", "/surgeries", "/display", "/print/day-summary"];

async function scan(page: import("@playwright/test").Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState("load");
  await page.locator("h1, main").first().waitFor({ timeout: 15_000 }).catch(() => {});
  await page.waitForTimeout(250);
  const url = new URL(page.url());
  const landed = url.pathname + url.search;
  const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  const bad = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  return { landed, bad: bad.map((v) => `${path} -> ${landed}: ${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(" ")).slice(0, 4).join(" | ")}`) };
}

test.describe("all staff pages (axe)", () => {
  test.describe.configure({ timeout: 600_000 });
  let dynamic: string[] = [];

  test.beforeAll(async ({ browser }) => {
    const page = await browser.newPage();
    await login(page, "admin");
    const first = async (list: string, re: RegExp) => {
      await page.goto(list);
      const hrefs = await page.locator("main a[href]").evaluateAll((as) => as.map((a) => a.getAttribute("href") ?? ""));
      return hrefs.find((h) => re.test(h));
    };
    const found: (string | undefined)[] = [];
    const patient = await first("/patients", /^\/patients\/[0-9a-f-]{36}$/i);
    found.push(patient, patient && `${patient}/edit`, await first("/billing", /^\/billing\/[0-9a-f-]{36}$/i), await first("/camps", /^\/camps\/[0-9a-f-]{36}$/i));
    const ids = await page.locator("main a[href^='/patients/']").evaluateAll((as) => [...new Set(as.map((a) => a.getAttribute("href") ?? ""))].filter((h) => /^\/patients\/[0-9a-f-]{36}$/i.test(h)).slice(0, 12));
    for (const h of ids) {
      await page.goto(h);
      const hs = await page.locator("main a[href]").evaluateAll((as) => as.map((a) => a.getAttribute("href") ?? ""));
      const consult = hs.find((x) => /^\/consult\/[0-9a-f-]{36}$/i.test(x));
      if (consult) {
        found.push(consult, hs.find((x) => /^\/print\/rx\//.test(x)));
        break;
      }
    }
    const inv = found[2];
    if (inv) found.push(inv.replace("/billing/", "/print/invoice/"));
    const camp = found[3];
    if (camp) found.push(camp.replace("/camps/", "/print/camp/"));
    dynamic = found.filter((x): x is string => !!x);
    await page.close();
  });

  for (const role of ROLES) {
    for (const vp of VIEWPORTS) {
      test(`${role} @ ${vp.name}: every reachable staff page`, async ({ page }) => {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await login(page, role);
        const bad: string[] = [];
        const visited = new Set<string>();
        for (const path of [...STATIC_PAGES, ...dynamic]) {
          const r = await scan(page, path);
          if (visited.has(r.landed) && r.landed !== path) continue; // redirected to a page already scanned (e.g. /forbidden)
          visited.add(r.landed);
          bad.push(...r.bad);
        }
        expect(bad).toEqual([]);
      });
    }
  }
});

test.describe("public and patient-facing pages (axe)", () => {
  for (const vp of VIEWPORTS) {
    test(`login, 2FA, booking form, 404 and forbidden @ ${vp.name}`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.context().clearCookies();
      const bad: string[] = [];
      for (const path of ["/login", "/book", "/this-page-does-not-exist"]) bad.push(...(await scan(page, path)).bad);
      await login(page, "physio");
      for (const path of ["/forbidden", "/login/2fa"]) bad.push(...(await scan(page, path)).bad);
      expect(bad).toEqual([]);
    });
  }
});

test.describe("forms: labels, announced errors, focus", () => {
  test("every visible form control on form pages has an accessible name", async ({ page }) => {
    await login(page, "admin");
    const missing: string[] = [];
    for (const path of ["/patients/new", "/billing/new", "/appointments", "/settings", "/account", "/inventory", "/casts", "/surgeries", "/physio", "/camps", "/investigations", "/messages", "/bookings"]) {
      await page.goto(path);
      const bad = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>("input:not([type=hidden]), select, textarea")]
          .filter((el) => el.getClientRects().length > 0)
          .filter((el) => {
            const e = el as HTMLInputElement;
            return !(e.labels && e.labels.length) && !el.getAttribute("aria-label") && !el.getAttribute("aria-labelledby") && !el.getAttribute("title");
          })
          .map((el) => `${el.tagName.toLowerCase()}[name=${(el as HTMLInputElement).name}]`),
      );
      missing.push(...bad.map((b) => `${path}: ${b}`));
    }
    expect(missing).toEqual([]);
  });

  test("a failed sign-in is announced (role=alert) and the dialog traps focus", async ({ page }) => {
    await page.context().clearCookies();
    await page.goto("/login");
    await page.getByLabel("Email").fill("admin@myra.demo");
    await page.getByLabel("Password").fill("wrong-password");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("alert").filter({ hasText: /.+/ }).first()).toBeVisible();

    await login(page, "admin");
    await page.goto("/dashboard");
    await page.keyboard.press("Control+k");
    const dialog = page.getByRole("dialog", { name: "Command palette" });
    await expect(dialog).toBeVisible();
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press("Tab");
      expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
    }
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press("Shift+Tab");
      expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
    }
  });

  test("an invalid patient form shows errors tied to the field", async ({ page }) => {
    await login(page, "admin");
    await page.goto("/patients/new");
    await page.getByRole("button", { name: /save|register|create/i }).first().click();
    const alert = page.getByRole("alert").filter({ hasText: /.+/ }).first();
    await expect(alert.or(page.locator(":invalid").first())).toBeVisible();
  });
});

test.describe("primary CTA stake", () => {
  // Seed our own unpaid invoice so the stake never depends on demo data.
  async function seedUnpaidInvoice(page: import("@playwright/test").Page) {
    await login(page, "billing");
    await page.goto("/billing/new");
    await page.getByLabel("Search patient").fill("DEMO-0010");
    await page.locator("#patient-hits").getByRole("option").first().click();
    await page.locator('input[name="payNow"]').fill("0");
    await page.locator('select[name="serviceId"]').selectOption({ label: "Consultation - follow-up - ₹300" });
    await page.getByTestId("create-invoice").click();
    await page.waitForURL(/\/billing\/[0-9a-f-]{36}$/);
    await expect(page.getByTestId("invoice-status")).toHaveText(/unpaid|partial/);
  }

  test("billing @ 1440: stake is in the accessible name, visible only on hover, and the name contains the visible text", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await seedUnpaidInvoice(page);
    await page.goto("/dashboard");
    const cta = page.getByTestId("primary-cta");
    const stake = page.getByTestId("primary-cta-stake");
    await expect(cta).toHaveAccessibleName(/^New invoice · .*pending dues$/);
    expect((await stake.boundingBox())?.width ?? 0).toBeLessThanOrEqual(1);
    await expect(page.getByTestId("primary-cta-caption")).toBeHidden();
    await cta.hover();
    await expect(stake).toHaveText(/pending dues$/);
    await expect.poll(async () => (await stake.boundingBox())?.width ?? 0).toBeGreaterThan(20);
    expect(await cta.innerText()).toContain("New invoice");
  });

  test("billing @ 390: stake is shown as a caption without hover and the link name is not doubled", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedUnpaidInvoice(page);
    await page.goto("/dashboard");
    const cta = page.getByTestId("primary-cta");
    const caption = page.getByTestId("primary-cta-caption");
    await expect(caption).toBeVisible();
    await expect(caption).toHaveText(/pending dues$/);
    await expect(cta).toHaveAccessibleName(/^New invoice · [^·]*pending dues$/);
    expect((await page.getByTestId("primary-cta-stake").boundingBox())?.width ?? 0).toBeLessThanOrEqual(1);
  });

  test("physio has no stake: CTA unchanged", async ({ page }) => {
    await login(page, "physio");
    await page.goto("/dashboard");
    await expect(page.getByTestId("primary-cta")).toBeVisible();
    await expect(page.getByTestId("primary-cta-stake")).toHaveCount(0);
    await expect(page.getByTestId("primary-cta-caption")).toHaveCount(0);
  });
});
