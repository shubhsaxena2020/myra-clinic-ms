import { test, expect, type Page } from "@playwright/test";
import { login, uniq } from "./helpers";

test.describe.configure({ mode: "serial" });
const id = uniq();

/** Busy day of the DEMO perf fixture: today (IST) + 21 days, skipping Sunday. */
function perfBusyDay() {
  const ist = new Date(Date.now() + 5.5 * 3600_000);
  ist.setUTCDate(ist.getUTCDate() + 21);
  if (ist.getUTCDay() === 0) ist.setUTCDate(ist.getUTCDate() + 1);
  return ist.toISOString().slice(0, 10);
}

async function pickPatient(page: Page, scope: ReturnType<Page["locator"]> | Page, query: string) {
  await scope.getByLabel("Search patient").fill(query);
  await page.locator("#patient-hits").getByRole("option").first().click();
}

test("branding: clinic logo on sign-in, sidebar and favicon", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("img", { name: "Myra Bone Joint and Spine Clinic" })).toBeVisible();
  expect(await page.locator('link[rel="icon"]').count()).toBeGreaterThan(0);
  await login(page, "receptionist");
  await expect(page.locator("aside img").first()).toBeVisible();
});

test("appointments: busy day is virtualised, switches dates without layout shift, week view aggregates", async ({ page }) => {
  await login(page, "receptionist");
  const busy = perfBusyDay();
  const t = Date.now();
  await page.goto(`/appointments?view=day&date=${busy}`);
  await expect(page.getByTestId("appt-list")).toBeVisible();
  const loadMs = Date.now() - t;
  const allChip = await page.getByRole("button", { name: /^All \d+$/ }).textContent();
  const total = Number(allChip!.replace(/\D/g, ""));
  test.skip(total < 200, "perf fixture not seeded in this environment");
  const rendered = await page.getByTestId("appt-row").count();
  expect(rendered).toBeLessThan(60);
  expect(loadMs).toBeLessThan(8000);
  await page.getByTestId("appt-list").evaluate((el) => el.scrollTo({ top: el.scrollHeight }));
  await expect(page.getByTestId("appt-row").last()).toBeVisible();
  // Measure layout shift while switching to the next day.
  await page.evaluate(() => {
    (window as unknown as { __cls: number }).__cls = 0;
    new PerformanceObserver((l) => {
      for (const e of l.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) if (!e.hadRecentInput) (window as unknown as { __cls: number }).__cls += e.value;
    }).observe({ type: "layout-shift", buffered: false });
  });
  const before = await page.getByTestId("appt-date-label").textContent();
  const sw = Date.now();
  await page.getByRole("button", { name: "Next day" }).click();
  await expect(page.getByTestId("appt-date-label")).not.toHaveText(before!);
  await expect(page.getByTestId("appt-list")).toBeVisible();
  const switchMs = Date.now() - sw;
  const cls = await page.evaluate(() => (window as unknown as { __cls: number }).__cls);
  expect(cls).toBeLessThan(0.1);
  expect(switchMs).toBeLessThan(5000);
  await page.getByRole("button", { name: "week", exact: true }).click();
  await expect(page.getByTestId("week-grid").locator("a")).toHaveCount(7);
  console.log(`appointments: ${total} on busy day, ${rendered} rows in DOM, load ${loadMs} ms, switch ${switchMs} ms, CLS ${cls.toFixed(3)}`);
});

test("AI assistant gives an answer or a clear reason (never a dead button)", async ({ page }) => {
  await login(page, "admin");
  await page.goto("/ai");
  const unavailable = page.getByTestId("ai-unavailable");
  if (await unavailable.isVisible()) {
    await expect(unavailable).toContainText(/AI/);
    await expect(page.getByTestId("ai-ask")).toBeDisabled();
  } else {
    await page.getByRole("button", { name: "What is our no-show rate?" }).click();
    await page.getByTestId("ai-ask").click();
    await expect(page.getByText(/AI answer from aggregated statistics|AI is|unavailable/)).toBeVisible({ timeout: 60_000 });
  }
});

test("doctor: plaster tracker, OT scheduling with protocol, investigations", async ({ page }) => {
  await login(page, "doctor");
  await page.goto("/casts");
  await pickPatient(page, page, "DEMO-0005");
  await page.getByLabel("Site").fill(`Left wrist ${id}`);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(/Cast recorded\. Removal due/)).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await page.locator("tr", { hasText: `Left wrist ${id}` }).getByRole("button", { name: "Mark removed" }).click();
  await expect(page.locator("tr", { hasText: `Left wrist ${id}` }).getByText(/Removed/)).toBeVisible();

  await page.goto("/surgeries");
  await pickPatient(page, page, "DEMO-0006");
  await page.getByLabel("Procedure").fill(`ORIF test ${id}`);
  await page.getByLabel("Post-op protocol").selectOption("ORIF / internal fixation");
  await page.getByRole("button", { name: "Schedule" }).click();
  await expect(page.getByText("Surgery scheduled.")).toBeVisible();
  const card = page.locator("div.rounded-lg", { has: page.getByRole("heading", { name: new RegExp(`ORIF test ${id}`) }) }).first();
  await card.getByRole("button", { name: "Mark done" }).click();
  await expect(card.getByText("done", { exact: true })).toBeVisible();
  await card.getByRole("button", { name: "Done" }).first().click();
  await expect(card.locator(".line-through").first()).toBeVisible();

  await page.goto("/investigations");
  await pickPatient(page, page, "DEMO-0007");
  await page.getByLabel("Test").fill(`Serum uric acid ${id}`);
  await page.getByLabel("Type").selectOption("lab");
  await page.getByRole("button", { name: "Order" }).click();
  await expect(page.getByText(`Ordered: Serum uric acid ${id}`)).toBeVisible();
  const row = page.locator("li", { hasText: `Serum uric acid ${id}` });
  await row.getByLabel("Result").fill("7.9 mg/dL (high)");
  await row.getByRole("button", { name: "Save" }).click();
  await expect(page.locator("li", { hasText: `Serum uric acid ${id}` }).getByText("reviewed")).toBeVisible();
});

test("physio: package and session log", async ({ page }) => {
  await login(page, "physio");
  await page.goto("/physio");
  await pickPatient(page, page, "DEMO-0009");
  await page.getByLabel("Package").fill(`Knee rehab ${id}`);
  await page.getByLabel("Sessions").fill("3");
  await page.getByRole("button", { name: "Create" }).click();
  await expect(page.getByText("Package created.")).toBeVisible();
  const card = page.locator("div.rounded-lg", { has: page.getByRole("heading", { name: `Knee rehab ${id}` }) }).first();
  await card.getByText("Log today's session").click();
  await card.getByLabel("Modalities").fill("IFT");
  await card.getByLabel("Pain before").fill("6");
  await card.getByLabel("Pain after").fill("4");
  await card.getByRole("button", { name: "Save session" }).click();
  await expect(page.getByText("Session 1/3 recorded.")).toBeVisible();
});

test("nurse: inventory receive and FEFO dispense", async ({ page }) => {
  await login(page, "nurse");
  await page.goto("/inventory");
  await page.getByLabel("Item").selectOption({ label: "Crepe bandage 10 cm" });
  await page.getByLabel("Batch / lot").fill(`B${id}`);
  await page.getByLabel("Quantity", { exact: true }).fill("5");
  await page.getByRole("button", { name: "Receive" }).click();
  await expect(page.getByText("Stock received.")).toBeVisible();
  const row = page.locator("tr", { hasText: "Crepe bandage 10 cm" });
  await row.getByRole("spinbutton").fill("1");
  await row.getByRole("button", { name: "Use" }).click();
  await expect(page.getByText("Dispensed 1.")).toBeVisible();
});

test("billing: refund to fully refunded, day-close validation, reports and exports", async ({ page }) => {
  await login(page, "billing");
  await page.goto("/billing/new");
  await pickPatient(page, page, "DEMO-0010");
  await page.locator('input[name="payNow"]').fill("300");
  await page.locator('select[name="serviceId"]').selectOption({ label: "Consultation - follow-up - ₹300" });
  await page.getByTestId("create-invoice").click();
  await page.waitForURL(/\/billing\/[0-9a-f-]{36}$/);
  await expect(page.getByTestId("invoice-status")).toHaveText("paid");
  await page.getByLabel("Amount (₹)").last().fill("300");
  await page.getByLabel("Reason").fill("Duplicate bill (test)");
  await page.getByRole("button", { name: "Record refund" }).click();
  await expect(page.getByTestId("invoice-status")).toHaveText("refunded");
  await page.goto("/billing/day-close");
  await expect(page.getByRole("heading", { name: "Daily cash close" })).toBeVisible();
  if (await page.getByRole("button", { name: "Close day" }).isVisible()) {
    await page.getByLabel("Counted cash (₹)").fill("1");
    await page.getByRole("button", { name: "Close day" }).click();
    await expect(page.getByText(/Add a note explaining the difference/)).toBeVisible();
  }
  await page.goto("/reports");
  await expect(page.getByRole("img", { name: "Daily footfall chart" })).toBeVisible();
  expect((await page.request.get("/api/reports/csv?days=30")).status()).toBe(200);
});

test("receptionist: WhatsApp reminders and admin audit log", async ({ page }) => {
  await login(page, "receptionist");
  await page.goto("/messages");
  await expect(page.getByRole("heading", { name: "WhatsApp reminders" })).toBeVisible();
  await login(page, "admin");
  await page.goto("/audit");
  await expect(page.getByRole("cell", { name: /auth\.login/ }).first()).toBeVisible();
});
