# Output of the tests

From the Zoho Projects trial account, December 28, 2026, copied from the terminal.

A project started from the template on a Monday (`node check.mjs`):
```
"Lag test C" started from the template on 2027-03-01

ok    Tasks                31 of 31
ok    Phase and task list  31 of 31
ok    Start and end date   31 of 31
ok    Duration             31 of 31
ok    Responsible          31 of 31
ok    Proof needed         31 of 31
ok    Links                31 of 31
ok    Order of the lists   1 of 1
```
The equipment takes 10 workdays longer (`node delay.mjs`):
```
"Equipment is being made" now takes 40 days: 15 later tasks moved, the project ends on 2027-07-19 instead of 2027-07-05
ok    31 of 31 tasks are on the date the plan gives
```
The same test before the fix, one visit was a day late:
```
DIFF  30 of 31 tasks are on the date the plan gives
- Check-up visit after a month: start and end date should be 2027-07-19 to 2027-07-19, Zoho has 2027-07-20 to 2027-07-20
```
A task is started before the tasks it waits for are done, then again after they are done (`node try-gate.mjs`):
```
ok    after starting it: Open, expected Open
      note: Not ready to start, so I put this task back to Open. Still waiting for: Check the delivery against the order (Buyer), Site walk: area, power and access are ready (Site lead).
      finished the tasks it waits for (15)
ok    after starting it: In Progress, expected In Progress
```
