# docs-screenshots

The marked screenshots on haryai.com/docs, made on GitHub's free Windows and
macOS runners from a fresh install of each app. Nothing here is drawn by hand:
when an app changes, rerun its workflow and fetch the result.

## Rerun after an app update

1. `gh workflow run <workflow>.yml -R haryai-com/docs-screenshots` (or the
   Actions tab). A run takes 5–15 minutes; it fails loudly when the app's flow
   changed, with `out/not-found.png` or `debug.png` in the artifact.
2. On the Mac: `node scripts/fetch.mjs <workflow> …` turns the latest
   successful run's PNGs into the WebPs the site already shows
   (`~/hongqiao/haryai/public/docs/img/…`). Only existing images are replaced;
   a new shot is listed and skipped until `src/lib/guides.ts` has a place for
   it (then `--new`). `--run <id>` takes a given run.
3. Look at the images, then commit only those paths in haryai.

## What makes what

| Workflow | Script | Site images | Shown on | Cost |
|---|---|---|---|---|
| `ccswitch` | `scripts/ccswitch.mjs` (Windows) | `ccswitch/<en\|zh>/` | /docs/setup, CC Switch steps | free |
| `mac-ccswitch` | `scripts/mac/ccswitch.mjs` | `ccswitch-mac/<en\|zh>/` | same, macOS | free |
| `codex` | `scripts/codex.mjs` (Windows) | `codex/<en\|zh>/` | /docs/setup, Codex check | ~$0.006 |
| `mac-codex` | `scripts/mac/codex.mjs` | `codex-mac/<en\|zh>/` | same, macOS | ~$0.006 |
| `claude` | `scripts/win/claude.mjs` | `claude/<en\|zh>/` | /docs/setup, Claude Desktop check | ~$0.006 |
| `mac-claude` | `scripts/mac/claude.mjs` | `claude-mac/<en\|zh>/` | same, macOS | ~$0.006 |
| `claude` / `mac-claude` `-f flow=stack` / `direct` | `scripts/mac/ccswitch.mjs` + `claude.mjs` | `ccswitch{,-mac}/<en\|zh>/claude-desktop-*`, `claude{,-mac}/<en\|zh>/claude-{stack,direct}-menu` (copied by hand, the macOS menus cropped to the window: fetch.mjs takes only `claude`/`claude-mac` from these workflows) | /docs/claude-desktop, its two ways for Claude's models | ~$0.2 (Claude Desktop's first message writes a big cache) |
| `vscode` | `scripts/ccswitch.mjs` (`FLOW=vscode`) + `scripts/vscode.mjs` (Windows; VS Code and Anthropic's extension from Microsoft) | `vscode/<en\|zh>/` | /docs/vscode | ~$0.006 (`-f message=0`: free); `-f links=ccmax` runs on a CC-MAX key (secret `CCMAX_CLAUDE_LINKS`), a check only, never for the site |
| `beeftv` | `scripts/beeftv.mjs` (Windows) | `beeftv/` | /zh/docs/beeftv | free |
| `beeftv-happywan` | `scripts/beeftv-happywan.mjs` + `happywan-mock.mjs` (Windows; beeftv-plugin-haryai from the tarball in `fixtures/happywan`, api.haryai.com pinned to a mock on the runner with a trusted self-signed certificate) | — (artifact: the HappyWan requests BeefTV sent, BeefTV's task records) | checks a plugin version before it is published (`-f plugin=<tarball>`) | free (no key, nothing reaches HaryAI) |
| `comfyui` | `scripts/comfyui.mjs` (Linux, Chrome; the pack in `scripts/comfyui-pack.json`) | `comfyui/<en\|zh>/` | /docs/comfyui | free |
| `newapi` | `scripts/newapi.mjs` (Linux, Chrome; New API from its official image `calciumion/new-api:latest`, SQLite, root set up by the workflow) | `newapi/<en\|zh>/` | /docs/new-api | free (model list and balance only) |
| `clash`, `mac-clash` | `scripts/clash.mjs`, `scripts/mac/clash.mjs` | `clash/<win\|mac>/` | /zh/docs/network | free (not in fetch.mjs) |
| `proxy-check` | `scripts/proxy-check.mjs` + the apps' own scripts (Windows, macOS; Clash Verge Rev's core) | — (`RESULT` lines in the log) | which way of using Clash catches each app, for the tables of /zh/docs/network and /zh/docs/network-agents; 2026-12-27: system proxy alone catches Codex and Claude Desktop's direct card, not Claude Code (CLI, VS Code) or CC Switch's route; HTTPS_PROXY in settings.json catches Claude Code; the virtual network card catches all; scripts (`-f jobs=tools`): the HaryAI plugin from 0.18.0 and Python's urllib, requests and httpx follow the system proxy, curl and aiohttp don't. `-f jobs=` runs one part | free (key without balance) |
| `dsh`, `dsh-probe` | `scripts/dsh.mjs` (Linux, Chrome; `dsh web` from npm, plugin from npm or the `plugin_b64` input) | `dsh/<en\|zh>/` | /docs/deepseek-harness | ~$0.001 (one short chat on deepseek-flash); `generate` makes one Seedance 2.0 mini 4 s 480p clip in the zh run (~$0.05), the guide's showcase (`made` shot; the clip is copied by hand to haryai `public/docs/video/dsh/`) |
| `n8n` | `scripts/n8n.mjs` (Linux, n8n in Docker, the node from npm; inputs `openai` and `chat` piped from haryai's `content/models.ts`, see the workflow; secret `N8N_DEMO_KEY`) | `n8n/` (English only: n8n has no other interface language) | /docs/n8n, every language | free (model lists and credential tests only) |
| `codex-mcp` | `scripts/codex-mcp.mjs` (Windows; `codex mcp add` signs in with the test account's session in the temporary secret `HARYAI_TEST_SESSION`, then the app makes one image through HaryAI's MCP server; `-f look=settings` is the free look at Settings > Plugins) | `mcp/<en\|zh>/codex.webp` (copied by hand) | /mcp and /docs/mcp, Codex | ~$0.016 on the test account (one Seedream 1K) |
| `n8n-demo` | `scripts/n8n-demo.mjs` (Linux, n8n in Docker; secret `N8N_DEMO_KEY`) | — (artifact `demo.mp4`) | n8n Creator Portal, the Verified review video (uploaded 2026-12-03) | ~$0.05 (one Seedance 2.0 mini 480p 4 s; `dry` is free) |

Cost is real requests on the demo key (one short message per language). The
Codex and Claude workflows run the CC Switch import first, because that is
how a buyer gets there.

Secrets: `CCSWITCH_LINKS` (the account page's three import links for the demo
key, made from haryai's `lib/ccswitch.ts`), `HARYAI_KEY` (the demo key, retail
group), `TUNNEL_PASS` (the `explore` probe only). `CLAUDE_LINKS` (vscode: the account page's Claude Code link for the demo key, `ccSwitchLink("claude", …)`; regenerate it when haryai's `CLAUDE_SLOTS` change). `CCMAX_LINKS` (mac-claude `links: ccmax`: a Claude Desktop direct card on CC-MAX's models for `~/.config/haryai/cc-max-e2e.key`, made with haryai's `lib/ccswitch.ts`). The key's original is
`~/.config/haryai/docs-screenshots.key`; pipe it in, never type it.

## How the apps are driven

- **DevTools (exact, preferred).** WebView2 apps on Windows (CC Switch,
  BeefTV) get a debugging port from the WebView2 policy key; the ChatGPT app
  (Electron) takes `--remote-debugging-port`. Playwright connects and
  `scripts/mark.mjs` draws the marks in the page. `scripts/codex-app.mjs` is
  the ChatGPT/Codex part both systems share.
- **Reading the screen (when there is no port).** macOS: `scripts/mac/screen.mjs`
  (Vision OCR in `ocr.swift`, clicks with cliclick, marks by `mark.py`).
  Windows: `scripts/win/screen.mjs` (`screen.ps1`: Windows OCR, mouse, paste).
  Same calls on both: `find`, `click`, `shot`, `around`, `grow`.

## Things that cost a run to learn

- macOS `open` waits for Gatekeeper's question: open in the background and
  click Open (it can come late). Apps are quarantined on purpose so the run
  sees what a download sees.
- The macOS runner screen is 1024×768 unless displayplacer sets 1600×1200;
  Windows takes `Set-DisplayResolution`. Vision skips short button labels on a
  big screen, so `ocr.swift` also reads overlapping tiles.
- A Chinese system language reaches apps on macOS but not system dialogs
  (they need a new login). Windows needs `--lang=zh-CN` for Electron and
  `Language.OCR~~~zh-CN` for OCR.
- Codex lives inside the ChatGPT desktop app (since 2026-07). No sign-in is
  needed on CC Switch's config; the welcome screens are skipped by their
  words. Windows: OpenAI's MSIX
  (`persistent.oaistatic.com/codex-app-prod/ChatGPT-x64.msix`), package
  `OpenAI.Codex`, exe from its manifest.
- CC Switch 4.0.48 shows a ten-step tour after the first import: the scripts
  press Skip. Claude Desktop takes Claude's own model names on a direct card
  (no route, its own labels: Opus 5.5…); other models need the route, and
  Claude's join them through Aggregation (+ under Available, Switch to
  Aggregation, confirm in the dialog, whose button has the page's words).
- Claude Desktop refuses to start with a debugging port, so it is read off
  the screen. CC Switch puts it in gateway mode (`Claude-3p`), no sign-in.
  Windows download: only `claude.ai/api/desktop/win32/x64/msix/latest/redirect`
  answers a script; the other addresses send a Cloudflare challenge. Under a
  Chinese input source Return doesn't send: click the send button.
- ComfyUI runs on a Linux runner on CPU from its manual install with the
  Manager (`--enable-manager`): its interface is the same web page Desktop
  shows. The new Nodes Manager has no Git URL install (the legacy UI needs
  `--enable-manager-legacy-ui` and `allow_git_url_install = true`), so until
  the Manager lists a pack it goes into custom_nodes (`install: clone`);
  locally the Manager installs flagged Registry versions too.
- Windows OCR splits short words off a line ("Hi!") and puts spaces between
  Chinese characters; `screen.mjs` joins them back.

- VS Code opens a new folder in Restricted Mode with only a banner, and Claude
  Code's extension doesn't load until Manage > Trust. The extension then asks
  for its own trust (Don't trust is the default button); unanswered, the panel
  sits on "Starting Claude Code…" for good. On Windows that question is a
  system dialog DevTools can't see: `window.dialogStyle: custom` draws it in
  the window. The Chinese pack applies from VS Code's second start.

## Probes

`mac-claude-probe -f look=settings` / `claude-probe -f look=settings`
(2026-12-18): where a remote MCP server goes in Claude Desktop's gateway mode.
macOS 18.35: Settings > Customize > Connectors shows only an "Add your first
connectors" card, no "+ Add" like claude.ai; Developer is "Local MCP servers"
(Edit config). Windows 19.39: Settings has no Customize at all (Account,
Usage, Appearance, Your Claude, Notifications, Privacy, Plugins, Code,
Desktop app, Developer). So the connector screens move between versions and
modes; /mcp shows only our consent page. CC Switch 4.0.58 (same day) cut the
card's "Routing" badge to "Rou…" (fixed in mac ccswitch.mjs) and the
"Claude Des…" sidebar click landed on Claude Code; `mac-claude` and
`claude` need that click fixed before the next /docs run. macOS runners
were unavailable twice that evening ("not acquired by Runner"); Windows ran.

`probe`, `explore`, `ccswitch-probe`, `mac-probe`, `mac-codex-probe`,
`mac-claude-probe`, `claude-probe`: one-off looks at a new app (what it shows,
what it writes), kept as starting points for the next one. `mac-codex-probe`
sends one message (`-f message=0`: none, free).

`claude -f flow=reimport` / `stack-reimport` (Windows, 2026-12-10, CC Switch
4.0.52): what a second Claude Desktop import does, for /docs/claude-desktop's
"new model" answer. It adds a second HaryAI card (not a replacement); the new
card takes over by Route here (routing) or Set as default in its ⋯ menu
(aggregation), the old one goes by Delete in its ⋯ menu, and Claude Desktop's
menu then has the model the first import lacked. `mac-claude-reimport` is the
same on macOS (routing only), not yet run (macOS runners were short).

`beeftv -f chat_check=look|send|send:<models>|send1:<models>` (2026-12-11,
BeefTV 2.9.4): chat models in a manual channel on BeefTV's default 接口格式,
for /zh/docs/beeftv's table (artifact `chat/results.json` and shots; `send` is
one 生成测试 per model, ~$0.01). BeefTV picks the first of Anthropic Messages /
OpenAI Responses in the gateway's `supported_endpoint_types` (the order varies
between reads for some models), never Chat Completions; both worked (GPT-6
Luna, DeepSeek V4.1 Flash on Responses, MiniMax M4, Claude Sonnet 5.5 on
Messages), so chat models keep the default.
