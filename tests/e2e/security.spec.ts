import { test, expect } from "@playwright/test";
import { login, USERS, uniq } from "./helpers";

test.describe.configure({ mode: "serial" });

const id = uniq();
// 1x1 PNG
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAH3rOAQAAAABJRU5ErkJggg==", "base64");
let patientId = "";
let mriId = "";

async function upload(request: import("@playwright/test").APIRequestContext, kind: string, title: string) {
  return request.post("/api/documents", { multipart: { patientId, kind, title, file: { name: "x.png", mimeType: "image/png", buffer: PNG } } });
}

test("clinical documents: doctor uploads, receptionist is blocked by the clinical gate", async ({ page }) => {
  await login(page, "doctor");
  const found = await (await page.request.get("/api/patients/search?q=DEMO")).json();
  patientId = found[0].id;
  const up = await upload(page.request, "mri", `MRI ${id}`);
  expect(up.status()).toBe(200);
  mriId = (await up.json()).id;
  const other = await upload(page.request, "consent", `Consent ${id}`);
  expect(other.status()).toBe(200);
  const otherId = (await other.json()).id;
  expect((await page.request.get(`/api/documents/${mriId}`)).status()).toBe(200);

  await login(page, "receptionist");
  expect((await page.request.get(`/api/documents/${mriId}`)).status()).toBe(403);
  expect((await page.request.get(`/api/documents/${otherId}`)).status()).toBe(200); // non-clinical kind
  expect((await upload(page.request, "xray", `Xray ${id}`)).status()).toBe(403);
  await page.goto(`/patients/${patientId}`);
  await expect(page.getByText(`Consent ${id}`)).toBeVisible();
  await expect(page.getByText(`MRI ${id}`)).toHaveCount(0);

  await login(page, "nurse");
  await page.goto(`/patients/${patientId}`);
  await expect(page.getByText(`MRI ${id}`)).toBeVisible();
});

test("AI structure/explain need a consultation (and its consent): 403 without one", async ({ page }) => {
  await login(page, "doctor");
  const noId = await page.request.post("/api/ai", { data: { feature: "structure", text: "Patient has knee pain for three weeks." } });
  expect(noId.status()).toBe(403);
  const unknown = await page.request.post("/api/ai", { data: { feature: "structure", text: "Patient has knee pain for three weeks.", consultationId: "00000000-0000-4000-8000-00000000dead" } });
  expect(unknown.status()).toBe(403);
  const explain = await page.request.post("/api/ai", { data: { feature: "explain", lang: "en", diagnoses: ["Knee OA"], plan: "rest", advice: "walk" } });
  expect(explain.status()).toBe(403);
});

test("/api/ai/decision cannot touch another user's interaction", async ({ page }) => {
  await login(page, "billing");
  const r = await page.request.post("/api/ai/decision", { data: { id: "00000000-0000-4000-8000-00000000dead", decision: "rejected" } });
  expect(r.status()).toBe(404);
});

test("login ?next= with a backslash or tab cannot redirect off-site", async ({ page, baseURL }) => {
  for (const next of ["/\evil.example", "/\t/evil.example", "//evil.example"]) {
    await page.context().clearCookies();
    await page.goto(`/login?next=${encodeURIComponent(next)}`);
    await page.getByLabel("Email").fill(USERS.billing.email);
    await page.getByLabel("Password").fill(USERS.billing.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL((u) => !u.pathname.startsWith("/login"));
    expect(new URL(page.url()).origin).toBe(new URL(baseURL!).origin);
  }
});

test("proxy gate: look-alike public prefixes are not exempt", async ({ playwright, baseURL }) => {
  const anon = await playwright.request.newContext({ baseURL, maxRedirects: 0 });
  for (const p of ["/bookings", "/login-audit"]) {
    const r = await anon.get(p);
    expect([307, 308], p).toContain(r.status());
    expect(r.headers()["location"]).toContain("/login");
  }
  expect((await anon.get("/api/health")).status()).toBe(200);
  expect((await anon.get("/login")).status()).toBe(200);
  await anon.dispose();
});
