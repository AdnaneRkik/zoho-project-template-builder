// Tests the start gate in a real Zoho project: starts a task too early, checks it is put back with a note,
// then finishes what it waits for and starts it again.
// Usage: node try-gate.mjs "Conveyor line 3, South warehouse" "Deliver and unload"
import { all, zoho } from "./src/zoho.mjs";

const [PROJECT, TASK] = process.argv.slice(2);
const wait = (s) => new Promise((r) => setTimeout(r, s * 1000));
const project = (await all("/projects", "projects")).find((p) => p.name === PROJECT);
if (!project) { console.error(`No project called "${PROJECT}"`); process.exit(1); }
const path = `/projects/${project.id}/tasks`, id = Object.fromEntries((await zoho("GET", "/settings/global-statuses?module=tasks")).map((s) => [s.name, s.id]));
const task = (await all(path, "tasks")).find((t) => t.name === TASK);
if (!task) { console.error(`No task called "${TASK}"`); process.exit(1); }
const read = () => zoho("GET", `${path}/${task.id}`), set = (t, name) => zoho("PATCH", `${path}/${t}`, { status: { id: id[name] } });
const notes = async () => { const r = await zoho("GET", `${path}/${task.id}/comments`); return Array.isArray(r) ? r : r.comments || []; };

async function start(expected) {
  await set(task.id, "In Progress");
  let status;
  for (let i = 0; i < 8; i++) { await wait(2); status = (await read()).status.name; if (status !== "In Progress") break; }
  console.log(`${status === expected ? "ok  " : "DIFF"}  after starting it: ${status}, expected ${expected}`);
  if (status !== expected) process.exitCode = 1;
}
// Zoho refuses to close a task while an earlier one is open, so everything before it is done in order.
const links = async (t) => (await zoho("GET", `${path}/${t}`)).dependency_info?.predecessor || [];
const seen = new Set();
async function finish(t) { if (seen.has(t)) return; for (const p of await links(t)) await finish(p.id); await set(t, "Closed"); seen.add(t); }
async function begin(t) { for (const p of await links(t)) await (p.type === "SS" ? begin(p.id) : finish(p.id)); await set(t, "In Progress"); await wait(6); }

await start("Open");
await wait(3);
console.log("      note: " + ((await notes()).at(-1)?.comment || "none"));
for (const p of await links(task.id)) await (p.type === "SS" ? begin(p.id) : finish(p.id));
console.log(`      finished the tasks it waits for (${seen.size})`);
await start("In Progress");
