// Hämtar artiklar från RSS/Atom-flöden och JSON-API:er.
import crypto from "node:crypto";
import Parser from "rss-parser";
import * as store from "./store.js";

const UA = "Nyhetslasare/0.1 (personlig nyhetsläsare)";
const parser = new Parser({ timeout: 20000, headers: { "User-Agent": UA } });

function hash(s) {
  return crypto.createHash("sha1").update(s).digest("hex").slice(0, 16);
}

function stripHtml(s = "") {
  return String(s)
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

// Hämtar värde ur ett objekt med punktnotation, t.ex. "data.articles" eller "source.name".
export function pick(obj, dotPath) {
  if (!dotPath) return undefined;
  return dotPath.split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

function toDate(v) {
  if (v == null || v === "") return null;
  const d = typeof v === "number" ? new Date(v < 1e12 ? v * 1000 : v) : new Date(v);
  return isNaN(d) ? null : d.toISOString();
}

async function fetchRss(source) {
  const feed = await parser.parseURL(source.url);
  return (feed.items || []).map((it) => ({
    title: stripHtml(it.title),
    link: it.link || it.guid || "",
    guid: it.guid || it.id || it.link,
    summary: stripHtml(it.contentSnippet || it.summary || it.content || "").slice(0, 600),
    published: toDate(it.isoDate || it.pubDate),
  }));
}

async function fetchJson(source) {
  let headers = { "User-Agent": UA, Accept: "application/json" };
  if (source.headers) {
    try {
      headers = { ...headers, ...JSON.parse(source.headers) };
    } catch {
      throw new Error("Ogiltig JSON i fältet för headers");
    }
  }
  const res = await fetch(source.url, { headers, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = await res.json();
  const map = source.json || {};
  const list = map.itemsPath ? pick(body, map.itemsPath) : body;
  if (!Array.isArray(list)) {
    throw new Error(`Hittade ingen lista på sökvägen "${map.itemsPath || "(roten)"}"`);
  }
  return list.map((it) => {
    const link = pick(it, map.link || "url") || "";
    return {
      title: stripHtml(pick(it, map.title || "title") || ""),
      link,
      guid: link || JSON.stringify(it).slice(0, 200),
      summary: stripHtml(pick(it, map.summary || "description") || "").slice(0, 600),
      published: toDate(pick(it, map.date || "publishedAt")),
    };
  });
}

export async function fetchSourceItems(source) {
  const raw = source.type === "json" ? await fetchJson(source) : await fetchRss(source);
  return raw.filter((r) => r.title);
}

export async function refreshSource(source) {
  const db = store.get();
  const known = new Set(db.items.map((i) => i.id));
  let added = 0;
  try {
    const items = await fetchSourceItems(source);
    const now = new Date().toISOString();
    for (const r of items) {
      const id = hash(r.link || r.guid || r.title);
      if (known.has(id)) continue;
      known.add(id);
      db.items.push({
        id,
        sourceId: source.id,
        sourceName: source.name,
        region: source.region,
        title: r.title,
        link: r.link,
        summary: r.summary,
        published: r.published || now,
        fetchedAt: now,
        ai: null,
        feedback: null,
        starred: false,
      });
      added++;
    }
    source.lastError = null;
  } catch (err) {
    source.lastError = String(err.message || err);
  }
  source.lastFetched = new Date().toISOString();
  return added;
}

export function prune() {
  const db = store.get();
  const cutoff = Date.now() - db.settings.keepDays * 864e5;
  const sourceIds = new Set(db.sources.map((s) => s.id));
  db.items = db.items.filter(
    (i) => i.starred || (sourceIds.has(i.sourceId) && new Date(i.fetchedAt).getTime() > cutoff),
  );
}

export async function refreshAll() {
  const db = store.get();
  const sources = db.sources.filter((s) => s.enabled);
  const results = await Promise.all(sources.map((s) => refreshSource(s)));
  prune();
  store.save();
  return results.reduce((a, b) => a + b, 0);
}
