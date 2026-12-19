// AI-sortering av flödet med Claude. Delas av server- och webbläsarversionen:
// SDK-klassen, lagringen och nyckeln skickas in utifrån.
import { activeFocusList, focusOf, itemFocus, profileFor } from "./focus.js";
import { aiBlock, ageCutoff, itemsLeftToday } from "./limits.js";
import { buildStories, storyKey } from "./stories.js";
// Varje artikel får ett omdöme (relevant / kanske / ointressant), en poäng,
// en kategori, en kort motivering och en "story"-etikett som används för att
// se när flera medier rapporterar om samma sak.

const BATCH_SIZE = 40;
const MAX_TRIES = 3; // så många försök får en artikel innan den släpps igenom osorterad-men-klar
const STALE_RUN_MS = 5 * 60e3; // en körning som hängt så här länge räknas som död
const CALL_TIMEOUT_MS = 120e3; // ett AI-anrop får ta högst så lång tid (annars 10 min × 3 försök)
const MAX_PER_RUN = 400; // tak per körning så att kostnaden inte skenar

const OUTPUT_SCHEMA = {
  type: "object",
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          verdict: { type: "string", enum: ["relevant", "maybe", "irrelevant"] },
          score: { type: "integer" },
          category: { type: "string" },
          story: { type: "string" },
          reason: { type: "string" },
          wire: { type: "boolean" },
          type: { type: "string", enum: ["news", "analysis", "opinion", "review", "feature", "other"] },
          countries: { type: "array", items: { type: "string" } },
          swedish: { type: "boolean" },
          acute: { type: "string", enum: ["none", "skjutning", "mord", "mordförsök", "dödsolycka"] },
        },
        required: ["id", "verdict", "score", "category", "story", "reason", "wire", "type", "countries", "swedish", "acute"],
        additionalProperties: false,
      },
    },
  },
  required: ["items"],
  additionalProperties: false,
};

function buildSystem(settings, allFeedback) {
  const focus = focusOf(settings.focus);
  const feedback = allFeedback.filter((f) => itemFocus(f) === (settings.focus || "kultur"));
  const liked = feedback.filter((f) => f.vote === "up").slice(-15);
  const disliked = feedback.filter((f) => f.vote === "down").slice(-15);
  const fmt = (arr) => arr.map((f) => `- [${f.sourceName}] ${f.title}`).join("\n") || "(inga än)";
  return `Du sorterar ett nyhetsflöde åt en ${focus.journalist}. Bedöm varje artikel utifrån journalistens profil nedan.

<profil>
${profileFor(settings)}
</profil>

<exempel_som_journalisten_gillat>
${fmt(liked)}
</exempel_som_journalisten_gillat>

<exempel_som_journalisten_markerat_ointressanta>
${fmt(disliked)}
</exempel_som_journalisten_markerat_ointressanta>

För varje artikel, returnera:
- verdict: "relevant" (journalisten bör se den), "maybe" (gränsfall), eller "irrelevant" (kan sorteras bort).
- score: 0–100, hur intressant och nyhetsviktig den är för journalisten.
- category: en kort kategori på svenska. Använd helst någon av: ${focus.categories}.
- story: en kort etikett på svenska (3–7 ord) som beskriver den konkreta nyhetshändelsen, så att artiklar från olika medier om SAMMA händelse får EXAKT samma etikett. Återanvänd ordagrant en etikett från listan över befintliga etiketter om artikeln handlar om samma händelse. Hitta annars på en ny, saklig etikett (t.ex. "Avicii-museet stänger", "Oscarsnomineringarna 2027"). Etiketten ska gälla en konkret händelse, aldrig ett allmänt tema: olika mediers årslistor, topplistor, recensioner eller krönikor får INTE samma etikett bara för att de handlar om samma ämne eller år – ge då varje artikel en egen etikett.
  Vardagliga händelser som liknar varandra (olyckor, dödsfall, bränder, skjutningar, knivdåd, misshandel, gripanden, rån) inträffar ofta på flera platser samma dag. Ta då med ort och det som skiljer händelsen från andra (t.ex. "Man påkörd av tvärbanan i Stockholm", "Dödsolycka på E4 vid Gävle"). Återanvänd en befintlig etikett bara om det är samma händelse: samma plats, samma tid och samma inblandade. Liknande händelser på olika platser är OLIKA händelser och får olika etiketter.
  Automatiskt skrivna lokalnotiser (t.ex. "Radhus i Arvika får ny ägare", "Villa i Kalix såld för 3 miljoner", bolagsregistreringar, väder- och trafiknotiser) gäller var och en sin egen sak: ge varje sådan artikel en egen etikett med ort och adress, aldrig en gemensam som "Bostäder byter ägare". De har lågt nyhetsvärde (score under 20) om inte affären i sig är anmärkningsvärd.
- reason: en kort motivering på svenska, max 15 ord.
- wire: true om artikeln ser ut att vara en nyhetsbyråtext (TT, AP, Reuters, AFP, NTB, Ritzau m.fl.) som publicerats i stort sett oförändrad, t.ex. med byrånamnet i ingressen eller med samma formuleringar som en artikel från en annan källa i listan. Annars false.

- type: texttypen. Bedöm vad texten är, inte vilka ord rubriken innehåller: "GTA VI utsett till årets bästa spel" är en nyhet om ett pris, inte en recension eller topplista.
  "news" = nyhetsartikel som rapporterar vad som har hänt eller ska hända (även korta notiser och pressmeddelandeartiklar).
  "analysis" = analys, nyhetsanalys, bakgrund eller förklarande text där skribenten tolkar och värderar en händelse.
  "opinion" = åsiktstext: krönika, ledare, debattartikel, kommentar, replik, kolumn, signerad text, kulturessä som argumenterar.
  "review" = recension eller kritik av ett verk, en föreställning eller ett album.
  "feature" = reportage, porträtt eller intervju utan tydlig nyhet.
  "other" = annat, t.ex. tävlingar, guider, quiz, servicetexter.
  Topplistor och rankningar där redaktionen eller kritiker väljer ut och värderar (t.ex. "DN väljer: årets 15 bästa filmer", "Årets bästa album", "Topp 10", "The 25 best ...") räknas som "opinion", eftersom de bygger på skribentens omdöme.
  Ledtrådar: ord som "Krönika", "Ledare", "Debatt", "Analys", "Recension", "Review", "Opinion", "väljer" eller "bästa" i rubrik eller ingress, betyg (★, 4/5), jag-form med värderingar.
  Förklarande rubrikord som "därför", "så", "det här betyder", "här är", "så påverkas du" eller "förklarar" är vanliga i vanliga nyhetsartiklar och räcker INTE för "analysis". Välj "analysis" bara om det finns fler tydliga markörer: etiketten "Analys"/"Nyhetsanalys"/"Kommentar" i rubrik, ingress eller adress (t.ex. /analys/), en namngiven analytiker eller korrespondent som själv tolkar och värderar, eller en text som bara resonerar kring redan kända uppgifter utan nya fakta. En artikel med nya uppgifter, citat från en källa eller en intervju där någon berättar om planer eller beslut är "news" även om rubriken innehåller "därför" (t.ex. "Lantisen styr mediejättens miljardoffensiv – därför är Sverige avgörande", där chefen intervjuas om nya planer = "news").
  Bedöm verdict utifrån ämnet, inte texttypen – texttypen filtreras separat.

- countries: det eller de länder nyheten huvudsakligen gäller, som ISO 3166-1 alfa-2-koder med versaler (t.ex. ["SE"], ["US", "GB"]). Högst två, det viktigaste först. Ange två bara när nyheten tydligt gäller minst två länder. Tom lista om inget land går att avgöra.

- acute: ${settings.focus === "inrikes" ? `"skjutning", "mord", "mordförsök" eller "dödsolycka" BARA när artikeln rapporterar om en sådan händelse i Sverige som just har inträffat eller pågår (samma dag eller natt, t.ex. polisen på plats, någon förd till sjukhus, avspärrningar, "i kväll", "under natten"). "skjutning" = skottlossning eller skjutning, även när ingen har skadats (t.ex. "polisinsats efter larm om skottlossning", "skott avlossade mot bostad"). "mord" = någon har dödats med våld. "dödsolycka" = någon har omkommit i en olycka (trafik, arbetsplats, drunkning, brand). I alla andra fall "none": t.ex. rättegångar, åtal, domar, gripanden eller uppföljningar dagar senare, minnesstunder, statistik, utredningar, händelser utomlands, och andra brott eller olyckor utan dödsfall.` : `alltid "none".`}
- swedish: true om nyheten har en tydlig svensk koppling: den handlar om Sverige eller om svenska personer, idrottare, artister, lag, företag, organisationer eller verk, även när det sker utomlands (t.ex. en svensk spelare i NHL eller en svensk film i Cannes). Annars false.

Om nyhetsbyråer: samma byråtext publiceras ofta oförändrad hos många medier. Det betyder INTE att många redaktioner har bevakat händelsen självständigt. Höj alltså inte poängen för att samma text finns hos flera källor. Bedöm nyhetsvärdet i sig. Egna artiklar med egna uppgifter, intervjuer eller vinklar från flera medier är däremot en stark signal.

${focus.guidance ? `Särskilt för den här bevakningen:\n${focus.guidance}\n\n` : ""}Använd "irrelevant" bara när artikeln tydligt ligger utanför journalistens bevakning. Var hellre generös med "maybe" än att sortera bort något som kan vara en nyhet. Returnera alla artiklar du fått, med samma id.`;
}

function buildUser(batch, existingStories) {
  const stories = existingStories.length
    ? existingStories.map((s) => `- ${s}`).join("\n")
    : "(inga än)";
  // Korta löpnummer som id: långa hash-id:n skrev AI:n ibland av fel, och då
  // blev artikeln aldrig sorterad.
  const items = batch.map((i, n) => ({
    id: String(n + 1),
    källa: i.sourceName,
    region: i.region === "se" ? "Sverige" : "Internationellt",
    rubrik: i.title,
    länk: i.link,
    ingress: (i.summary || "").slice(0, 300),
  }));
  return `<befintliga_etiketter>
${stories}
</befintliga_etiketter>

<artiklar>
${JSON.stringify(items, null, 1)}
</artiklar>`;
}

async function classifyBatch(client, settings, batch, existingStories, feedback, onUsage) {
  const params = {
    model: settings.model,
    max_tokens: 16000,
    system: buildSystem(settings, feedback),
    messages: [{ role: "user", content: buildUser(batch, existingStories) }],
    output_config: {
      effort: settings.effort || "low",
      format: { type: "json_schema", schema: OUTPUT_SCHEMA },
    },
  };
  // Om modellen avböjer en förfrågan (säkerhetsfilter) körs den om på en
  // reservmodell på serversidan. Haiku har ingen reservmodell.
  const useFallback = !settings.model.startsWith("claude-haiku");
  const response = useFallback
    ? await client.beta.messages.create({
        ...params,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
      })
    : await client.messages.create(params);
  onUsage(response, "classify", settings.model);

  if (response.stop_reason === "refusal") {
    throw new Error("AI:n avböjde att bedöma en grupp artiklar");
  }
  if (response.stop_reason === "max_tokens") {
    throw new Error("AI-svaret blev för långt (max_tokens)");
  }
  const text = response.content.find((b) => b.type === "text")?.text;
  if (!text) throw new Error("Tomt svar från AI");
  return JSON.parse(text).items;
}

// ---------- Extragranskning av Stort nu ----------
// Grupperingen (samma etikett eller liknande rubriker) kan klumpa ihop olika
// händelser som liknar varandra, t.ex. flera olyckor på olika orter. Grupper
// med minst CHECK_MIN_OUTLETS medier och nya, ogranskade artiklar skickas till
// AI:n, som delar upp dem i de verkliga händelserna. Resultatet sparas på
// artiklarna (storyCheck) och går före den första etiketten.
const CHECK_MIN_OUTLETS = 2;
const CHECK_MAX_STORIES = 6; // per körning
const CHECK_MAX_ITEMS = 120; // per grupp
const CHECK_CHUNK = 40; // artiklar per anrop
const CHECK_MAX_AGE_MS = 12 * 3600e3; // bara händelser med en artikel från de senaste tolv timmarna
// Tidsavsnitten i Stort nu (timmar): granskningen går uppifrån och ned, avsnitt
// för avsnitt, och tar händelserna i samma ordning som de visas.
const CHECK_STEPS = [1, 3, 6, 12];
const CHECK_MAX_ROUNDS = 10; // omgångar à CHECK_MAX_STORIES när flödet är genomgånget
// Höjs när granskningens regler ändras: händelser granskade med äldre regler
// granskas om (inom tidsgränsen ovan).
const CHECK_VERSION = 2;
// Personer skadade, till sjukhus eller döda: nyhetsvärdet är aldrig lågt.
const HURT_RE = /sjukhus|ambulans|skadad|skadade|skadades|skadats|livshotande|omkom|omkommit|\bdöd(a|e)?\b|dödsolycka|dödad|dödades/i;

const CHECK_SCHEMA = {
  type: "object",
  properties: {
    groups: {
      type: "array",
      items: {
        type: "object",
        properties: {
          label: { type: "string" },
          ids: { type: "array", items: { type: "string" } },
          value: { type: "string", enum: ["hög", "medel", "låg"] },
        },
        required: ["label", "ids", "value"],
        additionalProperties: false,
      },
    },
  },
  required: ["groups"],
  additionalProperties: false,
};

const CHECK_SYSTEM = `Du är en noggrann nyhetsredaktör. Du får artiklar från olika medier som en automatisk gruppering har bedömt handlar om samma nyhetshändelse. Grupperingen gör ibland fel och klumpar ihop händelser som bara liknar varandra.

Dela upp artiklarna i de faktiska händelserna:
- Samma händelse = samma konkreta händelse: samma plats, ungefär samma tid och samma inblandade personer, företag eller verk. Uppföljningar (nya uppgifter, gripanden, åtal, reaktioner) av samma händelse hör till samma grupp.
- Liknande händelser på olika platser eller vid olika tillfällen är OLIKA händelser, t.ex. två trafikolyckor på olika orter, eller två olika skjutningar.
- Titta på orter och detaljer i rubrik, ingress och länkens adress (adressen innehåller ofta ort eller tidning). Lokaltidningar skriver oftast om sin egen ort.
- En dom, rättegång eller ett åtal gäller nästan alltid en händelse som inträffade veckor eller månader tidigare. Räkna den inte som samma händelse som en olycka eller ett brott från de senaste dagarna, om det inte tydligt framgår att det är samma.
- Polisens händelsenotiser (rubriker som "14 december 15.05, Brand, Malmö") hör bara till en grupp om tid, ort och typ av händelse stämmer.
- Om alla artiklarna gäller samma händelse: returnera en enda grupp med alla.
- Gissa inte: om en artikel inte går att knyta till en viss händelse, lägg den i en egen grupp.

Ge varje grupp en kort, saklig etikett på svenska (3–8 ord) med ort när det finns, t.ex. "Man påkörd av tvärbanan i Stockholm". Varje id ska förekomma i exakt en grupp.

Bedöm också varje grupps nyhetsvärde (value) för en rikstäckande redaktion som bevakar ämnet i <ämne>:
- "hög": stor nyhet med brett intresse i hela landet eller internationellt, t.ex. dödsfall, grova våldsbrott, stora beslut, kända personer eller verk, stora händelser inom ämnet.
- "medel": tydligt intresse utanför orten eller regionen, eller en viktig nyhet inom ämnet.
- "låg": i första hand lokalt intresse eller litet nyhetsvärde, t.ex. en mindre trafikolycka eller brand där ingen skadats, en lokal förening, evenemang, vägarbete, ett lokalt politiskt ärende eller en rutinnotis.
- Har personer skadats, förts till sjukhus eller omkommit vid en brand, olycka eller ett våldsbrott är nyhetsvärdet minst "medel", och "hög" vid dödsfall eller allvarligt skadade.
Antalet medier säger inte i sig något om nyhetsvärdet: två lokaltidningar på samma ort kan skriva om en liten händelse.`;

function storySig(story) {
  return story.items.map((i) => i.id).sort().join(",");
}

async function checkGroup(client, settings, group, onUsage, topic, known = new Map()) {
  const list = group.map((i, n) => ({
    id: String(n + 1),
    källa: i.sourceName,
    publicerad: i.published,
    rubrik: i.title,
    ingress: i.summary || "",
    länk: i.link,
  }));
  const response = await client.messages.create({
    model: settings.model,
    // Gott om utrymme: svaret (och AI:ns eftertanke) för en stor grupp med många
    // olika händelser blir långt.
    max_tokens: 16000,
    system: CHECK_SYSTEM,
    messages: [{ role: "user", content: `<ämne>${topic}</ämne>\n` +
      (known.size ? `<etiketter_hittills>\nArtiklarna är en fortsättning på en större grupp. Gäller en artikel en händelse som redan har en etikett här, använd exakt den etiketten:\n${[...known.keys()].map((l) => `- ${l}`).join("\n")}\n</etiketter_hittills>\n` : "") +
      `<artiklar>\n${JSON.stringify(list, null, 1)}\n</artiklar>` }],
    // Granskningen gäller få artiklar: lite mer eftertanke kostar lite men träffar bättre.
    output_config: { effort: "medium", format: { type: "json_schema", schema: CHECK_SCHEMA } },
  });
  onUsage(response, "storycheck", settings.model);
  if (response.stop_reason === "refusal") throw new Error("AI:n avböjde att granska gruppen");
  if (response.stop_reason === "max_tokens") throw new Error("Granskningens svar blev för långt");
  const text = response.content.find((b) => b.type === "text")?.text;
  const groups = text ? JSON.parse(text).groups : null;
  if (!Array.isArray(groups) || !groups.length) throw new Error("Granskningen gav inget svar");
  return groups;
}

export function createStoryChecker({ Anthropic, getDb, save, getApiKey, clientOptions = {}, onUsage = () => {} }) {
  const checked = new Set(); // grupper (artikel-id:n) som redan granskats i den här körningen av appen
  const failed = new Map(); // grupp -> antal misslyckade försök
  // running/waiting: pågår och hur många händelser som återstår i körningen.
  // lastCount/lastSplit: granskade och uppdelade i senaste körningen.
  const status = { running: false, runningSince: null, waiting: 0, lastRun: null, lastCount: 0, lastSplit: 0, checked: 0, split: 0, lastError: null };
  let running = false;

  async function checkStories() {
    const db = getDb();
    const { settings } = db;
    if (running || !settings.aiEnabled || !getApiKey() || aiBlock(db)) return 0;
    running = true;
    status.running = true;
    status.runningSince ||= new Date().toISOString();
    let count = 0;
    let split = 0;
    try {
      const client = new Anthropic({ apiKey: getApiKey(), timeout: CALL_TIMEOUT_MS, maxRetries: 1, ...clientOptions });
      const todo = [];
      for (const f of activeFocusList(settings)) {
        const items = db.items.filter((i) => itemFocus(i) === f && i.ai?.verdict !== "irrelevant");
        const byId = new Map(items.map((i) => [i.id, i]));
        const posInStep = new Map();
        for (const s of buildStories(items).stories) {
          // Bara det som kan visas i Stort nu (minst två egna texter) och har
          // något nytt från det senaste dygnet.
          if (s.sourceCount < CHECK_MIN_OUTLETS || s.independentCount < 2) continue;
          const ageMs = Date.now() - new Date(s.latest).getTime();
          if (ageMs > CHECK_MAX_AGE_MS) continue;
          const step = CHECK_STEPS.findIndex((h) => ageMs < h * 3600e3);
          const pos = posInStep.get(step) || 0;
          posInStep.set(step, pos + 1);
          const sig = storySig(s);
          if (checked.has(sig)) continue;
          const members = s.items.map((x) => byId.get(x.id)).filter(Boolean);
          // Bara grupper med nya, ogranskade artiklar (eller granskade innan
          // nyhetsvärdet fanns med).
          if (members.every((i) => i.storyCheck?.value && (i.storyCheck.v || 1) >= CHECK_VERSION)) {
            checked.add(sig);
            continue;
          }
          todo.push({ sig, members, step, pos, topic: focusOf(f).label });
        }
      }
      // Uppifrån och ned i Stort nu: senaste avsnittet först, och inom avsnittet
      // i visningsordning, varvat mellan ämnena (kolumnerna).
      todo.sort((a, b) => a.step - b.step || a.pos - b.pos);
      status.waiting = todo.length;
      for (const { sig, members, topic } of todo.slice(0, CHECK_MAX_STORIES)) {
        if (aiBlock(db)) break;
        // Stora grupper granskas i delar. Etiketterna från tidigare delar
        // skickas med, så att samma händelse får samma etikett i alla delar.
        const known = new Map(); // etikett -> nyhetsvärde
        const at = new Date().toISOString();
        let ok = true;
        let parts = 0;
        for (let k = 0; k < members.length && k < CHECK_MAX_ITEMS; k += CHECK_CHUNK) {
          const group = members.slice(k, Math.min(k + CHECK_CHUNK, CHECK_MAX_ITEMS));
          let groups;
          try {
            groups = await checkGroup(client, settings, group, onUsage, topic, known);
          } catch (err) {
            status.lastError = String(err?.message || err);
            ok = false;
            if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.RateLimitError) throw err;
            break;
          }
          const seen = new Set();
          for (const g of groups) {
            const label = String(g.label || "").trim();
            if (!label) continue;
            let value = ["hög", "medel", "låg"].includes(g.value) ? g.value : "medel";
            // Skadade eller döda i någon av artiklarna: minst medel.
            if (value === "låg" && (g.ids || []).some((id) => {
              const it = group[Number(id) - 1];
              return it && HURT_RE.test(`${it.title} ${it.summary || ""}`);
            })) value = "medel";
            if (!known.has(label)) known.set(label, value);
            for (const id of g.ids || []) {
              const item = group[Number(id) - 1];
              if (!item || seen.has(item)) continue;
              seen.add(item);
              item.storyCheck = { label, value, at, v: CHECK_VERSION };
            }
          }
          // Artiklar som AI:n inte placerade: egen händelse.
          for (const item of group) if (!seen.has(item)) item.storyCheck = { label: item.title, value: "låg", at, v: CHECK_VERSION };
          parts++;
          save();
        }
        if (!ok) {
          // Misslyckad granskning försöks igen vid nästa körning, högst tre gånger.
          const n = (failed.get(sig) || 0) + 1;
          failed.set(sig, n);
          if (n >= 3) checked.add(sig);
          continue;
        }
        // Artiklar utöver gränsen: granskas inte, men räknas som egna händelser
        // så att gruppen inte väntar på granskning för alltid.
        for (const item of members.slice(CHECK_MAX_ITEMS)) if (!item.storyCheck) item.storyCheck = { label: item.title, value: "låg", at, v: CHECK_VERSION };
        checked.add(sig);
        status.waiting = Math.max(0, status.waiting - 1);
        count++;
        if (known.size > 1) split++;
        if (parts) save();
      }
      status.lastError = count ? null : status.lastError;
    } catch (err) {
      status.lastError = String(err?.message || err);
    } finally {
      running = false;
      if (!inAll) {
        status.running = false;
        status.runningSince = null;
        status.lastCount = count;
        status.lastSplit = split;
      } else {
        allCount += count;
        allSplit += split;
      }
      status.lastRun = new Date().toISOString();
      status.checked += count;
      status.split += split;
    }
    return count;
  }

  // När flödet är genomgånget: granska allt som väntar, i några omgångar.
  let inAll = false, allCount = 0, allSplit = 0;
  async function checkAll() {
    if (running || inAll) return 0;
    inAll = true;
    allCount = 0;
    allSplit = 0;
    try {
      // Omgång efter omgång tills inget väntar. Avbryts om en omgång inte kom
      // någonstans (fel, budget nådd) eller efter CHECK_MAX_ROUNDS omgångar.
      for (let r = 0; r < CHECK_MAX_ROUNDS; r++) {
        const n = await checkStories();
        if (!n || !status.waiting) break;
      }
    } finally {
      inAll = false;
      status.running = false;
      status.runningSince = null;
      status.lastCount = allCount;
      status.lastSplit = allSplit;
    }
    return allCount;
  }

  return { status, checkStories, checkAll };
}

function recentStories(db) {
  const cutoff = Date.now() - 3 * 864e5;
  const counts = new Map();
  for (const i of db.items) {
    const k = storyKey(i);
    if (k && new Date(i.fetchedAt).getTime() > cutoff) {
      counts.set(k, (counts.get(k) || 0) + 1);
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 150)
    .map(([s]) => s);
}

export function createClassifier({ Anthropic, getDb, save, getApiKey, clientOptions = {}, onUsage = () => {} }) {
  const checker = createStoryChecker({ Anthropic, getDb, save, getApiKey, clientOptions, onUsage });
  let running = false;
  let runningSince = 0;
  // runTotal/runDone: förloppet i pågående körning (för förloppsmätaren i appen).
  // idle: varför senaste försöket inte sorterade något alls (eller null).
  const status = { running: false, runningSince: null, lastRun: null, lastError: null, lastClassified: 0, blocked: null, runTotal: 0, runDone: 0, batchError: null, idle: null };
  const apiKey = () => getApiKey() || "";
  const isConfigured = () => Boolean(apiKey());

  async function classifyPending() {
    const db = getDb();
    const { settings } = db;
    // En körning som hängt sig (t.ex. ett anrop som aldrig svarade) får inte
    // stoppa sorteringen för gott.
    if (running && Date.now() - runningSince < STALE_RUN_MS) {
      status.idle = "En sortering pågår redan.";
      return 0;
    }
    if (!settings.aiEnabled) {
      status.idle = "AI-sorteringen är avslagen under Inställningar → AI-sortering.";
      return 0;
    }
    if (!isConfigured()) {
      status.idle = "Ingen API-nyckel.";
      return 0;
    }
    // Nödstopp och dagsbudget: ingen sortering alls.
    const block = aiBlock(db);
    status.blocked = block?.text || null;
    if (block) {
      status.idle = block.text;
      return 0;
    }
    // Dagens gräns för antal sorterade artiklar.
    const left = itemsLeftToday(db);
    if (left === 0) {
      status.idle = "Dagens gräns för antal sorterade artiklar är nådd.";
      return 0;
    }
    status.idle = null;
    const cutoff = ageCutoff(settings);
    running = true;
    runningSince = Date.now();
    status.runningSince = new Date(runningSince).toISOString();
    status.running = true;
    status.lastError = null;
    let done = 0;
    try {
      const client = new Anthropic({ apiKey: apiKey(), timeout: CALL_TIMEOUT_MS, maxRetries: 1, ...clientOptions });
      const active = new Set(activeFocusList(settings));
      const pending = db.items
        .filter((i) => !i.ai && active.has(itemFocus(i)) && (!cutoff || new Date(i.published) >= cutoff))
        // Nyast först, men artiklar som misslyckats förut sist så att de inte
        // blockerar resten.
        .sort((a, b) => (a.aiTries || 0) - (b.aiTries || 0) || new Date(b.published) - new Date(a.published))
        .slice(0, Math.min(MAX_PER_RUN, left));
      status.runTotal = pending.length;
      status.batchError = null;
      status.runDone = 0;
      // Varje område sorteras för sig, med sin egen profil.
      const batches = [];
      for (const f of active) {
        const list = pending.filter((i) => itemFocus(i) === f);
        for (let k = 0; k < list.length; k += BATCH_SIZE) batches.push([f, list.slice(k, k + BATCH_SIZE)]);
      }
      for (const [batchFocus, batch] of batches) {
        // Stoppad eller budgeten nådd under körningen: sluta direkt.
        const stop = aiBlock(db);
        if (stop) {
          status.blocked = stop.text;
          break;
        }
        let results;
        try {
          results = await classifyBatch(client, { ...settings, focus: batchFocus }, batch, recentStories(db), db.feedback, onUsage);
        } catch (err) {
          // Nyckel-, gräns- och anslutningsfel stoppar körningen. Andra fel
          // (avböjt, trasigt eller för långt svar) gäller bara den här gruppen:
          // den räknas som ett misslyckat försök och nästa grupp tas.
          if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.RateLimitError ||
              (err instanceof Anthropic.APIError && (!err.status || err.status >= 500 || err.status === 429))) throw err;
          console.error("[ai] grupp misslyckades:", err?.message || err);
          status.lastError = null;
          results = [];
          status.batchError = String(err?.message || err);
        }
        const byId = new Map(batch.map((i, n) => [String(n + 1), i]));
        const got = new Set();
        for (const r of results || []) {
          const item = byId.get(String(r.id));
          if (!item || got.has(item)) continue;
          got.add(item);
          item.ai = {
            verdict: r.verdict,
            score: Math.max(0, Math.min(100, r.score)),
            category: r.category,
            story: String(r.story || "").trim(),
            reason: r.reason,
            wire: Boolean(r.wire),
            type: r.type,
            countries: (r.countries || []).map((c) => String(c).toUpperCase()).filter((c) => /^[A-Z]{2}$/.test(c)).slice(0, 2),
            swedish: Boolean(r.swedish),
            acute: ["skjutning", "mord", "mordförsök", "dödsolycka"].includes(r.acute) ? r.acute : "none",
            model: settings.model,
            at: new Date().toISOString(),
          };
          delete item.aiTries;
          done++;
        }
        // Artiklar som AI:n hoppade över försöks igen. Efter några försök
        // släpps de igenom som "kanske" så att kön inte står still.
        for (const item of batch) {
          if (got.has(item)) continue;
          item.aiTries = (item.aiTries || 0) + 1;
          if (item.aiTries >= MAX_TRIES) {
            item.ai = { verdict: "maybe", score: 50, category: "", story: "", reason: "AI:n kunde inte bedöma artikeln efter flera försök.",
              wire: false, type: "other", countries: [], swedish: false, model: settings.model, at: new Date().toISOString(), failed: true };
            delete item.aiTries;
            done++;
          }
        }
        status.runDone += batch.length;
        save();
      }
    } catch (err) {
      if (err instanceof Anthropic.AuthenticationError) {
        status.lastError = "Ogiltig API-nyckel";
      } else if (err instanceof Anthropic.RateLimitError) {
        status.lastError = "För många anrop just nu – försöker igen vid nästa uppdatering";
      } else if (err instanceof Anthropic.APIError) {
        status.lastError = `API-fel ${err.status ?? ""}: ${err.message}`;
      } else {
        status.lastError = String(err.message || err);
      }
      console.error("[ai]", status.lastError);
    } finally {
      running = false;
      status.running = false;
      status.runningSince = null;
      status.lastRun = new Date().toISOString();
      status.lastClassified = done;
    }
    const more = !status.lastError && !status.blocked && done > 0 && itemsLeftToday(db) > 0 &&
      db.items.some((i) => !i.ai && activeFocusList(settings).includes(itemFocus(i)) && (!cutoff || new Date(i.published) >= cutoff));
    // Granska Stort nu: när det inte finns något kvar att sortera granskas allt
    // som väntar, varje gång (även när den här körningen inte sorterade något).
    // Kommer det hela tiden in nya artiklar granskas en omgång högst varannan minut.
    const sinceCheck = checker.status.lastRun ? Date.now() - new Date(checker.status.lastRun).getTime() : Infinity;
    if (!status.lastError && !status.blocked) {
      if (!more) {
        await checker.checkAll().catch((err) => console.error("[granskning]", err?.message || err));
      } else if ((done > 0 && sinceCheck > 2 * 60e3) || sinceCheck > 10 * 60e3) {
        await checker.checkStories().catch((err) => console.error("[granskning]", err?.message || err));
      }
    }
    // Artiklar som kom in medan vi körde tas i en ny omgång.
    if (more) setTimeout(classifyPending, 1000);
    return done;
  }

  return { status, classifyPending, isConfigured, checkStories: checker.checkStories, checkAllStories: checker.checkAll, storyCheckStatus: checker.status };
}
