// Builds the project template in Zoho Projects from template.csv.
// Usage: node build.mjs "Conveyor installation"
import { readFileSync } from "node:fs";
import { all, templates, zoho } from "./src/zoho.mjs";
import { decode, readPlan } from "./src/plan.mjs";

const NAME = process.argv[2] || "Conveyor installation";
const LAYOUT = "Installation task";
const plan = readPlan(decode(readFileSync(new URL("template.csv", import.meta.url))));
if (plan.problems.length) { console.error("Fix template.csv first:\n- " + plan.problems.join("\n- ")); process.exit(1); }

const taken = [...(await all("/projects", "projects")), ...(await templates())].find((p) => p.name === NAME);
if (taken) { console.error(`"${NAME}" already exists in Zoho. Rename or delete it there, or use another name. Nothing was changed.`); process.exit(1); }

// Task layout with the two extra fields. Made once, then reused.
let layout = (await zoho("GET", "/settings/layouts?module=tasks")).find((l) => l.name === LAYOUT);
if (!layout) {
  const standard = await zoho("GET", "/settings/layouts/default-layout?module=tasks");
  layout = await zoho("POST", "/settings/layouts", { module: "tasks", name: LAYOUT, type: "public", reference: { id: standard.id } });
  await zoho("POST", `/settings/layouts/${layout.id}/bulk-fields`, { module: "tasks", section: { name: "Installation" }, fields: [
    { display_name: "Responsible", field_type: "picklist", options: [...new Set(plan.tasks.map((t) => t.who))] },
    { display_name: "Proof needed", field_type: "singleline" },
  ] });
}

// A template has no calendar dates. Tasks say how many workdays after the start they begin.
// (With a start date on the template, Zoho refuses every task.)
const project = await zoho("POST", "/projects", {
  name: NAME, project_type: "template",
  description: "Built from template.csv. Change the table and build again, or change the template here.",
  sub_module_settings: { sub_module_layouts_configuration: { tasks: { id: layout.id } } },
});
const P = `/projects/${project.id}`, ids = { lists: {}, tasks: {} };
console.log(`Template "${NAME}" created`);

const phases = {};
for (const phase of [...new Set(plan.tasks.map((t) => t.phase))]) phases[phase] = (await zoho("POST", `${P}/phases`, { name: phase })).id;
// Zoho shows the newest task list on top, so the last one is made first.
for (const key of [...new Set(plan.tasks.map((t) => `${t.phase}/${t.list}`))].reverse()) {
  const { phase, list } = plan.tasks.find((t) => `${t.phase}/${t.list}` === key);
  ids.lists[key] = (await zoho("POST", `${P}/tasklists`, { name: list, milestone: { id: phases[phase] } })).id;
}
for (const t of plan.tasks) {
  const r = await zoho("POST", `${P}/tasks`, {
    name: t.name, tasklist: { id: ids.lists[`${t.phase}/${t.list}`] },
    start_after: { value: String(t.start), unit: "days" }, duration: { value: String(t.days), type: "days" },
    responsible: t.who, proof_needed: t.proof,
  });
  ids.tasks[t.id] = r.id;
}
let links = 0;
for (const t of plan.tasks) for (const l of t.links) {
  await zoho("POST", `${P}/tasks/dependency`, { predecessor_task: { id: ids.tasks[l.from] }, successor_task: { id: ids.tasks[t.id] }, dependency_type: l.type, ...(l.lag ? { lag: { value: String(l.lag), type: "days" } } : {}) });
  links++;
}
// Zoho counts waiting days in two ways. "After B, wait 10" starts on the 10th workday when the link is made,
// but leaves 10 full days in between as soon as something moves. The second one is what the table means,
// so the start of those tasks, and of everything behind them, is set again after linking.
const again = new Set(), inOrder = [...plan.tasks].sort((a, b) => a.start - b.start);
for (const t of inOrder) if (t.links.some((l) => (l.type === "FS" && l.lag) || again.has(l.from))) again.add(t.id);
for (const t of inOrder.filter((t) => again.has(t.id))) {
  await zoho("PATCH", `${P}/tasks/${ids.tasks[t.id]}`, { start_after: { value: String(t.start), unit: "days" }, duration: { value: String(t.days), type: "days" } });
}
console.log(`${plan.tasks.length} tasks and ${links} links created. Now run: node check.mjs "${NAME}"`);
