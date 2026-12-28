import crypto from "node:crypto";
import path from "node:path";
import express from "express";
import * as store from "./store.js";
import * as fetcher from "./fetcher.js";
import * as ai from "./ai.js";
import * as core from "../docs/shared/core.js";
import { createFocusRefresher } from "../docs/shared/focusrefresh.js";
import * as usage from "../docs/shared/usage.js";
import { SUGGESTIONS_BY_FOCUS } from "../docs/shared/suggestions.js";
import { createVapidKeys, sendPush } from "../docs/shared/webpush.js";

const PORT = process.env.PORT || 3000;
const APP_PASSWORD = process.env.APP_PASSWORD || "";
const db = store.load();
const app = express();
app.use(express.json({ limit: "1mb" }));

// Kör en handler och gör om fel till 400-svar.
const handle = (fn) => async (req, res) => {
  try {
    res.json(await fn(req, res));
  } catch (err) {
    res.status(400).json({ error: String(err.message || err) });
  }
};

// ---------- Inloggning (valfri, aktiveras med APP_PASSWORD) ----------
const SECRET = crypto.createHash("sha256").update("nyhetslasare:" + APP_PASSWORD).digest("hex");
const TOKEN = crypto.createHmac("sha256", SECRET).update("ok").digest("hex");

function isAuthed(req) {
  if (!APP_PASSWORD) return true;
  const cookie = (req.headers.cookie || "").split(/;\s*/).find((c) => c.startsWith("nl_auth="));
  return cookie?.slice(8) === TOKEN;
}

app.post("/api/login", (req, res) => {
  const given = String(req.body?.password || "");
  const ok =
    APP_PASSWORD &&
    given.length === APP_PASSWORD.length &&
    crypto.timingSafeEqual(Buffer.from(given), Buffer.from(APP_PASSWORD));
  if (!ok) return res.status(401).json({ error: "Fel lösenord" });
  const secure = req.secure || req.headers["x-forwarded-proto"] === "https" ? "; Secure" : "";
  res.setHeader(
    "Set-Cookie",
    `nl_auth=${TOKEN}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${60 * 60 * 24 * 180}${secure}`,
  );
  res.json({ ok: true });
});

app.get("/api/auth", (req, res) =>
  res.json({ mode: "server", required: Boolean(APP_PASSWORD), authed: isAuthed(req) }),
);

app.use("/api", (req, res, next) => (isAuthed(req) ? next() : res.status(401).json({ error: "Inte inloggad" })));

// ---------- Artiklar ----------
app.get("/api/items", handle((req) => core.queryItems(db, req.query)));
app.get("/api/stories", handle((req) => core.queryStories(db, req.query.focus)));
app.post("/api/items/:id/feedback", handle((req) => {
  const r = core.setFeedback(db, req.params.id, req.body?.vote);
  store.save();
  return r;
}));
app.post("/api/items/:id/origin", handle(async (req) => {
  const origin = await core.getOrigin(db, req.params.id, ai.findOrigin, Boolean(req.body?.refresh));
  store.save();
  return origin;
}));
app.post("/api/items/:id/brief", handle(async (req) => {
  const brief = await core.getBrief(db, req.params.id, ai.generateBrief, Boolean(req.body?.refresh));
  store.save();
  return brief;
}));
app.post("/api/items/:id/read", handle((req) => {
  const r = core.setRead(db, req.params.id, req.body || {});
  store.save();
  return r;
}));
app.post("/api/items/:id/star", handle((req) => {
  const r = core.toggleStar(db, req.params.id);
  if (r.starred) core.briefInBackground(db, req.params.id, ai.generateBrief, store.save);
  store.save();
  return r;
}));

// ---------- Källor ----------
app.get("/api/sources", handle((req) => core.sourcesIn(db, req.query.focus).map((s) => core.publicSource(db, s))));
app.get("/api/suggestions", handle((req) => SUGGESTIONS_BY_FOCUS[core.pickFocus(db, req.query.focus)] || SUGGESTIONS_BY_FOCUS.kultur));
app.post("/api/sources/bulk", handle((req) => {
  const added = core.addSources(db, req.body?.sources, req.body?.focus);
  store.save();
  if (core.activeFocuses(db).includes(core.pickFocus(db, req.body?.focus))) refreshAndClassify();
  return { ok: true, added };
}));
app.post("/api/sources/test", handle(async (req) => {
  const items = await fetcher.fetchSourceItems(core.cleanSource(req.body, { type: "rss" }));
  return { ok: true, count: items.length, sample: items.slice(0, 5) };
}));
app.post("/api/sources", handle(async (req) => {
  const s = core.cleanSource(req.body, core.newSourceDefaults(db, req.body?.focus));
  core.validateSource(s);
  db.sources.push(s);
  if (core.activeFocuses(db).includes(s.focus)) await fetcher.refreshSource(s);
  store.save();
  ai.classifyPending();
  return core.publicSource(db, s);
}));
app.put("/api/sources/:id", handle((req) => {
  const s = core.updateSource(db, req.params.id, req.body);
  store.save();
  return core.publicSource(db, s);
}));
app.delete("/api/sources/:id", handle((req) => {
  core.deleteSource(db, req.params.id);
  store.save();
  return { ok: true };
}));

// ---------- Uppdatering & AI ----------
// Två separata köer: prioriterade källor och vanliga hämtas var för sig, så
// att en lång vanlig omgång inte håller tillbaka de prioriterade.
const lanes = { prio: false, normal: false };
async function refreshLane(name, onlyStale) {
  if (lanes[name]) return 0;
  lanes[name] = true;
  try {
    const added = await fetcher.refreshAll(onlyStale, name === "prio");
    if (name === "normal") db.settings.feedResumeCutoff = null;
    ai.classifyPending();
    return added;
  } finally {
    lanes[name] = false;
  }
}
async function refreshAndClassify(onlyStale = false) {
  const [a, b] = await Promise.all([refreshLane("prio", onlyStale), refreshLane("normal", onlyStale)]);
  return a + b;
}

app.post("/api/refresh", handle(async () => ({ ok: true, added: await refreshAndClassify() })));
const focusRefresher = createFocusRefresher({
  getDb: () => db, refreshSource: fetcher.refreshSource, save: store.save, after: () => ai.classifyPending(),
});
app.post("/api/refresh/focus", handle((req) => {
  const { job, ...r } = focusRefresher.start(req.body?.focus);
  return r;
}));
app.post("/api/ai/run", handle(async () => {
  const done = await ai.classifyPending();
  return ({ done, pending: core.pendingForAi(db), error: ai.status.lastError, batchError: ai.status.batchError, idle: ai.status.idle });
}));
app.post("/api/reclassify", handle(() => {
  for (const i of core.focusItems(db)) i.ai = null;
  db.settings.aiResumeCutoff = null;
  store.save();
  ai.classifyPending();
  return { ok: true };
}));
// ---------- Larm ----------
async function vapid() {
  if (!db.vapid) {
    db.vapid = await createVapidKeys();
    store.save();
  }
  return db.vapid;
}
const pushContact = () => process.env.PUSH_CONTACT || "https://github.com";
async function pushTo(subs, message) {
  let sent = 0;
  for (const sub of subs) {
    try {
      const r = await sendPush(sub, message, await vapid(), pushContact());
      if (r.ok) sent++;
      if (r.gone) db.pushSubs = db.pushSubs.filter((x) => x.endpoint !== sub.endpoint);
    } catch (err) {
      console.error("Push misslyckades:", err.message);
    }
  }
  store.save();
  return sent;
}
setInterval(async () => {
  const fresh = core.checkAlerts(db);
  if (!core.alertSettings(db.settings).enabled) return;
  store.save();
  for (const e of fresh) if (db.pushSubs?.length) await pushTo(db.pushSubs, core.alertMessage(e));
}, 20000);
app.get("/api/alerts", handle(async () => ({
  log: (db.alertLog || []).slice(0, 40),
  devices: (db.pushSubs || []).map((s) => ({ device: s.device, endpoint: s.endpoint, at: s.at })),
  publicKey: (await vapid()).publicKey,
  push: true,
})));
app.post("/api/alerts/subscribe", handle((req) => {
  const sub = req.body?.subscription;
  if (!sub?.endpoint || !sub.keys?.p256dh || !sub.keys?.auth) throw new Error("Ogiltig prenumeration");
  db.pushSubs = (db.pushSubs || []).filter((s) => s.endpoint !== sub.endpoint);
  db.pushSubs.push({ endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth }, device: String(req.body.device || "Enhet").slice(0, 80), at: new Date().toISOString() });
  db.pushSubs = db.pushSubs.slice(-20);
  store.save();
  return { ok: true, devices: db.pushSubs.length };
}));
app.post("/api/alerts/unsubscribe", handle((req) => {
  db.pushSubs = (db.pushSubs || []).filter((s) => s.endpoint !== req.body?.endpoint);
  store.save();
  return { ok: true };
}));
app.post("/api/alerts/test", handle(async (req) => {
  const subs = (db.pushSubs || []).filter((s) => !req.body?.endpoint || s.endpoint === req.body.endpoint);
  const sent = await pushTo(subs, { title: "Testlarm från Nyhetsläsaren", body: "Så här ser ett larm ut.", tag: "test" });
  return { ok: sent > 0, sent, devices: subs.length };
}));

app.get("/api/ai/pending", handle(() => core.pendingItemsList(db)));
app.get("/api/agenda", handle(() => core.agendaState(db)));
app.post("/api/agenda", handle((req) => {
  const { job, ...r } = core.startAgenda(db, req.body, ai.generateAgenda, store.save);
  return r;
}));
app.get("/api/status", handle(() => ({
  ai: { ...ai.status, configured: ai.isConfigured(), pending: core.pendingForAi(db), oldestPending: core.oldestPending(db), enabled: db.settings.aiEnabled !== false, limit: core.aiLimitStatus(db), storyCheck: ai.storyCheckStatus },
  briefsRunning: core.briefsRunning(),
  refreshing: lanes.normal,
  focusRuns: focusRefresher.runs,
  prio: { running: lanes.prio },
  control: core.controlStatus(db),
  items: db.items.length,
  sources: db.sources.length,
})));

// ---------- AI-förbrukning ----------
app.get("/api/usage", handle(() => usage.usageSummary(db, db.settings.sekPerUsd)));
app.post("/api/usage/reset", handle(() => {
  usage.resetUsage(db);
  store.save();
  return { ok: true };
}));

// ---------- Inställningar ----------
app.get("/api/settings", handle(() =>
  core.publicSettings(db, { mode: "server", apiKeyFromEnv: Boolean(process.env.ANTHROPIC_API_KEY) }),
));
app.put("/api/settings", handle((req) => {
  const before = core.activeFocuses(db).join();
  const wasPaused = db.settings.feedPaused;
  core.updateSettings(db, req.body, { ua: req.get("User-Agent") });
  const focusChanged = core.activeFocuses(db).join() !== before;
  if (focusChanged || (wasPaused && !db.settings.feedPaused)) {
    core.ensureFocusSources(db);
    refreshAndClassify();
  }
  store.save();
  scheduleRefresh();
  ai.classifyPending();
  return { ok: true };
}));

// ---------- Statiska filer (PWA) ----------
app.use(express.static(path.resolve("docs"), { extensions: ["html"] }));

// ---------- Schemaläggning ----------
let timer = null;
function scheduleRefresh() {
  clearInterval(timer);
  // Kollar varje minut och hämtar de källor vars intervall har gått.
  timer = setInterval(() => !core.inQuietHours(db.settings) && !db.settings.feedPaused && refreshAndClassify(true), 60e3);
}
scheduleRefresh();

for (const sig of ["SIGTERM", "SIGINT"]) {
  process.on(sig, () => {
    store.saveNow();
    process.exit(0);
  });
}

app.listen(PORT, () => {
  console.log(`Nyhetsläsaren kör på http://localhost:${PORT}`);
  if (db.sources.length) refreshAndClassify();
});
