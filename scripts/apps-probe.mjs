// Probe: CC Switch taking the account page's import links for WorkBuddy,
// Pi, Antigravity and GitHub Copilot CLI (Windows, DevTools). For each link
// it records the confirm dialog (text, buttons, switches), turns on any
// switch-after-import, imports, then prints what CC Switch wrote for each app
// with the key redacted. The workflow then sends one prompt from each CLI.
//   node scripts/apps-probe.mjs <cc-switch.exe>
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";

const exe = process.argv[2];
const links = JSON.parse(process.env.CCSWITCH_LINKS);
const KEY = process.env.HARYAI_KEY ?? "";
const redact = (s) => (KEY ? s.split(KEY).join("[key]") : s);
const OUT = "out/apps";
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

spawn(exe, [], { detached: true, stdio: "ignore" }).unref();
let v;
for (let i = 0; i < 90 && !v; i++) { await sleep(1000); v = await fetch("http://127.0.0.1:9222/json/version").then((r) => r.json()).catch(() => undefined); }
const browser = await chromium.connectOverCDP("http://127.0.0.1:9222");
const page = () => browser.contexts()[0].pages()[0];
const dump = async (name) => {
  const p = page();
  await p.screenshot({ path: `${OUT}/${name}.png` });
  const t = await p.evaluate(() => {
    const dlg = [...document.querySelectorAll("[role=dialog]")].pop();
    const root = dlg ?? document.body;
    return {
      dialog: !!dlg,
      text: root.innerText.slice(0, 2500),
      buttons: [...root.querySelectorAll("button,[role=button]")].filter((b) => b.getBoundingClientRect().width > 0).map((b) => (b.innerText || b.getAttribute("aria-label") || b.title || "").trim()).filter(Boolean),
      switches: [...root.querySelectorAll("[role=switch]")].map((s) => ({ label: (s.closest("label,div")?.innerText ?? "").trim().slice(0, 120), checked: s.getAttribute("aria-checked") })),
    };
  });
  writeFileSync(`${OUT}/${name}.json`, redact(JSON.stringify(t, null, 1)));
  console.log(`--- ${name}: dialog=${t.dialog} buttons=${JSON.stringify(t.buttons)} switches=${JSON.stringify(t.switches)}`);
  console.log(redact(t.text).replace(/\n+/g, " / ").slice(0, 1500));
  return t;
};
const skipTour = async () => { await page().getByRole("button", { name: /^(Skip|跳过)$/ }).click({ timeout: 2500 }).catch(() => {}); };

await sleep(4000);
await page().getByRole("button", { name: "Got it" }).click({ timeout: 5000 }).catch(() => {});
await sleep(1000);
await skipTour();

for (const app of (process.env.APPS ?? "workbuddy,pi,agy,copilot").split(",")) {
  if (!links[app]) { console.log(`no link for ${app}`); continue; }
  spawn(exe, [links[app]], { detached: true, stdio: "ignore" }).unref();
  await sleep(6000);
  const t = await dump(`${app}-1-dialog`);
  if (!t.dialog) continue;
  const dlg = page().locator("[role=dialog]").last();
  const sw = dlg.getByRole("switch");
  for (let i = 0; i < (await sw.count()); i++) {
    if ((await sw.nth(i).getAttribute("aria-checked")) !== "true") await sw.nth(i).click().catch(() => {});
  }
  await sleep(600);
  await dump(`${app}-2-ready`);
  await dlg.getByRole("button", { name: /^(Import|Add|导入|添加)$/ }).last().click().catch((e) => console.log(`${app}: no import button`, e.message));
  await sleep(4000);
  await skipTour();
  await dump(`${app}-3-after`);
}

const H = homedir();
for (const f of [
  ".workbuddy/models.json", ".workbuddy-ai/models.json",
  ".pi/agent/models.json", ".pi/agent/settings.json",
  ".copilot/providers.json", ".copilot/settings.json",
  ".gemini/config/config.json", ".gemini/antigravity-cli/settings.json",
]) {
  const p = join(H, f);
  console.log(`=== ${f}`);
  console.log(existsSync(p) ? redact(readFileSync(p, "utf8")).slice(0, 3000) : "(missing)");
}
process.exit(0);
