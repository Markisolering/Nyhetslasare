// Logik som delas av serverversionen (Node) och den fristående webbläsarversionen.
// Ingen kod här får använda Node- eller webbläsarspecifika API:er.
import { buildStories, outletOf, acuteType } from "./stories.js";
import { FOCUSES, DEFAULT_FOCUS, focusOf, itemFocus, profileFor, activeFocusList, FOCUS_KEEP_MS, OLD_MAIN_KEEP_MS } from "./focus.js";
import { lateSeeds, seedSources, SUGGESTIONS } from "./suggestions.js";
import { aiBlock } from "./limits.js";
export { aiBlock, aiLimitStatus, inQuietHours, quietEndsIn } from "./limits.js";
import { pendingCount, pendingList, inHourWindow } from "./limits.js";
export const pendingForAi = (db) => pendingCount(db, activeItems(db));
// När den artikel som väntat längst på AI:n hämtades (ISO-tid) eller null.
export function oldestPending(db) {
  let min = Infinity;
  for (const i of pendingList(db, activeItems(db))) min = Math.min(min, new Date(i.fetchedAt || i.published).getTime() || Infinity);
  return Number.isFinite(min) ? new Date(min).toISOString() : null;
}

// Artiklarna som väntar på AI:n (för listan i appen), äldst hämtad först.
export function pendingItemsList(db, limit = 100) {
  const list = pendingList(db, activeItems(db))
    .sort((a, b) => new Date(a.fetchedAt || a.published) - new Date(b.fetchedAt || b.published));
  return {
    total: list.length,
    items: list.slice(0, limit).map((i) => ({
      id: i.id, title: i.title, link: i.link, source: i.sourceName, focus: itemFocus(i),
      published: i.published, fetchedAt: i.fetchedAt, tries: i.aiTries || 0,
    })),
  };
}

export { FOCUSES, itemFocus, profileFor };

export const DEFAULT_PROFILE = FOCUSES.kultur.profile;

export const DEFAULT_SETTINGS = {
  undoSeconds: 30, // så länge en borttagen artikel (läst-bocken, tummen ned) kan ångras
  focus: DEFAULT_FOCUS, // bevakningsområde, se focus.js
  profiles: {}, // egna profiltexter per bevakningsområde
  apiKey: "",
  model: "claude-haiku-5-5",
  effort: "low",
  refreshMinutes: 15,
  priorityMinutes: 2, // prioriterade källor hämtas så här ofta
  hotThreshold: 3,
  keepDays: 7,
  aiEnabled: true,
  corsProxy: "",
  briefWebSearch: true, // låt AI:n söka på webben när den sammanfattar
  hideTypes: ["opinion", "analysis", "review", "feature"], // texttyper som sorteras bort (standard: alla valen)
  sekPerUsd: 9.5, // växelkurs för kostnadsräknaren
  // Kontrollpanelen: flödet och AI:n kan stängas av helt (t.ex. vid ledighet).
  feedPaused: false,
  feedPausedAt: null,
  aiPausedAt: null,
  resumeFeedHours: 6, // när flödet startas igen: hämta så här många timmar bakåt
  resumeAiHours: 6, // när AI:n startas igen: sortera så här många timmar bakåt
  feedResumeCutoff: null, // satt tills första hämtningen efter start är klar
  aiResumeCutoff: null, // artiklar äldre än så sorteras inte efter start
  aiResumedAt: null, // när AI:n slogs på; det som hämtats efter det sorteras alltid
  // Gränser för AI:n (0 = ingen gräns) och nödstopp.
  aiPaused: false,
  dailyBudgetSek: 0,
  dailyMaxItems: 0,
  aiMaxAgeHours: 0,
  // Nattpaus för automatisk uppdatering (klockslag i användarens tidszon).
  extraFocuses: [], // områden i extra flöden bredvid (hämtas och sorteras också)
  quietEnabled: false,
  quietFrom: 23,
  quietTo: 6,
  timeZone: "",
  alerts: null, // larmregler, se alertSettings()
  settingsVersion: 7,
};

// Logg över ändringar av bortsorterade texttyper: när, från vad till vad och
// från vilken enhet/appversion. Visas under Inställningar för felsökning.
function logHideTypes(s, from, to, client, ua) {
  const device = String(ua || "").match(/iPhone|iPad|Android|Windows|Macintosh|Linux/)?.[0] || "";
  const browser = String(ua || "").match(/Edg|Firefox|Chrome|Safari/)?.[0] || "";
  s.hideTypesLog = [...(s.hideTypesLog || []).slice(-9), {
    at: new Date().toISOString(), from, to,
    client: client ? String(client).slice(0, 40) : "",
    device: [device, browser === "Edg" ? "Edge" : browser].filter(Boolean).join(" "),
  }];
}

// Appens version (samma som service workerns cache). Molnet rapporterar den,
// så att appen kan se om Cloudflare kör en äldre version.
export const APP_VERSION = 116;

// Så började standardprofilerna före version 7 av inställningarna.
const OLD_PROFILE_INTROS = {
  kultur: "Jag är kultur- och nöjesjournalist i Sverige.",
  sport: "Jag är sportjournalist i Sverige.",
  ekonomi: "Jag är ekonomijournalist i Sverige.",
  inrikes: "Jag är inrikesreporter i Sverige.",
  utrikes: "Jag är utrikesreporter på en svensk redaktion.",
};

// Uppgraderar sparade inställningar från äldre versioner.
// Version 2: Haiku blev standardmodell i stället för Opus.
export function migrateSettings(saved = {}) {
  const s = { ...DEFAULT_SETTINGS, ...saved };
  if ((saved.settingsVersion || 1) < 2) {
    if (s.model === "claude-opus-5-5") s.model = "claude-haiku-5-5";
    s.settingsVersion = 2;
  }
  // Version 3: profilen sparas per bevakningsområde.
  if (s.settingsVersion < 3) {
    s.profiles = { ...(s.profiles || {}) };
    if (saved.profile && saved.profile.trim() !== FOCUSES.kultur.profile.trim()) s.profiles.kultur = saved.profile;
    s.settingsVersion = 3;
  }
  // Version 4: rutan "Sortera flödet med AI" är borttagen; AI:n slås på och
  // av bara med reglaget i Kontrollpanelen. Var rutan urkryssad blir AI:n avstängd där.
  if (s.settingsVersion < 4) {
    if (s.aiEnabled === false) s.aiPaused = true;
    s.settingsVersion = 4;
  }
  // Version 5: texttyperna (åsikt, analys, recension, reportage) sorteras bort
  // som standard. Var inget valt slås alla på.
  if (s.settingsVersion < 5) {
    if (!Array.isArray(saved.hideTypes) || !saved.hideTypes.length) s.hideTypes = [...DEFAULT_SETTINGS.hideTypes];
    s.settingsVersion = 5;
  }
  // Version 6: samma sak en gång till, efter att rutorna tömts av ett fel.
  if (s.settingsVersion < 6) {
    if (!Array.isArray(s.hideTypes) || !s.hideTypes.length) {
      logHideTypes(s, [], [...DEFAULT_SETTINGS.hideTypes], "uppgradering (standard)", "");
      s.hideTypes = [...DEFAULT_SETTINGS.hideTypes];
    }
    s.settingsVersion = 6;
  }
  // Version 7: profilerna inleds med "Jag är intresserad av ..." i stället för
  // ett yrke. Egna profiler behåller allt utom den gamla inledningen.
  if (s.settingsVersion < 7) {
    s.profiles = { ...(s.profiles || {}) };
    for (const [f, text] of Object.entries(s.profiles)) {
      if (!FOCUSES[f] || !OLD_PROFILE_INTROS[f] || typeof text !== "string") continue;
      const next = text.replace(OLD_PROFILE_INTROS[f], FOCUSES[f].profile.split("\n")[0]);
      if (next.trim() === FOCUSES[f].profile.trim()) delete s.profiles[f];
      else s.profiles[f] = next;
    }
    s.settingsVersion = 7;
  }
  s.aiEnabled = true;
  delete s.profile;
  if (!FOCUSES[s.focus]) s.focus = DEFAULT_FOCUS;
  return s;
}

export const MODELS = [
  { id: "claude-haiku-5-5", label: "Claude Haiku 5.5 (billigast, snabbast – standard)" },
  { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5 (mellanläge)" },
  { id: "claude-opus-5-5", label: "Claude Opus 5.5 (bäst omdöme, dyrast)" },
];

export function newId() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

// ---------- Hjälpfunktioner för inläsning ----------
export function stripHtml(s = "") {
  return String(s)
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

// Hämtar värde ur ett objekt med punktnotation, t.ex. "data.articles".
export function pick(obj, dotPath) {
  if (!dotPath) return undefined;
  return dotPath.split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

export function toDate(v) {
  if (v == null || v === "") return null;
  const d = typeof v === "number" ? new Date(v < 1e12 ? v * 1000 : v) : new Date(v);
  return isNaN(d) ? null : d.toISOString();
}

export function mapJsonItems(body, map = {}) {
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

// ---------- Hitta rätt flödesadress ----------
// Om en flödesadress inte fungerar letar appen själv på sajtens startsida efter
// <link rel="alternate" type="application/rss+xml">, och provar sedan vanliga
// adresser. Returnerar en lista med kandidater, bästa först.
const COMMON_FEED_PATHS = ["/rss", "/feed", "/rss.xml", "/feed/", "/rss/nyheter", "/feeds/rss", "/?service=rss"];

export function feedCandidates(html, pageUrl, failedUrl) {
  const out = [];
  const add = (u) => {
    try {
      const abs = new URL(u, pageUrl).href;
      if (abs !== failedUrl && !out.includes(abs)) out.push(abs);
    } catch {}
  };
  for (const tag of String(html || "").match(/<link\b[^>]*>/gi) || []) {
    if (!/rel=["']?alternate/i.test(tag) || !/(rss|atom)\+xml/i.test(tag)) continue;
    const href = tag.match(/href=["']([^"']+)["']/i);
    if (href) add(href[1].replace(/&amp;/g, "&"));
  }
  for (const p of COMMON_FEED_PATHS) add(p);
  return out.slice(0, 6);
}

// Fel som tyder på att adressen är fel (inte att sajten tillfälligt inte svarar).
export function looksLikeWrongFeedUrl(message = "") {
  return /HTTP (404|410|400|301|302)|inte ett giltigt RSS|inga artiklar|tomt svar|Status code (404|410)|Non-whitespace before first tag|Unexpected close tag|Feed not recognized/i.test(message);
}

// Snabb, synkron hash (FNV-1a) för artikel-id:n.
export function hashId(s) {
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619);
    h2 = Math.imul(h2 ^ c, 2246822507);
  }
  return (h1 >>> 0).toString(16).padStart(8, "0") + (h2 >>> 0).toString(16).padStart(8, "0");
}

// Lägger in nyhämtade artiklar i databasen och returnerar antalet nya.
// Artiklar som redan finns (samma adress, eller samma rubrik från samma källa)
// läggs inte in igen, så att AI:n inte bedömer dem en gång till. Artiklar som
// är äldre än sparperioden hoppas över, annars skulle de komma tillbaka efter
// att ha rensats bort.
export function addItems(db, source, rawItems) {
  const known = new Set(db.items.map((i) => i.id));
  const knownTitles = new Set(db.items.filter((i) => i.sourceId === source.id).map((i) => normTitle(i.title)));
  const resume = db.settings.feedResumeCutoff ? new Date(db.settings.feedResumeCutoff).getTime() : 0;
  const cutoff = Math.max(Date.now() - (db.settings.keepDays || 7) * 864e5, resume);
  const now = new Date().toISOString();
  let added = 0;
  for (const raw of rawItems) {
    const r = fromAggregator(raw);
    if (!r.title) continue;
    if (r.published && new Date(r.published).getTime() < cutoff) continue;
    const id = hashId(r.link || r.guid || r.title);
    const key = normTitle(r.title);
    if (known.has(id) || knownTitles.has(key)) continue;
    known.add(id);
    knownTitles.add(key);
    db.items.push({
      id,
      sourceId: source.id,
      sourceName: source.name,
      region: source.region,
      focus: itemFocus(source),
      title: r.title,
      link: r.link,
      ...(r.outletUrl ? { outletUrl: r.outletUrl } : {}),
      summary: (r.summary || "").slice(0, 600),
      published: r.published || now,
      fetchedAt: now,
      ai: null,
      feedback: null,
      starred: false,
      readAt: null,
    });
    added++;
  }
  return added;
}

// Flöden från Google Nyheter länkar via news.google.com och har mediets namn
// sist i rubriken ("Rubrik - Reuters"). Mediets riktiga adress står i
// <source url="...">, och används så att Stort nu räknar rätt medium.
function fromAggregator(r) {
  if (!r.outletUrl) return r;
  let title = r.title || "";
  if (r.outletName && title.endsWith(" - " + r.outletName)) title = title.slice(0, -(r.outletName.length + 3)).trim();
  let summary = r.summary || "";
  if (/news\.google\./.test(r.link || "") && summary.startsWith(title)) summary = "";
  return { ...r, title, summary };
}

// Nyhetskarta (Google News sitemap): <url><loc>, <news:title>,
// <news:publication_date>. Rubrik saknas ibland; då tas den ur adressen.
export function parseSitemap(xml) {
  const tag = (block, name) => {
    const m = block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, "i"));
    return m ? decodeXml(m[1].replace(/^<!\[CDATA\[|\]\]>$/g, "").trim()) : "";
  };
  const out = [];
  for (const m of xml.matchAll(/<url>([\s\S]*?)<\/url>/gi)) {
    const link = tag(m[1], "loc");
    if (!link) continue;
    const slug = link.split("?")[0].replace(/\/$/, "").split("/").pop() || "";
    const fromSlug = slug.replace(/-\d{4}-\d{2}-\d{2}$/, "").replace(/-/g, " ");
    const title = tag(m[1], "news:title") || (fromSlug ? fromSlug[0].toUpperCase() + fromSlug.slice(1) : "");
    out.push({ title, link, guid: link, summary: "", published: toDate(tag(m[1], "news:publication_date") || tag(m[1], "lastmod")) });
  }
  return out;
}
function decodeXml(s) {
  return s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&amp;/g, "&");
}

// Delen efter # i en källas adress väljer ut artiklar: kommaseparerade ord
// som ska finnas i artikelns adress eller rubrik (t.ex. "#/world/").
export function sectionFilter(items, url = "") {
  const hash = url.split("#")[1];
  if (!hash) return items;
  const terms = decodeURIComponent(hash).toLowerCase().split(",").map((t) => t.trim()).filter(Boolean);
  return items.filter((i) => terms.some((t) => `${i.link} ${i.title}`.toLowerCase().includes(t)));
}

function normTitle(t = "") {
  return t.toLowerCase().replace(/\s+/g, " ").trim();
}

// Sparat och Läst töms efter fem kalenderdagar (svensk tid): sparat i måndags
// försvinner på lördagen.
export const LIST_KEEP_DAYS = 5;
function swedishDay(t) {
  const [y, m, d] = new Date(t).toLocaleDateString("en-CA", { timeZone: "Europe/Stockholm" }).split("-").map(Number);
  return Date.UTC(y, m - 1, d) / 864e5;
}
const listExpired = (t) => Boolean(t) && swedishDay(Date.now()) - swedishDay(t) >= LIST_KEEP_DAYS;
export const inSaved = (i) => Boolean(i.starred) && !listExpired(i.starredAt);
export const inRead = (i) => Boolean(i.readAt) && !listExpired(i.readAt);

export function prune(db) {
  // Sparat som gått ut: inte längre sparat, och rensas sedan som andra artiklar.
  for (const i of db.items) if (i.starred && !inSaved(i)) {
    i.starred = false;
    i.starredAt = null;
  }
  const cutoff = Date.now() - db.settings.keepDays * 864e5;
  const sourceIds = new Set(db.sources.map((s) => s.id));
  db.items = db.items.filter(
    (i) => i.starred || (sourceIds.has(i.sourceId) && new Date(i.fetchedAt).getTime() > cutoff),
  );
}

// ---------- Källor ----------
export function cleanSource(body, existing = {}) {
  const s = { ...existing };
  if (body.name !== undefined) s.name = String(body.name).trim();
  if (body.url !== undefined) s.url = String(body.url).trim();
  if (body.type !== undefined) s.type = body.type === "json" ? "json" : "rss";
  if (body.region !== undefined) s.region = body.region === "se" ? "se" : "int";
  if (body.enabled !== undefined) s.enabled = Boolean(body.enabled);
  if (body.priority !== undefined) s.priority = Boolean(body.priority);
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

// Ett giltigt bevakningsområde: det som anges, annars det som är valt i appen.
export function pickFocus(db, focus) {
  return FOCUSES[focus] ? focus : db.settings.focus || DEFAULT_FOCUS;
}

// Nya källor hör till det bevakningsområde som är valt (eller det som anges,
// t.ex. när man lägger till sportkällor medan appen bevakar kultur).
export function newSourceDefaults(db, focus) {
  return { id: newId(), type: "rss", region: "se", enabled: true, focus: pickFocus(db, focus) };
}

// Källorna i ett visst område (för Källor-fliken), utan att byta appens område.
export function sourcesIn(db, focus) {
  const f = pickFocus(db, focus);
  return db.sources.filter((src) => itemFocus(src) === f);
}

// Första gången ett bevakningsområde väljs läggs dess standardkällor in.
// Returnerar antalet tillagda källor.
export function ensureFocusSources(db) {
  let added = 0;
  for (const focus of activeFocusList(db.settings)) {
    if (db.sources.some((src) => itemFocus(src) === focus)) continue;
    if ((db.seededFocuses || []).includes(focus)) continue;
    const have = new Set(db.sources.map((src) => src.url));
    const list = seedSources(focus).filter((src) => !have.has(src.url));
    for (const src of list) db.sources.push({ ...src, id: newId(), type: "rss", enabled: true, focus });
    db.seededFocuses = [...new Set([...(db.seededFocuses || []), focus])];
    added += list.length;
  }
  addLateSeeds(db);
  return added;
}
export const activeFocuses = (db) => activeFocusList(db.settings);

// Lägger in senare tillkomna standardkällor (en gång per källa) i områden som
// redan har använts. Returnerar antalet tillagda.
export function addLateSeeds(db) {
  const done = new Set(db.lateSeeds || []);
  const used = new Set([...(db.seededFocuses || []), ...db.sources.map(itemFocus)]);
  const have = new Set(db.sources.map((src) => src.url));
  let added = 0;
  for (const { late, ...src } of lateSeeds()) {
    const key = `${late}:${src.focus}:${src.url}`;
    if (done.has(key) || !used.has(src.focus)) continue;
    done.add(key);
    if (have.has(src.url)) continue;
    db.sources.push({ ...src, id: newId(), type: "rss", enabled: true });
    have.add(src.url);
    added++;
  }
  db.lateSeeds = [...done];
  return added;
}

// Källor som hämtas: de i valt område och i områdena i extra flöden.
export function focusSources(db) {
  const active = new Set(activeFocusList(db.settings));
  return db.sources.filter((src) => active.has(itemFocus(src)));
}
// Hur ofta en källa ska hämtas: prioriterade källor har ett eget intervall.
export const sourceMinutes = (db, s) => (s.priority ? db.settings.priorityMinutes || 2 : db.settings.refreshMinutes || 15);

// Dags att hämta källan igen? En halv minuts marginal så att en kontroll som
// kommer några sekunder för tidigt inte hoppar över ett helt varv.
export function isStale(db, s, now = Date.now()) {
  return !s.lastFetched || now - new Date(s.lastFetched).getTime() > sourceMinutes(db, s) * 60e3 - 30e3;
}

// Den som hämtades för längst sedan först.
export const queueOrder = (a, b) => new Date(a.lastFetched || 0) - new Date(b.lastFetched || 0);

// Kortaste intervallet bland de källor som hämtas (styr hur ofta molnet vaknar).
export function tickMinutes(db) {
  const normal = db.settings.refreshMinutes || 15;
  const prio = focusSources(db).some((s) => s.enabled && s.priority);
  return prio ? Math.min(normal, db.settings.priorityMinutes || 2) : normal;
}

// Artiklar i ett område (standard: det valda).
export function focusItems(db, focus) {
  const f = pickFocus(db, focus);
  return db.items.filter((i) => itemFocus(i) === f);
}
// Artiklar i alla områden som hämtas och sorteras.
export function activeItems(db) {
  const active = new Set(activeFocusList(db.settings));
  return db.items.filter((i) => active.has(itemFocus(i)));
}

// Lägger till flera källor på en gång (hoppar över adresser som redan finns).
export function addSources(db, list = [], focus) {
  const have = new Set(db.sources.map((s) => s.url));
  let added = 0;
  for (const body of list) {
    const s = cleanSource(body, newSourceDefaults(db, focus));
    if (!s.name || !/^https?:\/\//.test(s.url || "") || have.has(s.url)) continue;
    have.add(s.url);
    db.sources.push(s);
    added++;
  }
  return added;
}

export function validateSource(s) {
  if (!s.name || !/^https?:\/\//.test(s.url || "")) {
    throw new Error("Namn och en giltig adress (http/https) krävs");
  }
}

export function publicSource(db, s) {
  return { ...s, itemCount: db.items.filter((i) => i.sourceId === s.id).length };
}

export function updateSource(db, id, body) {
  const idx = db.sources.findIndex((s) => s.id === id);
  if (idx < 0) throw new Error("Hittades inte");
  db.sources[idx] = cleanSource(body, db.sources[idx]);
  const s = db.sources[idx];
  for (const i of db.items) if (i.sourceId === s.id) Object.assign(i, { sourceName: s.name, region: s.region });
  return s;
}

export function deleteSource(db, id) {
  db.sources = db.sources.filter((s) => s.id !== id);
  db.items = db.items.filter((i) => i.sourceId !== id || i.starred);
}

// ---------- Artiklar ----------
// ---------- Texttyper ----------
export const TEXT_TYPES = {
  news: "Nyhet",
  analysis: "Analys",
  opinion: "Åsikt",
  review: "Recension",
  feature: "Reportage/intervju",
  other: "Övrigt",
};

// Enkel igenkänning när AI saknas (eller för artiklar som bedömdes innan
// texttyper fanns). Tittar på rubrikens början och på adressen.
// Rubriker som nästan alltid är topplistor eller redaktionens val.
const LIST_RE = /^.{0,40}? (väljer|tipsar|rankar)\s*:|(?:^|\s)(årets|veckans|månadens|decenniets|seklets) (\d+ )?(bästa|sämsta|viktigaste)\b|^(topp|top) ?\d+\b|\b(the )?\d+ best\b|\bbest\b.{0,50}\bof (the year|the decade|the century|20\d\d)\b|^(the )?best\b[^:]{0,40}\b20\d\d\b|\b(year|20\d\d) in review\b|^(de|\d+) (\d+ )?(bästa|sämsta)\b|\brankning\b|\branked\b/i;
// Ord som tyder på en prisnyhet ("utsett till årets bästa spel", "vann pris").
const AWARD_RE = /\b(utsedd|utsett|utsedda|utsågs|vann|vinner|vinnare|prisad|prisas|pris|priset|award|awards|gala|galan|nominerad|nominerade|nominering|tilldelas|belönas|hedras|winners?|wins|won|prize|prizes|honou?red|nominated|nominations?|oscars?|grammys?|emmys?|golden globes?|baftas?|guldbagge\w*|grammis\w*)\b/i;
export const isList = (title = "") => LIST_RE.test(title) && !AWARD_RE.test(title);

const TYPE_RULES = [
  ["opinion", /^(krönika|kronika|ledare|debatt|kommentar|replik|slutreplik|insändare|signerat|opinion|column|comment|op-ed|editorial)\b/i,
    /\/(kronika|kronikor|ledare|ledarsidan|debatt|asikt|opinion|opinions|commentisfree|kommentar|signerat)(\/|$|-)/i],
  ["analysis", /^(analys|nyhetsanalys|analysis|explainer|bakgrund|fördjupning)\b/i, /\/(analys|analysis|nyhetsanalys)(\/|$|-)/i],
  ["review", /^(recension|review|betyg|kritik)\b|\breview\b|★|\d\s*\/\s*5\b/i, /\/(recension|recensioner|reviews?|kritik)(\/|$|-)/i],
  // Topplistor och val där redaktionen eller kritiker rangordnar ("DN väljer", "Årets 15 bästa").
  ["opinion", { test: isList }, /\/(topplista|basta|best-of|bast)(\/|$|-)/i],
];

export function guessType(item) {
  const title = (item.title || "").trim();
  let path = "";
  try {
    path = new URL(item.link).pathname;
  } catch {}
  for (const [type, titleRe, pathRe] of TYPE_RULES) {
    if (titleRe.test(title) || pathRe.test(path)) return type;
  }
  return null;
}

export function textType(item) {
  const ai = item.ai?.type;
  // Topplistor ("DN väljer: årets bästa ...") räknas som åsiktstexter även om
  // AI:n kallade dem nyhet eller övrigt.
  if ((!ai || ai === "other" || ai === "news") && isList(item.title)) return "opinion";
  return ai || guessType(item) || null;
}

// Omdöme med hänsyn till 👍/👎 och bortvalda texttyper.
// Returnerar { verdict, hiddenType } där hiddenType är satt när texttypen avgjorde.
function effectiveVerdict(i, settings) {
  if (i.feedback === "up") return { verdict: "relevant" };
  if (i.feedback === "down") return { verdict: "irrelevant" };
  const type = textType(i);
  if (type && (settings.hideTypes || []).includes(type)) return { verdict: "irrelevant", hiddenType: type };
  return { verdict: i.ai?.verdict };
}

function storyOptions(db) {
  const hide = db.settings.hideTypes || [];
  return { exclude: (i) => hide.includes(textType(i)) || isList(i.title) };
}

// Lästa artiklar ligger kvar i flödet, grönmarkerade. Borttagna (bocken
// tryckt två gånger) och tummen ned försvinner först efter en fördröjning,
// så att valet hinner ångras.
// Tiden att ångra är en inställning (undoSeconds, standard 30 sekunder).
export const LEAVE_DELAY_MS = 30e3;
export const undoMs = (db) => Math.max(5, Math.min(600, Number(db?.settings?.undoSeconds) || 30)) * 1000;
let leaveMs = LEAVE_DELAY_MS; // sätts från inställningen i queryItems
const since = (t) => (t ? Date.now() - new Date(t).getTime() : Infinity);
const downPending = (i) => i.feedback === "down" && since(i.feedbackAt) < leaveMs;
const dismissGone = (i) => i.dismissedAt && since(i.dismissedAt) >= leaveMs;

// På väg bort ur flödet: { kind: "down" | "dismiss", until } (millisekunder).
function leavingOf(i) {
  if (i.dismissedAt && !dismissGone(i)) return { kind: "dismiss", until: new Date(i.dismissedAt).getTime() + leaveMs };
  if (downPending(i)) return { kind: "down", until: new Date(i.feedbackAt).getTime() + leaveMs };
  return null;
}

// Händelsegrupperingen är den tyngsta beräkningen i appen. Resultatet sparas
// och återanvänds tills något som påverkar den ändras: vilka artiklar som
// finns, AI:ns bedömning av dem, dolda texttyper, eller (var tionde minut)
// tidsfönstret. Resultatet får inte ändras av den som använder det.
const storyCache = new Map(); // nyckel -> { sig, result }
function storiesOf(db, key, items, extra = {}) {
  let h = 0x811c9dc5;
  const mix = (s) => {
    for (let k = 0; k < s.length; k++) h = Math.imul(h ^ s.charCodeAt(k), 16777619);
  };
  mix(String(Math.floor(Date.now() / 600e3)));
  mix(JSON.stringify(db.settings.hideTypes || []));
  for (const i of items) {
    mix(i.id);
    mix(i.ai ? `${i.ai.verdict || ""}|${i.ai.story || ""}|${i.storyCheck?.label || ""}|${i.storyCheck?.value || ""}|${i.ai.type || ""}|${i.ai.wire ? 1 : 0}|${i.ai.acute || ""}` : "-");
  }
  const sig = `${items.length}:${h >>> 0}`;
  const hit = storyCache.get(key);
  if (hit && hit.sig === sig) return hit.result;
  const result = buildStories(items, { ...storyOptions(db), ...extra });
  storyCache.set(key, { sig, result });
  return result;
}

export function queryItems(db, query = {}) {
  const { view = "sorted", region = "", q = "", source = "", category = "", sort = "" } = query;
  leaveMs = undoMs(db);
  // focus=all: alla ämnen (Sparat och Läst).
  const allFocus = query.focus === "all";
  const all = allFocus ? db.items : focusItems(db, query.focus);
  const seFocus = allFocus ? "" : pickFocus(db, query.focus);
  const storyMaps = (allFocus ? activeFocusList(db.settings) : [seFocus]).map((f) => storiesOf(db, "f:" + f, f === seFocus ? all : focusItems(db, f)).itemToStory);
  const itemToStory = { get: (id) => { for (const m of storyMaps) { const s = m.get(id); if (s) return s; } } };
  // Sverigefilter ovanpå valet i Visa (Inrikes): bara händelser i Sverige.
  const seOnly = query.se === "1" || query.se === true;
  const hot = db.settings.hotThreshold;
  const needle = String(q).toLowerCase();

  let items = all.filter((i) => {
    const { verdict } = effectiveVerdict(i, db.settings);
    if (view === "read") {
      if (!inRead(i)) return false;
    } else if (view === "starred") {
      if (!inSaved(i)) return false;
    } else if (dismissGone(i)) return false;
    // Nyss tummad ned: ligger kvar en minut i flödet så att det går att ångra.
    if (view === "sorted" && verdict === "irrelevant" && !downPending(i)) return false;
    if (view === "relevant" && verdict !== "relevant" && !downPending(i)) return false;
    if (view === "hidden" && verdict !== "irrelevant") return false;
    // Svenskkoppling: som Sorterat, men bara det AI:n bedömt ha svenskkoppling.
    // I Inrikes: bara händelser i Sverige.
    if (view === "swedish" && ((verdict === "irrelevant" && !downPending(i)) || !(seFocus === "inrikes" ? inSweden(i) : swedishOf(i)))) return false;
    if (seOnly && !(itemFocus(i) === "inrikes" ? inSweden(i) : swedishOf(i))) return false;
    if (view === "hot") {
      const s = itemToStory.get(i.id);
      if (!s || s.independentCount < hot) return false;
    }
    if (region && i.region !== region) return false;
    if (source && i.sourceId !== source) return false;
    if (category && i.ai?.category !== category) return false;
    if (needle && !(i.title + " " + i.summary).toLowerCase().includes(needle)) return false;
    return true;
  });

  if (view === "read") items.sort((a, b) => new Date(b.dismissedAt || b.readAt) - new Date(a.dismissedAt || a.readAt));
  // Senast inkommet: det appen hämtade senast överst, oavsett när det publicerades.
  else if (sort === "arrival") items.sort((a, b) => new Date(b.fetchedAt || b.published) - new Date(a.fetchedAt || a.published) || new Date(b.published) - new Date(a.published));
  else items.sort((a, b) => new Date(b.published) - new Date(a.published));
  const total = items.length;
  items = items.slice(0, Number(query.limit) || 300).map((i) => {
    const s = itemToStory.get(i.id);
    const { verdict, hiddenType } = effectiveVerdict(i, db.settings);
    const type = textType(i);
    return {
      ...i,
      verdict,
      textType: type,
      textTypeLabel: type ? TEXT_TYPES[type] : null,
      hiddenReason: hiddenType ? `Texttypen ${TEXT_TYPES[hiddenType].toLowerCase()} är bortvald` : null,
      story: s
        ? {
            id: s.id,
            label: s.label,
            sourceCount: s.sourceCount,
            independentCount: s.independentCount,
            copiedCount: s.copiedCount,
            hot: s.independentCount >= hot,
          }
        : null,
      copied: Boolean(s?.copiedIds.has(i.id)),
      read: Boolean(i.readAt),
      dismissed: Boolean(i.dismissedAt),
      leaving: leavingOf(i),
      countries: countriesOf(i),
      focusLabel: allFocus ? FOCUSES[itemFocus(i)]?.label || null : undefined,
    };
  });
  const categories = [...new Set(all.map((i) => i.ai?.category).filter(Boolean))].sort();
  const counts = {
    starred: all.filter(inSaved).length,
    read: all.filter(inRead).length,
  };
  return { total, items, categories, counts };
}

// Landskoder (ISO 3166-1 alfa-2) som AI:n satt på artikeln, högst två.
// Artiklar som sorterades innan AI:n bedömde svenskkoppling: räkna dem som
// svenska om nyheten gäller Sverige.
export function swedishOf(i) {
  if (!i.ai) return false;
  return typeof i.ai.swedish === "boolean" ? i.ai.swedish : countriesOf(i).includes("SE");
}

// Händelsen sker i Sverige: AI:n har satt Sverige som land (artiklar utan
// länder räknas som svenska om de har svenskkoppling).
export function inSweden(i) {
  if (!i.ai) return false;
  const c = countriesOf(i);
  return c.length ? c.includes("SE") : swedishOf(i);
}

function countriesOf(i) {
  return (i.ai?.countries || []).filter((c) => /^[A-Z]{2}$/.test(c)).slice(0, 2);
}

// Länderna för en händelse: de som förekommer oftast bland artiklarna.
function storyCountries(db, story, byId = itemsById(db)) {
  const counts = new Map();
  for (const si of story.items) {
    const item = byId.get(si.id);
    for (const c of item ? countriesOf(item) : []) counts.set(c, (counts.get(c) || 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([c]) => c);
}

// Artikeln och övriga artiklar om samma händelse, som underlag för en sammanfattning.
export function briefContext(db, id) {
  const item = db.items.find((i) => i.id === id);
  if (!item) throw new Error("Hittades inte");
  const story = storiesOf(db, "f:" + itemFocus(item), focusItems(db, itemFocus(item))).itemToStory.get(id);
  const related = story
    ? ((m) => story.items.map((si) => m.get(si.id)))(itemsById(db)).filter(Boolean).slice(0, 12)
    : [];
  return { item, related };
}

// Hämtar sparad sammanfattning eller ber AI:n skriva en ny.
// sourceCount sparas, så att appen kan se när fler medier har rapporterat
// sedan sammanfattningen skrevs.
// Pågående sammanfattningar, så att samma nyhet inte sammanfattas två gånger
// samtidigt (t.ex. i bakgrunden efter Spara och när man trycker Sammanfatta).
const briefsInFlight = new Map();
export const briefsRunning = () => briefsInFlight.size;

export async function getBrief(db, id, generateBrief, refresh = false) {
  const { item, related } = briefContext(db, id);
  if (item.brief && !refresh) return item.brief;
  if (briefsInFlight.has(id)) return briefsInFlight.get(id);
  const block = aiBlock(db);
  if (block) throw new Error(block.text);
  const job = (async () => {
    const brief = await generateBrief({ ...db.settings, profile: profileFor(db.settings) }, item, related);
    brief.sourceCount = Math.max(1, new Set(related.map(outletOf)).size);
    item.brief = brief;
    return brief;
  })();
  briefsInFlight.set(id, job);
  try {
    return await job;
  } finally {
    briefsInFlight.delete(id);
  }
}

// ---------- Agenda ----------
// Tas fram bara när användaren ber om det, ett jobb per ämne åt gången.
// Resultatet sparas i db.agendas[ämne] så att det syns på alla enheter.
const agendaJobs = new Map(); // ämne -> { startedAt, range }
const agendaErrors = new Map(); // ämne -> felmeddelande
export function agendaState(db) {
  return {
    agendas: db.agendas || {},
    running: Object.fromEntries(agendaJobs),
    errors: Object.fromEntries(agendaErrors),
  };
}
// Artiklar i ämnet från de senaste två dygnen, som ledtrådar till AI:n.
function agendaHeadlines(db, focus) {
  const since = Date.now() - 48 * 3600e3;
  return focusItems(db, focus)
    .filter((i) => new Date(i.published).getTime() > since && i.ai?.verdict !== "irrelevant")
    .sort((a, b) => new Date(b.published) - new Date(a.published))
    .slice(0, 120);
}
export function startAgenda(db, body = {}, generateAgenda, save) {
  const focus = pickFocus(db, body.focus);
  const range = body.range === "tomorrow" ? "tomorrow" : "day";
  if (agendaJobs.has(focus)) return { ok: true, focus, job: null };
  // Agendan körs bara på begäran, så den fungerar även när AI:n är avstängd
  // (då görs bara just den här uppgiften). Dagsbudgeten gäller fortfarande.
  const block = aiBlock(db);
  if (block && block.reason !== "stopped") throw new Error(block.text);
  agendaErrors.delete(focus);
  agendaJobs.set(focus, { startedAt: new Date().toISOString(), range });
  const settings = { ...db.settings, focus };
  const job = generateAgenda(settings, focus, range, agendaHeadlines(db, focus))
    .then((result) => {
      db.agendas = { ...(db.agendas || {}), [focus]: result };
      save();
    })
    .catch((err) => {
      agendaErrors.set(focus, String(err?.message || err));
    })
    .finally(() => agendaJobs.delete(focus));
  return { ok: true, focus, job };
}

// "Hitta tidpunkt" för en händelse i Stort nu. Svaret sparas på första artikeln.
const originsInFlight = new Map();
export async function getOrigin(db, id, findOrigin, refresh = false) {
  const { item, related } = briefContext(db, id);
  if (item.origin && !refresh) return item.origin;
  if (originsInFlight.has(id)) return originsInFlight.get(id);
  const block = aiBlock(db);
  if (block) throw new Error(block.text);
  const job = (async () => {
    const origin = await findOrigin(db.settings, related.length ? related : [item]);
    item.origin = origin;
    return origin;
  })();
  originsInFlight.set(id, job);
  try {
    return await job;
  } finally {
    originsInFlight.delete(id);
  }
}

// När en artikel sparas sammanfattas den direkt i bakgrunden, så att
// sammanfattningen är klar när man vill läsa. Fel ignoreras: knappen
// Sammanfatta fungerar som vanligt efteråt.
export function briefInBackground(db, id, generateBrief, save) {
  const item = db.items.find((i) => i.id === id);
  if (!item || !item.starred || item.brief || !db.settings.apiKey && !generateBrief.keyFromEnv) return;
  if (aiBlock(db)) return;
  return getBrief(db, id, generateBrief)
    .then(() => save())
    .catch((err) => console.error("[sammanfatta i bakgrunden]", err.message || err));
}

// Uppslag id -> artikel (en gång per anrop i stället för en sökning per artikel).
const itemsById = (db) => new Map(db.items.map((i) => [i.id, i]));

const LOW_VALUE_MIN = 4; // egna texter som krävs för en händelse med lågt nyhetsvärde
// Just nu-händelser i Inrikes (skjutning, mord, mordförsök, dödsolycka) visas
// även med en enda källa, så länge den första artikeln är färsk.
const ACUTE_MAX_AGE_MS = 12 * 3600e3;
const acuteFresh = (i) => Boolean(acuteType(i)) && Date.now() - new Date(i.published).getTime() < ACUTE_MAX_AGE_MS;

export function queryStories(db, focus) {
  const byId = itemsById(db);
  // Händelser där alla artiklar är samma text (t.ex. en byråtext hos två
  // medier) är bara en rapportering och visas inte i Stort nu. Inte heller
  // händelser som extragranskningen bedömt ha lågt nyhetsvärde, om inte många
  // medier skriver egna texter om dem.
  const f = pickFocus(db, focus);
  const acute = f === "inrikes";
  const result = acute
    ? storiesOf(db, "acute:" + f, focusItems(db, focus), { keepSingle: acuteFresh })
    : storiesOf(db, "f:" + f, focusItems(db, focus));
  const isAcute = (s) => acute && s.acute && Date.now() - new Date(s.earliest).getTime() < ACUTE_MAX_AGE_MS;
  const stories = result.stories.filter((s) => isAcute(s) || (s.independentCount >= 2 && (s.value !== "låg" || s.independentCount >= LOW_VALUE_MIN))).map(({ copiedIds, ...rest }) => ({
    ...rest,
    countries: storyCountries(db, rest, byId),
    brief: byId.get(rest.items[0].id)?.brief || null,
    origin: byId.get(rest.items[0].id)?.origin || null,
  }));
  // Just nu-händelser först; tidsavsnitten i Stort nu behåller ordningen, så de
  // hamnar överst i sitt avsnitt.
  stories.sort((a, b) => Number(isAcute(b)) - Number(isAcute(a)));
  return { hotThreshold: db.settings.hotThreshold, focus: f, stories };
}

export function setFeedback(db, id, rawVote) {
  const item = db.items.find((i) => i.id === id);
  if (!item) throw new Error("Hittades inte");
  const vote = rawVote === "up" || rawVote === "down" ? rawVote : null;
  item.feedback = vote;
  item.feedbackAt = vote ? new Date().toISOString() : null;
  db.feedback = db.feedback.filter((f) => f.itemId !== item.id);
  if (vote) {
    db.feedback.push({ itemId: item.id, title: item.title, sourceName: item.sourceName, vote, focus: itemFocus(item), at: new Date().toISOString() });
    db.feedback = db.feedback.slice(-200);
  }
  return { ok: true, feedback: vote };
}

export function toggleStar(db, id) {
  const item = db.items.find((i) => i.id === id);
  if (!item) throw new Error("Hittades inte");
  item.starred = !item.starred;
  item.starredAt = item.starred ? new Date().toISOString() : null;
  return { ok: true, starred: item.starred };
}

// Läst-bocken. state:
//   "read"    läst, ligger kvar i flödet (även: ångra en borttagning)
//   "dismiss" läst och borttagen; försvinner ur flödet efter ångra-tiden
//   "unread"  tillbaka till flödet som oläst
// Påverkar inte vad AI:n tror att du är intresserad av.
export function setRead(db, id, body = {}) {
  const item = db.items.find((i) => i.id === id);
  if (!item) throw new Error("Hittades inte");
  const state = ["read", "dismiss", "unread"].includes(body.state) ? body.state : body.read === false ? "unread" : "read";
  const now = new Date().toISOString();
  if (state === "unread") {
    item.readAt = null;
    item.dismissedAt = null;
  } else {
    item.readAt = item.readAt || now;
    item.dismissedAt = state === "dismiss" ? now : null;
  }
  return { ok: true, readAt: item.readAt, dismissedAt: item.dismissedAt || null };
}

// Uppgraderar sparad data till nyaste formatet. Returnerar true om något ändrats.
// Status för kontrollpanelen och statusraden.
export function controlStatus(db) {
  const s = db.settings;
  return { feedPaused: Boolean(s.feedPaused), feedPausedAt: s.feedPausedAt || null, aiPaused: Boolean(s.aiPaused), aiPausedAt: s.aiPausedAt || null,
    prioritySources: focusSources(db).filter((x) => x.enabled && x.priority).length };
}

export function upgradeDb(db) {
  let changed = false;
  // Reuters-källorna som appen lade in själv är borttagna (en gång; en
  // Reuters-källa du lägger in senare får vara kvar). Sparade artiklar behålls.
  if (!db.reutersRemovedV1) {
    for (const src of db.sources.filter((x) => /reuters\.com/.test(x.url) && /^Reuters – /.test(x.name || ""))) deleteSource(db, src.id);
    db.reutersRemovedV1 = true;
    changed = true;
  }
  if (addLateSeeds(db) > 0) changed = true;
  // Förslagen från SVT:s lokala redaktioner och lokaltidningarna fick förr
  // regionen INT. De är svenska: rätta källorna och deras artiklar (en gång).
  if (!db.regionFixV1) {
    const se = new Set(SUGGESTIONS.filter((x) => x.region === "se").map((x) => x.url));
    const fixed = new Set();
    for (const src of db.sources) if (src.region === "int" && se.has(src.url)) {
      src.region = "se";
      fixed.add(src.id);
    }
    for (const i of db.items) if (fixed.has(i.sourceId)) i.region = "se";
    db.regionFixV1 = true;
    changed = true;
  }
  // GP:s avdelningsflöden (/rss/nyheter, /rss/kultur …) är nedlagda; bara
  // https://www.gp.se/rss finns kvar. Byt adress (en gång), och ta bort
  // dubbletter inom samma ämne.
  if (!db.gpFixV1) {
    const GP = "https://www.gp.se/rss";
    for (const src of [...db.sources]) {
      if (!/^https?:\/\/(www\.)?gp\.se\/rss\/[a-z]+\/?$/i.test(src.url || "")) continue;
      const dup = db.sources.find((x) => x !== src && x.url === GP && (x.focus || "") === (src.focus || ""));
      if (dup) deleteSource(db, src.id);
      else {
        src.previousUrl = src.url;
        src.url = GP;
        src.name = "GP";
        src.lastError = null;
      }
    }
    db.gpFixV1 = true;
    changed = true;
  }
  // Förr försvann lästa artiklar ur flödet efter fem minuter. Nu ligger de
  // kvar; de som redan försvunnit räknas som borttagna.
  if (!db.readKeptV1) {
    for (const i of db.items) if (i.readAt && !i.dismissedAt && since(i.readAt) > 5 * 60e3) i.dismissedAt = i.readAt;
    db.readKeptV1 = true;
    changed = true;
  }
  // Sparat före rensningen fanns: räknas som sparat nu (fem dagar från i dag).
  if (!db.starredAtV1) {
    const now = new Date().toISOString();
    for (const i of db.items) if (i.starred && !i.starredAt) i.starredAt = now;
    db.starredAtV1 = true;
    changed = true;
  }
  return changed;
}

// ---------- Inställningar ----------
export function publicSettings(db, extra = {}) {
  const { apiKey, profiles, ...rest } = db.settings;
  const focuses = Object.entries(FOCUSES).map(([id, f]) => ({ id, label: f.label }));
  return {
    ...rest,
    // Bara de ämnen som verkligen hämtas, så att appen märker om något saknas.
    extraFocuses: activeFocusList(db.settings).slice(1),
    alerts: alertSettings(db.settings),
    profile: profileFor(db.settings),
    profileIsDefault: !profiles?.[db.settings.focus],
    // Profilen för varje ämne (Inställningar → Profil för AI:n väljer ämne själv).
    focusProfiles: Object.fromEntries(Object.keys(FOCUSES).map((id) => [id, { text: profileFor({ ...db.settings, focus: id }), isDefault: !profiles?.[id] }])),
    focuses,
    hasApiKey: Boolean(apiKey),
    models: MODELS,
    ...extra,
  };
}

export function updateSettings(db, b = {}, meta = {}) {
  const s = db.settings;
  // Byt område först, så att en profiltext i samma anrop sparas på rätt område.
  // Ämnena i kolumnerna: varje fönster och enhet skickar sina. De läggs ihop
  // (i stället för att det senaste fönstret skriver över de andra), och ett
  // ämne som ingen har skickat på FOCUS_KEEP_MS slutar hämtas och sorteras.
  const now = new Date().toISOString();
  const seen = { ...(s.focusSeen || {}) };
  if (b.focus && FOCUSES[b.focus] && b.focus !== s.focus) {
    // Det förra ämnet kan synas i ett annat fönster: behåll det en stund.
    const brief = new Date(Date.now() - FOCUS_KEEP_MS + OLD_MAIN_KEEP_MS).toISOString();
    if (FOCUSES[s.focus] && !(seen[s.focus] > brief)) seen[s.focus] = brief;
    s.focus = b.focus;
  }
  // Stängda kolumner. Visar ett annat fönster ämnet skickar det sina igen.
  if (Array.isArray(b.dropFocuses)) for (const f of b.dropFocuses) delete seen[f];
  if (Array.isArray(b.extraFocuses)) for (const f of b.extraFocuses) if (FOCUSES[f]) seen[f] = now;
  for (const [f, t] of Object.entries(seen)) if (!FOCUSES[f] || Date.now() - new Date(t).getTime() >= FOCUS_KEEP_MS) delete seen[f];
  s.focusSeen = seen;
  s.extraFocuses = Object.keys(seen).sort((a, c) => new Date(seen[c]) - new Date(seen[a]));
  s.extraFocuses = activeFocusList(s).slice(1);
  if (typeof b.profile === "string") {
    // profileFocus: vilket ämnes profil texten gäller (annars första kolumnens ämne).
    const pf = FOCUSES[b.profileFocus] ? b.profileFocus : s.focus;
    const text = b.profile.trim();
    s.profiles = { ...(s.profiles || {}) };
    if (!text || text === focusOf(pf).profile.trim()) delete s.profiles[pf];
    else s.profiles[pf] = b.profile;
  }
  if (typeof b.apiKey === "string") s.apiKey = b.apiKey.trim();
  if (MODELS.some((m) => m.id === b.model)) s.model = b.model;
  if (["low", "medium", "high"].includes(b.effort)) s.effort = b.effort;
  if (b.refreshMinutes) s.refreshMinutes = Math.max(1, Math.min(1440, Number(b.refreshMinutes) || 15));
  if (b.undoSeconds !== undefined) s.undoSeconds = Math.max(5, Math.min(600, Math.round(Number(b.undoSeconds) || 30)));
  if (b.priorityMinutes) s.priorityMinutes = Math.max(1, Math.min(1440, Number(b.priorityMinutes) || 2));
  const whole = (v, min, max) => Math.max(min, Math.min(max, Math.round(Number(String(v).replace(",", ".")) || 0)));
  if (b.resumeFeedHours !== undefined) s.resumeFeedHours = whole(b.resumeFeedHours, 0, 720);
  if (b.resumeAiHours !== undefined) s.resumeAiHours = whole(b.resumeAiHours, 0, 720);
  const since = (h) => (h > 0 ? new Date(Date.now() - h * 3600e3).toISOString() : null);
  // Av: inget hämtas automatiskt. På: hämta allt från de senaste N timmarna.
  if (typeof b.feedPaused === "boolean" && b.feedPaused !== Boolean(s.feedPaused)) {
    s.feedPaused = b.feedPaused;
    s.feedPausedAt = b.feedPaused ? new Date().toISOString() : null;
    if (!b.feedPaused) s.feedResumeCutoff = since(s.resumeFeedHours);
  }
  // Av: ingen sortering eller sammanfattning. På: sortera de senaste N timmarna.
  if (typeof b.aiPaused === "boolean" && b.aiPaused !== Boolean(s.aiPaused)) {
    s.aiPaused = b.aiPaused;
    s.aiPausedAt = b.aiPaused ? new Date().toISOString() : null;
    if (!b.aiPaused) {
      s.aiResumeCutoff = since(s.resumeAiHours);
      s.aiResumedAt = new Date().toISOString();
    }
  }
  if (b.dailyMaxItems !== undefined) s.dailyMaxItems = whole(b.dailyMaxItems, 0, 100000);
  if (b.aiMaxAgeHours !== undefined) s.aiMaxAgeHours = whole(b.aiMaxAgeHours, 0, 720);
  if (b.dailyBudgetSek !== undefined) {
    const kr = Number(String(b.dailyBudgetSek).replace(",", ".")) || 0;
    s.dailyBudgetSek = kr > 0 ? Math.round(kr * 100) / 100 : 0;
  }
  if (typeof b.quietEnabled === "boolean") s.quietEnabled = b.quietEnabled;
  if (b.quietFrom !== undefined) s.quietFrom = whole(b.quietFrom, 0, 23);
  if (b.quietTo !== undefined) s.quietTo = whole(b.quietTo, 0, 23);
  if (typeof b.timeZone === "string") {
    try {
      new Intl.DateTimeFormat("en", { timeZone: b.timeZone });
      s.timeZone = b.timeZone;
    } catch {}
  }
  if (b.hotThreshold) s.hotThreshold = Math.max(2, Math.min(20, Number(b.hotThreshold) || 3));
  if (b.keepDays) s.keepDays = Math.max(1, Math.min(60, Number(b.keepDays) || 7));
  if (typeof b.aiEnabled === "boolean") s.aiEnabled = b.aiEnabled;
  if (typeof b.corsProxy === "string") s.corsProxy = b.corsProxy.trim();
  if (typeof b.briefWebSearch === "boolean") s.briefWebSearch = b.briefWebSearch;
  if (b.sekPerUsd !== undefined && b.sekPerUsd !== "") {
    const r = Number(String(b.sekPerUsd).replace(",", "."));
    if (r > 0 && r < 100) s.sekPerUsd = r;
  }
  if (Array.isArray(b.hideTypes)) {
    const next = b.hideTypes.filter((t) => t in TEXT_TYPES && t !== "news");
    const before = s.hideTypes || [];
    if ([...next].sort().join() !== [...before].sort().join()) logHideTypes(s, before, next, b.client, meta.ua);
    s.hideTypes = next;
  }
  if (b.alerts && typeof b.alerts === "object") updateAlerts(s, b.alerts);
}

// ---------- Larm ----------
// Varje regel kan slås på och av för sig. Larmen gäller bara artiklar som
// kommit in efter att larmen slogs på (since), så att inget gammalt larmar.
export function alertSettings(settings) {
  const a = settings.alerts || {};
  const rule = (k, on, min) => ({ on: a[k]?.on ?? on, min: a[k]?.min ?? min });
  return {
    enabled: Boolean(a.enabled),
    since: a.since || null,
    score: rule("score", true, 85),
    hot: rule("hot", true, 5),
    swedish: rule("swedish", false, 70),
    priority: rule("priority", false, 60),
    keywords: { on: a.keywords?.on ?? false, words: Array.isArray(a.keywords?.words) ? a.keywords.words : [] },
    focuses: Array.isArray(a.focuses) ? a.focuses.filter((f) => FOCUSES[f]) : Object.keys(FOCUSES),
    maxPerHour: a.maxPerHour ?? 6,
    // Klockslag då larm skickas: hela dygnet eller mellan from och to.
    hours: { all: a.hours?.all ?? true, from: a.hours?.from ?? 7, to: a.hours?.to ?? 23 },
  };
}

// Får larm skickas just nu?
export function alertTimeOk(settings, d = new Date()) {
  const h = alertSettings(settings).hours;
  return h.all || inHourWindow(settings.timeZone, h.from, h.to, d);
}

function updateAlerts(s, b) {
  const a = alertSettings(s);
  if (typeof b.enabled === "boolean" && b.enabled !== a.enabled) {
    a.enabled = b.enabled;
    if (b.enabled) a.since = new Date().toISOString();
  }
  for (const [k, lo, hi] of [["score", 0, 100], ["hot", 2, 30], ["swedish", 0, 100], ["priority", 0, 100]]) {
    const r = b[k];
    if (!r || typeof r !== "object") continue;
    if (typeof r.on === "boolean") a[k].on = r.on;
    if (r.min !== undefined && r.min !== "") a[k].min = Math.max(lo, Math.min(hi, Math.round(Number(r.min)) || lo));
  }
  if (b.keywords && typeof b.keywords === "object") {
    if (typeof b.keywords.on === "boolean") a.keywords.on = b.keywords.on;
    if (Array.isArray(b.keywords.words)) a.keywords.words = [...new Set(b.keywords.words.map((w) => String(w).trim()).filter(Boolean))].slice(0, 50);
  }
  if (Array.isArray(b.focuses)) a.focuses = b.focuses.filter((f) => FOCUSES[f]);
  if (b.hours && typeof b.hours === "object") {
    if (typeof b.hours.all === "boolean") a.hours.all = b.hours.all;
    const hr = (v, d) => (v === undefined || v === "" ? d : Math.max(0, Math.min(23, Math.round(Number(v)) || 0)));
    a.hours.from = hr(b.hours.from, a.hours.from);
    a.hours.to = hr(b.hours.to, a.hours.to);
  }
  if (b.maxPerHour !== undefined) a.maxPerHour = Math.max(1, Math.min(60, Math.round(Number(b.maxPerHour)) || 6));
  s.alerts = a;
}

const ALERT_KEEP = 100;
const time = (t) => new Date(t).getTime();

// Går igenom nya artiklar och händelser och returnerar larmen som ska skickas.
// Alla larm loggas i db.alertLog, även de som hålls tillbaka av taket per timme
// eller nattpausen. Samma händelse larmar bara en gång.
export function checkAlerts(db, now = Date.now()) {
  const a = alertSettings(db.settings);
  if (!a.enabled) return [];
  db.alertLog ||= [];
  const since = a.since ? time(a.since) : now;
  const sent = new Set(db.alertLog.filter((e) => now - time(e.at) < 72 * 3600e3).map((e) => e.key));
  let lastHour = db.alertLog.filter((e) => !e.held && now - time(e.at) < 3600e3).length;
  const outside = !alertTimeOk(db.settings, new Date(now));
  const aiActive = db.settings.aiEnabled && !db.settings.aiPaused;
  const prio = new Set(db.sources.filter((s) => s.priority).map((s) => s.id));
  const words = a.keywords.on ? a.keywords.words : [];
  const fresh = (i) => time(i.fetchedAt) >= since && now - time(i.published) < 24 * 3600e3 && a.focuses.includes(itemFocus(i));
  const items = db.items.filter(fresh);
  const { stories, itemToStory } = storiesOf(db, "active", activeItems(db));
  const keyOf = (i) => (itemToStory.get(i.id) ? "s:" + itemToStory.get(i.id).label.toLowerCase() : "i:" + i.id);
  const out = [];
  const add = (i, reason, title = i.title, extra = "") => {
    const key = keyOf(i);
    if (sent.has(key)) return;
    sent.add(key);
    const entry = { id: i.id, key, title, source: i.sourceName, link: i.link, reason, focus: itemFocus(i), at: new Date(now).toISOString() };
    if (outside) entry.held = "utanför larmtiden";
    else if (lastHour >= a.maxPerHour) entry.held = "taket per timme";
    else {
      lastHour++;
      out.push({ ...entry, body: `${i.sourceName}${extra} · ${reason}` });
    }
    db.alertLog.unshift(entry);
  };
  for (const i of items) {
    if (i.alertChecked) continue;
    if (!i.ai && aiActive) continue; // vänta på AI:ns bedömning
    i.alertChecked = true;
    if (i.feedback === "down") continue;
    const { verdict } = effectiveVerdict(i, db.settings);
    const ok = verdict && verdict !== "irrelevant";
    const score = i.ai?.score ?? 0;
    const text = `${i.title} ${i.summary || ""}`.toLowerCase();
    const word = words.find((w) => text.includes(w.toLowerCase()));
    if (word) add(i, `Bevakningsord: ${word}`);
    else if (ok && a.score.on && score >= a.score.min) add(i, `AI-poäng ${score}`);
    else if (ok && a.swedish.on && score >= a.swedish.min && swedishOf(i)) add(i, `🇸🇪-koppling · poäng ${score}`);
    else if (ok && a.priority.on && score >= a.priority.min && prio.has(i.sourceId)) add(i, `Prioriterad källa · poäng ${score}`);
  }
  if (a.hot.on) {
    const byId = itemsById(db);
    for (const s of stories) {
      if (s.independentCount < a.hot.min) continue;
      const members = s.items.map((x) => byId.get(x.id)).filter(Boolean);
      if (!members.some(fresh)) continue;
      const first = members[members.length - 1];
      add(first, `${s.independentCount} medier`, s.label, "");
    }
  }
  db.alertLog = db.alertLog.slice(0, ALERT_KEEP);
  return out;
}

// Meddelandet som visas som avisering.
export function alertMessage(e) {
  return { title: e.title, body: e.body || e.reason, url: e.link, tag: e.key, id: e.id };
}
