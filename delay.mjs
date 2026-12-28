// Makes one task longer in a running project and checks that Zoho moves everything behind it, as the plan says.
// Usage: node delay.mjs "Conveyor line 2, North warehouse" "Equipment is being made" 40
import { readFileSync } from "node:fs";
import { all, timeZone, zoho } from "./src/zoho.mjs";
import { decode, readPlan } from "./src/plan.mjs";
import { compare, localDate } from "./src/compare.mjs";

const [PROJECT, TASK, DAYS] = process.argv.slice(2);
const stop = (m) => { console.error(m); process.exit(1); };
const plan = readPlan(decode(readFileSync(new URL("template.csv", import.meta.url))), { [TASK]: DAYS });
if (plan.problems.length) stop(plan.problems.join("\n"));
const project = (await all("/projects", "projects")).find((p) => p.name === PROJECT);
if (!project) stop(`No project called "${PROJECT}"`);
const path = `/projects/${project.id}/tasks`, zone = await timeZone();
const before = await all(path, "tasks"), task = before.find((t) => t.name === TASK);
if (!task) stop(`No task called "${TASK}"`);

await zoho("PATCH", `${path}/${task.id}`, { duration: { value: String(DAYS), type: "days" } });
await new Promise((r) => setTimeout(r, 5000));
const after = await all(path, "tasks"), full = [];
for (const t of after) full.push(await zoho("GET", `${path}/${t.id}`));
const start = new Map(before.map((t) => [t.id, t.start_date]));
const last = (l) => l.map((t) => localDate(t.end_date, zone)).sort().at(-1);
console.log(`"${TASK}" now takes ${DAYS} days: ${after.filter((t) => t.start_date !== start.get(t.id)).length} later tasks moved, the project ends on ${last(after)} instead of ${last(before)}`);
const { checks, differences } = compare(plan, full, { firstDay: localDate(project.start_date, zone), zone });
const [ok, of] = checks["Start and end date"];
console.log(`${differences.length ? "DIFF" : "ok  "}  ${ok} of ${of} tasks are on the date the plan gives`);
if (differences.length) { console.log("- " + differences.join("\n- ")); process.exitCode = 1; }
