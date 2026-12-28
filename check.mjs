// Starts a real project from the template and compares it with template.csv, task by task.
// Usage: node check.mjs "Conveyor installation" 2027-03-01 "Name of the test project"
import { readFileSync } from "node:fs";
import { all, templates, timeZone, zoho } from "./src/zoho.mjs";
import { decode, readPlan } from "./src/plan.mjs";
import { compare } from "./src/compare.mjs";

const [NAME = "Conveyor installation", FIRST = "2027-03-01", TEST = `Test of ${NAME}, ${FIRST}`] = process.argv.slice(2);
const plan = readPlan(decode(readFileSync(new URL("template.csv", import.meta.url))));
const stop = (m) => { console.error(m); process.exit(1); };
if (plan.problems.length) stop("Fix template.csv first:\n- " + plan.problems.join("\n- "));

const template = (await templates()).find((t) => t.name === NAME);
if (!template) stop(`No template called "${NAME}". Run build.mjs first.`);
// Copying a template that Zoho is still filling gives an empty project, without an error. So count first.
const inside = (await all(`/projects/${template.id}/tasks`, "tasks")).length;
if (inside !== plan.tasks.length) stop(`The template has ${inside} tasks, template.csv has ${plan.tasks.length}. Build it again.`);

const project = await zoho("POST", "/projects", { name: TEST, project_type: "active", start_date: FIRST, copy_from: template.id });
let tasks = [];
for (let i = 0; i < 20 && tasks.length < inside; i++) { await new Promise((r) => setTimeout(r, 3000)); tasks = await all(`/projects/${project.id}/tasks`, "tasks"); }
const full = [];
for (const t of tasks) full.push(await zoho("GET", `/projects/${project.id}/tasks/${t.id}`));

const { checks, differences } = compare(plan, full, { firstDay: FIRST, zone: await timeZone(), lists: await all(`/projects/${project.id}/tasklists`, "tasklists") });
console.log(`"${TEST}" started from the template on ${FIRST}\n`);
for (const [what, [ok, of]] of Object.entries(checks)) console.log(`${ok === of ? "ok  " : "DIFF"}  ${what.padEnd(20)} ${ok} of ${of}`);
if (differences.length) { console.log("\n- " + differences.join("\n- ")); process.exitCode = 1; }
