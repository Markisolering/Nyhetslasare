import crypto from "node:crypto";
import path from "node:path";
import express from "express";
import * as store from "./store.js";
import * as fetcher from "./fetcher.js";
import * as ai from "./ai.js";
import { buildStories } from "./stories.js";
import { SUGGESTIONS } from "./suggestions.js";

const PORT = process.env.PORT || 3000;
const APP_PASSWORD = process.env.APP_PASSWORD || "";
const db = store.load();
const app = express();
app.use(express.json({ limit: "1mb" }));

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

app.get("/api/auth", (req, res) => res.json({ required: Boolean(APP_PASSWORD), authed: isAuthed(req) }));

app.use("/api", (req, res, next) => (isAuthed(req) ? next() : res.status(401).json({ error: "Inte inloggad" })));

// ---------- Artiklar ----------
function storyInfo() {
  return buildStories(db.items);
}

app.get("/api/items", (req, res) => {
  const { view = "sorted", region = "", q = "", source = "", category = "" } = req.query;
  const { itemToStory } = storyInfo();
  const hot = db.settings.hotThreshold;
  const needle = String(q).toLowerCase();

  let items = db.items.filter((i) => {
    const verdict = i.feedback === "up" ? "relevant" : i.feedback === "down" ? "irrelevant" : i.ai?.verdict;
    if (view === "sorted" && verdict === "irrelevant") return false;
    if (view === "relevant" && verdict !== "relevant") return false;
    if (view === "hidden" && verdict !== "irrelevant") return false;
    if (view === "starred" && !i.starred) return false;
    if (view === "hot") {
      const s = itemToStory.get(i.id);
      if (!s || s.sourceCount < hot) return false;
    }
    if (region && i.region !== region) return false;
    if (source && i.sourceId !== source) return false;
    if (category && i.ai?.category !== category) return false;
    if (needle && !(i.title + " " + i.summary).toLowerCase().includes(needle)) return false;
    return true;
  });

  items.sort((a, b) => new Date(b.published) - new Date(a.published));
  const total = items.length;
  items = items.slice(0, Number(req.query.limit) || 300).map((i) => {
    const s = itemToStory.get(i.id);
    return {
      ...i,
      story: s ? { id: s.id, label: s.label, sourceCount: s.sourceCount, hot: s.sourceCount >= hot } : null,
    };
  });
  const categories = [...new Set(db.items.map((i) => i.ai?.category).filter(Boolean))].sort();
  res.json({ total, items, categories });
});

app.get("/api/stories", (req, res) => {
  const { stories } = storyInfo();
  res.json({ hotThreshold: db.settings.hotThreshold, stories });
});

app.post("/api/items/:id/feedback", (req, res) => {
  const item = db.items.find((i) => i.id === req.params.id);
  if (!item) return res.status(404).json({ error: "Hittades inte" });
  const vote = req.body?.vote === "up" || req.body?.vote === "down" ? req.body.vote : null;
  item.feedback = vote;
  db.feedback = db.feedback.filter((f) => f.itemId !== item.id);
  if (vote) {
    db.feedback.push({ itemId: item.id, title: item.title, sourceName: item.sourceName, vote, at: new Date().toISOString() });
    db.feedback = db.feedback.slice(-200);
  }
  store.save();
  res.json({ ok: true, feedback: vote });
});

app.post("/api/items/:id/star", (req, res) => {
  const item = db.items.find((i) => i.id === req.params.id);
  if (!item) return res.status(404).json({ error: "Hittades inte" });
  item.starred = !item.starred;
  store.save();
  res.json({ ok: true, starred: item.starred });
});

// ---------- Källor ----------
function cleanSource(body, existing = {}) {
  const s = { ...existing };
  if (body.name !== undefined) s.name = String(body.name).trim();
  if (body.url !== undefined) s.url = String(body.url).trim();
  if (body.type !== undefined) s.type = body.type === "json" ? "json" : "rss";
  if (body.region !== undefined) s.region = body.region === "se" ? "se" : "int";
  if (body.enabled !== undefined) s.enabled = Boolean(body.enabled);
  if (body.headers !== undefined) s.headers = String(body.headers || "").trim();
  if (body.json !== undefined) {
    const j = body.json || {};
    s.json = {
      itemsPath: String(j.itemsPath || "").trim(),
      title: String(j.title || "").trim(),
      link: String(j.link || "").trim(),
      date: String(j.date || "").trim(),
      summary: String(j.summary || "").trim(),
    };
  }
  return s;
}

function publicSource(s) {
  return { ...s, itemCount: db.items.filter((i) => i.sourceId === s.id).length };
}

app.get("/api/sources", (req, res) => res.json(db.sources.map(publicSource)));
app.get("/api/suggestions", (req, res) => res.json(SUGGESTIONS));

app.post("/api/sources/test", async (req, res) => {
  const s = cleanSource(req.body, { type: "rss" });
  try {
    const items = await fetcher.fetchSourceItems(s);
    res.json({ ok: true, count: items.length, sample: items.slice(0, 5) });
  } catch (err) {
    res.status(400).json({ ok: false, error: String(err.message || err) });
  }
});

app.post("/api/sources", async (req, res) => {
  const s = cleanSource(req.body, { id: store.newId(), type: "rss", region: "se", enabled: true });
  if (!s.name || !/^https?:\/\//.test(s.url || "")) {
    return res.status(400).json({ error: "Namn och en giltig adress (http/https) krävs" });
  }
  db.sources.push(s);
  await fetcher.refreshSource(s);
  store.save();
  res.json(publicSource(s));
  ai.classifyPending();
});

app.put("/api/sources/:id", (req, res) => {
  const idx = db.sources.findIndex((s) => s.id === req.params.id);
  if (idx < 0) return res.status(404).json({ error: "Hittades inte" });
  db.sources[idx] = cleanSource(req.body, db.sources[idx]);
  const s = db.sources[idx];
  for (const i of db.items) if (i.sourceId === s.id) Object.assign(i, { sourceName: s.name, region: s.region });
  store.save();
  res.json(publicSource(s));
});

app.delete("/api/sources/:id", (req, res) => {
  db.sources = db.sources.filter((s) => s.id !== req.params.id);
  db.items = db.items.filter((i) => i.sourceId !== req.params.id || i.starred);
  store.save();
  res.json({ ok: true });
});

// ---------- Uppdatering & AI ----------
let refreshing = false;
async function refreshAndClassify() {
  if (refreshing) return 0;
  refreshing = true;
  try {
    const added = await fetcher.refreshAll();
    ai.classifyPending();
    return added;
  } finally {
    refreshing = false;
  }
}

app.post("/api/refresh", async (req, res) => {
  const added = await refreshAndClassify();
  res.json({ ok: true, added });
});

app.post("/api/reclassify", (req, res) => {
  for (const i of db.items) i.ai = null;
  store.save();
  ai.classifyPending();
  res.json({ ok: true });
});

app.get("/api/status", (req, res) => {
  res.json({
    ai: { ...ai.status, configured: ai.isConfigured(), pending: db.items.filter((i) => !i.ai).length },
    refreshing,
    items: db.items.length,
    sources: db.sources.length,
  });
});

// ---------- Inställningar ----------
app.get("/api/settings", (req, res) => {
  const { apiKey, ...rest } = db.settings;
  res.json({
    ...rest,
    hasApiKey: Boolean(apiKey),
    apiKeyFromEnv: Boolean(process.env.ANTHROPIC_API_KEY),
    models: ai.MODELS,
  });
});

app.put("/api/settings", (req, res) => {
  const b = req.body || {};
  const s = db.settings;
  if (typeof b.profile === "string") s.profile = b.profile;
  if (typeof b.apiKey === "string") s.apiKey = b.apiKey.trim();
  if (ai.MODELS.some((m) => m.id === b.model)) s.model = b.model;
  if (["low", "medium", "high"].includes(b.effort)) s.effort = b.effort;
  if (b.refreshMinutes) s.refreshMinutes = Math.max(5, Math.min(240, Number(b.refreshMinutes) || 15));
  if (b.hotThreshold) s.hotThreshold = Math.max(2, Math.min(20, Number(b.hotThreshold) || 3));
  if (b.keepDays) s.keepDays = Math.max(1, Math.min(60, Number(b.keepDays) || 7));
  if (typeof b.aiEnabled === "boolean") s.aiEnabled = b.aiEnabled;
  store.save();
  scheduleRefresh();
  res.json({ ok: true });
  ai.classifyPending();
});

// ---------- Statiska filer (PWA) ----------
app.use(express.static(path.resolve("public"), { extensions: ["html"] }));

// ---------- Schemaläggning ----------
let timer = null;
function scheduleRefresh() {
  clearInterval(timer);
  timer = setInterval(refreshAndClassify, db.settings.refreshMinutes * 60e3);
}
scheduleRefresh();

process.on("SIGTERM", () => {
  store.saveNow();
  process.exit(0);
});
process.on("SIGINT", () => {
  store.saveNow();
  process.exit(0);
});

app.listen(PORT, () => {
  console.log(`Nyhetsläsaren kör på http://localhost:${PORT}`);
  if (db.sources.length) refreshAndClassify();
});
