// Räknar tokens och kostnad för AI-anropen. Används av både servern och
// webbläsarläget. Kostnaden räknas ut när anropet görs, med priserna nedan.

// Dollar per miljon tokens (Anthropics listpriser).
export const PRICES = {
  "claude-haiku-5-5": { in: 0.1, out: 0.5, cacheRead: 0.01, cacheWrite: 0.125,
    // Haiku 5.5 är dyrare när en enskild fråga är längre än 100 000 tokens.
    long: { over: 100000, in: 0.5, out: 2.5, cacheRead: 0.05, cacheWrite: 0.625 } },
  "claude-sonnet-5-5": { in: 2, out: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  "claude-opus-5-5": { in: 4, out: 20, cacheRead: 0.2, cacheWrite: 5 },
};
// Webbsökning: 10 dollar per 1 000 sökningar.
export const WEB_SEARCH_USD = 0.01;
export const DEFAULT_SEK_PER_USD = 9.5;

const KINDS = { classify: "Sortering", brief: "Sammanfattningar", origin: "Tidpunkter", agenda: "Agenda", storycheck: "Granskning av Stort nu" };
const KEEP_DAYS = 400;

function priceFor(model, promptTokens) {
  const key = Object.keys(PRICES).find((k) => model?.startsWith(k));
  const p = PRICES[key] || PRICES["claude-opus-5-5"]; // okänd modell: räkna högt hellre än lågt
  return p.long && promptTokens > p.long.over ? p.long : p;
}

export function costUsd(model, u) {
  const prompt = u.input + u.cacheRead + u.cacheWrite;
  const p = priceFor(model, prompt);
  return (u.input * p.in + u.output * p.out + u.cacheRead * p.cacheRead + u.cacheWrite * p.cacheWrite) / 1e6 +
    u.searches * WEB_SEARCH_USD;
}

// Dagens datum (ÅÅÅÅ-MM-DD) i användarens tidszon, om den är känd.
export function localDay(d = new Date(), tz) {
  if (tz) {
    try {
      return new Intl.DateTimeFormat("sv-SE", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
    } catch {}
  }
  const z = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
}

// Vad AI:n kostat hittills i dag, i kronor.
export function todaySek(db) {
  const day = db.usage?.days?.[localDay(new Date(), db.settings?.timeZone)] || {};
  let usd = 0;
  for (const v of Object.values(day)) usd += v.usd || 0;
  return usd * (db.settings?.sekPerUsd || DEFAULT_SEK_PER_USD);
}

function empty() {
  return { calls: 0, input: 0, output: 0, searches: 0, usd: 0 };
}

function add(a, b) {
  for (const k of Object.keys(a)) a[k] += b[k] || 0;
  return a;
}

// Sparar förbrukningen från ett svar från Messages API.
// kind: "classify" eller "brief".
export function recordUsage(db, response, kind, fallbackModel) {
  const u = response?.usage;
  if (!u) return;
  const tokens = {
    input: u.input_tokens || 0,
    output: u.output_tokens || 0,
    cacheRead: u.cache_read_input_tokens || 0,
    cacheWrite: u.cache_creation_input_tokens || 0,
    searches: u.server_tool_use?.web_search_requests || 0,
  };
  const entry = {
    calls: 1,
    input: tokens.input + tokens.cacheRead + tokens.cacheWrite,
    output: tokens.output,
    searches: tokens.searches,
    usd: costUsd(response.model || fallbackModel, tokens),
  };
  if (!db.usage) db.usage = { since: new Date().toISOString(), days: {} };
  const day = (db.usage.days[localDay(new Date(), db.settings?.timeZone)] ||= {});
  add((day[kind] ||= empty()), entry);

  const keys = Object.keys(db.usage.days).sort();
  while (keys.length > KEEP_DAYS) delete db.usage.days[keys.shift()];
}

export function resetUsage(db) {
  db.usage = { since: new Date().toISOString(), days: {} };
}

// Sammanställning för visning: idag, den här månaden och totalt, uppdelat på
// sortering och sammanfattningar. Kronor räknas med vald växelkurs.
export function usageSummary(db, sekPerUsd = DEFAULT_SEK_PER_USD) {
  const days = db.usage?.days || {};
  const today = localDay(new Date(), db.settings?.timeZone);
  const month = today.slice(0, 7);
  const periods = { today: {}, month: {}, total: {} };
  for (const [day, kinds] of Object.entries(days)) {
    for (const [kind, v] of Object.entries(kinds)) {
      const targets = ["total"];
      if (day.startsWith(month)) targets.push("month");
      if (day === today) targets.push("today");
      for (const t of targets) {
        add((periods[t][kind] ||= empty()), v);
        add((periods[t].all ||= empty()), v);
      }
    }
  }
  const withSek = (v = empty()) => ({ ...v, sek: v.usd * sekPerUsd });
  const out = {};
  for (const [p, kinds] of Object.entries(periods)) {
    out[p] = { all: withSek(kinds.all) };
    for (const k of Object.keys(KINDS)) out[p][k] = withSek(kinds[k]);
  }
  return { ...out, kinds: KINDS, since: db.usage?.since || null, sekPerUsd };
}
