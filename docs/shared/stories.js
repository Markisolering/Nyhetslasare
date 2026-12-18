// Grupperar artiklar som handlar om samma händelse, så att appen kan signalera
// när många medier rapporterar om samma sak.
// Två signaler slås ihop: AI:ns "story"-etikett och likhet mellan rubrikernas ord
// (det senare fungerar även utan AI).

const STOP = new Set(
  `och att det som en på är av för med till den har de inte om ett han hon men var
  sig så kan när från vid nu ska efter ut upp hade blir blev mot även eller där
  alla vill över nya ny nytt sin sina sitt detta denna dessa här får får efter
  the a an of to in on for and is are was with at by from as it its this that be
  has have after new says say said will into over about how why what who`
    .split(/\s+/)
    .filter(Boolean),
);

function words(title) {
  return new Set(
    title
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2 && !STOP.has(w)),
  );
}

function similarity(a, b) {
  if (!a.size || !b.size) return 0;
  let common = 0;
  for (const w of a) if (b.has(w)) common++;
  return common / Math.min(a.size, b.size);
}

// Byråer vars texter ofta publiceras oförändrade hos många medier.
const WIRE_RE = /(^|[\s(\-–—\/])(TT|AP|Reuters|AFP|NTB|Ritzau|STT|dpa|ANSA|EFE|Bloomberg|PA Media)([\s)\-–—\/:,.]|$)/;

export function looksLikeWire(item) {
  return Boolean(item.ai?.wire) || WIRE_RE.test(`${item.summary || ""}`.slice(0, 160)) || WIRE_RE.test(item.title || "");
}

// Vilket medium en artikel kommer från: sajtens domän, så att flera flöden från
// samma tidning (t.ex. NYT Arts och NYT Movies) räknas som ett medium.
const ALIASES = { "bbci.co.uk": "bbc.co.uk", "bbc.com": "bbc.co.uk", "nyti.ms": "nytimes.com" };
const SECOND_LEVEL = new Set(["co", "com", "org", "net", "ac", "gov", "or", "ne"]);
export function outletOf(item) {
  try {
    const parts = new URL(item.outletUrl || item.link).hostname.replace(/^www\./, "").split(".");
    const n = parts.length >= 3 && SECOND_LEVEL.has(parts[parts.length - 2]) && parts[parts.length - 1].length === 2 ? 3 : 2;
    const domain = parts.slice(-n).join(".");
    return ALIASES[domain] || domain;
  } catch {
    return item.sourceName;
  }
}

// Egennamn i en rubrik: ord med stor begynnelsebokstav som inte står först i
// en mening (efter början, kolon, tankstreck eller citattecken), t.ex. orter,
// personer och företag. "Brand i villa i Järbo" -> {järbo}.
export function properNouns(title) {
  const out = new Set();
  let start = true;
  for (const tok of String(title || "").split(/(\s+|[:–—|?!.]|\s-\s|["”“«»'’])/u)) {
    if (!tok || /^\s+$/.test(tok)) continue;
    if (/^([:–—|?!.]|\s-\s|["”“«»'’])$/u.test(tok)) {
      start = true;
      continue;
    }
    const w = tok.replace(/[^\p{L}\p{N}-]/gu, "");
    if (w.length > 2 && !start && /^\p{Lu}/u.test(w)) {
      out.add(w.toLowerCase());
      // "SSAB-bygget" räknas också som "SSAB".
      for (const part of w.split("-")) if (part.length > 2 && /^\p{Lu}/u.test(part)) out.add(part.toLowerCase());
    }
    start = false;
  }
  return out;
}

// Båda rubrikerna nämner egennamn men inga gemensamma: olika händelser
// (t.ex. samma sorts olycka på två orter).
function namesConflict(a, b) {
  if (!a.size || !b.size) return false;
  for (const w of a) if (b.has(w)) return false;
  return true;
}

// Som similarity, men varje ord väger efter hur ovanligt det är.
function weightedSimilarity(a, b, idf) {
  let common = 0, sa = 0, sb = 0;
  for (const w of a) {
    const v = idf(w);
    sa += v;
    if (b.has(w)) common += v;
  }
  for (const w of b) sb += idf(w);
  const min = Math.min(sa, sb);
  return min ? common / min : 0;
}

// Myndigheter (t.ex. Polisens händelsenotiser) är källor, inte medier: de
// räknas inte som en oberoende rapportering.
const OFFICIAL_RE = /(^|\.)(polisen|krisinformation|smhi|regeringen|riksdagen|trafikverket|domstol|aklagare|sakerhetspolisen|msb)\.se$/;
export const isOfficialOutlet = (outlet) => OFFICIAL_RE.test(String(outlet || ""));

// Händelsenyheter (brott, olyckor, bränder): många liknande händelser varje
// dag, så rubriklikhet räcker inte när AI:n gett dem olika händelseetiketter.
const EVENT_RE = /brott|rätt|polis|olyck|brand|kris|våld|katastrof|terror/i;
const isEventNews = (item) => EVENT_RE.test(item.ai?.category || "");

function textWords(item) {
  return words(`${item.title} ${item.summary || ""}`);
}

function jaccard(a, b) {
  if (!a.size || !b.size) return 0;
  let common = 0;
  for (const w of a) if (b.has(w)) common++;
  return common / (a.size + b.size - common);
}

// Delar upp en händelse i grupper av (nästan) identisk text. Samma byråtext hos
// fem medier blir en grupp, alltså en oberoende rapportering.
function textGroups(group) {
  const sets = group.map(textWords);
  const parent = group.map((_, k) => k);
  const find = (k) => (parent[k] === k ? k : (parent[k] = find(parent[k])));
  const wire = group.map(looksLikeWire);
  // Samma rubrik ord för ord (minst tre ord): samma text, även om ingressen
  // saknas eller skiljer sig (t.ex. en byråtext som en sajt kortat ingressen på).
  const titles = group.map((i) => {
    const w = [...words(i.title)];
    return w.length >= 3 ? w.join(" ") : "";
  });
  for (let a = 0; a < group.length; a++) {
    for (let b = a + 1; b < group.length; b++) {
      const bothWire = wire[a] && wire[b];
      const sameText = !bothWire && ((titles[a] && titles[a] === titles[b]) ||
        (sets[a].size >= 6 && sets[b].size >= 6 && jaccard(sets[a], sets[b]) >= 0.7));
      if (sameText || bothWire) parent[find(a)] = find(b);
    }
  }
  const out = new Map();
  group.forEach((item, k) => {
    const r = find(k);
    if (!out.has(r)) out.set(r, []);
    out.get(r).push(item);
  });
  return [...out.values()];
}

// Händelseetiketten: den granskade (efter extragranskningen av Stort nu) går
// före AI:ns första etikett.
export const storyKey = (i) => i.storyCheck?.label || i.ai?.story || "";

// Automatiska bostadsnotiser ("Radhus i Arvika får ny ägare", "Villa såld för
// 3 miljoner"): varje notis gäller ett eget hus. De slås aldrig ihop med andra
// artiklar, varken via AI:ns etikett eller rubriklikhet.
const PROPERTY_RE = /\b(hus|villa|villan|radhus|radhuset|stuga|stugan|fritidshus|bostadsrätt|lägenhet|parhus|kedjehus|tomt|gård|gården|fastighet|kvadratmeter|kvm)\b.*\b(ny(a)? ägare|bytt ägare|såld|sålts|sålt|köpt)/i;
export const isPropertyNotice = (item) => PROPERTY_RE.test(item.title || "");

// Just nu-händelser (Inrikes): AI:ns märkning. Artiklar som sorterades innan
// märkningen fanns (acute saknas) känns igen på ord i rubrik och ingress.
const ACUTE_WORDS = [
  ["mordförsök", /mordförsök/i],
  ["skjutning", /skottlossning|skjuten|skjutning|sköts|skott avlo|skott mot/i],
  ["mord", /\bmord(et)?\b|mördad|mördades|knivmord|dödad|dödades/i],
  ["dödsolycka", /dödsolycka|omkom|död(e)? (efter|i) (en )?(olycka|trafikolycka|krock|kollision|singelolycka)|dog (efter|i) (en )?(olycka|trafikolycka|krock)/i],
];
const NOT_ACUTE = /\b(dom|domen|döms|dömd|dömdes|dömts|åtal|åtalet|åtalas|åtalad|åtalade|rättegång|rättegången|hovrätt|hovrätten|tingsrätt|tingsrätten|häktad|häktades|häktas|frias|friad|friades|minnesstund|år sedan|statistik)\b/i;
export function acuteType(item) {
  const a = item.ai?.acute;
  if (a) return a === "none" ? null : a;
  if (!item.ai) return null;
  const text = `${item.title} ${item.summary || ""}`;
  if (NOT_ACUTE.test(text)) return null;
  return ACUTE_WORDS.find(([, re]) => re.test(text))?.[0] || null;
}

export function buildStories(items, { windowHours = 72, exclude = () => false, keepSingle = () => false } = {}) {
  const cutoff = Date.now() - windowHours * 3600e3;
  const recent = items.filter(
    (i) => new Date(i.published).getTime() > cutoff && i.ai?.verdict !== "irrelevant" && !exclude(i),
  );

  // union-find
  const parent = recent.map((_, k) => k);
  const find = (k) => (parent[k] === k ? k : (parent[k] = find(parent[k])));
  const union = (a, b) => (parent[find(a)] = find(b));

  const property = recent.map(isPropertyNotice);
  const byStory = new Map();
  recent.forEach((item, k) => {
    const s = storyKey(item).toLowerCase();
    if (!s || property[k]) return;
    if (byStory.has(s)) union(k, byStory.get(s));
    else byStory.set(s, k);
  });

  // Rubriklikhet: jämför bara artiklar som har ord gemensamt (ordindex), i
  // stället för varje artikel mot alla andra. Mediet räknas ut en gång per
  // artikel. Samma regel som förut: minst 60 % gemensamma ord, olika medier.
  const outlets = recent.map(outletOf);
  const wordSets = recent.map((i) => words(i.title));
  const names = recent.map((i) => properNouns(i.title));
  const index = new Map();
  wordSets.forEach((set, k) => {
    if (set.size < 3) return;
    for (const w of set) {
      if (!index.has(w)) index.set(w, []);
      index.get(w).push(k);
    }
  });
  // Ord som står i väldigt många rubriker säger lite om vilken händelse det
  // gäller; de räknas fortfarande i likheten men används inte för att hitta par.
  const MAX_POSTINGS = 2000;
  // Ordens vikt: ovanliga ord (namn, orter, företag) väger tungt, vanliga
  // (brand, villa, man, död, olycka) lätt. Två rubriker som bara delar vanliga
  // ord är inte samma händelse ("Brand i villa i Järbo" / "Brand i Finspång").
  const n = recent.length;
  const idf = (w) => Math.log((n + 1) / ((index.get(w)?.length || 0) + 1)) + 0.1;
  const shared = new Map();
  for (let a = 0; a < recent.length; a++) {
    if (wordSets[a].size < 3 || property[a]) continue;
    shared.clear();
    for (const w of wordSets[a]) {
      const list = index.get(w);
      if (!list || list.length > MAX_POSTINGS) continue;
      for (const b of list) if (b > a) shared.set(b, (shared.get(b) || 0) + 1);
    }
    for (const b of shared.keys()) {
      if (outlets[a] === outlets[b] || property[b]) continue;
      // Händelsenyheter med olika etiketter från AI:n: inte samma händelse bara
      // för att rubrikerna liknar varandra.
      const la = recent[a].ai?.story, lb = recent[b].ai?.story;
      if (la && lb && la.toLowerCase() !== lb.toLowerCase() && (isEventNews(recent[a]) || isEventNews(recent[b]))) continue;
      // Granskade som olika händelser: slås inte ihop igen för att rubrikerna liknar varandra.
      const ca = recent[a].storyCheck?.label, cb = recent[b].storyCheck?.label;
      if (ca && cb && ca.toLowerCase() !== cb.toLowerCase()) continue;
      if (namesConflict(names[a], names[b])) continue;
      if (similarity(wordSets[a], wordSets[b]) >= 0.6 && weightedSimilarity(wordSets[a], wordSets[b], idf) >= 0.6) union(a, b);
    }
  }

  const groups = new Map();
  recent.forEach((item, k) => {
    const root = find(k);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(item);
  });

  const stories = [];
  const itemToStory = new Map();
  for (const [root, group] of groups) {
    const sources = [...new Set(group.map((i) => i.sourceName))];
    const outlets = new Set(group.map(outletOf));
    // Med en enda källa: bara när keepSingle släpper igenom (just nu-händelser).
    if (outlets.size < 2 && !group.some(keepSingle)) continue;
    group.sort((a, b) => new Date(b.published) - new Date(a.published));
    const labelCounts = new Map();
    for (const i of group) {
      const k = storyKey(i);
      if (k) labelCounts.set(k, (labelCounts.get(k) || 0) + 1);
    }
    const label = [...labelCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || group[0].title;
    // Oberoende rapportering: varje grupp av samma text räknas en gång, och en
    // källa räknas bara en gång.
    const tg = textGroups(group);
    const copied = new Set();
    const dupOf = new Map(); // artikel-id -> id för första artikeln med samma text
    for (const g of tg) {
      const srcs = [...new Set(g.map(outletOf))];
      if (srcs.length > 1) for (const i of g) copied.add(i.id);
      if (g.length > 1) for (const i of g) dupOf.set(i.id, g[0].id);
    }
    const independentSources = new Set();
    let textCount = 0; // olika texter (för "samma text"-räkningen)
    let independentCount = 0; // olika texter från medier (inte myndigheter)
    for (const g of tg) {
      const srcs = g.map(outletOf).filter((n) => !independentSources.has(n));
      if (!srcs.length) continue;
      textCount++;
      if (srcs.some((n) => !isOfficialOutlet(n))) independentCount++;
      srcs.forEach((n) => independentSources.add(n));
    }
    const story = {
      id: String(root) + "-" + group[0].id,
      label,
      sourceCount: outlets.size,
      independentCount,
      copiedCount: outlets.size - textCount,
      // Alla artiklar har gåtts igenom av AI:ns extragranskning.
      checked: group.every((i) => i.storyCheck),
      // Nyhetsvärde från extragranskningen: det högsta bland artiklarna.
      value: ["hög", "medel", "låg"].find((v) => group.some((i) => i.storyCheck?.value === v)) || null,
      // Just nu-händelse (Inrikes): skjutning, mord, mordförsök, dödsolycka.
      acute: group.map(acuteType).find(Boolean) || null,
      sources,
      regions: [...new Set(group.map((i) => i.region))],
      latest: group[0].published,
      earliest: group[group.length - 1].published,
      items: group.map((i) => ({
        id: i.id,
        title: i.title,
        link: i.link,
        sourceName: i.sourceName,
        published: i.published,
        copied: copied.has(i.id),
        dup: dupOf.get(i.id),
      })),
    };
    stories.push(story);
    story.copiedIds = copied;
    for (const i of group) itemToStory.set(i.id, story);
  }
  stories.sort((a, b) => b.independentCount - a.independentCount || b.sourceCount - a.sourceCount || new Date(b.latest) - new Date(a.latest));
  return { stories, itemToStory };
}
