// Gränser för AI:n och för automatisk uppdatering: nödstopp, dagsbudget i
// kronor, högsta antal sorterade artiklar per dygn, åldersgräns och nattpaus.
// Dygn och klockslag räknas i användarens tidszon (settings.timeZone), även
// när koden körs hos Cloudflare.
import { localDay, todaySek } from "./usage.js";

function parts(tz, d = new Date()) {
  try {
    const out = {};
    for (const p of new Intl.DateTimeFormat("en-GB", { timeZone: tz || undefined, hour: "numeric", hourCycle: "h23" }).formatToParts(d)) {
      out[p.type] = p.value;
    }
    return out;
  } catch {
    return { hour: String(d.getHours()) };
  }
}

export function localHour(tz, d = new Date()) {
  return Number(parts(tz, d).hour) % 24;
}

// Är klockan (i användarens tidszon) mellan from och to? Går över midnatt om from > to.
export function inHourWindow(tz, from, to, d = new Date()) {
  from = Number(from);
  to = Number(to);
  if (from === to) return false;
  const h = localHour(tz, d);
  return from < to ? h >= from && h < to : h >= from || h < to;
}

// Nattpaus: ingen automatisk uppdatering mellan quietFrom och quietTo.
export function inQuietHours(settings, d = new Date()) {
  if (!settings.quietEnabled) return false;
  return inHourWindow(settings.timeZone, settings.quietFrom, settings.quietTo, d);
}

// Millisekunder tills nattpausen är slut (0 om det inte är nattpaus nu).
// Pausen slutar på ett helt klockslag, så det räcker att pröva varje timskifte.
export function quietEndsIn(settings, now = Date.now()) {
  if (!inQuietHours(settings, new Date(now))) return 0;
  let t = Math.floor(now / 3600e3) * 3600e3;
  for (let n = 0; n < 26; n++) {
    t += 3600e3;
    if (!inQuietHours(settings, new Date(t))) return t - now;
  }
  return 0;
}

// Antal artiklar som AI:n sorterat i dag.
export function classifiedToday(db) {
  const today = localDay(new Date(), db.settings.timeZone);
  let n = 0;
  for (const i of db.items) if (i.ai?.at && localDay(new Date(i.ai.at), db.settings.timeZone) === today) n++;
  return n;
}

// Hur många artiklar AI:n får sortera till i dag (Infinity = ingen gräns).
export function itemsLeftToday(db) {
  const max = Number(db.settings.dailyMaxItems) || 0;
  return max > 0 ? Math.max(0, max - classifiedToday(db)) : Infinity;
}

// Tidigaste publiceringstid för artiklar som ska sorteras (null = alla).
// Den senaste av åldersgränsen och gränsen från när AI:n startades igen.
export function ageCutoff(settings) {
  const h = Number(settings.aiMaxAgeHours) || 0;
  const times = [h > 0 ? Date.now() - h * 3600e3 : 0, settings.aiResumeCutoff ? new Date(settings.aiResumeCutoff).getTime() : 0];
  const t = Math.max(...times);
  return t > 0 ? new Date(t) : null;
}

// Ska artikeln sorteras med hänsyn till åldersgränserna? Gränsen från när
// AI:n startades igen gäller bara det som hann samlas medan den var avstängd:
// artiklar som hämtats efter starten sorteras oavsett hur gamla de är, t.ex.
// när ett ämne läggs till som kolumn och dess flöden hämtas första gången.
export function aiEligible(settings, now = Date.now()) {
  const h = Number(settings.aiMaxAgeHours) || 0;
  const maxAge = h > 0 ? now - h * 3600e3 : 0;
  const resumeCut = settings.aiResumeCutoff ? new Date(settings.aiResumeCutoff).getTime() : 0;
  const resumedAt = settings.aiResumedAt ? new Date(settings.aiResumedAt).getTime()
    : resumeCut ? resumeCut + (Number(settings.resumeAiHours) || 0) * 3600e3 : 0;
  return (i) => {
    const p = new Date(i.published).getTime();
    if (maxAge && !(p >= maxAge)) return false;
    if (resumeCut && !(p >= resumeCut) && !(new Date(i.fetchedAt).getTime() >= resumedAt)) return false;
    return true;
  };
}

// Artiklar i valt område som AI:n ska sortera (inom åldersgränserna).
export function pendingCount(db, items) {
  return pendingList(db, items).length;
}
export function pendingList(db, items) {
  const ok = aiEligible(db.settings);
  return items.filter((i) => !i.ai && ok(i));
}

// Är AI:n spärrad just nu? Gäller både sortering och sammanfattningar.
// Returnerar null eller { reason: "stopped" | "budget", text }.
export function aiBlock(db) {
  const s = db.settings;
  if (s.aiPaused) return { reason: "stopped", text: "AI:n är avstängd. Slå på den under Inställningar → Kontrollpanel." };
  const budget = Number(s.dailyBudgetSek) || 0;
  if (budget > 0) {
    const spent = todaySek(db);
    if (spent >= budget) {
      return { reason: "budget", text: `Dagsbudgeten är nådd (${fmtKr(spent)} av ${fmtKr(budget)}). AI:n startar igen i morgon.` };
    }
  }
  return null;
}

// Status för visning: spärr, eller att dagens artikelgräns är nådd.
export function aiLimitStatus(db) {
  const block = aiBlock(db);
  if (block) return block;
  if (itemsLeftToday(db) === 0) {
    return { reason: "items", text: `Dagens gräns på ${db.settings.dailyMaxItems} sorterade artiklar är nådd. Nya artiklar visas osorterade till i morgon.` };
  }
  return null;
}

function fmtKr(v) {
  return `${(Math.round(v * 100) / 100).toFixed(2).replace(".", ",")} kr`;
}
