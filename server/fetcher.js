// Hämtar artiklar från RSS/Atom-flöden och JSON-API:er (serverversionen).
import Parser from "rss-parser";
import * as store from "./store.js";
import { addItems, focusSources, mapJsonItems, prune, stripHtml, toDate } from "../docs/shared/core.js";

const UA = "Nyhetslasare/0.1 (personlig nyhetsläsare)";
const parser = new Parser({ timeout: 20000, headers: { "User-Agent": UA } });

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
  return mapJsonItems(await res.json(), source.json);
}

export async function fetchSourceItems(source) {
  const raw = source.type === "json" ? await fetchJson(source) : await fetchRss(source);
  return raw.filter((r) => r.title);
}

export async function refreshSource(source) {
  let added = 0;
  try {
    added = addItems(store.get(), source, await fetchSourceItems(source));
    source.lastError = null;
    source.lastOk = new Date().toISOString();
  } catch (err) {
    source.lastError = String(err.message || err);
  }
  source.lastFetched = new Date().toISOString();
  return added;
}

export async function refreshAll() {
  const db = store.get();
  const results = await Promise.all(focusSources(db).filter((s) => s.enabled).map(refreshSource));
  prune(db);
  store.save();
  return results.reduce((a, b) => a + b, 0);
}
