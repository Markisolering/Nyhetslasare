// "Sammanfatta": AI-genererad nyhetsingress, varför nyheten är viktig och
// bakgrund/turer för en artikel eller händelse. Körs bara när användaren ber om
// det. Delas av server- och webbläsarversionen: SDK-klassen och nyckeln skickas in.

import { focusOf } from "./focus.js";

const system = (focus) => `Du är en erfaren nyhetsredaktör på en svensk ${focus.desk}.
Du skriver alltid på svenska, sakligt och koncist, i svensk nyhetsstil, även när källorna är på andra språk.
Påstå aldrig något som inte stöds av källorna eller av sökresultat. Om du är osäker på bakgrunden, skriv hellre mindre än att gissa.`;

function buildPrompt(item, related, today, webSearch, focus) {
  const fmt = (i) =>
    `- Källa: ${i.sourceName}\n  Publicerad: ${i.published}\n  Rubrik: ${i.title}\n  Ingress: ${(i.summary || "").slice(0, 500)}\n  Länk: ${i.link}`;
  const others = related.filter((r) => r.id !== item.id);
  return `Dagens datum: ${today}

<artikel>
${fmt(item)}
</artikel>
${others.length ? `\n<andra_artiklar_om_samma_handelse>\n${others.map(fmt).join("\n")}\n</andra_artiklar_om_samma_handelse>\n` : ""}
Skriv tre delar om nyheten, i exakt detta format:

<ingress>En ingress som trestegare: tre korta meningar, var och en på egen rad.
Steg 1: själva nyheten – det viktigaste som hänt, i aktiv form och presens eller perfekt. Högst cirka 15 ord.
Steg 2: den viktigaste detaljen eller utvecklingen – vem, vad, när eller hur.
Steg 3: följden, reaktionen eller vad som händer härnäst.
Korta, raka meningar utan bisatsnästen och utan inskott. Inga rubriker, numrering eller punkter. Bara fakta som stöds av källorna.</ingress>
<varfor>1–3 meningar om varför nyheten är viktig eller intressant för ${focus.audience}.</varfor>
<bakgrund>Bakgrund och turer: tidigare händelser, sammanhang och tidslinje fram till nu. 3–6 korta punkter, var och en på egen rad och inledd med "- ".</bakgrund>
${webSearch ? "\nSök på webben vid behov för att bekräfta uppgifter och ta fram bakgrund och turer. Gör högst några få sökningar. Skriv inga källhänvisningar i texten." : ""}
Skriv ingenting utanför de tre taggarna.`;
}

function pickTag(text, tag) {
  const m = text.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`));
  return m ? m[1].trim() : "";
}

function collectSources(contents) {
  const seen = new Map();
  const add = (url, title) => {
    if (url && !seen.has(url)) seen.set(url, { url, title: title || url });
  };
  // Först de källor som texten faktiskt citerar, sedan övriga sökträffar.
  for (const block of contents) {
    if (block.type === "text") for (const c of block.citations || []) add(c.url, c.title);
  }
  for (const block of contents) {
    if (block.type === "web_search_tool_result" && Array.isArray(block.content)) {
      for (const r of block.content) add(r.url, r.title);
    }
  }
  return [...seen.values()].slice(0, 5);
}

export function createBriefer({ Anthropic, getApiKey, clientOptions = {}, onUsage = () => {} }) {
  async function run(client, settings, prompt, webSearch) {
    const tools = webSearch ? [{ type: "web_search_20260318", name: "web_search", max_uses: 3 }] : undefined;
    const useFallback = !settings.model.startsWith("claude-haiku");
    const messages = [{ role: "user", content: prompt }];
    const contents = [];
    let container;
    for (let turn = 0; turn < 5; turn++) {
      const params = {
        model: settings.model,
        max_tokens: 16000,
        system: system(focusOf(settings.focus)),
        messages,
        output_config: { effort: "medium" },
        ...(tools ? { tools } : {}),
        ...(container ? { container } : {}),
      };
      const res = useFallback
        ? await client.beta.messages.create({ ...params, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" })
        : await client.messages.create(params);
      onUsage(res, "brief", settings.model);
      if (res.container?.id) container = res.container.id;
      contents.push(...res.content);
      if (res.stop_reason === "pause_turn") {
        // Webbsökningen pausade: skicka tillbaka svaret oförändrat och fortsätt.
        messages.push({ role: "assistant", content: res.content });
        continue;
      }
      if (res.stop_reason === "refusal") throw new Error("AI:n avböjde att sammanfatta den här nyheten");
      if (res.stop_reason === "max_tokens") throw new Error("Svaret blev för långt");
      return contents;
    }
    throw new Error("AI:n blev inte klar, försök igen");
  }

  async function generateBrief(settings, item, related = []) {
    const apiKey = getApiKey();
    if (!apiKey) throw new Error("Lägg in en API-nyckel under Inställningar för att kunna sammanfatta");
    const client = new Anthropic({ apiKey, ...clientOptions });
    const today = new Date().toISOString().slice(0, 10);
    let webSearch = settings.briefWebSearch !== false;
    let contents;
    try {
      contents = await run(client, settings, buildPrompt(item, related, today, webSearch, focusOf(settings.focus)), webSearch);
    } catch (err) {
      // Webbsökning kan vara avstängd i Anthropic-kontot: försök igen utan.
      if (webSearch && err instanceof Anthropic.BadRequestError) {
        webSearch = false;
        try {
          contents = await run(client, settings, buildPrompt(item, related, today, false, focusOf(settings.focus)), false);
        } catch (err2) {
          throw friendlyError(Anthropic, err2);
        }
      } else {
        throw friendlyError(Anthropic, err);
      }
    }
    const text = contents.filter((b) => b.type === "text").map((b) => b.text).join("");
    const ingress = pickTag(text, "ingress");
    if (!ingress) throw new Error("AI:n svarade i fel format, försök igen");
    return {
      ingress,
      why: pickTag(text, "varfor"),
      background: pickTag(text, "bakgrund")
        .split("\n")
        .map((l) => l.replace(/^\s*[-•*]\s*/, "").trim())
        .filter(Boolean),
      sources: webSearch ? collectSources(contents) : [],
      webSearch,
      model: settings.model,
      at: new Date().toISOString(),
    };
  }

  return { generateBrief };
}

function friendlyError(Anthropic, err) {
  if (err instanceof Anthropic.AuthenticationError) return new Error("Ogiltig API-nyckel");
  if (err instanceof Anthropic.RateLimitError) return new Error("För många anrop just nu, försök igen om en stund");
  if (err instanceof Anthropic.APIError) return new Error(`API-fel ${err.status ?? ""}: ${err.message}`);
  return err;
}
