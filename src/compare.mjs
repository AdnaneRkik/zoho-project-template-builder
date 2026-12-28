// Compares a Zoho project with the plan, task by task. Returns what is different, in plain words.
import { workday } from "./plan.mjs";

// Zoho returns some characters as web code, for example &#39; for an apostrophe.
const read = (s) => String(s ?? "").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(n)).replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const text = (x) => (x === undefined || x === null || x === "" ? "nothing" : read(x));
const days = (n) => `${n} ${Number(n) === 1 ? "day" : "days"}`;
export function localDate(time, zone) { return time ? new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(time)) : ""; }

export function compare(plan, tasks, { firstDay, zone, lists }) {
  const checks = { Tasks: [0, 0], "Phase and task list": [0, 0], "Start and end date": [0, 0], Duration: [0, 0], Responsible: [0, 0], "Proof needed": [0, 0], Links: [0, 0] }, differences = [];
  const look = (group, name, want, got) => { checks[group][1]++; if (text(want) === text(got)) checks[group][0]++; else differences.push(`${name}: ${group.toLowerCase()} should be ${text(want)}, Zoho has ${text(got)}`); };
  const byName = new Map(tasks.map((t) => [read(t.name), t])), nameOf = new Map(tasks.map((t) => [t.id, read(t.name)])), taskName = new Map(plan.tasks.map((t) => [t.id, t.name]));
  for (const t of plan.tasks) {
    const z = byName.get(t.name);
    look("Tasks", t.name, "there", z ? "there" : "missing");
    if (!z) continue;
    look("Phase and task list", t.name, `${t.phase} / ${t.list}`, `${z.milestone?.name} / ${z.tasklist?.name}`);
    look("Start and end date", t.name, `${workday(firstDay, t.start)} to ${workday(firstDay, t.end)}`, `${localDate(z.start_date, zone)} to ${localDate(z.end_date, zone)}`);
    look("Duration", t.name, days(t.days), z.duration?.type === "days" ? days(z.duration.value) : `${z.duration?.value} ${z.duration?.type}`);
    look("Responsible", t.name, t.who, z.responsible);
    look("Proof needed", t.name, t.proof, z.proof_needed);
    const show = (from, type, lag) => `${from} ${type}${Number(lag) ? `+${Number(lag)}` : ""}`;
    look("Links", t.name, t.links.map((l) => show(taskName.get(l.from), l.type, l.lag)).sort().join(", "),
      (z.dependency_info?.predecessor || []).map((p) => show(nameOf.get(p.id), p.type, p.lag?.value)).sort().join(", "));
  }
  if (lists) {
    checks["Order of the lists"] = [0, 0];
    look("Order of the lists", "Project", [...new Set(plan.tasks.map((t) => `${t.phase} / ${t.list}`))].join(", "), lists.map((l) => `${read(l.milestone?.name)} / ${read(l.name)}`).join(", "));
  }
  for (const z of tasks) if (!plan.tasks.some((t) => t.name === read(z.name))) differences.push(`${read(z.name)}: in Zoho, but not in template.csv`);
  return { checks, differences };
}
