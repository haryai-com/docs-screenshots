// osascript -l JavaScript scripts/mac/ax.js <process> <text> [text...]
// Prints JSON: every element in the process's front window whose title,
// name, description or value holds one of the texts, with its role and box
// (screen points). Used to find what to click and what to mark on macOS,
// where the app's web view has no DevTools port.
function run(argv) {
  const [procName, ...texts] = argv;
  const se = Application("System Events");
  const proc = se.processes.byName(procName);
  const win = proc.windows[0];
  const out = [];
  const items = win.entireContents();
  for (const el of items) {
    let label = "";
    try { label = [el.name(), el.description(), el.title ? el.title() : "", String(el.value() ?? "")].filter(Boolean).join(" | "); } catch (e) { continue; }
    if (!texts.some((t) => label.includes(t))) continue;
    let role = "", pos = null, size = null;
    try { role = el.role(); pos = el.position(); size = el.size(); } catch (e) {}
    out.push({ role, label: label.slice(0, 120), x: pos && pos[0], y: pos && pos[1], width: size && size[0], height: size && size[1] });
  }
  return JSON.stringify(out);
}
