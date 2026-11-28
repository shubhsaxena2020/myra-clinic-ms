import { test, expect } from "@playwright/test";
import { login, uniq, USERS } from "./helpers";

test.describe.configure({ mode: "serial" });

test("every demo role can sign in and sees role-appropriate navigation", async ({ page }) => {
  for (const role of Object.keys(USERS) as (keyof typeof USERS)[]) {
    await login(page, role);
    const nav = page.getByRole("navigation", { name: "Main" });
    await expect(nav.getByRole("link", { name: "Dashboard" })).toBeVisible();
    if (role === "admin") await expect(nav.getByRole("link", { name: "Settings" })).toBeVisible();
    else await expect(nav.getByRole("link", { name: "Settings" })).toHaveCount(0);
  }
});

test("wrong password is rejected", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill("admin@myra.demo");
  await page.getByLabel("Password").fill("wrong-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("Incorrect email or password.")).toBeVisible();
});

test("role checks: receptionist cannot open settings, billing cannot open the doctor queue", async ({ page }) => {
  await login(page, "receptionist");
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Access restricted" })).toBeVisible();
  await login(page, "billing");
  await page.goto("/queue");
  await expect(page.getByRole("heading", { name: "Access restricted" })).toBeVisible();
});

const name = `Test Patient ${uniq()}`;

test("reception: register patient, issue walk-in token", async ({ page }) => {
  await login(page, "receptionist");
  await page.goto("/patients/new?next=walkin");
  await page.getByLabel("Full name *").fill(name);
  await page.getByLabel("Mobile *").fill("9000099999");
  await page.getByLabel("Sex *").selectOption("F");
  await page.getByLabel("Age (years)").fill("54");
  await page.getByText("Medical alerts").scrollIntoViewIfNeeded();
  await page.getByLabel("Allergies (drug / food / latex)").fill("NSAIDs");
  await page.getByTestId("save-patient").click();
  await page.waitForURL(/\/reception\?walkin=/);
  await expect(page.getByTestId("picked-patient")).toContainText(name);
  await page.getByTestId("issue-token").click();
  await expect(page.getByText(/Token \d+ issued/)).toBeVisible();
  await expect(page.getByTestId("col-checked_in").getByText(name)).toBeVisible();
});

test("doctor: start consult, ICD-10, Rx with allergy warning, sign", async ({ page }) => {
  await login(page, "doctor");
  await page.goto("/queue");
  const row = page.locator("li", { hasText: name });
  await row.getByRole("button", { name: "Start" }).click();
  await page.waitForURL(/\/consult\//);
  await page.getByTestId("exam-template").selectOption("knee");
  await page.getByLabel("Chief complaint (with duration & side)").fill("Right knee pain x 3 months");
  await page.getByTestId("icd-search").fill("knee OA");
  await page.getByRole("button", { name: /M17.1/ }).click();
  await page.getByTestId("save-draft").click();
  await expect(page.getByText("Draft saved.")).toBeVisible();
  await page.getByTestId("drug-search").fill("aceclofenac");
  await page.getByRole("button", { name: /ACECLOFENAC \+ PARACETAMOL 100\/325/ }).click();
  await expect(page.getByTestId("rx-warnings")).toContainText("ALLERGY");
  await expect(page.getByTestId("save-rx")).toBeDisabled();
  for (const box of await page.getByTestId("rx-warnings").getByRole("checkbox").all()) await box.check();
  await page.getByTestId("save-rx").click();
  await expect(page.getByText(/Prescription RX-.* saved/)).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await page.getByTestId("sign-note").click();
  await expect(page.getByText("Signed and locked. Visit marked done.")).toBeVisible();
  const href = await page.getByRole("link", { name: "Print latest" }).getAttribute("href");
  await page.goto(href!);
  await expect(page.getByText("ACECLOFENAC + PARACETAMOL").first()).toBeVisible();
  await expect(page.getByText(/Reg\. No\./).first()).toBeVisible();
});

test("billing: invoice with partial payment then full payment", async ({ page }) => {
  await login(page, "billing");
  await page.goto("/patients?q=" + encodeURIComponent(name));
  await page.getByRole("link", { name }).click();
  await page.getByRole("link", { name: "New bill" }).click();
  await page.locator('input[name="payNow"]').fill("100");
  await page.getByTestId("create-invoice").click();
  await page.waitForURL(/\/billing\/[0-9a-f-]{36}$/);
  await expect(page.getByTestId("invoice-status")).toHaveText("partial");
  await page.getByTestId("collect").click();
  await expect(page.getByTestId("invoice-status")).toHaveText("paid");
  await expect(page.getByTestId("balance-due")).toHaveText("₹0");
  await expect(page.locator("td", { hasText: /^RCP\// })).toHaveCount(2);
});

test("@mobile doctor queue and reception are usable on a phone", async ({ page }) => {
  await login(page, "doctor");
  await page.goto("/queue");
  await expect(page.getByRole("heading", { name: "My queue" })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(2);
});
