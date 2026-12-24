// Subscriptions calendar on Cloudflare Workers + D1.
// - Web app (static, ./public) + its private /api, protected by a passcode session cookie.
// - AI connector for ChatGPT / Claude / Gemini: MCP at /mcp/<api-key> and REST at /v1 (Bearer <api-key>), OpenAPI at /openapi.json.
import CATALOG from "./catalog.json";

const CYCLES = ["monthly", "yearly", "weekly"];
const FIELDS = ["name", "plan", "price", "cycle", "start", "url", "category", "notes"];
const COOKIE = "subcal_session";
const DAY = 864e5;

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS subs (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, plan TEXT DEFAULT '', price REAL NOT NULL,
    cycle TEXT NOT NULL DEFAULT 'monthly', start TEXT NOT NULL, url TEXT DEFAULT '',
    category TEXT DEFAULT '', notes TEXT DEFAULT '', added_by TEXT DEFAULT 'You',
    reviewed INTEGER DEFAULT 1, created_at REAL, updated_at REAL)`,
  `CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT)`,
  `CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, created REAL)`,
];

class StoreError extends Error {}

// ---------- small helpers ----------
const enc = new TextEncoder();
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
const b64url = buf => b64(buf).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const randomToken = n => b64url(crypto.getRandomValues(new Uint8Array(n)));
const sha256 = async s => b64(await crypto.subtle.digest("SHA-256", enc.encode(s)));
function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
async function hashPass(pass, salt) {
  const key = await crypto.subtle.importKey("raw", enc.encode(pass), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: Uint8Array.from(atob(salt), c => c.charCodeAt(0)), iterations: 100000 }, key, 256);
  return b64(bits);
}

const norm = s => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
function normUrl(u) {
  u = String(u || "").trim();
  if (!u) return "";
  return /^https?:\/\//i.test(u) ? u : "https://" + u;
}
function host(u) {
  try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; }
}

// ---------- dates (date-only math in UTC) ----------
const parseDate = s => { const [y, m, d] = s.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const isoDate = d => d.toISOString().slice(0, 10);
const daysIn = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
function validTz(tz) {
  try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true; } catch { return false; }
}
function todayIn(tz) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz || "UTC", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

function occurrences(sub, y, m) {
  const s = parseDate(sub.start);
  if (sub.cycle === "weekly") {
    const first = Date.UTC(y, m, 1), last = Date.UTC(y, m, daysIn(y, m));
    let t = s.getTime();
    if (t < first) t += Math.ceil((first - t) / DAY / 7) * 7 * DAY;
    const out = [];
    for (; t <= last; t += 7 * DAY) out.push(new Date(t));
    return out;
  }
  if (y * 12 + m < s.getUTCFullYear() * 12 + s.getUTCMonth()) return [];
  if (sub.cycle === "yearly" && m !== s.getUTCMonth()) return [];
  return [new Date(Date.UTC(y, m, Math.min(s.getUTCDate(), daysIn(y, m))))];
}
function nextDue(sub, from) {
  let y = from.getUTCFullYear(), m = from.getUTCMonth();
  for (let i = 0; i < 400; i++) {
    for (const d of occurrences(sub, y, m)) if (d >= from) return d;
    if (++m === 12) { m = 0; y++; }
  }
  return null;
}
function toPublic(r, today) {
  const nd = nextDue(r, today);
  const monthly = r.cycle === "yearly" ? r.price / 12 : r.cycle === "weekly" ? r.price * 52 / 12 : r.price;
  return {
    id: r.id, name: r.name, plan: r.plan || "", price: r.price, cycle: r.cycle, start: r.start, url: r.url || "",
    category: r.category || "", notes: r.notes || "", added_by: r.added_by || "You", reviewed: !!r.reviewed,
    created_at: r.created_at, updated_at: r.updated_at,
    next_billing_date: nd ? isoDate(nd) : null, monthly_cost: Math.round(monthly * 100) / 100,
  };
}

// ---------- catalog ----------
function catalogMatch(name, url = "") {
  const n = norm(name), h = host(normUrl(url));
  return CATALOG.find(c => norm(c.name) === n)
    || (h && CATALOG.find(c => host(c.url) === h))
    || (n.length > 3 && CATALOG.find(c => n.includes(norm(c.name)) || norm(c.name).includes(n)))
    || null;
}
function searchCatalog(query = "", category = "", limit = 20) {
  const q = norm(query);
  const hits = CATALOG.filter(c => (!category || c.category.toLowerCase() === String(category).toLowerCase())
    && (!q || norm(c.name + c.plan + c.category + host(c.url)).includes(q)));
  hits.sort((a, b) => norm(b.name).startsWith(q) - norm(a.name).startsWith(q));
  return hits.slice(0, Math.max(1, Math.min(Number(limit) || 20, 300)));
}

function clean(data) {
  const out = {};
  for (const k of FIELDS) if (data[k] !== undefined && data[k] !== null && data[k] !== "") out[k] = data[k];
  if ("name" in out) {
    out.name = String(out.name).trim().slice(0, 80);
    if (!out.name) throw new StoreError("name is required");
  }
  if ("price" in out) {
    const p = Number(out.price);
    if (!Number.isFinite(p)) throw new StoreError("price must be a number");
    if (p < 0 || p > 100000) throw new StoreError("price must be between 0 and 100000");
    out.price = Math.round(p * 100) / 100;
  }
  if ("cycle" in out) {
    const c = String(out.cycle).trim().toLowerCase();
    out.cycle = { annual: "yearly", annually: "yearly", year: "yearly", month: "monthly", week: "weekly" }[c] || c;
    if (!CYCLES.includes(out.cycle)) throw new StoreError("billing_cycle must be one of monthly, yearly, weekly");
  }
  if ("start" in out) {
    const s = String(out.start).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || isNaN(parseDate(s)) || isoDate(parseDate(s)) !== s) throw new StoreError("next_billing_date must be YYYY-MM-DD");
    out.start = s;
  }
  if ("url" in out) out.url = normUrl(out.url).slice(0, 300);
  for (const k of ["plan", "category", "notes"]) if (k in out) out[k] = String(out[k]).trim().slice(0, k === "notes" ? 500 : 80);
  return out;
}

// ---------- storage ----------
let schemaReady = null;
class Store {
  constructor(db) { this.db = db; }
  init() {
    if (!schemaReady) schemaReady = this.db.batch(SCHEMA.map(s => this.db.prepare(s))).catch(e => { schemaReady = null; throw e; });
    return schemaReady;
  }
  async meta(k) {
    const r = await this.db.prepare("SELECT value FROM meta WHERE key=?").bind(k).first();
    return r ? r.value : null;
  }
  setMeta(k, v) {
    return this.db.prepare("INSERT INTO meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(k, String(v)).run();
  }
  bump() {
    return this.db.prepare("INSERT INTO meta(key,value) VALUES('version','1') ON CONFLICT(key) DO UPDATE SET value=CAST(value AS INTEGER)+1").run();
  }
  async version() { return Number(await this.meta("version") || 0); }
  async today() { return parseDate(todayIn(await this.meta("tz"))); }
  async apiKey() {
    const k = await this.meta("api_key");
    if (k) return k;
    await this.db.prepare("INSERT OR IGNORE INTO meta(key,value) VALUES('api_key',?)").bind("sk_sub_" + randomToken(24)).run();
    return this.meta("api_key");
  }
  async rotateKey() { await this.setMeta("api_key", "sk_sub_" + randomToken(24)); }

  async list() {
    const { results } = await this.db.prepare("SELECT * FROM subs ORDER BY created_at").all();
    const t = await this.today();
    return results.map(r => toPublic(r, t));
  }
  async get(id) {
    const r = await this.db.prepare("SELECT * FROM subs WHERE id=?").bind(id).first();
    return r ? toPublic(r, await this.today()) : null;
  }
  async add(data, addedBy = "You", dedupe = true) {
    const d = clean(data);
    if (!d.name) throw new StoreError("name is required");
    const cat = catalogMatch(d.name, d.url);
    if (cat) {
      d.url ??= cat.url;
      d.category ??= cat.category;
      if (d.price === undefined) { d.price = cat.price; d.plan ??= cat.plan; d.cycle ??= cat.cycle; }
    }
    if (d.price === undefined) throw new StoreError(`price is required ('${d.name}' is not in the catalog)`);
    d.cycle ??= "monthly";
    d.start ??= isoDate(await this.today());
    if (dedupe) {
      const n = norm(d.name), h = host(d.url || ""), p = norm(d.plan);
      const dup = (await this.list()).find(s => norm(s.name) === n || (h && p && host(s.url) === h && norm(s.plan) === p));
      if (dup) return [dup, false];
    }
    const by = String(addedBy || "You").slice(0, 40), now = Date.now() / 1000;
    const rec = { id: randomToken(8).replace(/[-_]/g, "x").slice(0, 10), plan: "", url: "", category: "", notes: "", ...d,
      added_by: by, reviewed: by === "You" ? 1 : 0, created_at: now, updated_at: now };
    const cols = Object.keys(rec);
    await this.db.prepare(`INSERT INTO subs(${cols.join(",")}) VALUES(${cols.map(() => "?").join(",")})`).bind(...Object.values(rec)).run();
    await this.bump();
    return [await this.get(rec.id), true];
  }
  async update(id, data) {
    if (!(await this.get(id))) throw new StoreError(`no subscription with id ${id}`);
    const d = clean(data);
    if ("reviewed" in data) d.reviewed = data.reviewed ? 1 : 0;
    if (Object.keys(d).length) {
      d.updated_at = Date.now() / 1000;
      await this.db.prepare(`UPDATE subs SET ${Object.keys(d).map(k => k + "=?").join(",")} WHERE id=?`).bind(...Object.values(d), id).run();
      await this.bump();
    }
    return this.get(id);
  }
  async remove(id) {
    const s = await this.get(id);
    if (!s) throw new StoreError(`no subscription with id ${id}`);
    await this.db.prepare("DELETE FROM subs WHERE id=?").bind(id).run();
    await this.bump();
    return s;
  }
  async clear() {
    await this.db.prepare("DELETE FROM subs").run();
    await this.bump();
  }
  async upcoming(days = 30) {
    days = Math.max(1, Math.min(Number(days) || 30, 366));
    const today = await this.today(), end = new Date(today.getTime() + days * DAY), out = [];
    for (const s of await this.list()) {
      let y = today.getUTCFullYear(), m = today.getUTCMonth();
      while (y * 12 + m <= end.getUTCFullYear() * 12 + end.getUTCMonth()) {
        for (const d of occurrences(s, y, m)) if (d >= today && d <= end)
          out.push({ date: isoDate(d), id: s.id, name: s.name, price: s.price, cycle: s.cycle, url: s.url });
        if (++m === 12) { m = 0; y++; }
      }
    }
    out.sort((a, b) => a.date.localeCompare(b.date));
    return { from: isoDate(today), to: isoDate(end), total: Math.round(out.reduce((a, x) => a + x.price, 0) * 100) / 100, charges: out };
  }
}

// ---------- responses ----------
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, PATCH, DELETE, OPTIONS",
  "access-control-allow-headers": "authorization, content-type, accept, mcp-protocol-version, mcp-session-id",
  "access-control-expose-headers": "mcp-session-id",
};
function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...headers } });
}
async function readJson(req) {
  try { const b = await req.json(); if (b && typeof b === "object") return b; } catch {}
  throw new StoreError("request body must be a JSON object");
}

// ---------- passcode sessions (web app) ----------
function getCookie(req, name) {
  const m = (req.headers.get("cookie") || "").match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return m ? m[1] : null;
}
function sessionCookie(token, url) {
  const secure = url.protocol === "https:" ? "; Secure" : "";
  return token
    ? `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000${secure}`
    : `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}
async function isAuthed(req, store) {
  const t = getCookie(req, COOKIE);
  if (!t) return false;
  return !!(await store.db.prepare("SELECT 1 FROM sessions WHERE token=?").bind(await sha256(t)).first());
}
async function newSession(store, url) {
  const t = randomToken(32);
  await store.db.prepare("INSERT INTO sessions(token, created) VALUES(?,?)").bind(await sha256(t), Date.now() / 1000).run();
  return { "set-cookie": sessionCookie(t, url) };
}

async function handleAuth(req, url, store) {
  const path = url.pathname;
  if (path === "/api/auth" && req.method === "GET")
    return json({ setup: !(await store.meta("pass_hash")), authed: await isAuthed(req, store) });
  if (path === "/api/auth/logout" && req.method === "POST") {
    const t = getCookie(req, COOKIE);
    if (t) await store.db.prepare("DELETE FROM sessions WHERE token=?").bind(await sha256(t)).run();
    return json({ ok: true }, 200, { "set-cookie": sessionCookie(null, url) });
  }
  if (req.method !== "POST") return json({ error: "Not found" }, 404);
  const { passcode } = await readJson(req);
  const pass = String(passcode || "");
  if (path === "/api/auth/setup") {
    if (pass.length < 4) throw new StoreError("Use at least 4 characters");
    const salt = b64(crypto.getRandomValues(new Uint8Array(16)));
    const hash = await hashPass(pass, salt);
    const r = await store.db.prepare("INSERT OR IGNORE INTO meta(key,value) VALUES('pass_hash',?)").bind(`${salt}:${hash}`).run();
    if (!r.meta.changes) return json({ error: "A passcode is already set. Log in instead." }, 409);
    return json({ ok: true }, 200, await newSession(store, url));
  }
  if (path === "/api/auth/login") {
    const stored = await store.meta("pass_hash");
    if (!stored) return json({ error: "No passcode set yet" }, 409);
    const fails = JSON.parse((await store.meta("login_fails")) || '{"n":0,"until":0}');
    if (Date.now() < fails.until) return json({ error: `Too many attempts. Try again in ${Math.ceil((fails.until - Date.now()) / 1000)}s.` }, 429);
    const [salt, hash] = stored.split(":");
    if (!safeEqual(await hashPass(pass, salt), hash)) {
      fails.n += 1;
      if (fails.n >= 5) fails.until = Date.now() + Math.min(3600, 30 * 2 ** (fails.n - 5)) * 1000;
      await store.setMeta("login_fails", JSON.stringify(fails));
      return json({ error: "Wrong passcode" }, 401);
    }
    await store.setMeta("login_fails", '{"n":0,"until":0}');
    return json({ ok: true }, 200, await newSession(store, url));
  }
  return json({ error: "Not found" }, 404);
}

// ---------- web app API ----------
async function connectInfo(store, origin) {
  const key = await store.apiKey();
  return { public_url: origin, api_key: key, mcp_url: `${origin}/mcp/${key}`, openapi_url: `${origin}/openapi.json`, rest_base: `${origin}/v1` };
}

async function handleApi(req, url, store) {
  if (url.pathname === "/api/auth" || url.pathname.startsWith("/api/auth/")) return handleAuth(req, url, store);
  if (!(await isAuthed(req, store))) return json({ error: "auth" }, 401);
  const { pathname: p } = url, m = req.method;
  const sid = (p.match(/^\/api\/subs\/([^/]+)$/) || [])[1];
  if (p === "/api/state" && m === "GET") {
    const tz = url.searchParams.get("tz");
    if (tz && validTz(tz) && tz !== (await store.meta("tz"))) await store.setMeta("tz", tz);
    const v = await store.version();
    if (String(v) === url.searchParams.get("since")) return json({ version: v, changed: false });
    return json({ version: v, changed: true, subs: await store.list(), connect: await connectInfo(store, url.origin) });
  }
  if (p === "/api/catalog" && m === "GET") return json(CATALOG, 200, { "cache-control": "private, max-age=3600" });
  if (p === "/api/subs" && m === "POST") return json((await store.add(await readJson(req), "You", false))[0]);
  if (sid && m === "PUT") return json(await store.update(sid, await readJson(req)));
  if (sid && m === "DELETE") return json(await store.remove(sid));
  if (p === "/api/rotate-key" && m === "POST") { await store.rotateKey(); return json(await connectInfo(store, url.origin)); }
  if (p === "/api/clear" && m === "POST") { await store.clear(); return json({ ok: true }); }
  return json({ error: "Not found" }, 404);
}

// ---------- AI connector: shared tool logic ----------
const INSTRUCTIONS = `This server is the user's subscription calendar: every recurring charge they pay (AI tools, streaming, apps, memberships, utilities...).
Use it to keep the calendar complete. When you learn about a subscription the user pays for (from the conversation, emails, receipts,
bank statements, app stores) call list_subscriptions first, then add_subscription for anything missing. search_catalog returns typical
prices, plans and websites for ~280 well-known services, but any custom subscription can be added with its own name, price and URL.
Always pass added_by with your own product name (e.g. "ChatGPT", "Claude", "Gemini") so the user can review what you added.`;

const toStore = a => ({ name: a.name, price: a.price, cycle: a.billing_cycle, start: a.next_billing_date, url: a.url, plan: a.plan, category: a.category, notes: a.notes });

const SUB_PROPS = {
  name: { type: "string", description: 'Service name, e.g. "ChatGPT" or "Local gym"' },
  price: { type: "number", description: "Amount charged each billing cycle in USD. Optional only for catalog services (typical price is used)." },
  billing_cycle: { type: "string", enum: CYCLES, description: "Default monthly" },
  next_billing_date: { type: "string", description: "YYYY-MM-DD of the next (or a recent) charge; defaults to today" },
  url: { type: "string", description: "Website or app link the user can open to manage it" },
  plan: { type: "string" },
  category: { type: "string" },
  notes: { type: "string", description: "Where you found it, e.g. 'Receipt email from Oct 3'" },
};

const TOOLS = [
  { name: "list_subscriptions", description: "List every subscription on the user's calendar with price, billing cycle, next billing date, website and who added it.",
    inputSchema: { type: "object", properties: {} }, annotations: { readOnlyHint: true },
    run: (s) => s.list() },
  { name: "search_catalog", description: "Search ~280 well-known online subscriptions (AI, streaming, music, software, cloud, gaming, news, fitness, food, phone/internet...) for typical US price, plan, billing cycle, category and website. Empty query lists everything (filter with category).",
    inputSchema: { type: "object", properties: { query: { type: "string" }, category: { type: "string" }, limit: { type: "integer", default: 20 } } }, annotations: { readOnlyHint: true },
    run: (s, a) => searchCatalog(a.query, a.category, a.limit) },
  { name: "add_subscription", description: "Add a subscription to the user's calendar. Works for catalog services and custom ones. Duplicates are not created: if it already exists, the existing entry is returned with status \"already_exists\". Pass added_by with your product name (ChatGPT, Claude, Gemini...).",
    inputSchema: { type: "object", properties: { ...SUB_PROPS, added_by: { type: "string", description: "Your product name, e.g. ChatGPT, Claude, Gemini" } }, required: ["name"] },
    run: async (s, a) => { const [sub, created] = await s.add(toStore(a), a.added_by || "AI assistant"); return { status: created ? "added" : "already_exists", subscription: sub }; } },
  { name: "update_subscription", description: "Update fields of an existing subscription (use the id from list_subscriptions). Only the fields you pass change.",
    inputSchema: { type: "object", properties: { id: { type: "string" }, ...SUB_PROPS }, required: ["id"] },
    run: async (s, a) => ({ status: "updated", subscription: await s.update(a.id, toStore(a)) }) },
  { name: "remove_subscription", description: "Remove a subscription the user has cancelled (use the id from list_subscriptions).",
    inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] }, annotations: { destructiveHint: true },
    run: async (s, a) => ({ status: "removed", subscription: await s.remove(a.id) }) },
  { name: "upcoming_charges", description: "Charges due in the next `days` days (default 30), in date order, with the total.",
    inputSchema: { type: "object", properties: { days: { type: "integer", default: 30 } } }, annotations: { readOnlyHint: true },
    run: (s, a) => s.upcoming(a.days) },
];

// ---------- MCP (Streamable HTTP, stateless, JSON responses) ----------
const MCP_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];

async function rpc(msg, store) {
  if (!msg || msg.jsonrpc !== "2.0" || typeof msg.method !== "string")
    return { jsonrpc: "2.0", id: msg?.id ?? null, error: { code: -32600, message: "Invalid request" } };
  if (msg.id === undefined || msg.id === null) return null; // notification
  const ok = result => ({ jsonrpc: "2.0", id: msg.id, result });
  const err = (code, message) => ({ jsonrpc: "2.0", id: msg.id, error: { code, message } });
  const params = msg.params || {};
  switch (msg.method) {
    case "initialize":
      return ok({
        protocolVersion: MCP_VERSIONS.includes(params.protocolVersion) ? params.protocolVersion : MCP_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "Subscriptions calendar", version: "2.0.0" },
        instructions: INSTRUCTIONS,
      });
    case "ping": return ok({});
    case "tools/list": return ok({ tools: TOOLS.map(({ run, ...t }) => t) });
    case "tools/call": {
      const tool = TOOLS.find(t => t.name === params.name);
      if (!tool) return err(-32602, `Unknown tool: ${params.name}`);
      try {
        const data = await tool.run(store, params.arguments || {});
        return ok({ content: [{ type: "text", text: JSON.stringify(data, null, 2) }], isError: false });
      } catch (e) {
        if (!(e instanceof StoreError)) throw e;
        return ok({ content: [{ type: "text", text: JSON.stringify({ status: "error", error: e.message }) }], isError: true });
      }
    }
    default: return err(-32601, `Method not found: ${msg.method}`);
  }
}

async function handleMcp(req, store) {
  if (req.method === "GET") return new Response("Use POST (MCP Streamable HTTP, stateless).", { status: 405, headers: { allow: "POST", ...CORS } });
  if (req.method === "DELETE") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return new Response(null, { status: 405, headers: { allow: "POST", ...CORS } });
  let body;
  try { body = await req.json(); } catch { return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, 400, CORS); }
  const batch = Array.isArray(body);
  const out = (await Promise.all((batch ? body : [body]).map(m => rpc(m, store)))).filter(Boolean);
  if (!out.length) return new Response(null, { status: 202, headers: CORS });
  return json(batch ? out : out[0], 200, CORS);
}

// ---------- REST ----------
async function handleRest(req, url, store) {
  const { pathname: p } = url, m = req.method;
  const sid = (p.match(/^\/v1\/subscriptions\/([^/]+)$/) || [])[1];
  const q = k => url.searchParams.get(k) || "";
  if (p === "/v1/subscriptions" && m === "GET") return json(await store.list(), 200, CORS);
  if (p === "/v1/subscriptions" && m === "POST") {
    const b = await readJson(req);
    const [sub, created] = await store.add(toStore(b), b.added_by || "AI assistant");
    return json({ status: created ? "added" : "already_exists", subscription: sub }, 200, CORS);
  }
  if (sid && m === "PATCH") return json({ status: "updated", subscription: await store.update(sid, toStore(await readJson(req))) }, 200, CORS);
  if (sid && m === "DELETE") return json({ status: "removed", subscription: await store.remove(sid) }, 200, CORS);
  if (p === "/v1/catalog" && m === "GET") return json(searchCatalog(q("q"), q("category"), q("limit") || 20), 200, CORS);
  if (p === "/v1/upcoming" && m === "GET") return json(await store.upcoming(q("days") || 30), 200, CORS);
  return json({ error: "Not found" }, 404, CORS);
}

function openapi(origin) {
  const sub = { type: "object", properties: { id: { type: "string" }, ...SUB_PROPS, cycle: { type: "string" }, start: { type: "string" }, next_billing_date: { type: "string" }, added_by: { type: "string" }, reviewed: { type: "boolean" }, monthly_cost: { type: "number" } } };
  const result = { type: "object", properties: { status: { type: "string" }, subscription: { $ref: "#/components/schemas/Subscription" } } };
  const res = (schema, description = "OK") => ({ 200: { description, content: { "application/json": { schema } } } });
  const idParam = [{ name: "id", in: "path", required: true, schema: { type: "string" } }];
  const body = (ref) => ({ required: true, content: { "application/json": { schema: { $ref: ref } } } });
  return {
    openapi: "3.1.0",
    info: { title: "Subscriptions calendar API", version: "2.0.0",
      description: "Read and add to the user's subscription calendar. Before adding, list existing subscriptions to avoid duplicates (the API also refuses exact duplicates). Always set added_by to your product name." },
    servers: [{ url: origin }],
    security: [{ bearer: [] }],
    paths: {
      "/v1/subscriptions": {
        get: { operationId: "listSubscriptions", summary: "List all subscriptions", responses: res({ type: "array", items: { $ref: "#/components/schemas/Subscription" } }) },
        post: { operationId: "addSubscription", summary: "Add a subscription (catalog or custom)", requestBody: body("#/components/schemas/SubscriptionIn"), responses: res(result) },
      },
      "/v1/subscriptions/{id}": {
        patch: { operationId: "updateSubscription", summary: "Update a subscription", parameters: idParam, requestBody: body("#/components/schemas/SubscriptionPatch"), responses: res(result) },
        delete: { operationId: "removeSubscription", summary: "Remove a cancelled subscription", parameters: idParam, responses: res(result) },
      },
      "/v1/catalog": {
        get: { operationId: "searchCatalog", summary: "Search ~280 known services for typical prices and websites",
          parameters: [
            { name: "q", in: "query", required: false, schema: { type: "string" }, description: "Search text, e.g. 'netflix' or 'vpn'" },
            { name: "category", in: "query", required: false, schema: { type: "string" } },
            { name: "limit", in: "query", required: false, schema: { type: "integer", default: 20 } }],
          responses: res({ type: "array", items: { type: "object" } }) },
      },
      "/v1/upcoming": {
        get: { operationId: "upcomingCharges", summary: "Charges due in the next N days",
          parameters: [{ name: "days", in: "query", required: false, schema: { type: "integer", default: 30 } }], responses: res({ type: "object" }) },
      },
    },
    components: {
      securitySchemes: { bearer: { type: "http", scheme: "bearer" } },
      schemas: {
        Subscription: sub,
        SubscriptionIn: { type: "object", required: ["name"], properties: { ...SUB_PROPS, added_by: { type: "string", description: "Your product name, e.g. ChatGPT, Claude, Gemini" } } },
        SubscriptionPatch: { type: "object", properties: SUB_PROPS },
      },
    },
  };
}

// ---------- AI auth + routing ----------
async function handleAi(req, url, store) {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (url.pathname === "/openapi.json") return json(openapi(url.origin), 200, CORS);
  let token = null;
  const pm = url.pathname.match(/^\/mcp\/([^/]+)\/?$/);
  if (pm) token = decodeURIComponent(pm[1]);
  const auth = req.headers.get("authorization") || "";
  if (!token && /^bearer /i.test(auth)) token = auth.slice(7).trim();
  if (!token) token = url.searchParams.get("key");
  if (!safeEqual(token, await store.apiKey()))
    return json({ error: "Missing or invalid API key. Copy the connector URL / key from the app's Connect AI screen." }, 401, CORS);
  if (pm || /^\/mcp\/?$/.test(url.pathname)) return handleMcp(req, store);
  return handleRest(req, url, store);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const p = url.pathname;
    const isApi = p.startsWith("/api/") || p === "/api/auth";
    const isAi = p === "/openapi.json" || p === "/mcp" || p.startsWith("/mcp/") || p.startsWith("/v1/");
    if (!isApi && !isAi) return env.ASSETS.fetch(req);
    const store = new Store(env.DB);
    try {
      await store.init();
      return isApi ? await handleApi(req, url, store) : await handleAi(req, url, store);
    } catch (e) {
      if (e instanceof StoreError) return json({ error: e.message }, 400, isAi ? CORS : {});
      console.error(e);
      return json({ error: "Server error" }, 500, isAi ? CORS : {});
    }
  },
};
