// AI-sortering av flödet med Claude. Delas av server- och webbläsarversionen:
// SDK-klassen, lagringen och nyckeln skickas in utifrån.
import { activeFocusList, focusOf, itemFocus, profileFor } from "./focus.js";
import { aiBlock, ageCutoff, itemsLeftToday } from "./limits.js";
// Varje artikel får ett omdöme (relevant / kanske / ointressant), en poäng,
// en kategori, en kort motivering och en "story"-etikett som används för att
// se när flera medier rapporterar om samma sak.

const BATCH_SIZE = 40;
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
        },
        required: ["id", "verdict", "score", "category", "story", "reason", "wire", "type", "countries", "swedish"],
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

- swedish: true om nyheten har en tydlig svensk koppling: den handlar om Sverige eller om svenska personer, idrottare, artister, lag, företag, organisationer eller verk, även när det sker utomlands (t.ex. en svensk spelare i NHL eller en svensk film i Cannes). Annars false.

Om nyhetsbyråer: samma byråtext publiceras ofta oförändrad hos många medier. Det betyder INTE att många redaktioner har bevakat händelsen självständigt. Höj alltså inte poängen för att samma text finns hos flera källor. Bedöm nyhetsvärdet i sig. Egna artiklar med egna uppgifter, intervjuer eller vinklar från flera medier är däremot en stark signal.

${focus.guidance ? `Särskilt för den här bevakningen:\n${focus.guidance}\n\n` : ""}Använd "irrelevant" bara när artikeln tydligt ligger utanför journalistens bevakning. Var hellre generös med "maybe" än att sortera bort något som kan vara en nyhet. Returnera alla artiklar du fått, med samma id.`;
}

function buildUser(batch, existingStories) {
  const stories = existingStories.length
    ? existingStories.map((s) => `- ${s}`).join("\n")
    : "(inga än)";
  const items = batch.map((i) => ({
    id: i.id,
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

function recentStories(db) {
  const cutoff = Date.now() - 3 * 864e5;
  const counts = new Map();
  for (const i of db.items) {
    if (i.ai?.story && new Date(i.fetchedAt).getTime() > cutoff) {
      counts.set(i.ai.story, (counts.get(i.ai.story) || 0) + 1);
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 150)
    .map(([s]) => s);
}

export function createClassifier({ Anthropic, getDb, save, getApiKey, clientOptions = {}, onUsage = () => {} }) {
  let running = false;
  // runTotal/runDone: förloppet i pågående körning (för förloppsmätaren i appen).
  const status = { running: false, lastRun: null, lastError: null, lastClassified: 0, blocked: null, runTotal: 0, runDone: 0 };
  const apiKey = () => getApiKey() || "";
  const isConfigured = () => Boolean(apiKey());

  async function classifyPending() {
    const db = getDb();
    const { settings } = db;
    if (running || !settings.aiEnabled || !isConfigured()) return 0;
    // Nödstopp och dagsbudget: ingen sortering alls.
    const block = aiBlock(db);
    status.blocked = block?.text || null;
    if (block) return 0;
    // Dagens gräns för antal sorterade artiklar.
    const left = itemsLeftToday(db);
    if (left === 0) return 0;
    const cutoff = ageCutoff(settings);
    running = true;
    status.running = true;
    status.lastError = null;
    let done = 0;
    try {
      const client = new Anthropic({ apiKey: apiKey(), ...clientOptions });
      const active = new Set(activeFocusList(settings));
      const pending = db.items
        .filter((i) => !i.ai && active.has(itemFocus(i)) && (!cutoff || new Date(i.published) >= cutoff))
        .sort((a, b) => new Date(b.published) - new Date(a.published))
        .slice(0, Math.min(MAX_PER_RUN, left));
      status.runTotal = pending.length;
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
        const results = await classifyBatch(client, { ...settings, focus: batchFocus }, batch, recentStories(db), db.feedback, onUsage);
        const byId = new Map(batch.map((i) => [i.id, i]));
        for (const r of results) {
          const item = byId.get(r.id);
          if (!item) continue;
          item.ai = {
            verdict: r.verdict,
            score: Math.max(0, Math.min(100, r.score)),
            category: r.category,
            story: r.story.trim(),
            reason: r.reason,
            wire: Boolean(r.wire),
            type: r.type,
            countries: (r.countries || []).map((c) => String(c).toUpperCase()).filter((c) => /^[A-Z]{2}$/.test(c)).slice(0, 2),
            swedish: Boolean(r.swedish),
            model: settings.model,
            at: new Date().toISOString(),
          };
          done++;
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
      status.lastRun = new Date().toISOString();
      status.lastClassified = done;
    }
    // Artiklar som kom in medan vi körde tas i en ny omgång.
    if (!status.lastError && !status.blocked && done > 0 && itemsLeftToday(db) > 0 &&
        db.items.some((i) => !i.ai && activeFocusList(settings).includes(itemFocus(i)) && (!cutoff || new Date(i.published) >= cutoff))) {
      setTimeout(classifyPending, 1000);
    }
    return done;
  }

  return { status, classifyPending, isConfigured };
}
