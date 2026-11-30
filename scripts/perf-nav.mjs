// Navigation latency benchmark: click a sidebar link -> wait until the new page's <h1> is visible.
// Usage: node scripts/perf-nav.mjs <baseUrl> [rounds] [gapMsBetweenClicks]
import { chromium } from "@playwright/test";
const base = process.argv[2] ?? "http://localhost:3217";
const rounds = Number(process.argv[3] ?? 3);
const gapMs = Number(process.argv[4] ?? 0);
const PAGES = [
  ["Dashboard", "/dashboard"],
  ["Reception desk", "/reception"],
  ["Appointments", "/appointments"],
  ["Patients", "/patients"],
  ["Billing", "/billing"],
  ["Reports", "/reports"],
  ["Inventory", "/inventory"],
  ["Plaster / casts", "/casts"],
];
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)]; };
const b = await chromium.launch();
const ctx = await b.newContext();
const p = await ctx.newPage();
const t0 = Date.now();
const r = await p.request.get(base + "/login");
const ttfbLogin = Date.now() - t0;
await p.goto(base + "/login");
await p.getByLabel("Email").fill("admin@myra.demo");
await p.getByLabel("Password").fill("Myra@Admin2026");
const tl = Date.now();
await p.getByRole("button", { name: "Sign in" }).click();
await p.waitForURL(/dashboard/, { timeout: 60000 });
await p.locator("h1").first().waitFor();
const loginMs = Date.now() - tl;
const results = {};
for (let round = 0; round < rounds; round++) {
  for (const [label, path] of PAGES) {
    if (new URL(p.url()).pathname === path) continue;
    const link = p.getByRole("navigation", { name: "Main" }).getByRole("link", { name: label, exact: true });
    if (gapMs) await p.waitForTimeout(gapMs);
    const start = Date.now();
    await link.click();
    await p.waitForURL((u) => u.pathname === path, { timeout: 60000 });
    await p.locator("main h1").first().waitFor({ timeout: 60000 });
    (results[path] ??= []).push(Date.now() - start);
  }
}
const all = Object.values(results).flat();
console.log(JSON.stringify({ base, gapMs, status: r.status(), ttfbLoginMs: ttfbLogin, loginToDashboardMs: loginMs, perPage: Object.fromEntries(Object.entries(results).map(([k, v]) => [k, { p50: pct(v, 50), max: Math.max(...v) }])), overall: { n: all.length, p50: pct(all, 50), p95: pct(all, 95), max: Math.max(...all) } }, null, 1));
await b.close();
