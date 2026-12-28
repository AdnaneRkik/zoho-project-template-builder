// Lists the task statuses of the Zoho account with their ids. start-gate.dg needs the id of "Open".
import { zoho } from "./src/zoho.mjs";
for (const s of await zoho("GET", "/settings/global-statuses?module=tasks")) console.log(s.id, s.name);
