// Fristående läge: hela "servern" körs i webbläsaren.
// Data sparas i webbläsarens lagring (localStorage) på just den här enheten.
// RSS-flöden hämtas direkt om sajten tillåter det, annars via en CORS-proxy.
// AI-anrop går direkt från webbläsaren till Anthropic med din egen nyckel.
import Anthropic from "../vendor/anthropic-sdk.js";
import * as core from "../shared/core.js";
import { createClassifier } from "../shared/classify.js";
import { SUGGESTIONS } from "../shared/suggestions.js";

const KEY = "nyhetslasare-db-v1";

// Publika CORS-proxyer som provas i tur och ordning om direkt hämtning blockeras.
// De är gratis men inte alltid pålitliga. En egen proxy kan anges i Inställningar.
const PUBLIC_PROXIES = [
  (u) => `https://api.allorigins.win/raw?url=${encodeURIComponent(u)}`,
  (u) => `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(u)}`,
  (u) => `https://corsproxy.io/?url=${encodeURIComponent(u)}`,
];

// ---------- Lagring ----------
let db = load();

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY));
    if (raw) return { sources: [], items: [], feedback: [], ...raw, settings: { ...core.DEFAULT_SETTINGS, ...raw.settings } };
  } catch {}
  const fresh = {
    settings: { ...core.DEFAULT_SETTINGS },
    sources: SUGGESTIONS.map((s) => ({ ...s, id: core.newId(), type: "rss", enabled: true })),
    items: [],
    feedback: [],
    lastRefresh: null,
  };
  persist(fresh);
  return fresh;
}

function persist(d = db) {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      localStorage.setItem(KEY, JSON.stringify(d));
      return;
    } catch {
      // Lagringen full: släng de äldsta osparade artiklarna och försök igen.
      const keep = d.items
        .sort((a, b) => new Date(b.fetchedAt) - new Date(a.fetchedAt))
        .filter((i, k) => i.starred || k < d.items.length * 0.7);
      d.items = keep;
    }
  }
}

let saveTimer;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => persist(), 200);
}

// ---------- Hämtning ----------
async function fetchText(url, headers = {}) {
  const attempts = [];
  if (db.settings.corsProxy) {
    const p = db.settings.corsProxy;
    attempts.push(p.includes("{url}") ? p.replace("{url}", encodeURIComponent(url)) : p + encodeURIComponent(url));
  }
  attempts.push(url, ...PUBLIC_PROXIES.map((f) => f(url)));
  let lastErr;
  for (const target of attempts) {
    try {
      const res = await fetch(target, { headers, signal: AbortSignal.timeout(15000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      if (!text.trim()) throw new Error("Tomt svar");
      return text;
    } catch (err) {
      lastErr = err;
    }
  }
  throw new Error(`Kunde inte hämta (${lastErr?.message || "okänt fel"})`);
}

function parseFeed(xml) {
  const doc = new DOMParser().parseFromString(xml, "text/xml");
  if (doc.querySelector("parsererror")) throw new Error("Svaret är inte ett giltigt RSS/Atom-flöde");
  const text = (el, ...names) => {
    for (const n of names) {
      const found = el.getElementsByTagName(n)[0];
      if (found?.textContent) return found.textContent.trim();
    }
    return "";
  };
  const rssItems = [...doc.getElementsByTagName("item")];
  if (rssItems.length) {
    return rssItems.map((it) => {
      const link = text(it, "link") || text(it, "guid");
      return {
        title: core.stripHtml(text(it, "title")),
        link,
        guid: text(it, "guid") || link,
        summary: core.stripHtml(text(it, "description", "content:encoded")).slice(0, 600),
        published: core.toDate(text(it, "pubDate", "dc:date")),
      };
    });
  }
  return [...doc.getElementsByTagName("entry")].map((it) => {
    const linkEl = [...it.getElementsByTagName("link")].find((l) => (l.getAttribute("rel") || "alternate") === "alternate");
    const link = linkEl?.getAttribute("href") || "";
    return {
      title: core.stripHtml(text(it, "title")),
      link,
      guid: text(it, "id") || link,
      summary: core.stripHtml(text(it, "summary", "content")).slice(0, 600),
      published: core.toDate(text(it, "published", "updated")),
    };
  });
}

async function fetchSourceItems(source) {
  if (source.type === "json") {
    let headers = { Accept: "application/json" };
    if (source.headers) {
      try {
        headers = { ...headers, ...JSON.parse(source.headers) };
      } catch {
        throw new Error("Ogiltig JSON i fältet för headers");
      }
    }
    return core.mapJsonItems(JSON.parse(await fetchText(source.url, headers)), source.json).filter((r) => r.title);
  }
  return parseFeed(await fetchText(source.url)).filter((r) => r.title);
}

async function refreshSource(source) {
  let added = 0;
  try {
    added = core.addItems(db, source, await fetchSourceItems(source));
    source.lastError = null;
  } catch (err) {
    source.lastError = String(err.message || err);
  }
  source.lastFetched = new Date().toISOString();
  return added;
}

// ---------- AI ----------
// Testmiljöer kan peka om API-adressen; vanliga användare berörs inte.
const baseURL = localStorage.getItem("nyhetslasare-api-base") || undefined;
const ai = createClassifier({
  Anthropic,
  getDb: () => db,
  save,
  getApiKey: () => db.settings.apiKey,
  clientOptions: { dangerouslyAllowBrowser: true, ...(baseURL ? { baseURL } : {}) },
});

let refreshing = false;
async function refreshAll() {
  if (refreshing) return 0;
  refreshing = true;
  try {
    const results = await Promise.all(db.sources.filter((s) => s.enabled).map(refreshSource));
    core.prune(db);
    db.lastRefresh = new Date().toISOString();
    save();
    ai.classifyPending();
    return results.reduce((a, b) => a + b, 0);
  } finally {
    refreshing = false;
  }
}

// Uppdatera automatiskt medan appen är öppen.
let timer;
function schedule() {
  clearInterval(timer);
  timer = setInterval(refreshAll, db.settings.refreshMinutes * 60e3);
}
schedule();
const last = db.lastRefresh ? new Date(db.lastRefresh).getTime() : 0;
if (Date.now() - last > 5 * 60e3) refreshAll();
else ai.classifyPending();

// ---------- "API" med samma adresser som serverversionen ----------
const routes = [
  ["GET", /^\/api\/auth$/, () => ({ mode: "local", required: false, authed: true })],
  ["GET", /^\/api\/items$/, (m, q) => core.queryItems(db, q)],
  ["GET", /^\/api\/stories$/, () => core.queryStories(db)],
  ["POST", /^\/api\/items\/([^/]+)\/feedback$/, (m, q, b) => withSave(core.setFeedback(db, m[1], b?.vote))],
  ["POST", /^\/api\/items\/([^/]+)\/star$/, (m) => withSave(core.toggleStar(db, m[1]))],
  ["GET", /^\/api\/sources$/, () => db.sources.map((s) => core.publicSource(db, s))],
  ["GET", /^\/api\/suggestions$/, () => SUGGESTIONS],
  ["POST", /^\/api\/sources\/test$/, async (m, q, b) => {
    const items = await fetchSourceItems(core.cleanSource(b, { type: "rss" }));
    return { ok: true, count: items.length, sample: items.slice(0, 5) };
  }],
  ["POST", /^\/api\/sources$/, async (m, q, b) => {
    const s = core.cleanSource(b, { id: core.newId(), type: "rss", region: "se", enabled: true });
    core.validateSource(s);
    db.sources.push(s);
    await refreshSource(s);
    save();
    ai.classifyPending();
    return core.publicSource(db, s);
  }],
  ["PUT", /^\/api\/sources\/([^/]+)$/, (m, q, b) => withSave(core.publicSource(db, core.updateSource(db, m[1], b)))],
  ["DELETE", /^\/api\/sources\/([^/]+)$/, (m) => {
    core.deleteSource(db, m[1]);
    return withSave({ ok: true });
  }],
  ["POST", /^\/api\/refresh$/, async () => ({ ok: true, added: await refreshAll() })],
  ["POST", /^\/api\/reclassify$/, () => {
    for (const i of db.items) i.ai = null;
    save();
    ai.classifyPending();
    return { ok: true };
  }],
  ["GET", /^\/api\/status$/, () => ({
    ai: { ...ai.status, configured: ai.isConfigured(), pending: db.items.filter((i) => !i.ai).length },
    refreshing,
    items: db.items.length,
    sources: db.sources.length,
  })],
  ["GET", /^\/api\/settings$/, () => core.publicSettings(db, { mode: "local", apiKeyFromEnv: false })],
  ["PUT", /^\/api\/settings$/, (m, q, b) => {
    core.updateSettings(db, b);
    save();
    schedule();
    ai.classifyPending();
    return { ok: true };
  }],
  ["GET", /^\/api\/export$/, () => db],
];

function withSave(result) {
  save();
  return result;
}

export async function request(method, url, body) {
  const u = new URL(url, location.href);
  const path = u.pathname.replace(/^.*?(\/api\/)/, "/api/");
  for (const [m, re, fn] of routes) {
    const match = m === method && path.match(re);
    if (match) return fn(match, Object.fromEntries(u.searchParams), body);
  }
  throw new Error(`Okänd adress ${method} ${path}`);
}
