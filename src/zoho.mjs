// A small client for the Zoho Projects API (v3). Keys come from the environment or from a private file.
import { readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";

const file = process.env.ZOHO_KEYS || `${homedir()}/.zoho-projects-demo.json`;
const saved = () => { try { return JSON.parse(readFileSync(file, "utf8")); } catch { console.error("No Zoho keys found. Set ZOHO_CLIENT_ID, ZOHO_CLIENT_SECRET and ZOHO_REFRESH_TOKEN, see \"Run it\" in the README."); process.exit(1); } };
const keys = process.env.ZOHO_REFRESH_TOKEN
  ? { client_id: process.env.ZOHO_CLIENT_ID, client_secret: process.env.ZOHO_CLIENT_SECRET, refresh_token: process.env.ZOHO_REFRESH_TOKEN, accounts: process.env.ZOHO_ACCOUNTS || "https://accounts.zoho.com", api: process.env.ZOHO_API || "https://projects.zoho.com" }
  : saved();

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let token, portal;

// Zoho only allows a few logins in ten minutes, so the one-hour pass is kept in a private file and reused.
const passFile = `${homedir()}/.zoho-projects-pass.json`;
async function login(fresh) {
  try { const p = JSON.parse(readFileSync(passFile, "utf8")); if (!fresh && p.client === keys.client_id && p.until > Date.now()) { token = p.token; return; } } catch { /* no pass yet */ }
  const body = new URLSearchParams({ grant_type: "refresh_token", client_id: keys.client_id, client_secret: keys.client_secret, refresh_token: keys.refresh_token });
  const j = await (await fetch(`${keys.accounts}/oauth/v2/token`, { method: "POST", body })).json();
  if (!j.access_token) throw new Error(`Zoho did not accept the login: ${j.error}. "Access Denied" usually means too many logins, wait ten minutes.`);
  token = j.access_token;
  writeFileSync(passFile, JSON.stringify({ client: keys.client_id, token, until: Date.now() + 50 * 60000 }), { mode: 0o600 });
}

export async function call(method, path, body, tries = 3) {
  if (!token) await login();
  const res = await fetch(`${keys.api}/api/v3${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401 && tries === 3) { await login(true); return call(method, path, body, 2); }
  // Zoho allows 200 calls per endpoint in two minutes.
  if (res.status === 429 && tries) { await wait(30000); return call(method, path, body, tries - 1); }
  const text = await res.text();
  let data; try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text.slice(0, 300) }; }
  if (!res.ok) { const e = new Error(`${method} ${path}: ${res.status} ${JSON.stringify(data).slice(0, 400)}`); e.status = res.status; throw e; }
  return data;
}

// An account can have more than one portal. Then somebody has to say which one, so nothing is built in the wrong place.
export function choosePortal(list, wanted) {
  const found = wanted ? list.find((p) => String(p.id) === wanted) : list.length === 1 && list[0];
  if (!found) throw new Error(`Set ZOHO_PORTAL to one of these ids: ${list.map((p) => `${p.id} (${p.portal_name || p.name || p.org_name})`).join(", ")}`);
  return found;
}
async function myPortal() {
  if (!portal) { const p = await call("GET", "/portals"); portal = choosePortal(p.portals || p, process.env.ZOHO_PORTAL); }
  return portal;
}
export async function zoho(method, path, body) { return call(method, `/portal/${(await myPortal()).id}${path}`, body); }

export async function all(path, name) {
  const out = [];
  for (let page = 1; ; page++) {
    const r = await zoho("GET", `${path}${path.includes("?") ? "&" : "?"}page=${page}&per_page=100`);
    out.push(...(Array.isArray(r) ? r : r[name] || []));
    if (!(r.page_info?.has_next_page === true || r.page_info?.has_next_page === "true")) return out;
  }
}

// Templates are not in the normal project list, Zoho keeps them in a saved view.
export async function templates() {
  const { default_views } = await zoho("GET", "/projects/customview");
  const view = default_views.find((v) => /projtemp|template/i.test(v.name));
  return view ? all(`/projects?view_id=${view.custom_view_id}`, "projects") : [];
}
export async function timeZone() { return (await myPortal()).timezone; }
