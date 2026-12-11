// AI-sortering av flödet med Claude (Anthropic API).
// Varje artikel får ett omdöme (relevant / kanske / ointressant), en poäng,
// en kategori, en kort motivering och en "story"-etikett som används för att
// se när flera medier rapporterar om samma sak.
import Anthropic from "@anthropic-ai/sdk";
import * as store from "./store.js";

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
        },
        required: ["id", "verdict", "score", "category", "story", "reason"],
        additionalProperties: false,
      },
    },
  },
  required: ["items"],
  additionalProperties: false,
};

export const MODELS = [
  { id: "claude-opus-5-5", label: "Claude Opus 5.5 (bäst omdöme)" },
  { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5 (billigare)" },
  { id: "claude-haiku-5-5", label: "Claude Haiku 5.5 (billigast, snabbast)" },
];

let running = false;
export const status = { running: false, lastRun: null, lastError: null, lastClassified: 0 };

function apiKey() {
  return process.env.ANTHROPIC_API_KEY || store.get().settings.apiKey || "";
}

export function isConfigured() {
  return Boolean(apiKey());
}

function buildSystem(settings, feedback) {
  const liked = feedback.filter((f) => f.vote === "up").slice(-15);
  const disliked = feedback.filter((f) => f.vote === "down").slice(-15);
  const fmt = (arr) => arr.map((f) => `- [${f.sourceName}] ${f.title}`).join("\n") || "(inga än)";
  return `Du sorterar ett nyhetsflöde åt en journalist. Bedöm varje artikel utifrån journalistens profil nedan.

<profil>
${settings.profile}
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
- category: en kort kategori på svenska, t.ex. Film, TV & streaming, Musik, Scen, Litteratur, Konst, Spel, Kändisar, Media, Kulturpolitik, Dödsfall, Priser, Övrigt.
- story: en kort etikett på svenska (3–7 ord) som beskriver den konkreta nyhetshändelsen, så att artiklar från olika medier om SAMMA händelse får EXAKT samma etikett. Återanvänd ordagrant en etikett från listan över befintliga etiketter om artikeln handlar om samma händelse. Hitta annars på en ny, saklig etikett (t.ex. "Avicii-museet stänger", "Oscarsnomineringarna 2027").
- reason: en kort motivering på svenska, max 15 ord.

Var hellre generös med "maybe" än att sortera bort något som kan vara en nyhet. Returnera alla artiklar du fått, med samma id.`;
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
    ingress: (i.summary || "").slice(0, 300),
  }));
  return `<befintliga_etiketter>
${stories}
</befintliga_etiketter>

<artiklar>
${JSON.stringify(items, null, 1)}
</artiklar>`;
}

async function classifyBatch(client, settings, batch, existingStories, feedback) {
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

export async function classifyPending() {
  const db = store.get();
  const { settings } = db;
  if (running || !settings.aiEnabled || !isConfigured()) return 0;
  running = true;
  status.running = true;
  status.lastError = null;
  let done = 0;
  try {
    const client = new Anthropic({ apiKey: apiKey() });
    const pending = db.items
      .filter((i) => !i.ai)
      .sort((a, b) => new Date(b.published) - new Date(a.published))
      .slice(0, MAX_PER_RUN);
    for (let k = 0; k < pending.length; k += BATCH_SIZE) {
      const batch = pending.slice(k, k + BATCH_SIZE);
      const results = await classifyBatch(client, settings, batch, recentStories(db), db.feedback);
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
          model: settings.model,
          at: new Date().toISOString(),
        };
        done++;
      }
      store.save();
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
  if (!status.lastError && done > 0 && db.items.some((i) => !i.ai)) {
    setTimeout(classifyPending, 1000);
  }
  return done;
}
