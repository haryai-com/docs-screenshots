// Codex in the ChatGPT desktop app on Windows, on the HaryAI config CC
// Switch imported (scripts/ccswitch.mjs runs first): one short message sent
// and the answer shot with the model marked (out/codex/<lang>/NN-name.png).
// The app comes from OpenAI's MSIX (the workflow installs it); its exe is
// started from the package with a DevTools port and the guide's language.
//
//   node scripts/codex.mjs <en|zh>
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { codexAnswer, log } from "./codex-app.mjs";
import { shot } from "./mark.mjs";

const lang = process.argv[2] ?? "en";
const zh = lang === "zh";
const OUT = `out/codex/${lang}`;
mkdirSync(OUT, { recursive: true });
let n = 0;
const file = (name) => `${OUT}/${String(++n).padStart(2, "0")}-${name}.png`;
const MESSAGE = zh ? "你好，用一句话回复我" : "Hi, reply in one sentence";

const ps = (cmd) => execFileSync("powershell", ["-NoProfile", "-Command", cmd]).toString().trim();
// OpenAI's package (OpenAI.Codex; "ChatGPT" in the Start menu); its exe is
// the one its manifest starts.
const exe = ps("$p = Get-AppxPackage | Where-Object { $_.Name -match 'OpenAI|ChatGPT|Codex' } | Select-Object -First 1; " +
  "$a = @((Get-AppxPackageManifest $p).Package.Applications.Application)[0]; Join-Path $p.InstallLocation $a.Executable");
log("exe", exe);
spawn(exe, ["--remote-debugging-port=9333", `--lang=${zh ? "zh-CN" : "en-US"}`], { detached: true, stdio: "ignore" }).unref();

const { browser, app, answer, model } = await codexAnswer(MESSAGE);
await shot(app, file("codex-answer"), [answer, model].filter(Boolean)).catch(async (e) => {
  await app.screenshot({ path: `${OUT}/debug.png` });
  throw e;
});

// The app's background requests (its thread title, on a model of its own
// choosing) reach the gateway too; give them time before the job ends.
await new Promise((r) => setTimeout(r, 20_000));
await browser.close().catch(() => {});
console.log(`${n} screenshots in ${OUT}`);
process.exit(0);
