// Brings a workflow's latest successful screenshots into the site: each PNG
// becomes the WebP the docs already show (~/hongqiao/haryai/public/docs/img),
// so a rerun after an app update is: run the workflow, then this, then look.
//
//   node scripts/fetch.mjs <workflow> [<workflow> …] [--new] [--run <id>]
//
// Only images the site already has are replaced; a shot with no image yet is
// listed and skipped (it needs its place in lib/guides.ts first), or written
// with --new. Runs on the Mac: needs gh and cwebp.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, statSync } from "node:fs";
import { tmpdir, homedir } from "node:os";
import { basename, dirname, join, relative } from "node:path";

const SITE = join(homedir(), "hongqiao/haryai/public/docs/img");
const REPO = "haryai-com/docs-screenshots";
/** Workflow → the folder under out/ (and under the site's docs/img) it fills. */
const DIRS = {
  ccswitch: "ccswitch", "mac-ccswitch": "ccswitch-mac",
  codex: "codex", "mac-codex": "codex-mac",
  claude: "claude", "mac-claude": "claude-mac",
  beeftv: "beeftv",
  comfyui: "comfyui",
  newapi: "newapi",
  dsh: "dsh",
  n8n: "n8n",
  vscode: "vscode",
};

const args = process.argv.slice(2);
const addNew = args.includes("--new");
const runAt = args.indexOf("--run");
const runId = runAt >= 0 ? args[runAt + 1] : null;
const workflows = args.filter((a, i) => !a.startsWith("--") && !(runAt >= 0 && i === runAt + 1));
if (!workflows.length || workflows.some((w) => !DIRS[w])) {
  console.error(`usage: node scripts/fetch.mjs <${Object.keys(DIRS).join("|")}> … [--new] [--run <id>]`);
  process.exit(1);
}
const gh = (...a) => execFileSync("gh", ["-R", REPO, ...a]).toString().trim();
const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));

for (const wf of workflows) {
  const id = runId ?? gh("run", "list", "-w", `${wf}.yml`, "-s", "success", "-L", "1", "--json", "databaseId", "-q", ".[0].databaseId");
  if (!id) { console.log(`${wf}: no successful run`); continue; }
  const tmp = mkdtempSync(join(tmpdir(), `fetch-${wf}-`));
  gh("run", "download", id, "-D", tmp);
  const dir = DIRS[wf];
  let done = 0;
  for (const png of walk(tmp).filter((f) => f.endsWith(".png"))) {
    // <artifact>/<dir>/[<lang>/]NN-name.png
    const parts = relative(tmp, png).split("/").slice(1);
    if (parts[0] !== dir) continue;
    const sub = parts.slice(1, -1).join("/");
    const name = basename(png, ".png");
    if (name.startsWith("debug-")) continue;
    // The site names a shot without its number (ccswitch/en/codex-import) or
    // with it (beeftv/01-install): whichever exists.
    const candidates = [name.replace(/^\d+-/, ""), name].map((n) => join(SITE, dir, sub, `${n}.webp`));
    // A new shot is named like the shots already in its folder (or, for a
    // new set in a subfolder like beeftv/new/, the folder above it).
    const numbered = [join(SITE, dir, sub), join(SITE, dir)].some((d) => existsSync(d) && readdirSync(d).some((f) => /^\d+-.+\.webp$/.test(f)));
    const target = candidates.find(existsSync) ?? (addNew ? candidates[numbered ? 1 : 0] : null);
    if (!target) { console.log(`  new, skipped: ${dir}/${sub}/${name}`); continue; }
    mkdirSync(dirname(target), { recursive: true });
    execFileSync("cwebp", ["-quiet", "-q", "85", png, "-o", target]);
    console.log(`  ${relative(SITE, target)}`);
    done++;
  }
  console.log(`${wf} (run ${id}): ${done} images into ${join(SITE, dir)}`);
}
