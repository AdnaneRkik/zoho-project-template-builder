// Reads the template table, looks for mistakes, and works out the dates. No Zoho needed.
// Excel in Europe writes semicolons between the columns, and older versions do not save as UTF-8. Both are read here.
export function decode(bytes) {
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) throw new Error("This is an Excel workbook. Save it as CSV first (File, Save as, CSV).");
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { return new TextDecoder("windows-1252").decode(bytes); }
}

export function readCsv(text) {
  const top = text.split("\n", 1)[0].replace(/"[^"]*"/g, ""), count = (c) => top.split(c).length;
  const between = [",", ";", "\t"].reduce((a, b) => (count(b) > count(a) ? b : a));
  const rows = [[""]]; let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i], row = rows[rows.length - 1];
    if (quoted) { if (c === '"' && text[i + 1] === '"') { row[row.length - 1] += '"'; i++; } else if (c === '"') quoted = false; else row[row.length - 1] += c; }
    else if (c === '"') quoted = true;
    else if (c === between) row.push("");
    else if (c === "\n") rows.push([""]);
    else if (c !== "\r") row[row.length - 1] += c;
  }
  const [head = [], ...body] = rows.filter((r) => r.some((x) => x.trim()));
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h.trim().replace(/^\uFEFF/, ""), (r[i] || "").trim()])));
}

// "B2 SS+2; C1" means: 2 workdays after B2 has started, and after C1 is finished.
export function readLinks(text) {
  return text.split(";").map((x) => x.trim()).filter(Boolean).map((x) => {
    const m = x.match(/^(\S+?)(?:\s+(FS|SS))?(?:\s*\+\s*(\d+))?$/);
    if (!m) throw new Error(`"${x}" is not a valid link`);
    return { from: m[1], type: m[2] || "FS", lag: Number(m[3] || 0) };
  });
}

// "change" can give a task another number of days, for example { "Equipment is being made": 40 }.
export function readPlan(text, change = {}) {
  const problems = [], tasks = [], rows = readCsv(text);
  if (!rows.length) return { problems: ["The table has no tasks"], tasks };
  const missing = ["Phase", "Task list", "ID", "Task", "Responsible", "Workdays", "Starts after"].filter((c) => !(c in rows[0]));
  if (missing.length) return { problems: missing.map((c) => `The column "${c}" is missing`), tasks };
  rows.forEach((r, i) => {
    const line = i + 2, days = Number(change[r.Task] ?? r.Workdays);
    let links = [];
    try { links = readLinks(r["Starts after"] || ""); } catch (e) { problems.push(`Line ${line}: ${e.message}`); }
    for (const c of ["Phase", "Task list", "ID", "Task", "Responsible"]) if (!r[c]) problems.push(`Line ${line}: ${c} is empty`);
    if (!Number.isInteger(days) || days < 1) problems.push(`Line ${line}: Workdays must be a whole number from 1`);
    if (tasks.some((t) => t.id === r.ID)) problems.push(`Line ${line}: ${r.ID} is used twice`);
    // The check finds tasks by name, and in Zoho two tasks with one name are hard to tell apart.
    const same = r.Task && tasks.find((t) => t.name === r.Task);
    if (same) problems.push(`Line ${line}: the task name "${r.Task}" is already on line ${same.line}`);
    for (const l of new Set(links.map((x) => x.from))) if (links.filter((x) => x.from === l).length > 1) problems.push(`Line ${line}: ${r.ID} has two links to ${l}`);
    tasks.push({ line, phase: r.Phase, list: r["Task list"], id: r.ID, name: r.Task, who: r.Responsible, days, links, proof: r["Proof needed"] || "" });
  });
  const byId = new Map(tasks.map((t) => [t.id, t]));
  for (const t of tasks) for (const l of t.links) if (!byId.has(l.from)) problems.push(`Line ${t.line}: ${t.id} starts after ${l.from}, which does not exist`);
  if (problems.length) return { problems, tasks };

  // Day 0 is the first workday of the project. Every task starts as early as its links allow.
  const busy = new Set();
  const place = (t) => {
    if (t.start !== undefined) return;
    if (busy.has(t.id)) throw new Error(`${t.id} waits for itself`);
    busy.add(t.id);
    t.links.forEach((l) => place(byId.get(l.from)));
    t.start = Math.max(0, ...t.links.map((l) => { const p = byId.get(l.from); return (l.type === "SS" ? p.start : p.start + p.days) + l.lag; }));
    t.end = t.start + t.days - 1;
    busy.delete(t.id);
  };
  try { tasks.forEach(place); } catch (e) { problems.push(e.message); }
  return { problems, tasks, workdays: Math.max(...tasks.map((t) => t.end)) + 1 };
}

const iso = (d) => d.toISOString().slice(0, 10);
const weekend = (d) => [0, 6].includes(d.getUTCDay());
export function workday(first, n) {
  const d = new Date(`${first}T12:00:00Z`);
  while (weekend(d)) d.setUTCDate(d.getUTCDate() + 1);
  for (; n > 0; n--) do d.setUTCDate(d.getUTCDate() + 1); while (weekend(d));
  return iso(d);
}
// The opposite: how many workdays after the first day is this date?
export function workdaysBetween(first, date) {
  let n = 0; const d = new Date(`${workday(first, 0)}T12:00:00Z`);
  while (iso(d) < date) { d.setUTCDate(d.getUTCDate() + 1); if (!weekend(d)) n++; }
  return n;
}
