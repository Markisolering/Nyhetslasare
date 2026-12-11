// Logik som delas av serverversionen (Node) och den fristående webbläsarversionen.
// Ingen kod här får använda Node- eller webbläsarspecifika API:er.
import { buildStories } from "./stories.js";

export const DEFAULT_PROFILE = `Jag är kultur- och nöjesjournalist i Sverige.

Intressant för mig:
- Kultur och nöje i Sverige: film, tv, serier, musik, scen, litteratur, konst, design, spel, populärkultur, kändisar och medieindustrin.
- Stora internationella kultur- och nöjesnyheter som svensk publik bryr sig om (Hollywood, streamingtjänster, stora artister, prisgalor, festivaler).
- Kulturpolitik, finansiering, bransch- och mediefrågor, avlidna kulturprofiler, priser och utmärkelser.
- Svenska namn som syns internationellt.

Ointressant:
- Sport, ekonomi, vanlig inrikes- och utrikespolitik som saknar kultur- eller nöjesvinkel.
- Rena recensioner av smala lokala evenemang utomlands, tävlingar, produkttester, shopping- och reklamtexter, horoskop.
- Rutinmässiga listor ("10 bästa ...") utan nyhetsvärde.`;

export const DEFAULT_SETTINGS = {
  profile: DEFAULT_PROFILE,
  apiKey: "",
  model: "claude-haiku-5-5",
  effort: "low",
  refreshMinutes: 15,
  hotThreshold: 3,
  keepDays: 7,
  aiEnabled: true,
  corsProxy: "",
  briefWebSearch: true, // låt AI:n söka på webben när den sammanfattar
  hideTypes: [], // texttyper som sorteras bort, t.ex. ["analysis", "opinion"]
  sekPerUsd: 9.5, // växelkurs för kostnadsräknaren
  settingsVersion: 2,
};

// Uppgraderar sparade inställningar från äldre versioner.
// Version 2: Haiku blev standardmodell i stället för Opus.
export function migrateSettings(saved = {}) {
  const s = { ...DEFAULT_SETTINGS, ...saved };
  if ((saved.settingsVersion || 1) < 2) {
    if (s.model === "claude-opus-5-5") s.model = "claude-haiku-5-5";
    s.settingsVersion = 2;
  }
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
export function addItems(db, source, rawItems) {
  const known = new Set(db.items.map((i) => i.id));
  const now = new Date().toISOString();
  let added = 0;
  for (const r of rawItems) {
    if (!r.title) continue;
    const id = hashId(r.link || r.guid || r.title);
    if (known.has(id)) continue;
    known.add(id);
    db.items.push({
      id,
      sourceId: source.id,
      sourceName: source.name,
      region: source.region,
      title: r.title,
      link: r.link,
      summary: (r.summary || "").slice(0, 600),
      published: r.published || now,
      fetchedAt: now,
      ai: null,
      feedback: null,
      starred: false,
    });
    added++;
  }
  return added;
}

export function prune(db) {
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

// Lägger till flera källor på en gång (hoppar över adresser som redan finns).
export function addSources(db, list = []) {
  const have = new Set(db.sources.map((s) => s.url));
  let added = 0;
  for (const body of list) {
    const s = cleanSource(body, { id: newId(), type: "rss", region: "se", enabled: true });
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
const TYPE_RULES = [
  ["opinion", /^(krönika|kronika|ledare|debatt|kommentar|replik|slutreplik|insändare|signerat|opinion|column|comment|op-ed|editorial)\b/i,
    /\/(kronika|kronikor|ledare|ledarsidan|debatt|asikt|opinion|opinions|commentisfree|kommentar|signerat)(\/|$|-)/i],
  ["analysis", /^(analys|nyhetsanalys|analysis|explainer|bakgrund|fördjupning)\b/i, /\/(analys|analysis|nyhetsanalys)(\/|$|-)/i],
  ["review", /^(recension|review|betyg|kritik)\b|\breview\b|★|\d\s*\/\s*5\b/i, /\/(recension|recensioner|reviews?|kritik)(\/|$|-)/i],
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
  return item.ai?.type || guessType(item) || null;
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
  return { exclude: (i) => hide.includes(textType(i)) };
}

export function queryItems(db, query = {}) {
  const { view = "sorted", region = "", q = "", source = "", category = "" } = query;
  const { itemToStory } = buildStories(db.items, storyOptions(db));
  const hot = db.settings.hotThreshold;
  const needle = String(q).toLowerCase();

  let items = db.items.filter((i) => {
    const { verdict } = effectiveVerdict(i, db.settings);
    if (view === "sorted" && verdict === "irrelevant") return false;
    if (view === "relevant" && verdict !== "relevant") return false;
    if (view === "hidden" && verdict !== "irrelevant") return false;
    if (view === "starred" && !i.starred) return false;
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

  items.sort((a, b) => new Date(b.published) - new Date(a.published));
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
    };
  });
  const categories = [...new Set(db.items.map((i) => i.ai?.category).filter(Boolean))].sort();
  return { total, items, categories };
}

// Artikeln och övriga artiklar om samma händelse, som underlag för en sammanfattning.
export function briefContext(db, id) {
  const item = db.items.find((i) => i.id === id);
  if (!item) throw new Error("Hittades inte");
  const story = buildStories(db.items, storyOptions(db)).itemToStory.get(id);
  const related = story
    ? story.items.map((si) => db.items.find((i) => i.id === si.id)).filter(Boolean).slice(0, 12)
    : [];
  return { item, related };
}

// Hämtar sparad sammanfattning eller ber AI:n skriva en ny.
export async function getBrief(db, id, generateBrief, refresh = false) {
  const { item, related } = briefContext(db, id);
  if (item.brief && !refresh) return item.brief;
  item.brief = await generateBrief(db.settings, item, related);
  return item.brief;
}

export function queryStories(db) {
  const stories = buildStories(db.items, storyOptions(db)).stories.map(({ copiedIds, ...rest }) => rest);
  return { hotThreshold: db.settings.hotThreshold, stories };
}

export function setFeedback(db, id, rawVote) {
  const item = db.items.find((i) => i.id === id);
  if (!item) throw new Error("Hittades inte");
  const vote = rawVote === "up" || rawVote === "down" ? rawVote : null;
  item.feedback = vote;
  db.feedback = db.feedback.filter((f) => f.itemId !== item.id);
  if (vote) {
    db.feedback.push({ itemId: item.id, title: item.title, sourceName: item.sourceName, vote, at: new Date().toISOString() });
    db.feedback = db.feedback.slice(-200);
  }
  return { ok: true, feedback: vote };
}

export function toggleStar(db, id) {
  const item = db.items.find((i) => i.id === id);
  if (!item) throw new Error("Hittades inte");
  item.starred = !item.starred;
  return { ok: true, starred: item.starred };
}

// ---------- Inställningar ----------
export function publicSettings(db, extra = {}) {
  const { apiKey, ...rest } = db.settings;
  return { ...rest, hasApiKey: Boolean(apiKey), models: MODELS, ...extra };
}

export function updateSettings(db, b = {}) {
  const s = db.settings;
  if (typeof b.profile === "string") s.profile = b.profile;
  if (typeof b.apiKey === "string") s.apiKey = b.apiKey.trim();
  if (MODELS.some((m) => m.id === b.model)) s.model = b.model;
  if (["low", "medium", "high"].includes(b.effort)) s.effort = b.effort;
  if (b.refreshMinutes) s.refreshMinutes = Math.max(5, Math.min(240, Number(b.refreshMinutes) || 15));
  if (b.hotThreshold) s.hotThreshold = Math.max(2, Math.min(20, Number(b.hotThreshold) || 3));
  if (b.keepDays) s.keepDays = Math.max(1, Math.min(60, Number(b.keepDays) || 7));
  if (typeof b.aiEnabled === "boolean") s.aiEnabled = b.aiEnabled;
  if (typeof b.corsProxy === "string") s.corsProxy = b.corsProxy.trim();
  if (typeof b.briefWebSearch === "boolean") s.briefWebSearch = b.briefWebSearch;
  if (b.sekPerUsd !== undefined && b.sekPerUsd !== "") {
    const r = Number(String(b.sekPerUsd).replace(",", "."));
    if (r > 0 && r < 100) s.sekPerUsd = r;
  }
  if (Array.isArray(b.hideTypes)) s.hideTypes = b.hideTypes.filter((t) => t in TEXT_TYPES && t !== "news");
}
