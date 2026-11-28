// Probe: what CC Switch shows when it gets an import link, to write the
// marked run from. node scripts/ccswitch-probe.mjs <cc-switch.exe>
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";

const exe = process.argv[2];
const links = JSON.parse(process.env.CCSWITCH_LINKS);
mkdirSync("out/probe", { recursive: true });
spawn(exe, [], { detached: true, stdio: "ignore" }).unref();
let v;
for (let i = 0; i < 90 && !v; i++) { await new Promise((r) => setTimeout(r, 1000)); v = await fetch("http://127.0.0.1:9222/json/version").then((r) => r.json()).catch(() => undefined); }
const browser = await chromium.connectOverCDP("http://127.0.0.1:9222");
const page = () => browser.contexts()[0].pages()[0];
const dump = async (name) => {
  const p = page();
  await p.screenshot({ path: `out/probe/${name}.png` });
  const t = await p.evaluate(() => ({
    text: document.body.innerText.slice(0, 1500),
    buttons: [...document.querySelectorAll("button,[role=button]")].filter((b) => b.getBoundingClientRect().width > 0).map((b) => (b.innerText || b.getAttribute("aria-label") || b.title || "").trim()).filter(Boolean),
  }));
  writeFileSync(`out/probe/${name}.json`, JSON.stringify(t, null, 1));
  console.log(name, JSON.stringify(t.buttons));
};
await new Promise((r) => setTimeout(r, 4000));
await dump("00-start");
await page().getByRole("button", { name: "Got it" }).click({ timeout: 5000 }).catch(() => {});
await new Promise((r) => setTimeout(r, 1000));
// A second start with the link, as Windows does for a ccswitch:// link.
spawn(exe, [links.codex], { detached: true, stdio: "ignore" }).unref();
await new Promise((r) => setTimeout(r, 5000));
console.log("pages", browser.contexts().map((c) => c.pages().map((p) => p.url())));
await dump("01-after-link");
// Switch after import, import.
const dlg = page().locator("[role=dialog]").last();
await dlg.getByRole("switch").first().click().catch((e) => console.log("no switch", e.message));
await new Promise((r) => setTimeout(r, 500));
await dump("02-switch-on");
await dlg.getByRole("button", { name: "Import" }).click();
await new Promise((r) => setTimeout(r, 3000));
await dump("03-imported");
await page().getByRole("button", { name: "Codex" }).first().click();
await new Promise((r) => setTimeout(r, 2000));
await dump("04-codex");
await page().getByRole("button", { name: "Settings" }).first().click();
await new Promise((r) => setTimeout(r, 2000));
await dump("05-settings");
process.exit(0);
