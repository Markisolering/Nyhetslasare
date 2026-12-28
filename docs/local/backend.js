// Fristående läge: hela "servern" körs i webbläsaren.
// Data sparas i webbläsarens lagring (localStorage) på just den här enheten.
// RSS-flöden hämtas direkt om sajten tillåter det, annars via en CORS-proxy.
// AI-anrop går direkt från webbläsaren till Anthropic med din egen nyckel.
import Anthropic from "../vendor/anthropic-sdk.js";
import * as core from "../shared/core.js";
import { createClassifier } from "../shared/classify.js";
import { createFocusRefresher } from "../shared/focusrefresh.js";
import { createBriefer } from "../shared/brief.js";
import { createAgendaMaker } from "../shared/agenda.js";
import * as usage from "../shared/usage.js";
import { seedSources, SUGGESTIONS_BY_FOCUS } from "../shared/suggestions.js";

const KEY = "nyhetslasare-db-v1";

// Vägar att hämta ett flöde, i den ordning de provas. Webbläsare får bara läsa
// sajter som uttryckligen tillåter det (CORS), så de flesta nyhetssajter måste
// hämtas via en mellanhand. Gratistjänsterna nedan är opålitliga; en egen proxy
// (se README, Cloudflare) anges i Inställningar och provas då först.
const enc = encodeURIComponent;
const METHODS = [
  { id: "direkt", url: (u) => u, kind: "text" },
  { id: "allorigins", url: (u) => `https://api.allorigins.win/get?url=${enc(u)}`, kind: "allorigins" },
  { id: "codetabs", url: (u) => `https://api.codetabs.com/v1/proxy?quest=${enc(u)}`, kind: "text" },
  { id: "rss2json", url: (u) => `https://api.rss2json.com/v1/api.json?rss_url=${enc(u)}`, kind: "rss2json", rssOnly: true },
  { id: "allorigins-raw", url: (u) => `https://api.allorigins.win/raw?url=${enc(u)}`, kind: "text" },
];

// ---------- Lagring ----------
let db = load();

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY));
    if (raw) {
      const loaded = { sources: [], items: [], feedback: [], ...raw, settings: core.migrateSettings(raw.settings) };
      if (core.upgradeDb(loaded)) persist(loaded);
      return loaded;
    }
  } catch {}
  const fresh = {
    settings: { ...core.DEFAULT_SETTINGS },
    sources: seedSources("kultur").map((s) => ({ ...s, id: core.newId(), type: "rss", enabled: true, focus: "kultur" })),
    seededFocuses: ["kultur"],
    items: [],
    feedback: [],
    lastRefresh: null,
  };
  core.upgradeDb(fresh);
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
function customMethod() {
  const p = db.settings.corsProxy;
  if (!p) return null;
  return { id: "egen proxy", url: (u) => (p.includes("{url}") ? p.replace("{url}", enc(u)) : p + enc(u)), kind: "text" };
}

function describeError(err) {
  if (err.name === "TimeoutError") return "tog för lång tid";
  if (err instanceof TypeError) return "blockerad";
  return err.message;
}

// Hämtar och tolkar en källa. Provar varje väg tills en ger artiklar, och kommer
// ihåg vilken som fungerade så att den provas först nästa gång.
// Gratistjänster som nyss svarat "för många anrop" får vila en stund.
const cooldown = {};

async function fetchVia(source, parse, headers = {}) {
  const methods = [customMethod(), ...METHODS].filter((m) =>
    m && !(m.rssOnly && source.type === "json") &&
    // Sajter som spärrar direkt hämtning gör det varje gång; prova bara då och då.
    !(m.id === "direkt" && source.noDirect && Math.random() > 0.1));
  methods.sort((a, b) => (b.id === source.via) - (a.id === source.via));
  const errors = [];
  for (const m of methods) {
    if ((cooldown[m.id] || 0) > Date.now()) {
      errors.push(`${m.id}: vilar (för många anrop)`);
      continue;
    }
    try {
      const res = await fetch(m.url(source.url.split("#")[0]), {
        headers: m.id === "direkt" || m.id === "egen proxy" ? headers : {},
        signal: AbortSignal.timeout(15000),
      });
      if (res.status === 429 || res.status === 503) cooldown[m.id] = Date.now() + 3 * 60e3;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      let items;
      if (m.kind === "rss2json") {
        const data = await res.json();
        if (data.status !== "ok") throw new Error(data.message || "fel");
        items = data.items.map((it) => ({
          title: core.stripHtml(it.title),
          link: it.link || it.guid,
          guid: it.guid || it.link,
          summary: core.stripHtml(it.description || it.content || "").slice(0, 600),
          published: core.toDate(it.pubDate ? it.pubDate.replace(" ", "T") + "Z" : null),
        }));
      } else {
        const text = m.kind === "allorigins" ? (await res.json()).contents : await res.text();
        if (!text?.trim()) throw new Error("tomt svar");
        items = parse(text);
      }
      items = items.filter((r) => r.title);
      if (!items.length) throw new Error("inga artiklar");
      source.via = m.id;
      if (m.id === "direkt") source.noDirect = false;
      return items;
    } catch (err) {
      if (m.id === "direkt" && err instanceof TypeError) source.noDirect = true;
      errors.push(`${m.id}: ${describeError(err)}`);
    }
  }
  source.via = null;
  throw new Error("Kunde inte hämta – " + errors.join(" · "));
}

function parseFeed(xml) {
  if (/<urlset[\s>]/.test(xml)) return core.parseSitemap(xml);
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
      const src = it.getElementsByTagName("source")[0];
      return {
        title: core.stripHtml(text(it, "title")),
        link,
        outletUrl: src?.getAttribute("url") || undefined,
        outletName: src?.textContent?.trim() || undefined,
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
    return fetchVia(source, (text) => core.mapJsonItems(JSON.parse(text), source.json), headers);
  }
  return fetchVia(source, (text) => core.sectionFilter(parseFeed(text), source.url));
}

// Letar efter en fungerande flödesadress på sajten när den angivna är fel.
// Görs högst en gång i veckan per källa.
async function discoverFeed(source) {
  if (source.type !== "rss") return null;
  if (source.discoveryAt && Date.now() - new Date(source.discoveryAt) < 7 * 864e5) return null;
  source.discoveryAt = new Date().toISOString();
  let origin;
  try {
    origin = new URL(source.url).origin + "/";
  } catch {
    return null;
  }
  let html = "";
  try {
    // Startsidan hämtas som text (typ "json" stänger av rss2json, som bara läser flöden).
    const page = { ...source, url: origin, type: "json", via: null };
    html = (await fetchVia(page, (text) => [{ title: "sida", text }]))[0].text;
  } catch {}
  for (const url of core.feedCandidates(html, origin, source.url)) {
    try {
      const items = await fetchVia({ ...source, url, via: source.via }, parseFeed);
      if (items.length) return { url, items };
    } catch {}
  }
  return null;
}

async function refreshSource(source) {
  let added = 0;
  try {
    added = core.addItems(db, source, await fetchSourceItems(source));
    source.lastError = null;
    source.lastOk = new Date().toISOString();
  } catch (err) {
    source.lastError = String(err.message || err);
    if (core.looksLikeWrongFeedUrl(source.lastError)) {
      const found = await discoverFeed(source);
      if (found) {
        source.previousUrl = source.url;
        source.url = found.url;
        added = core.addItems(db, source, found.items);
        source.lastError = null;
        source.lastOk = new Date().toISOString();
      }
    }
  }
  source.lastFetched = new Date().toISOString();
  return added;
}

// ---------- AI ----------
// Testmiljöer kan peka om API-adressen; vanliga användare berörs inte.
const baseURL = localStorage.getItem("nyhetslasare-api-base") || undefined;
// Sparar tokens och kostnad för varje AI-anrop.
function onUsage(res, kind, model) {
  usage.recordUsage(db, res, kind, model);
  save();
}
const ai = createClassifier({
  Anthropic,
  getDb: () => db,
  save,
  getApiKey: () => db.settings.apiKey,
  clientOptions: { dangerouslyAllowBrowser: true, ...(baseURL ? { baseURL } : {}) },
  onUsage,
});

// Källorna hämtas en i taget med en kort paus emellan, så att gratistjänsterna
// inte överbelastas. De som misslyckas provas igen efter en längre paus.
const PAUSE_MS = 1500;
const RETRY_PAUSE_MS = 20000;
const LAST_RETRY_PAUSE_MS = 90000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const briefer = createBriefer({
  Anthropic,
  getApiKey: () => db.settings.apiKey,
  clientOptions: { dangerouslyAllowBrowser: true, ...(baseURL ? { baseURL } : {}) },
  onUsage,
});

const agendaMaker = createAgendaMaker({
  Anthropic,
  getApiKey: () => db.settings.apiKey,
  clientOptions: { dangerouslyAllowBrowser: true, ...(baseURL ? { baseURL } : {}) },
  onUsage,
});

// Ett ämne i taget med ämnets egen knapp. En källa åt gången, som i den vanliga kön.
const focusRefresher = createFocusRefresher({
  getDb: () => db, refreshSource, save, after: () => ai.classifyPending(), concurrency: 1, pauseMs: PAUSE_MS,
});

let refreshing = false;
let progress = null; // { total, done, index, current, failed, pass, waiting }
let queue = []; // källor som väntar i pågående omgång
let prioRunning = false; // egen kö för prioriterade källor
let prioQueue = [];
let prioCurrent = null;

// Paus och stopp. Källan som hämtas just då hämtas klart; pausen gäller
// från nästa källa (och fryser väntetiden före nya försök).
let paused = false;
let stopRequested = false;
const STOPPED = Symbol("stoppad");
async function gate() {
  while (paused && !stopRequested) await sleep(250);
  if (stopRequested) throw STOPPED;
}
async function wait(ms) {
  let left = ms;
  while (left > 0) {
    await gate();
    await sleep(250);
    if (!paused) left -= 250;
  }
  await gate();
}
function setPaused(value) {
  if (!refreshing && !prioRunning) return false;
  paused = value;
  if (progress) progress.paused = value;
  return true;
}
function stopRefresh() {
  if (!refreshing && !prioRunning) return false;
  stopRequested = true;
  paused = false;
  queue = [];
  prioQueue = [];
  return true;
}
// Paus och stopp nollställs först när båda köerna är klara.
function laneDone() {
  if (refreshing || prioRunning) return;
  paused = false;
  stopRequested = false;
}

// Prioriterade källor hämtas i en egen kö, samtidigt som den vanliga.
function startPrio(sources) {
  const busy = new Set([...prioQueue, prioCurrent].filter(Boolean));
  prioQueue.push(...sources.filter((s) => !busy.has(s)));
  if (prioRunning || !prioQueue.length) return;
  prioRunning = true;
  (async () => {
    while (prioQueue.length) {
      while (paused && !stopRequested) await sleep(250);
      if (stopRequested) break;
      const source = prioQueue.shift();
      if (!db.sources.includes(source) || !source.enabled) continue;
      prioCurrent = source;
      await refreshSource(source);
      prioCurrent = null;
      save();
      if (prioQueue.length) await sleep(PAUSE_MS);
    }
  })()
    .finally(() => {
      prioRunning = false;
      prioCurrent = null;
      prioQueue = [];
      save();
      ai.classifyPending();
      laneDone();
    });
}

// Startar en uppdatering i bakgrunden. Pågår redan en, ställs källor som inte
// redan står i kön sist i den (t.ex. nyss tillagda).
// onlyStale: hämta bara källor som inte hämtats inom uppdateringsintervallet
// (används när appen öppnas, så att en omladdning inte hämtar allt igen).
function refreshAll(onlyStale = false, auto = false) {
  // Nattpaus: automatisk uppdatering väntar, Uppdatera alla fungerar ändå.
  if (auto && (core.inQuietHours(db.settings) || db.settings.feedPaused)) return false;
  const all = core.focusSources(db).filter((s) => s.enabled && (!onlyStale || core.isStale(db, s))).sort(core.queueOrder);
  const prio = all.filter((s) => s.priority);
  const wanted = all.filter((s) => !s.priority);
  if (prio.length) startPrio(prio);
  if (!wanted.length) {
    if (!prio.length) ai.classifyPending();
    return prio.length > 0;
  }
  if (refreshing) {
    const queued = new Set(queue.map((s) => s.id));
    const fresh = wanted.filter((s) => !queued.has(s.id) && !s.lastFetched);
    queue.push(...fresh);
    if (progress && progress.pass === 1) progress.total += fresh.length;
    return false;
  }
  refreshing = true;
  runRefresh(wanted)
    .catch((err) => {
      if (err !== STOPPED) throw err;
      // Stoppad: behåll det som hunnit hämtas och låt AI:n sortera det.
      save();
      ai.classifyPending();
    })
    .finally(() => {
      refreshing = false;
      progress = null;
      queue = [];
      laneDone();
    });
  return true;
}

async function runQueue(sources, pass) {
  queue = [...sources, ...queue.filter((s) => !sources.includes(s))];
  progress = { total: queue.length, done: 0, index: 0, current: null, failed: 0, pass, paused };
  while (queue.length) {
    if (progress.done > 0) await wait(PAUSE_MS);
    await gate();
    const source = queue.shift();
    if (!source) break;
    if (!db.sources.includes(source) || !source.enabled) {
      progress.total--;
      continue; // borttagen under tiden
    }
    progress.current = source.name;
    progress.index = progress.done + 1;
    await refreshSource(source);
    if (source.lastError) progress.failed++;
    progress.done++;
    save();
    // Sortera det som hunnit komma in, högst en gång i minuten, i stället för
    // att vänta tills hela rundan är klar.
    if (!ai.status.running && Date.now() - lastMidClassify > 60e3 && core.pendingForAi(db)) {
      lastMidClassify = Date.now();
      ai.classifyPending();
    }
  }
}
let lastMidClassify = 0;

async function runRefresh(sources) {
  await runQueue(sources, 1);
  // Gränsen för hur långt bakåt flödet hämtar efter start gäller bara första gången.
  db.settings.feedResumeCutoff = null;
  core.prune(db);
  db.lastRefresh = new Date().toISOString();
  save();
  ai.classifyPending();

  const failed = sources.filter((s) => s.enabled && s.lastError && db.sources.includes(s));
  if (failed.length) {
    progress = { total: failed.length, done: 0, current: null, failed: 0, pass: 2, waiting: true, paused };
    await wait(RETRY_PAUSE_MS);
    await runQueue(failed, 2);
    save();
    ai.classifyPending();
    // Gratistjänsterna har ofta tillfälliga problem: ett sista försök en stund senare.
    const still = failed.filter((s) => s.lastError && db.sources.includes(s));
    if (still.length) {
      progress = { total: still.length, done: 0, current: null, failed: 0, pass: 3, waiting: true, paused };
      await wait(LAST_RETRY_PAUSE_MS);
      await runQueue(still, 3);
      save();
      ai.classifyPending();
    }
  }
}

// Uppdatera automatiskt medan appen är öppen. Kollar varje minut och hämtar de
// källor vars intervall har gått (prioriterade källor har ett eget intervall).
let timer;
function schedule() {
  clearInterval(timer);
  timer = setInterval(() => refreshAll(true, true), 60e3);
}
schedule();
refreshAll(true, true);

// Larm i fristående läge: bara medan appen är öppen, som aviseringar från
// den här webbläsaren (det finns ingen server som kan skicka när den är stängd).
async function notifyLocal(entries) {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  const reg = await navigator.serviceWorker?.ready;
  for (const e of entries) {
    const m = core.alertMessage(e);
    if (reg) reg.showNotification(m.title, { body: m.body, tag: m.tag, data: { url: m.url } });
    else new Notification(m.title, { body: m.body, tag: m.tag });
  }
}
function checkLocalAlerts() {
  const fresh = core.checkAlerts(db);
  if (core.alertSettings(db.settings).enabled) save();
  if (fresh.length) notifyLocal(fresh).catch(() => {});
}
setInterval(checkLocalAlerts, 15000);

// ---------- "API" med samma adresser som serverversionen ----------
const routes = [
  ["GET", /^\/api\/auth$/, () => ({ mode: "local", required: false, authed: true })],
  ["GET", /^\/api\/items$/, (m, q) => core.queryItems(db, q)],
  ["GET", /^\/api\/stories$/, (m, q) => core.queryStories(db, q.focus)],
  ["POST", /^\/api\/items\/([^/]+)\/feedback$/, (m, q, b) => withSave(core.setFeedback(db, m[1], b?.vote))],
  ["POST", /^\/api\/items\/([^/]+)\/origin$/, async (m, q, b) =>
    withSave(await core.getOrigin(db, m[1], briefer.findOrigin, Boolean(b?.refresh)))],
  ["POST", /^\/api\/items\/([^/]+)\/brief$/, async (m, q, b) =>
    withSave(await core.getBrief(db, m[1], briefer.generateBrief, Boolean(b?.refresh)))],
  ["POST", /^\/api\/items\/([^/]+)\/star$/, (m) => {
    const r = core.toggleStar(db, m[1]);
    if (r.starred) core.briefInBackground(db, m[1], briefer.generateBrief, save);
    return withSave(r);
  }],
  ["POST", /^\/api\/items\/([^/]+)\/read$/, (m, q, b) => withSave(core.setRead(db, m[1], b || {}))],
  ["GET", /^\/api\/sources$/, (m, q) => core.sourcesIn(db, q.focus).map((s) => core.publicSource(db, s))],
  ["GET", /^\/api\/suggestions$/, (m, q) => SUGGESTIONS_BY_FOCUS[core.pickFocus(db, q.focus)] || SUGGESTIONS_BY_FOCUS.kultur],
  ["POST", /^\/api\/sources\/bulk$/, (m, q, b) => {
    const added = core.addSources(db, b?.sources, b?.focus);
    save();
    if (core.activeFocuses(db).includes(core.pickFocus(db, b?.focus))) refreshAll();
    return { ok: true, added };
  }],
  ["POST", /^\/api\/sources\/test$/, async (m, q, b) => {
    const items = await fetchSourceItems(core.cleanSource(b, { type: "rss" }));
    return { ok: true, count: items.length, sample: items.slice(0, 5) };
  }],
  ["POST", /^\/api\/sources$/, async (m, q, b) => {
    const s = core.cleanSource(b, core.newSourceDefaults(db, b?.focus));
    core.validateSource(s);
    db.sources.push(s);
    // Källor i andra områden än det valda hämtas först när området väljs.
    if (core.activeFocuses(db).includes(s.focus)) await refreshSource(s);
    save();
    ai.classifyPending();
    return core.publicSource(db, s);
  }],
  ["PUT", /^\/api\/sources\/([^/]+)$/, (m, q, b) => withSave(core.publicSource(db, core.updateSource(db, m[1], b)))],
  ["DELETE", /^\/api\/sources\/([^/]+)$/, (m) => {
    core.deleteSource(db, m[1]);
    return withSave({ ok: true });
  }],
  ["POST", /^\/api\/refresh$/, () => ({ ok: true, started: refreshAll(), background: true })],
  ["POST", /^\/api\/refresh\/focus$/, (m, q, b) => {
    const { job, ...r } = focusRefresher.start(b?.focus);
    return r;
  }],
  ["POST", /^\/api\/refresh\/pause$/, () => ({ ok: setPaused(true) })],
  ["POST", /^\/api\/refresh\/resume$/, () => ({ ok: setPaused(false) })],
  ["POST", /^\/api\/refresh\/stop$/, () => ({ ok: stopRefresh() })],
  ["POST", /^\/api\/ai\/run$/, async () => {
    const done = await ai.classifyPending();
    return ({ done, pending: core.pendingForAi(db), error: ai.status.lastError, batchError: ai.status.batchError, idle: ai.status.idle });
  }],
  ["POST", /^\/api\/reclassify$/, () => {
    for (const i of core.focusItems(db)) i.ai = null;
    db.settings.aiResumeCutoff = null;
    save();
    ai.classifyPending();
    return { ok: true };
  }],
  ["GET", /^\/api\/ai\/pending$/, () => core.pendingItemsList(db)],
  ["GET", /^\/api\/agenda$/, () => core.agendaState(db)],
  ["POST", /^\/api\/agenda$/, (m, q, b) => {
    const { job, ...r } = core.startAgenda(db, b, agendaMaker.generateAgenda, save);
    return r;
  }],
  ["GET", /^\/api\/status$/, () => ({
    ai: { ...ai.status, configured: ai.isConfigured(), pending: core.pendingForAi(db), oldestPending: core.oldestPending(db), enabled: db.settings.aiEnabled !== false, limit: core.aiLimitStatus(db), storyCheck: ai.storyCheckStatus },
    briefsRunning: core.briefsRunning(),
    refreshing,
    paused,
    progress,
    focusRuns: focusRefresher.runs,
    control: core.controlStatus(db),
    items: db.items.length,
    sources: db.sources.length,
  })],
  ["GET", /^\/api\/settings$/, () => core.publicSettings(db, { mode: "local", apiKeyFromEnv: false })],
  ["PUT", /^\/api\/settings$/, (m, q, b) => {
    const before = core.activeFocuses(db).join();
    const wasPaused = db.settings.feedPaused;
    core.updateSettings(db, b, { ua: navigator.userAgent });
    const focusChanged = core.activeFocuses(db).join() !== before;
    if (focusChanged) core.ensureFocusSources(db);
    save();
    schedule();
    if (wasPaused && !db.settings.feedPaused) refreshAll();
    else if (focusChanged) refreshAll(true);
    else ai.classifyPending();
    return { ok: true, focusChanged };
  }],
  ["GET", /^\/api\/usage$/, () => usage.usageSummary(db, db.settings.sekPerUsd)],
  ["POST", /^\/api\/usage\/reset$/, () => {
    usage.resetUsage(db);
    return withSave({ ok: true });
  }],
  ["GET", /^\/api\/export$/, () => db],
  ["GET", /^\/api\/alerts$/, () => ({ log: (db.alertLog || []).slice(0, 40), devices: [], push: false })],
  ["POST", /^\/api\/alerts\/test$/, async () => {
    await notifyLocal([{ title: "Testlarm från Nyhetsläsaren", body: "Så här ser ett larm ut.", key: "test" }]);
    return { ok: typeof Notification !== "undefined" && Notification.permission === "granted", local: true };
  }],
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
