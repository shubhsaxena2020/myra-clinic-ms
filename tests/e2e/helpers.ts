import { expect, type Page } from "@playwright/test";

export const USERS = {
  admin: { email: "admin@myra.demo", password: "Myra@Admin2026" },
  doctor: { email: "doctor@myra.demo", password: "Myra@Doctor2026" },
  receptionist: { email: "reception@myra.demo", password: "Myra@Reception2026" },
  billing: { email: "billing@myra.demo", password: "Myra@Billing2026" },
  nurse: { email: "nurse@myra.demo", password: "Myra@Nurse2026" },
  physio: { email: "physio@myra.demo", password: "Myra@Physio2026" },
} as const;

export async function login(page: Page, role: keyof typeof USERS) {
  await page.context().clearCookies();
  await page.goto("/login");
  await page.getByLabel("Email").fill(USERS[role].email);
  await page.getByLabel("Password").fill(USERS[role].password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByTestId("current-role").or(page.getByRole("button", { name: /open menu/i })).first()).toBeVisible({ timeout: 45_000 });
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

export const uniq = () => Math.random().toString(36).slice(2, 7).toUpperCase();
