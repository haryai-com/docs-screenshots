// Prints, for one recorded chat request of the dsh-audio workflow, the tools
// Harness offered and any tool results it sent back.
import { readFileSync } from "node:fs";
const file = process.argv[2];
const body = JSON.parse(readFileSync(file, "utf8")).body ?? {};
const tools = (body.tools ?? []).map((t) => t.function?.name).filter(Boolean);
if (tools.length) console.log(file, "tools:", tools.join(","));
for (const m of (body.messages ?? []).filter((m) => m.role === "tool")) console.log(file, "tool result:", JSON.stringify(m.content).slice(0, 700));
