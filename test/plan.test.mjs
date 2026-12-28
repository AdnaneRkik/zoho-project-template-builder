// No Zoho needed: node --test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { decode, readCsv, readLinks, readPlan, workday, workdaysBetween } from "../src/plan.mjs";
import { compare, localDate } from "../src/compare.mjs";

const head = "Phase,Task list,ID,Task,Responsible,Workdays,Starts after,Proof needed\n";
const real = readFileSync(new URL("../template.csv", import.meta.url), "utf8");
const problems = (rows) => readPlan(head + rows).problems.join("; ");

test("the real table has no mistakes", () => {
  const p = readPlan(real);
  assert.deepEqual(p.problems, []);
  assert.equal(p.tasks.length, 31);
  assert.equal(p.workdays, 91);
});
test("quotes, commas and an Excel mark at the start are read well", () => {
  assert.deepEqual(readCsv('\uFEFFA,B\r\n"x, ""y""",2\r\n'), [{ A: 'x, "y"', B: "2" }]);
});
test("links: after the end, after the start, with waiting days", () => {
  assert.deepEqual(readLinks("A1; B2 SS+2; C3 FS+10"), [{ from: "A1", type: "FS", lag: 0 }, { from: "B2", type: "SS", lag: 2 }, { from: "C3", type: "FS", lag: 10 }]);
  assert.throws(() => readLinks("A1 later"));
});
test("mistakes in the table are found before anything goes to Zoho", () => {
  assert.match(problems("P,L,A1,One,Me,1,Z9,"), /Z9, which does not exist/);
  assert.match(problems("P,L,A1,One,Me,1,A2,\nP,L,A2,Two,Me,1,A1,"), /waits for itself/);
  assert.match(problems("P,L,A1,One,Me,1,,\nP,L,A1,Two,Me,1,,"), /used twice/);
  assert.match(problems("P,L,A1,One,,0,,"), /Responsible is empty.*whole number/);
  assert.match(problems("P,L,A1,One,Me,1,,\nP,L,A2,One,Me,1,,"), /Line 3: the task name "One" is already on line 2/);
  assert.match(problems("P,L,A1,One,Me,1,,\nP,L,A2,Two,Me,1,A1; A1 SS+1,"), /A2 has two links to A1/);
  assert.match(problems(""), /no tasks/);
  assert.match(readPlan("").problems.join(), /no tasks/);
  assert.deepEqual(readPlan("Phase,Task list,ID,Task,Responsible,Workdays\nP,L,A,One,Me,1").problems, ['The column "Starts after" is missing']);
});
test("a file saved by Excel in Europe gives the same plan", () => {
  const european = readCsv(real).map((r) => Object.values(r).map((x) => `"${x.replaceAll('"', '""')}"`).join(";"));
  const text = [head.trim().replaceAll(",", ";"), ...european].join("\r\n");
  assert.deepEqual(readPlan(text), readPlan(real));
  assert.equal(decode(Uint8Array.from([0x43, 0x61, 0x66, 0xe9])), "Caf\u00e9");
  assert.equal(decode(new TextEncoder().encode("Caf\u00e9")), "Caf\u00e9");
  assert.throws(() => decode(Uint8Array.from([0x50, 0x4b, 3, 4])), /Save it as CSV/);
});
test("a task starts when its slowest link allows it", () => {
  const { tasks } = readPlan(head + "P,L,A,One,Me,5,,\nP,L,B,Two,Me,1,A SS+2,\nP,L,C,Three,Me,1,A FS+2; B,");
  assert.deepEqual(tasks.map((t) => [t.start, t.end]), [[0, 4], [2, 2], [7, 7]]);
});
test("workdays skip the weekend, and a Saturday start moves to Monday", () => {
  assert.equal(workday("2027-03-05", 1), "2027-03-08");
  assert.equal(workday("2027-03-06", 0), "2027-03-08");
  assert.equal(workdaysBetween("2027-03-05", "2027-03-08"), 1);
});
test("dates are read in the time zone of the Zoho account", () => {
  assert.equal(localDate("2027-02-28T23:00:00.000Z", "Europe/Madrid"), "2027-03-01");
});

// A small Zoho project as the API returns it, then the same project with things changed by hand.
const plan = readPlan(head + "P,L,A,Customer's visit,Buyer,1,,Photo\nP,L,B,Order,Buyer,2,A FS+2,Receipt");
const zoho = () => [
  { id: "1", name: "Customer&#39;s visit", milestone: { name: "P" }, tasklist: { name: "L" }, start_date: "2027-03-01T00:00:00Z", end_date: "2027-03-01T00:00:00Z", duration: { value: "1", type: "days" }, responsible: "Buyer", proof_needed: "Photo" },
  { id: "2", name: "Order", milestone: { name: "P" }, tasklist: { name: "L" }, start_date: "2027-03-04T00:00:00Z", end_date: "2027-03-05T00:00:00Z", duration: { value: "2", type: "days" }, responsible: "Buyer", proof_needed: "Receipt", dependency_info: { predecessor: [{ id: "1", type: "FS", lag: { value: "2", type: "days" } }] } },
];
const look = (change) => { const z = zoho(); change(z); return compare(plan, z, { firstDay: "2027-03-01", zone: "UTC" }).differences.join("; "); };
test("the check is quiet when everything matches", () => assert.equal(look(() => {}), ""));
test("the check reports every kind of change", () => {
  assert.match(look((z) => { z[1].start_date = "2027-03-05T00:00:00Z"; }), /Order: start and end date/);
  assert.match(look((z) => { z[1].duration.value = "4"; }), /Order: duration should be 2 days, Zoho has 4 days/);
  assert.match(look((z) => { z[1].responsible = null; }), /Order: responsible should be Buyer, Zoho has nothing/);
  assert.match(look((z) => { z[1].proof_needed = ""; }), /proof needed should be Receipt/);
  assert.match(look((z) => { z[1].tasklist.name = "M"; }), /phase and task list/);
  assert.match(look((z) => { delete z[1].dependency_info; }), /Order: links should be Customer's visit FS\+2, Zoho has nothing/);
  assert.match(look((z) => z.pop()), /Order: tasks should be there, Zoho has missing/);
  assert.match(look((z) => z.push({ id: "3", name: "Extra" })), /Extra: in Zoho, but not in template.csv/);
});
test("the check notices task lists in the wrong order", () => {
  const two = readPlan(head + "P,L,A,One,Me,1,,\nP,M,B,Two,Me,1,,");
  const lists = [{ name: "M", milestone: { name: "P" } }, { name: "L", milestone: { name: "P" } }];
  const ask = (l) => compare(two, [], { firstDay: "2027-03-01", zone: "UTC", lists: l }).differences.join("; ");
  assert.match(ask(lists), /order of the lists should be P \/ L, P \/ M, Zoho has P \/ M, P \/ L/);
  assert.doesNotMatch(ask(lists.reverse()), /order of the lists/);
});
test("a longer task moves the ones behind it, and only those", () => {
  const rows = head + "P,L,A,One,Me,2,,\nP,L,B,Two,Me,1,A,\nP,L,C,Three,Me,1,,";
  assert.deepEqual(readPlan(rows, { One: 5 }).tasks.map((x) => x.start), [0, 5, 0]);
});
test("with more than one portal, nothing is built until one is chosen", async () => {
  process.env.ZOHO_REFRESH_TOKEN ||= "not used";
  const { choosePortal } = await import("../src/zoho.mjs"), two = [{ id: 1, portal_name: "Sales" }, { id: 2, portal_name: "Works" }];
  assert.equal(choosePortal([two[0]]).id, 1);
  assert.equal(choosePortal(two, "2").id, 2);
  assert.throws(() => choosePortal(two), /1 \(Sales\), 2 \(Works\)/);
  assert.throws(() => choosePortal(two, "9"), /Set ZOHO_PORTAL/);
});
