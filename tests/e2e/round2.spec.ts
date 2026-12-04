import { test, expect, type Page } from "@playwright/test";
import { login, uniq } from "./helpers";
import { totp } from "../../src/lib/totp";

test.describe.configure({ mode: "serial" });

const id = uniq();
const staffEmail = `qa.${id.toLowerCase()}@myra.demo`;
const staffPass = `Qa-${id}-pass-2026`;
const webPhone = `9${String(Date.now()).slice(-9)}`;

async function signIn(page: Page, email: string, password: string) {
  await page.context().clearCookies();
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

test("public booking form -> reception inbox -> accept into appointment", async ({ page, request }) => {
  // API: honeypot and invalid input never echo data back.
  const spam = await request.post("/api/public/booking", { data: { name: "Bot", phone: "9000077771", company: "x", ts: Date.now() - 10_000 } });
  expect(spam.ok()).toBeTruthy();
  expect(JSON.stringify(await spam.json())).not.toContain("9000077771");
  const bad = await request.post("/api/public/booking", { data: { name: "A", phone: "12", ts: Date.now() - 10_000 } });
  expect(bad.status()).toBe(400);
  expect(JSON.stringify(await bad.json())).not.toContain("12");

  // #13: an oversized body is refused (also without Content-Length trust), and a request without the time-trap ts is accepted-looking but dropped.
  const big = await request.post("/api/public/booking", { data: { name: "Big", phone: "9000077772", reason: "x".repeat(6000), ts: Date.now() - 10_000 } });
  expect(big.status()).toBe(413);
  const noTs = await request.post("/api/public/booking", { data: { name: "No Ts Bot", phone: "9000077773" } });
  expect(noTs.ok()).toBeTruthy();

  // Real visitor through the embeddable form (no login).
  await page.context().clearCookies();
  await page.goto("/book");
  await page.waitForTimeout(3200); // time-trap: humans take > 3 s
  await page.getByLabel("Full name").fill(`Web Visitor ${id}`);
  await page.getByLabel("Mobile number").fill(webPhone);
  await page.getByLabel("Problem (optional)").fill("Back pain");
  await page.getByTestId("book-request").click();
  await expect(page.getByText("Thank you. The clinic will call you")).toBeVisible();

  await login(page, "receptionist");
  await page.goto("/bookings");
  const card = page.getByTestId("booking-request").filter({ hasText: `Web Visitor ${id}` });
  await card.getByLabel("Sex (new)").selectOption("M");
  await card.getByLabel("Age (new)").fill("41");
  await card.getByTestId("accept-booking").click();
  await expect(page.getByTestId("booking-request").filter({ hasText: `Web Visitor ${id}` })).toHaveCount(0);
  await expect(page.locator("li", { hasText: `Web Visitor ${id}` }).getByText("accepted")).toBeVisible();
});

test("account lockout after repeated failures, admin unlock", async ({ page }) => {
  await login(page, "admin");
  await page.goto("/settings?tab=users");
  const add = page.locator("details", { hasText: "+ Add staff member" });
  await add.getByLabel("Name").fill(`QA Staff ${id}`);
  await add.getByLabel("Email").fill(staffEmail);
  await add.getByLabel("Role").selectOption("nurse");
  await add.getByLabel("Password").fill(staffPass);
  await add.getByRole("button", { name: "Create user" }).click();
  await expect(page.getByText("Saved.").first()).toBeVisible();

  for (let i = 0; i < 5; i++) {
    await signIn(page, staffEmail, "wrong-password-1");
    await expect(page.getByText("Incorrect email or password.")).toBeVisible();
  }
  // Locked: the message must be identical to a wrong password (no account enumeration), even with the right password.
  await signIn(page, staffEmail, staffPass);
  await expect(page.getByText("Incorrect email or password.")).toBeVisible();
  await expect(page.getByText(/locked/i)).toHaveCount(0);

  await login(page, "admin");
  await page.goto("/settings?tab=users");
  const row = page.locator("details", { hasText: staffEmail });
  await row.locator("summary").click();
  await row.getByLabel("Unlock account").check();
  await row.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved.").first()).toBeVisible();
  await signIn(page, staffEmail, staffPass);
  await expect(page.getByTestId("current-role")).toHaveText("Nurse", { timeout: 45_000 });
});

test("2FA enrolment, sign-in with authenticator code, sign out other devices", async ({ page, browser }) => {
  await signIn(page, staffEmail, staffPass);
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
  await page.goto("/account");
  await page.getByRole("button", { name: "Set up two-step verification" }).click();
  const secret = (await page.getByTestId("totp-secret").textContent())!.trim();
  await page.getByLabel("Code").fill(totp(secret));
  await page.getByRole("button", { name: "Turn on" }).click();
  await expect(page.getByRole("button", { name: "Turn off" })).toBeVisible();

  // A second device must pass the TOTP step.
  const other = await browser.newPage();
  await signIn(other, staffEmail, staffPass);
  await other.waitForURL(/\/login\/2fa/);
  await other.getByLabel("Authentication code").fill("000000");
  await other.getByRole("button", { name: "Verify" }).click();
  await expect(other.getByText("That code is not valid")).toBeVisible();
  // The code used to turn 2FA on is burned (replay protection); the next 30 s step is still within the accepted drift.
  await other.getByLabel("Authentication code").fill(totp(secret, Date.now() + 30_000));
  await other.getByRole("button", { name: "Verify" }).click();
  await expect(other.getByTestId("current-role")).toHaveText("Nurse", { timeout: 45_000 });

  // First device signs out all other devices; the second is then logged out.
  await page.reload();
  await page.getByRole("button", { name: "Sign out all other devices" }).click();
  await expect(page.locator("li").getByRole("button", { name: "Sign out" })).toHaveCount(0);
  await other.goto("/dashboard");
  await expect(other).toHaveURL(/\/login/);
  await other.close();
});

test("camp mode: bulk registration and screening flags", async ({ page }) => {
  await login(page, "receptionist");
  await page.goto("/camps");
  await page.getByLabel("Camp name").fill(`QA camp ${id}`);
  await page.getByTestId("create-camp").click();
  await page.waitForURL(/\/camps\/[0-9a-f-]{36}$/);
  await page.getByLabel("Row 1 name").fill(`Camp Person ${id}`);
  await page.getByLabel("Row 1 mobile").fill("9000077773");
  await page.getByLabel("Row 1 age").fill("67");
  await page.getByLabel("Row 1 T-score").fill("-2.9");
  await page.getByTestId("camp-save").click();
  await expect(page.getByText("Confirm that screening consent was taken")).toBeVisible();
  await page.getByLabel("Row 1 name").fill(`Camp Person ${id}`);
  await page.getByLabel("Row 1 mobile").fill("9000077773");
  await page.getByLabel("Row 1 age").fill("67");
  await page.getByLabel("Row 1 T-score").fill("-2.9");
  await page.getByLabel("Screening consent taken on the paper camp form").check();
  await page.getByTestId("camp-save").click();
  await expect(page.getByText("Saved: 1 new, 0 existing patients.")).toBeVisible();
  await expect(page.getByText("Osteoporosis range")).toBeVisible();
});

test("patient merge and undo", async ({ page }) => {
  await login(page, "admin");
  await page.goto("/patients/00000000-0000-4000-8010-000000000002");
  await page.getByLabel("Search patient").fill(`Camp Person ${id}`);
  await page.getByRole("option", { name: new RegExp(`Camp Person ${id}`) }).click();
  await page.getByLabel("I checked this is the same person").check();
  await page.getByTestId("merge-submit").click();
  await expect(page.getByText("Records merged. You can undo this for 24 hours.")).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Undo merge" }).first().click();
  await expect(page.getByText("Undone").first()).toBeVisible();
});

test("accounts: Tally CSV and daily summary print", async ({ page }) => {
  await login(page, "billing");
  const res = await page.request.get("/api/export/tally");
  expect(res.status()).toBe(200);
  const csv = await res.text();
  expect(csv).toContain("Voucher Type");
  expect(csv).toContain("CGST");
  await page.goto("/print/day-summary");
  await expect(page.getByText(/daily summary/)).toBeVisible();
  await login(page, "receptionist");
  expect((await page.request.get("/api/export/tally")).status()).toBe(403);
});

test("@mobile new screens fit a phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await login(page, "receptionist");
  for (const path of ["/bookings", "/camps", "/account", "/book"]) {
    await page.goto(path);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, path).toBeLessThanOrEqual(2);
  }
});
