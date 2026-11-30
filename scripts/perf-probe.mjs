// Calls the admin-only /api/perf probe: warm, then after an idle gap. Usage: node scripts/perf-probe.mjs <baseUrl> [idleMs]
import { chromium } from "@playwright/test";
const base = process.argv[2];
const idle = Number(process.argv[3] ?? 25000);
const b = await chromium.launch();
const p = await b.newPage();
await p.goto(base + "/login");
await p.getByLabel("Email").fill("admin@myra.demo");
await p.getByLabel("Password").fill("Myra@Admin2026");
await p.getByRole("button", { name: "Sign in" }).click();
await p.waitForURL(/dashboard/, { timeout: 60000 });
const probe = async () => { const t = Date.now(); const r = await p.request.get(base + "/api/perf"); return { clientMs: Date.now() - t, ...(await r.json()) }; };
console.log("warm", JSON.stringify(await probe()));
console.log("warm2", JSON.stringify(await probe()));
await p.waitForTimeout(idle);
console.log(`after ${idle / 1000}s idle`, JSON.stringify(await probe()));
await b.close();
