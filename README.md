# Zoho project template builder

[![Tests](https://github.com/AdnaneRkik/zoho-project-template-builder/actions/workflows/tests.yml/badge.svg)](https://github.com/AdnaneRkik/zoho-project-template-builder/actions/workflows/tests.yml)

Builds a Zoho Projects template from a spreadsheet, then starts a real project from it and checks that every task came out right. It also adds an automation that stops a task from starting too early. Uses the Zoho Projects API, a Deluge function and plain Node, no packages to install.

Larkfield Conveyor is an example company.

![A project started from the template, in Zoho](public/gantt.png)

## The example
Larkfield installs conveyor lines. Every job has the same 31 tasks: handover from sales, drawings, purchasing, site readiness, installation, testing. They live in [template.csv](template.csv), so somebody who knows the work can change them in Excel. The [project page](https://adnaneautomations.com/demos/zoho-project-template/) opens your own version of that file, shows the mistakes and draws the plan. The file stays in the browser.

| Column | Meaning |
|---|---|
| Workdays | how long the task takes |
| Starts after | `B2; C1` = after both are finished. `B2 SS+2` = 2 workdays after B2 has started. `C2 FS+10` = leave 10 workdays after C2 |
| Responsible | the role, from a fixed list |
| Proof needed | what has to be there before the task counts as done |

## What it does
- **`build.mjs`** reads the table, reports mistakes (a link to a task that does not exist, two tasks waiting for each other, one name used twice), then creates the phases, task lists, tasks, fields and links as a template.
- **`check.mjs`** starts a project from the template and compares it with the table: dates, duration, responsible, proof, links and order.
- **`delay.mjs`** makes one task longer in a running project and checks that everything behind it lands on the right day.
- **`zoho/start-gate.dg`** is the automation. When somebody sets a task to In Progress while an earlier one is open, it goes back to Open with a note that says what is missing and who has it. `try-gate.mjs` tests it in a real project.

![A task that was started too early](public/blocked.png)

## Results
Tested in a Zoho Projects trial account on December 28, 2026 ([output](results.md)):

| Test | Result |
|---|---|
| Project started on a Monday | 31 of 31 tasks right |
| Project started on a Wednesday | 31 of 31 tasks right |
| Equipment 10 workdays late | 15 later tasks moved, 31 of 31 on the right date |
| One task changed in the template on purpose | found, with the task and the field |
| Task started too early | put back to Open with a note, allowed once the earlier tasks were done |

The output file holds the Monday start, the delay and the start gate. The Wednesday start and the changed task are not in it.

## What Zoho does that you would not expect
- **Waiting days are counted in two ways.** When a link is made, "wait 21 days" means the 21st workday after. When something moves later, it means 21 full days in between. A template can look right on day one and slip by a day at the first delay. The builder sets the start again after linking, so both agree.
- **An early start is allowed.** Zoho refused to close a task while an earlier one was open, but let anybody start it. That is why the start gate exists.
- **A template that is still being filled can be copied.** The result is an empty project and no error, so `check.mjs` counts the tasks first.
- **The newest task list is shown on top.** Made in the normal order, the template reads backwards.
- **A template with a start date refuses its tasks.** Leave the date out and give each task a number of workdays after the start.

## Run it
The tests need no Zoho account:
```
npm test
```
For the rest, create a Self Client in the [Zoho API console](https://api-console.zoho.com) and set `ZOHO_CLIENT_ID`, `ZOHO_CLIENT_SECRET` and `ZOHO_REFRESH_TOKEN`. Outside the US also set `ZOHO_ACCOUNTS` and `ZOHO_API`, for example `https://accounts.zoho.eu` and `https://projects.zoho.eu`. With more than one portal, set `ZOHO_PORTAL` to the id of the right one. Scopes: `ZohoProjects.portals.READ`, `projects.ALL`, `milestones.ALL`, `tasklists.ALL`, `tasks.ALL` and `custom_fields.ALL`.
```
node build.mjs "Conveyor installation"
node check.mjs "Conveyor installation" 2027-03-01 "Conveyor line 2"
node delay.mjs "Conveyor line 2" "Equipment is being made" 40
```
For the start gate: create a connection called `startgate` in Zoho, paste `zoho/start-gate.dg` into a custom function for tasks, put in the id from `node statuses.mjs`, and call it from a workflow rule on Status = In Progress. Then run `node try-gate.mjs "Conveyor line 2" "Deliver and unload"`.

![The rule in Zoho](public/rule.png)

## Limits
- Saturday and Sunday are the days off. Public holidays and other work weeks are not in the plan yet.
- Responsible is a role. People are assigned when a project starts.
- The start gate reacts a few seconds after the change, it does not block the button.
- The builder makes a new template. It does not update one that is already in use.
- Workflow rules and custom functions need a Zoho Projects plan that includes them.
