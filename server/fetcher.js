// Hämtar artiklar från RSS/Atom-flöden och JSON-API:er (serverversionen).
import Parser from "rss-parser";
import * as store from "./store.js";
import { addItems, feedCandidates, focusSources, isStale, looksLikeWrongFeedUrl, mapJsonItems, parseSitemap, prune, sectionFilter, stripHtml, toDate } from "../docs/shared/core.js";

const UA = "Nyhetslasare/0.1 (personlig nyhetsläsare)";
const parser = new Parser({ timeout: 20000, headers: { "User-Agent": UA }, customFields: { item: [["source", "source", { keepArray: true }]] } });

async function fetchRss(source) {
  const res = await fetch(source.url.split("#")[0], { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = await res.text();
  if (/<urlset[\s>]/.test(text)) return sectionFilter(parseSitemap(text), source.url);
  const feed = await parser.parseString(text).catch((err) => {
    throw new Error(String(err.message || err));
  });
  return sectionFilter((feed.items || []).map((it) => ({
    title: stripHtml(it.title),
    link: it.link || it.guid || "",
    outletUrl: it.source?.[0]?.$?.url || undefined,
    outletName: it.source?.[0]?._ || undefined,
    guid: it.guid || it.id || it.link,
    summary: stripHtml(it.contentSnippet || it.summary || it.content || "").slice(0, 600),
    published: toDate(it.isoDate || it.pubDate),
  })), source.url);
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
  return mapJsonItems(await res.json(), source.json);
}

export async function fetchSourceItems(source) {
  const raw = source.type === "json" ? await fetchJson(source) : await fetchRss(source);
  return raw.filter((r) => r.title);
}

// Letar efter en fungerande flödesadress på sajten när den angivna är fel.
async function discoverFeed(source) {
  if (source.type !== "rss") return null;
  if (source.discoveryAt && Date.now() - new Date(source.discoveryAt) < 7 * 864e5) return null;
  source.discoveryAt = new Date().toISOString();
  let origin, html = "";
  try {
    origin = new URL(source.url).origin + "/";
    const res = await fetch(origin, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(20000) });
    if (res.ok) html = await res.text();
  } catch {
    if (!origin) return null;
  }
  for (const url of feedCandidates(html, origin, source.url)) {
    try {
      const items = (await fetchRss({ ...source, url })).filter((r) => r.title);
      if (items.length) return { url, items };
    } catch {}
  }
  return null;
}

export async function refreshSource(source) {
  let added = 0;
  try {
    added = addItems(store.get(), source, await fetchSourceItems(source));
    source.lastError = null;
    source.lastOk = new Date().toISOString();
  } catch (err) {
    source.lastError = String(err.message || err);
    if (looksLikeWrongFeedUrl(source.lastError)) {
      const found = await discoverFeed(source);
      if (found) {
        source.previousUrl = source.url;
        source.url = found.url;
        added = addItems(store.get(), source, found.items);
        source.lastError = null;
        source.lastOk = new Date().toISOString();
      }
    }
  }
  source.lastFetched = new Date().toISOString();
  return added;
}

// onlyStale: hämta bara källor vars intervall har gått.
// priority: true = bara prioriterade, false = bara vanliga, undefined = alla.
export async function refreshAll(onlyStale = false, priority) {
  const db = store.get();
  const results = await Promise.all(focusSources(db)
    .filter((s) => s.enabled && (!onlyStale || isStale(db, s)) && (priority === undefined || Boolean(s.priority) === priority))
    .map(refreshSource));
  prune(db);
  store.save();
  return results.reduce((a, b) => a + b, 0);
}
