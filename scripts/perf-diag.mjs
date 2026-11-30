// Diagnose slow navigations: for each click, log every request made with its timing and x-vercel-id.
import { chromium } from "@playwright/test";
const base = process.argv[2];
const gap = Number(process.argv[3] ?? 20000);
const b = await chromium.launch({ args: process.env.NO_QUIC ? ["--disable-quic"] : [] });
const p = await b.newPage();
await p.goto(base + "/login");
await p.getByLabel("Email").fill("admin@myra.demo");
await p.getByLabel("Password").fill("Myra@Admin2026");
await p.getByRole("button", { name: "Sign in" }).click();
await p.waitForURL(/dashboard/, { timeout: 60000 });
let log = [];
p.on("requestfinished", async (req) => {
  const t = req.timing();
  const res = await req.response();
  const u = new URL(req.url());
  if (u.pathname.startsWith("/_next/static")) return;
  const h = await req.allHeaders();
  log.push({ proto: (await res?.headerValue?.(":status")) ? "h2" : "", hdr: Object.fromEntries(Object.entries(h).filter(([k]) => /next|rsc|accept$/i.test(k)).map(([k, v]) => [k, v.slice(0, 120)])), m: req.method(), path: u.pathname + (u.search.includes("_rsc") ? "?_rsc" : ""), status: res?.status(), ttfb: Math.round(t.responseStart - t.requestStart), total: Math.round(t.responseEnd), dns: Math.round(t.domainLookupEnd - t.domainLookupStart), connect: Math.round(t.connectEnd - t.connectStart), id: (await res?.allHeaders())?.["x-vercel-id"] });
});
for (const [label, path] of [["Reception desk", "/reception"], ["Patients", "/patients"], ["Billing", "/billing"], ["Reports", "/reports"], ["Dashboard", "/dashboard"], ["Inventory", "/inventory"]]) {
  await p.waitForTimeout(gap);
  log = [];
  const s = Date.now();
  await p.getByRole("navigation", { name: "Main" }).getByRole("link", { name: label, exact: true }).click();
  await p.waitForURL((u) => u.pathname === path);
  await p.locator("main h1").first().waitFor({ timeout: 60000 });
  const ms = Date.now() - s;
  console.log(`${path} ${ms}ms`, JSON.stringify(log.filter((x) => x.total > 300 || ms > 3000)));
}
await b.close();
