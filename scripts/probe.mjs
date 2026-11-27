// Spike: start a WebView2 app with remote debugging on, connect over CDP,
// screenshot every page it shows, plus the whole desktop.
// node scripts/probe.mjs <name> <exe>
import { spawn, execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";

const [name, exe] = process.argv.slice(2);
const out = `out/${name}`;
mkdirSync(out, { recursive: true });
const port = 9222;

const app = spawn(exe, [], {
  env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}` },
  detached: true, stdio: "ignore",
});
app.unref();

const desktop = (file) => execFileSync("powershell", ["-NoProfile", "-Command", `
Add-Type -AssemblyName System.Windows.Forms,System.Drawing
$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
$bmp.Save("${file}")`], { stdio: "inherit" });

let version;
for (let i = 0; i < 90 && !version; i++) {
  await new Promise((r) => setTimeout(r, 1000));
  version = await fetch(`http://127.0.0.1:${port}/json/version`).then((r) => r.json()).catch(() => undefined);
}
console.log(name, "cdp:", version ? version.Browser : "none after 90 s");
if (!version) try { console.log(execFileSync("netstat", ["-ano", "-p", "TCP"]).toString().split("\n").filter((l) => l.includes("LISTENING") && l.includes("127.0.0.1")).join("\n")); } catch {}
await new Promise((r) => setTimeout(r, 8000));
try { desktop(`${process.cwd()}\\${out}\\desktop.png`); } catch (e) { console.log("desktop shot failed", e.message); }
if (version) {
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  let n = 0;
  for (const ctx of browser.contexts()) for (const page of ctx.pages()) {
    console.log(name, "page:", page.url(), page.viewportSize());
    await page.screenshot({ path: `${out}/page-${n++}.png` }).catch((e) => console.log("shot failed", e.message));
  }
  await browser.close();
}
try { execFileSync("taskkill", ["/F", "/T", "/PID", String(app.pid)], { stdio: "ignore" }); } catch {}
