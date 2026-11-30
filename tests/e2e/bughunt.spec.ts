import { test, expect } from "@playwright/test";
import { login } from "./helpers";

test("server-side authorisation: restricted pages for each role", async ({ page }) => {
  const cases: [Parameters<typeof login>[1], string][] = [
    ["receptionist", "/audit"],
    ["receptionist", "/reports"],
    ["receptionist", "/casts"],
    ["billing", "/settings"],
    ["billing", "/investigations"],
    ["nurse", "/billing"],
    ["physio", "/billing/day-close"],
    ["doctor", "/settings"],
  ];
  let current = "";
  for (const [role, path] of cases) {
    if (role !== current) {
      await login(page, role);
      current = role;
    }
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "Access restricted" }), `${role} -> ${path}`).toBeVisible();
  }
});

test("API routes reject unauthorised roles", async ({ page }) => {
  await login(page, "receptionist");
  const res = await page.evaluate(async () => {
    const ex = await fetch("/api/export?table=patients");
    const ai = await fetch("/api/ai", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ feature: "analytics", question: "how many patients?", days: 30 }) });
    return [ex.status, ai.status];
  });
  expect(res).toEqual([403, 403]);
});

test("patient form rejects invalid input with field errors", async ({ page }) => {
  await login(page, "receptionist");
  await page.goto("/patients/new");
  await page.getByLabel("Full name *").fill("A");
  await page.getByLabel("Mobile *").fill("12345");
  await page.getByLabel("Sex *").selectOption("M");
  await page.getByTestId("save-patient").click();
  await expect(page.getByText("Enter a valid 10-digit Indian mobile number")).toBeVisible();
  await expect(page.getByText("Name is required")).toBeVisible();
  await expect(page.getByText("Enter age or date of birth")).toBeVisible();
  await expect(page).toHaveURL(/\/patients\/new/);
});

test("admin can update clinic settings and fee master", async ({ page }) => {
  await login(page, "admin");
  await page.goto("/settings?tab=hours");
  await expect(page.getByRole("heading", { name: "Working days & OPD sessions" })).toBeVisible();
  await page.getByRole("button", { name: "Save hours" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  await page.goto("/settings?tab=users");
  await expect(page.getByText("Role permission matrix")).toBeVisible();
});

test("print pages render: invoice receipt and consent", async ({ page }) => {
  await login(page, "admin");
  await page.goto("/billing");
  await page.locator('a[href^="/billing/"]').filter({ hasText: /INV/ }).first().click();
  const href = await page.getByRole("link", { name: "Print receipt" }).getAttribute("href");
  await page.goto(href!);
  await expect(page.getByText(/BILL OF SUPPLY|TAX INVOICE/).first()).toBeVisible();
  await page.goto("/print/consent?patient=00000000-0000-4000-8010-000000000001");
  await expect(page.getByRole("heading", { name: /consent/i })).toBeVisible();
});

test("@mobile key pages have no horizontal overflow at phone width", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await login(page, "receptionist");
  for (const path of ["/reception", "/patients", "/appointments", "/billing", "/patients/00000000-0000-4000-8010-000000000001"]) {
    await page.goto(path);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, path).toBeLessThanOrEqual(2);
  }
});

test("@mobile doctor can read a consultation and Rx on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, "doctor");
  for (const path of ["/queue", "/consult/00000000-0000-4000-8030-000000000001"]) {
    await page.goto(path);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, path).toBeLessThanOrEqual(2);
  }
  await expect(page.getByText("Prescription", { exact: true })).toBeVisible();
});

test("waiting-room display shows tokens without patient names", async ({ page }) => {
  await login(page, "receptionist");
  await page.goto("/display");
  await expect(page.getByText("Now serving", { exact: true }).first()).toBeVisible();
  await expect(page.getByTestId("now-serving").first()).toBeVisible();
  await expect(page.getByText(/DEMO-\d{4}/)).toHaveCount(0);
});
