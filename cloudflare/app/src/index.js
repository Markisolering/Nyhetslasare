// Nyhetsläsarens molntjänst på Cloudflare.
//
// Ett Durable Object ("NewsDB") håller hela databasen och kör samma logik som
// appen (docs/shared). Det väcker sig själv med ett larm med jämna mellanrum,
// hämtar källorna i valt bevakningsområde och låter AI:n sortera det nya,
// även när appen är stängd. Appen (på GitHub Pages, dator eller mobil) pratar
// med tjänsten via samma /api-adresser som serverversionen.
//
// Hemligheter (sätts i Cloudflare, inte i koden):
//   APP_PASSWORD       lösenordet som appen loggar in med (krävs)
//   ANTHROPIC_API_KEY  Claude-nyckeln (valfri; annars den som sparas i appen)
import { DurableObject } from "cloudflare:workers";
import Anthropic from "../../../docs/vendor/anthropic-sdk.js";
import * as core from "../../../docs/shared/core.js";
import { parseFeedText } from "../../../docs/shared/feedparse.js";
import { createClassifier } from "../../../docs/shared/classify.js";
import { createBriefer } from "../../../docs/shared/brief.js";
import { createAgendaMaker } from "../../../docs/shared/agenda.js";
import { createFocusRefresher } from "../../../docs/shared/focusrefresh.js";
import * as usage from "../../../docs/shared/usage.js";
import { createVapidKeys, sendPush } from "../../../docs/shared/webpush.js";
import { seedSources, SUGGESTIONS_BY_FOCUS } from "../../../docs/shared/suggestions.js";

const UA = "Mozilla/5.0 (compatible; Nyhetslasare/1.0; +https://github.com/Markisolering/Nyhetslasare)";
const TICK_MS = 5 * 60e3; // hur ofta tjänsten som längst sover mellan kontrollerna
// Vaknar oftare när flödet ska uppdateras oftare än var 5:e minut.
const tickMs = (db) => Math.min(TICK_MS, core.tickMinutes(db) * 60e3);
// Källor som hämtas samtidigt. Cloudflare tillåter sex öppna anslutningar åt
// gången. Den vanliga kön får använda alla sex, utom medan prioriterade källor
// hämtas: då lämnar den två platser åt dem.
const CONCURRENCY = 6;
const PRIO_CONCURRENCY = 2;
const FETCH_TIMEOUT_MS = 20000;
const MID_CLASSIFY_MS = 60e3; // sortering under en pågående hämtrunda, högst så ofta
const AI_ROUNDS_PER_TICK = 6; // högst så många sorteringsomgångar per väckning

// ---------- Workern: inloggning, CORS och vidarekoppling ----------
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const cors = corsHeaders(request, env);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (!url.pathname.startsWith("/api/")) {
      return new Response("Nyhetsläsarens molntjänst körs.", { headers: { ...cors, "Content-Type": "text/plain; charset=utf-8" } });
    }
    if (!env.APP_PASSWORD) return json({ error: "APP_PASSWORD saknas. Lägg in det som hemlighet i Cloudflare." }, 500, cors);

    const authed = await checkPassword(bearer(request), env.APP_PASSWORD);
    if (url.pathname === "/api/auth") return json({ mode: "cloud", required: true, authed }, 200, cors);
    if (url.pathname === "/api/login") {
      const body = await request.json().catch(() => ({}));
      if (!(await checkPassword(String(body.password || ""), env.APP_PASSWORD))) return json({ error: "Fel lösenord" }, 401, cors);
      return json({ ok: true }, 200, cors);
    }
    if (!authed) return json({ error: "Inte inloggad" }, 401, cors);

    const res = await stub(env).fetch(request);
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(cors)) out.headers.set(k, v);
    return out;
  },

  // Används inte längre (larmet i databasen sköter schemat), men finns kvar
  // ifall en schemaläggning ligger kvar hos Cloudflare.
  async scheduled(event, env) {
    await stub(env).poke();
  },
};

function stub(env) {
  return env.NEWS.get(env.NEWS.idFromName("main"));
}

function corsHeaders(request, env) {
  const allowed = String(env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
  const origin = request.headers.get("Origin") || "";
  return {
    "Access-Control-Allow-Origin": allowed.includes(origin) ? origin : allowed[0] || "null",
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

function bearer(request) {
  const h = request.headers.get("Authorization") || "";
  return h.startsWith("Bearer ") ? h.slice(7) : "";
}

// Jämför lösenord utan att avslöja något via svarstiden.
async function checkPassword(given, expected) {
  if (!given || !expected) return false;
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(given)),
    crypto.subtle.digest("SHA-256", enc.encode(expected)),
  ]);
  return crypto.subtle.timingSafeEqual(a, b);
}

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), { status, headers: { ...headers, "Content-Type": "application/json; charset=utf-8" } });
}

// ---------- Hämtning ----------
async function fetchText(url, accept) {
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Accept: accept || "application/rss+xml, application/atom+xml, application/xml, text/xml, */*" },
    redirect: "follow",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

async function fetchSourceItems(source) {
  const url = source.url.split("#")[0];
  if (source.type === "json") {
    let headers = { "User-Agent": UA, Accept: "application/json" };
    if (source.headers) {
      try {
        headers = { ...headers, ...JSON.parse(source.headers) };
      } catch {
        throw new Error("Ogiltig JSON i fältet för headers");
      }
    }
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return core.mapJsonItems(await res.json(), source.json).filter((r) => r.title);
  }
  const items = parseFeedText(await fetchText(url));
  return core.sectionFilter(items, source.url).filter((r) => r.title);
}

// Letar efter en fungerande flödesadress på sajten när den angivna är fel.
async function discoverFeed(source) {
  if (source.type !== "rss") return null;
  if (source.discoveryAt && Date.now() - new Date(source.discoveryAt) < 7 * 864e5) return null;
  source.discoveryAt = new Date().toISOString();
  let origin;
  let html = "";
  try {
    origin = new URL(source.url).origin + "/";
    html = await fetchText(origin, "text/html");
  } catch {
    if (!origin) return null;
  }
  for (const url of core.feedCandidates(html, origin, source.url)) {
    try {
      const items = parseFeedText(await fetchText(url)).filter((r) => r.title);
      if (items.length) return { url, items };
    } catch {}
  }
  return null;
}

// ---------- Databasen ----------
// Allt utom artiklarna ligger under nyckeln "meta"; varje artikel under
// "item:<id>". Bara ändrade artiklar skrivs när något sparas.
export class NewsDB extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.env = env;
    this.db = null;
    this.written = new Map(); // id -> JSON som senast skrevs
    this.writtenMeta = "";
    this.saveTimer = null;
    this.refreshing = false; // vanliga kön
    this.prioRunning = false; // kön för prioriterade källor
    this.prioCurrent = null;
    this.paused = false;
    this.stopRequested = false;
    this.progress = null;
    this.fullRefresh = false;

    const getApiKey = () => env.ANTHROPIC_API_KEY || this.db?.settings.apiKey || "";
    const clientOptions = env.ANTHROPIC_BASE_URL ? { baseURL: env.ANTHROPIC_BASE_URL } : {};
    const onUsage = (res, kind, model) => {
      usage.recordUsage(this.db, res, kind, model);
      this.save();
    };
    this.ai = createClassifier({ Anthropic, getDb: () => this.db, save: () => this.save(), getApiKey, clientOptions, onUsage });
    this.briefer = createBriefer({ Anthropic, getApiKey, clientOptions, onUsage });
    this.briefer.generateBrief.keyFromEnv = Boolean(env.ANTHROPIC_API_KEY);
    this.agendaMaker = createAgendaMaker({ Anthropic, getApiKey, clientOptions, onUsage });

    ctx.blockConcurrencyWhile(() => this.load());
  }

  async load() {
    const meta = await this.ctx.storage.get("meta");
    // Inställningarna ligger under en egen nyckel (äldre versioner: i meta).
    const savedSettings = await this.ctx.storage.get("settings");
    if (meta) {
      const items = [];
      for (const [key, value] of await this.ctx.storage.list({ prefix: "item:" })) {
        items.push(value);
        this.written.set(key.slice(5), JSON.stringify(value));
      }
      this.db = { sources: [], feedback: [], ...meta, items, settings: core.migrateSettings(savedSettings || meta.settings || {}) };
      this.writtenMeta = null; // skriv om meta (utan inställningar) och inställningarna vid nästa sparning
      this.writtenSettings = JSON.stringify(savedSettings || null);
      if (core.upgradeDb(this.db)) await this.flush();
    } else {
      this.db = this.fresh();
      await this.flush();
    }
    await this.ensureAlarm(5000);
  }

  // Larmet väcker tjänsten med jämna mellanrum. När flödet är avstängt sätts
  // inget larm, så tjänsten sover helt och drar inga resurser.
  async ensureAlarm(delay = 1000) {
    if (this.db.settings.feedPaused) return;
    if (!(await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(Date.now() + delay);
  }

  fresh() {
    const db = {
      settings: { ...core.DEFAULT_SETTINGS },
      sources: seedSources("kultur").map((s) => ({ ...s, id: core.newId(), type: "rss", enabled: true, focus: "kultur" })),
      seededFocuses: ["kultur"],
      items: [],
      feedback: [],
      lastRefresh: null,
      fresh: true, // tills något flyttats över från appen
    };
    core.upgradeDb(db);
    return db;
  }

  save() {
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.flush().catch(() => {}), 300);
  }

  async flush() {
    clearTimeout(this.saveTimer);
    const { items, settings, ...meta } = this.db;
    const puts = {};
    const metaJson = JSON.stringify(meta);
    if (metaJson !== this.writtenMeta) puts.meta = meta;
    // Inställningarna sparas för sig, så att de alltid får plats även när
    // källistan och resten växer.
    const settingsJson = JSON.stringify(settings);
    if (settingsJson !== this.writtenSettings) puts.settings = settings;
    const alive = new Set();
    for (const item of items) {
      alive.add(item.id);
      const j = JSON.stringify(item);
      if (this.written.get(item.id) !== j) {
        puts["item:" + item.id] = item;
        this.written.set(item.id, j);
      }
    }
    const gone = [...this.written.keys()].filter((id) => !alive.has(id));
    for (const id of gone) this.written.delete(id);
    const entries = Object.entries(puts);
    try {
      // Inställningarna först och för sig: misslyckas något annat är de ändå sparade.
      if (puts.settings) await this.ctx.storage.put("settings", settings);
      const rest = entries.filter(([k]) => k !== "settings");
      for (let k = 0; k < rest.length; k += 128) await this.ctx.storage.put(Object.fromEntries(rest.slice(k, k + 128)));
      const keys = gone.map((id) => "item:" + id);
      for (let k = 0; k < keys.length; k += 128) await this.ctx.storage.delete(keys.slice(k, k + 128));
      this.saveError = null;
    } catch (err) {
      // Visas i appen (Inställningar), så att ett sparfel inte går obemärkt förbi.
      this.saveError = { at: new Date().toISOString(), message: String(err?.message || err), metaKb: Math.round(metaJson.length / 1024) };
      console.error("[spara]", this.saveError);
      for (const [k] of entries) if (k.startsWith("item:")) this.written.delete(k.slice(5));
      throw err;
    }
    this.writtenSettings = settingsJson;
    this.writtenMeta = metaJson;
  }

  // ---------- Schemaläggning ----------
  async poke() {
    await this.ensureAlarm();
    return true;
  }

  // Larmet sätter nästa väckning direkt och startar köerna i bakgrunden. Bara
  // ett larm kan köra åt gången, så om det väntade på en lång vanlig omgång
  // skulle de prioriterade källorna också få vänta.
  async alarm() {
    const full = this.fullRefresh;
    this.fullRefresh = false;
    const s = this.db.settings;
    if (!s.feedPaused) {
      // Under nattpausen sover tjänsten tills pausen är slut (om inget pågår).
      // Ändras inställningarna väcks den direkt.
      const sleep = full || this.refreshing || this.prioRunning ? 0 : core.quietEndsIn(s);
      await this.ctx.storage.setAlarm(Date.now() + Math.max(tickMs(this.db), sleep));
    } else if (!s.aiPaused && core.pendingForAi(this.db)) {
      // Flödet är av men artiklar väntar på AI: vakna igen om en stund.
      await this.ctx.storage.setAlarm(Date.now() + TICK_MS);
    }
    this.tick(full);
  }

  // Hämtar källor som är äldre än uppdateringsintervallet (alla om full) och
  // sorterar det nya. Körs av larmet, så det sker även när appen är stängd.
  // Två separata köer som går samtidigt: prioriterade källor i sin egen takt
  // och de vanliga i sin. En kö som redan är igång får köra klart.
  tick(full = false) {
    const db = this.db;
    // Nattpaus och avstängt flöde: bara Uppdatera alla (full) hämtar, men
    // väntande artiklar sorteras.
    if (!full && (core.inQuietHours(db.settings) || db.settings.feedPaused)) full = null;
    const wanted = full === null ? [] : core.focusSources(db)
      .filter((s) => s.enabled && (full || core.isStale(db, s)))
      .sort(core.queueOrder);
    const prio = wanted.filter((s) => s.priority);
    const normal = wanted.filter((s) => !s.priority);
    const jobs = [];
    if (prio.length && !this.prioRunning) jobs.push(this.runPrio(prio));
    if (normal.length && !this.refreshing) jobs.push(this.runNormal(normal));
    // Väntande artiklar sorteras vid varje väckning, även medan en lång
    // hämtrunda pågår (classifyPending kör aldrig två gånger samtidigt).
    if ((!jobs.length && !this.refreshing && !this.prioRunning) || core.pendingForAi(db)) jobs.push(this.classifyRounds());
    const all = Promise.all(jobs).catch((err) => console.error("Uppdateringen misslyckades:", err));
    this.ctx.waitUntil(all);
    return all;
  }

  async runNormal(sources) {
    const db = this.db;
    this.refreshing = true;
    this.paused = false;
    this.stopRequested = false;
    this.progress = { total: sources.length, done: 0, index: 0, current: null, failed: 0, pass: 1, paused: false };
    try {
      await this.runQueue(sources);
    } finally {
      db.settings.feedResumeCutoff = null;
      core.prune(db);
      db.lastRefresh = new Date().toISOString();
      this.refreshing = false;
      this.paused = false;
      this.stopRequested = false;
      this.progress = null;
      await this.flush();
    }
    await this.classifyRounds();
  }

  // Prioriterade källor: egen, kort kö som inte syns i förloppet. Paus och
  // stopp gäller den också.
  async runPrio(sources) {
    this.prioRunning = true;
    const queue = [...sources];
    const worker = async () => {
      while (queue.length) {
        while (this.paused && !this.stopRequested) await sleep(300);
        if (this.stopRequested) return;
        const source = queue.shift();
        if (!this.db.sources.includes(source) || !source.enabled) continue;
        this.prioCurrent = source.name;
        await this.refreshSource(source);
        this.save();
      }
    };
    try {
      await Promise.all(Array.from({ length: PRIO_CONCURRENCY }, worker));
    } finally {
      this.prioRunning = false;
      this.prioCurrent = null;
      await this.flush();
    }
    await this.classifyRounds();
  }

  async classifyRounds() {
    for (let round = 0; round < AI_ROUNDS_PER_TICK; round++) {
      const done = await this.ai.classifyPending();
      await this.flush();
      if (!done || this.ai.status.lastError) break;
    }
    await this.runAlerts();
  }

  // ---------- Larm ----------
  // VAPID-nyckeln skapas första gången och sparas för sig (inte i exporten).
  async vapid() {
    if (!this.vapidKeys) {
      this.vapidKeys = await this.ctx.storage.get("vapid");
      if (!this.vapidKeys) {
        this.vapidKeys = await createVapidKeys();
        await this.ctx.storage.put("vapid", this.vapidKeys);
      }
    }
    return this.vapidKeys;
  }
  pushContact() {
    const origin = String(this.env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).find((s) => s.startsWith("https://"));
    return this.env.PUSH_CONTACT || origin || "https://github.com";
  }
  async pushTo(subs, message) {
    const vapid = await this.vapid();
    let sent = 0;
    for (const sub of subs) {
      try {
        const r = await sendPush(sub, message, vapid, this.pushContact());
        if (r.ok) sent++;
        if (r.gone) this.db.pushSubs = this.db.pushSubs.filter((x) => x.endpoint !== sub.endpoint);
        else if (!r.ok) console.error("Push misslyckades", r.status);
      } catch (err) {
        console.error("Push misslyckades:", err);
      }
    }
    return sent;
  }
  async runAlerts() {
    const fresh = core.checkAlerts(this.db);
    // Hämta listan för varje larm: enheter som försvunnit tas bort på vägen.
    for (const e of fresh) if (this.db.pushSubs?.length) await this.pushTo(this.db.pushSubs, core.alertMessage(e));
    await this.flush();
  }

  // En lång hämtrunda ska inte hålla nya artiklar osorterade tills den är klar:
  // högst en gång i minuten sorteras det som hunnit komma in.
  classifyDuringRefresh() {
    if (this.ai.status.running || Date.now() - (this.lastMidClassify || 0) < MID_CLASSIFY_MS) return;
    if (!core.pendingForAi(this.db)) return;
    this.lastMidClassify = Date.now();
    this.ctx.waitUntil(this.ai.classifyPending().then(() => this.flush()).catch((err) => console.error("[ai]", err)));
  }

  async runQueue(sources) {
    const queue = [...sources];
    let active = 0;
    const worker = async () => {
      while (queue.length) {
        while (this.paused && !this.stopRequested) await sleep(300);
        if (this.stopRequested) return;
        // Medan prioriterade källor hämtas används högst fyra platser här.
        while (this.prioRunning && active >= CONCURRENCY - PRIO_CONCURRENCY && !this.stopRequested) await sleep(200);
        if (!queue.length) return;
        const source = queue.shift();
        if (!this.db.sources.includes(source) || !source.enabled) {
          this.progress.total--;
          continue;
        }
        this.progress.current = source.name;
        this.progress.index = this.progress.done + 1;
        active++;
        try {
          await this.refreshSource(source);
        } finally {
          active--;
        }
        if (source.lastError) this.progress.failed++;
        this.progress.done++;
        this.save();
        this.classifyDuringRefresh();
      }
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  }

  async refreshSource(source) {
    let added = 0;
    try {
      added = core.addItems(this.db, source, await fetchSourceItems(source));
      source.lastError = null;
      source.lastOk = new Date().toISOString();
    } catch (err) {
      source.lastError = err?.name === "TimeoutError" ? "Tog för lång tid (timeout)" : String(err?.message || err);
      if (core.looksLikeWrongFeedUrl(source.lastError)) {
        const found = await discoverFeed(source);
        if (found) {
          source.previousUrl = source.url;
          source.url = found.url;
          added = core.addItems(this.db, source, found.items);
          source.lastError = null;
          source.lastOk = new Date().toISOString();
        }
      }
    }
    source.lastFetched = new Date().toISOString();
    return added;
  }

  // Startar en uppdatering direkt (via larmet, så att den får köra klart).
  async requestRefresh(full) {
    if (this.refreshing) return false;
    this.fullRefresh = this.fullRefresh || full;
    await this.ctx.storage.setAlarm(Date.now() + 50);
    return true;
  }

  // ---------- API ----------
  async fetch(request) {
    const url = new URL(request.url);
    const body = ["POST", "PUT"].includes(request.method) ? await request.json().catch(() => ({})) : undefined;
    await this.ensureAlarm();
    this.reqUA = request.headers.get("User-Agent") || "";
    try {
      const result = await this.route(request.method, url.pathname, Object.fromEntries(url.searchParams), body);
      return json(result);
    } catch (err) {
      return json({ error: String(err?.message || err) }, err?.status || 400);
    }
  }

  async route(method, path, q, b) {
    const db = this.db;
    const withSave = async (r) => {
      await this.flush();
      return r;
    };
    const routes = [
      ["GET", /^\/api\/items$/, () => core.queryItems(db, q)],
      ["GET", /^\/api\/stories$/, () => core.queryStories(db, q.focus)],
      ["POST", /^\/api\/items\/([^/]+)\/feedback$/, (m) => withSave(core.setFeedback(db, m[1], b?.vote))],
      ["POST", /^\/api\/items\/([^/]+)\/origin$/, async (m) =>
        withSave(await core.getOrigin(db, m[1], this.briefer.findOrigin, Boolean(b?.refresh)))],
      ["POST", /^\/api\/items\/([^/]+)\/brief$/, async (m) =>
        withSave(await core.getBrief(db, m[1], this.briefer.generateBrief, Boolean(b?.refresh)))],
      ["POST", /^\/api\/items\/([^/]+)\/star$/, (m) => {
        const r = core.toggleStar(db, m[1]);
        if (r.starred) {
          const job = core.briefInBackground(db, m[1], this.briefer.generateBrief, () => this.save());
          if (job?.then) this.ctx.waitUntil(job.then(() => this.flush()));
        }
        return withSave(r);
      }],
      ["POST", /^\/api\/items\/([^/]+)\/read$/, (m) => withSave(core.setRead(db, m[1], b || {}))],
      ["GET", /^\/api\/sources$/, () => core.sourcesIn(db, q.focus).map((s) => core.publicSource(db, s))],
      ["GET", /^\/api\/suggestions$/, () => SUGGESTIONS_BY_FOCUS[core.pickFocus(db, q.focus)] || SUGGESTIONS_BY_FOCUS.kultur],
      ["POST", /^\/api\/sources\/bulk$/, async () => {
        const added = core.addSources(db, b?.sources, b?.focus);
        await this.flush();
        if (core.activeFocuses(db).includes(core.pickFocus(db, b?.focus))) await this.requestRefresh(false);
        return { ok: true, added };
      }],
      ["POST", /^\/api\/sources\/test$/, async () => {
        const items = await fetchSourceItems(core.cleanSource(b, { type: "rss" }));
        return { ok: true, count: items.length, sample: items.slice(0, 5) };
      }],
      ["POST", /^\/api\/sources$/, async () => {
        const s = core.cleanSource(b, core.newSourceDefaults(db, b?.focus));
        core.validateSource(s);
        db.sources.push(s);
        if (core.activeFocuses(db).includes(s.focus)) await this.refreshSource(s);
        await this.flush();
        this.ctx.waitUntil(this.ai.classifyPending().then(() => this.flush()));
        return core.publicSource(db, s);
      }],
      ["PUT", /^\/api\/sources\/([^/]+)$/, (m) => withSave(core.publicSource(db, core.updateSource(db, m[1], b)))],
      ["DELETE", /^\/api\/sources\/([^/]+)$/, (m) => {
        core.deleteSource(db, m[1]);
        return withSave({ ok: true });
      }],
      ["POST", /^\/api\/refresh$/, async () => ({ ok: true, started: await this.requestRefresh(true), background: true })],
      ["POST", /^\/api\/refresh\/focus$/, () => {
        this.focusRefresher ||= createFocusRefresher({
          getDb: () => this.db,
          refreshSource: (s) => this.refreshSource(s),
          save: () => this.save(),
          after: async () => {
            await this.flush();
            await this.classifyRounds();
          },
        });
        const { job, ...r } = this.focusRefresher.start(b?.focus);
        if (job) this.ctx.waitUntil(job);
        return r;
      }],
      ["POST", /^\/api\/refresh\/pause$/, () => ({ ok: this.setPaused(true) })],
      ["POST", /^\/api\/refresh\/resume$/, () => ({ ok: this.setPaused(false) })],
      ["POST", /^\/api\/refresh\/stop$/, () => {
        if (!this.refreshing && !this.prioRunning) return { ok: false };
        this.stopRequested = true;
        this.paused = false;
        return { ok: true };
      }],
      // Sortera nu (från appen): körs i själva anropet, så att svaret visar
      // vad som hände.
      ["POST", /^\/api\/ai\/run$/, async () => {
        const ai = this.ai;
        const done = await ai.classifyPending();
        await this.flush();
        if (done) this.ctx.waitUntil(this.runAlerts().catch(() => {}));
        return ({ done, pending: core.pendingForAi(db), error: ai.status.lastError, batchError: ai.status.batchError, idle: ai.status.idle });
      }],
      ["POST", /^\/api\/reclassify$/, async () => {
        for (const i of core.focusItems(db)) i.ai = null;
        db.settings.aiResumeCutoff = null;
        await this.flush();
        await this.requestRefresh(false);
        return { ok: true };
      }],
      ["GET", /^\/api\/ai\/pending$/, () => core.pendingItemsList(db)],
      ["GET", /^\/api\/agenda$/, () => core.agendaState(db)],
      // Agendan tas fram i bakgrunden; appen frågar efter resultatet (och
      // håller på så vis tjänsten vaken) tills den är klar.
      ["POST", /^\/api\/agenda$/, () => {
        const { job, ...r } = core.startAgenda(db, b, this.agendaMaker.generateAgenda, () => this.save());
        if (job) this.ctx.waitUntil(job.then(() => this.flush()));
        return r;
      }],
      ["GET", /^\/api\/status$/, async () => ({
        version: core.APP_VERSION,
        saveError: this.saveError || null,
        nextWake: (await this.ctx.storage.getAlarm()) || null,
        ai: { ...this.ai.status, configured: this.ai.isConfigured(), pending: core.pendingForAi(db), oldestPending: core.oldestPending(db), enabled: db.settings.aiEnabled !== false, limit: core.aiLimitStatus(db), storyCheck: this.ai.storyCheckStatus },
        briefsRunning: core.briefsRunning(),
        refreshing: this.refreshing,
        prio: { running: this.prioRunning, current: this.prioCurrent },
        paused: this.paused,
        progress: this.progress,
        focusRuns: this.focusRefresher?.runs || {},
        items: db.items.length,
        sources: db.sources.length,
        lastRefresh: db.lastRefresh || null,
        control: core.controlStatus(db),
        fresh: Boolean(db.fresh),
      })],
      ["GET", /^\/api\/settings$/, () => core.publicSettings(db, { mode: "cloud", apiKeyFromEnv: Boolean(this.env.ANTHROPIC_API_KEY) })],
      ["PUT", /^\/api\/settings$/, async () => {
        const before = core.activeFocuses(db).join();
        const wasPaused = db.settings.feedPaused;
        core.updateSettings(db, b, { ua: this.reqUA });
        const focusChanged = core.activeFocuses(db).join() !== before;
        if (focusChanged) core.ensureFocusSources(db);
        await this.flush();
        if (db.settings.feedPaused) {
          // Avstängt: ta bort larmet. AI:n kan ändå sortera det som väntar.
          if (!wasPaused) await this.ctx.storage.deleteAlarm();
          this.ctx.waitUntil(this.ai.classifyPending().then(() => this.flush()));
        } else {
          await this.requestRefresh(wasPaused);
        }
        return { ok: true, focusChanged };
      }],
      ["GET", /^\/api\/usage$/, () => usage.usageSummary(db, db.settings.sekPerUsd)],
      ["POST", /^\/api\/usage\/reset$/, () => {
        usage.resetUsage(db);
        return withSave({ ok: true });
      }],
      ["GET", /^\/api\/export$/, () => db],
      ["GET", /^\/api\/alerts$/, async () => ({
        log: (db.alertLog || []).slice(0, 40),
        devices: (db.pushSubs || []).map((s) => ({ device: s.device, endpoint: s.endpoint, at: s.at })),
        publicKey: (await this.vapid()).publicKey,
        push: true,
      })],
      ["POST", /^\/api\/alerts\/subscribe$/, async () => {
        const sub = b?.subscription;
        if (!sub?.endpoint || !sub.keys?.p256dh || !sub.keys?.auth) throw new Error("Ogiltig prenumeration");
        db.pushSubs = (db.pushSubs || []).filter((s) => s.endpoint !== sub.endpoint);
        db.pushSubs.push({ endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth }, device: String(b.device || "Enhet").slice(0, 80), at: new Date().toISOString() });
        db.pushSubs = db.pushSubs.slice(-20);
        await this.flush();
        return { ok: true, devices: db.pushSubs.length };
      }],
      ["POST", /^\/api\/alerts\/unsubscribe$/, async () => {
        db.pushSubs = (db.pushSubs || []).filter((s) => s.endpoint !== b?.endpoint);
        await this.flush();
        return { ok: true };
      }],
      ["POST", /^\/api\/alerts\/test$/, async () => {
        const subs = (db.pushSubs || []).filter((s) => !b?.endpoint || s.endpoint === b.endpoint);
        const sent = await this.pushTo(subs, { title: "Testlarm från Nyhetsläsaren", body: "Så här ser ett larm ut.", tag: "test" });
        await this.flush();
        return { ok: sent > 0, sent, devices: subs.length };
      }],
      // Flyttar över allt från appens fristående läge (ersätter det som finns här).
      ["POST", /^\/api\/import$/, async () => {
        if (!b || !Array.isArray(b.sources) || !Array.isArray(b.items)) throw new Error("Ogiltig export");
        const next = { feedback: [], ...b, settings: core.migrateSettings(b.settings || {}) };
        core.upgradeDb(next);
        delete next.fresh;
        this.db = next;
        await this.flush();
        // Hämta allt direkt, utom när flödet är avstängt.
        if (next.settings.feedPaused) await this.ctx.storage.deleteAlarm();
        else await this.requestRefresh(true);
        return { ok: true, sources: next.sources.length, items: next.items.length };
      }],
    ];
    for (const [m, re, fn] of routes) {
      const match = m === method && path.match(re);
      if (match) return fn(match);
    }
    const err = new Error(`Okänd adress ${method} ${path}`);
    err.status = 404;
    throw err;
  }

  setPaused(value) {
    if (!this.refreshing && !this.prioRunning) return false;
    this.paused = value;
    if (this.progress) this.progress.paused = value;
    return true;
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
