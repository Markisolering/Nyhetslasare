// "Agenda": AI:n tar fram konkreta, planerade nyhetshändelser för det kommande
// dygnet inom ett ämne – hållpunkter för dagens bevakning. Körs bara när
// användaren ber om det. Underlaget är webbsökning plus artiklarna som appen
// redan hämtat. Delas av alla lägen: SDK-klassen och nyckeln skickas in.

import { focusOf } from "./focus.js";

// Var AI:n ska leta och vad som räknas, per ämne.
export const AGENDA_GUIDES = {
  utrikes: {
    sources: `- Regeringar: officiella pressprogram, utrikesdepartement och presidentkanslier (även Sveriges UD och statsrådens kalendrar).
- Organisationer: EU (kommissionen, rådet, parlamentets plenum), Nato, FN (säkerhetsrådet, generalförsamlingen), OSSE, Europarådet, ICC och ICJ.
- Ekonomiska institutioner med politisk betydelse: centralbanker, WTO, IMF, Världsbanken och Opec.
- Val, folkomröstningar, installationer och regeringsbildningar.
- Toppmöten, statsbesök och diplomatiska resor, fredssamtal och förhandlingar.
- Domar och rättegångar med internationell betydelse.
- Lokala och regionala medier, som kan ha uppgifter om t.ex. diplomatiska besök innan internationella medier rapporterar om dem.`,
    angle: "konkreta utrikeshändelser som en svensk utrikesredaktion kan behöva förbereda bevakning för, även sådana som ännu inte blivit stora nyheter",
  },
  inrikes: {
    sources: `- Regeringen: pressträffar, regeringssammanträden, propositioner och statsrådens program (regeringen.se).
- Riksdagen: debatter, voteringar, frågestunder, partiledardebatter och utfrågningar i utskotten (riksdagen.se).
- Myndigheter: publiceringskalendrar och pressträffar hos t.ex. SCB, Polisen, Folkhälsomyndigheten, MSB, Försäkringskassan, Skolverket, Migrationsverket, Brå och SMHI (varningar).
- Domstolar: rättegångar som inleds och domar som meddelas i uppmärksammade mål.
- Partier, fack och arbetsgivare: kongresser, pressträffar, avtalsrörelse, varsel och strejker.
- Regioner och kommuner: stora beslut och omtalade frågor.
- Kungahuset: officiellt program.`,
    angle: "konkreta inrikeshändelser i Sverige som en nyhetsredaktion kan behöva förbereda bevakning för, även sådana som ännu inte blivit stora nyheter",
  },
  ekonomi: {
    sources: `- Centralbanker: räntebesked, protokoll och tal (Riksbanken, ECB, Federal Reserve, Bank of England, Norges Bank).
- Statistik: SCB (KPI, BNP, arbetsmarknad, hushållens konsumtion), Konjunkturinstitutet, Eurostat och viktiga amerikanska siffror (jobbrapport, KPI).
- Bolag: delårsrapporter, bokslut, kapitalmarknadsdagar och stämmor för svenska storbolag och bolag på Nasdaq Stockholm, samt globala jättar som påverkar marknaden.
- Börsnoteringar, uppköp med deadline, emissioner.
- Regeringens budget och ekonomiska besked, Finansinspektionen, Ekonomistyrningsverket.
- Internationellt: Opec, IMF, WTO, EU:s finansministrar (Ecofin), G7/G20.`,
    angle: "konkreta ekonomihändelser som en svensk ekonomiredaktion kan behöva förbereda bevakning för",
  },
  sport: {
    sources: `- Matcher och tävlingar med svensk inblandning: SHL, HockeyAllsvenskan, Allsvenskan, Damallsvenskan, landslagen, svenskar i NHL och utländska ligor, Champions League.
- Mästerskap, världscuper och stora tävlingar (skidor, skidskytte, friidrott, handboll, tennis, golf, motorsport).
- Presskonferenser, trupputtagningar, lottningar och galor (t.ex. Idrottsgalan).
- Förbundsmöten, beslut i idrottspolitiska frågor, domar i dopningsfall (t.ex. CAS) och övergångsfönster.`,
    angle: "konkreta sporthändelser som en svensk sportredaktion kan behöva förbereda bevakning för. Ishockey väger tungt",
  },
  kultur: {
    sources: `- Premiärer: film på bio, tv-serier och streaming, teater och opera, samt stora skivsläpp.
- Priser och nomineringar: t.ex. Augustpriset, Guldbaggen, Grammis, Polarpriset, Nobelpriset i litteratur, Oscars, Grammy, Emmy och Eurovision/Melodifestivalen.
- Festivaler, mässor och stora konserter (t.ex. Bokmässan, Göteborgs filmfestival, turnéstarter).
- Utställningar som öppnar på stora museer och konsthallar.
- Pressträffar och programsläpp (t.ex. scenernas och tv-kanalernas säsongsprogram).
- Kulturpolitik: beslut, budget, utnämningar av chefer på kulturinstitutioner.
- Mediebranschen: rapporter, omorganisationer, chefsbyten och utnämningar hos medieföretag.
- Rättegångar och domar som rör kändisar och kulturprofiler.
- Spel: stora spelsläpp, presentationer (t.ex. Nintendo Direct, State of Play, Xbox-showcase, Summer Game Fest, Gamescom, The Game Awards) och kvartalsrapporter från spelbolag som Embracer, Paradox och MTG.`,
    angle: "konkreta kultur- och nöjeshändelser som en svensk kultur- och nöjesredaktion kan behöva förbereda bevakning för",
  },
};

const system = (focus) => `Du är en erfaren planeringsredaktör på en svensk ${focus.desk}.
Du skriver på svenska, sakligt och kort. Du tar bara med händelser som du har stöd för i källor. Du hittar aldrig på händelser, tider eller deltagare.`;

function windowText(range, now) {
  const tz = "Europe/Stockholm";
  const fmt = (d) => d.toLocaleString("sv-SE", { timeZone: tz, weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
  if (range === "tomorrow") {
    const day = new Date(now.getTime() + 24 * 3600e3).toLocaleDateString("sv-SE", { timeZone: tz, weekday: "long", day: "numeric", month: "long", year: "numeric" });
    return `hela ${day} (svensk tid)`;
  }
  return `från ${fmt(now)} till ${fmt(new Date(now.getTime() + 24 * 3600e3))} (svensk tid)`;
}

function buildPrompt(focusId, range, now, headlines, webSearch) {
  const focus = focusOf(focusId);
  const guide = AGENDA_GUIDES[focusId] || AGENDA_GUIDES.kultur;
  const list = headlines.length
    ? headlines.map((i) => `- ${i.sourceName}, ${i.published?.slice(0, 16) || ""}: ${i.title}${i.summary ? " – " + i.summary.slice(0, 160) : ""}`).join("\n")
    : "(inga)";
  return `Tid just nu: ${now.toISOString()} (svensk tid: ${now.toLocaleString("sv-SE", { timeZone: "Europe/Stockholm" })})
Ämne: ${focus.label}
Tidsfönster: ${windowText(range, now)}
All tid i agendan ska utgå från svensk tid (Europe/Stockholm), oavsett var användaren befinner sig.

Uppgift: ta fram en agenda med ${guide.angle}, som är planerade att ske inom tidsfönstret. Syftet är att redaktionen redan vid arbetsdagens början ska veta vad som händer under dagen.

Var du ska leta:
${guide.sources}

<artiklar_som_appen_hämtat>
${list}
</artiklar_som_appen_hämtat>
Artiklarna ovan kan nämna kommande händelser (t.ex. "i morgon", "på torsdag"). Använd dem som ledtrådar${webSearch ? " och bekräfta med webbsökning" : ""}.
${webSearch ? "\nSök på webben efter officiella kalendrar, pressprogram och förhandsuppgifter för tidsfönstret. Gör så många sökningar som behövs, men högst omkring tio.\n" : "\nWebbsökning är inte tillgänglig: använd bara artiklarna ovan och var extra försiktig.\n"}
Urval:
- Bara händelser inom tidsfönstret och inom ämnet. Ingen händelse som redan har hänt.
- Bara relevanta händelser med nyhetsvärde för ${focus.audience}. Det finns inget krav på ett visst antal punkter. En tom agenda är bättre än en utfylld agenda med irrelevanta händelser.
- Varje punkt ska helst besvara: Vad ska hända? Vem deltar? När? Var? Varför är det nyhetsmässigt viktigt?
- Ange klockslag när det finns, alltid omräknat till svensk tid. Sker händelsen i en annan tidszon, ange också den lokala tiden på platsen. Saknas klockslag, skriv "Under dagen". Är uppgiften osäker, säg det.

Svara i exakt detta format:
<agenda>
En JSON-lista, sorterad efter tid, där varje punkt är ett objekt:
{"tid": "klockslag i svensk tid, t.ex. \\"16.00\\", eller \\"Under dagen\\"", "lokal_tid": "klockslag och ort där händelsen sker om tidszonen skiljer sig från svensk tid, t.ex. \\"10.00 i New York\\", annars tomt", "start": "ISO 8601 i svensk tid med offset (+01:00 vintertid, +02:00 sommartid) om klockslag finns, annars datum (ÅÅÅÅ-MM-DD)", "vad": "kort rubrik: vad som ska hända", "vem": "vilka som deltar", "var": "plats", "varfor": "1–2 meningar om varför det är viktigt", "kalla": "länk till källan", "osaker": false}
Skriv [] om inget relevant hittades.
</agenda>
<kommentar>Högst två meningar: t.ex. vad du letade i, eller om det finns kända händelser strax utanför tidsfönstret.</kommentar>
Skriv ingenting utanför taggarna.`;
}

function pickTag(text, tag) {
  const m = text.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`));
  return m ? m[1].trim() : "";
}

function parseList(raw) {
  const start = raw.indexOf("[");
  const end = raw.lastIndexOf("]");
  if (start < 0 || end < start) return null;
  try {
    const list = JSON.parse(raw.slice(start, end + 1));
    return Array.isArray(list) ? list : null;
  } catch {
    return null;
  }
}

const str = (v, max = 400) => String(v ?? "").trim().slice(0, max);

export function createAgendaMaker({ Anthropic, getApiKey, clientOptions = {}, onUsage = () => {} }) {
  async function run(client, settings, focusId, prompt, webSearch) {
    const tools = webSearch ? [{ type: "web_search_20260318", name: "web_search", max_uses: 10 }] : undefined;
    const useFallback = !settings.model.startsWith("claude-haiku");
    const messages = [{ role: "user", content: prompt }];
    const contents = [];
    let container;
    for (let turn = 0; turn < 8; turn++) {
      const params = {
        model: settings.model,
        max_tokens: 16000,
        system: system(focusOf(focusId)),
        messages,
        output_config: { effort: "medium" },
        ...(tools ? { tools } : {}),
        ...(container ? { container } : {}),
      };
      const res = useFallback
        ? await client.beta.messages.create({ ...params, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" })
        : await client.messages.create(params);
      onUsage(res, "agenda", settings.model);
      if (res.container?.id) container = res.container.id;
      contents.push(...res.content);
      if (res.stop_reason === "pause_turn") {
        messages.push({ role: "assistant", content: res.content });
        continue;
      }
      if (res.stop_reason === "refusal") throw new Error("AI:n avböjde att ta fram agendan");
      if (res.stop_reason === "max_tokens") throw new Error("Svaret blev för långt");
      return contents;
    }
    throw new Error("AI:n blev inte klar, försök igen");
  }

  // headlines: artiklar i ämnet som appen hämtat de senaste dygnen.
  async function generateAgenda(settings, focusId, range, headlines = []) {
    const apiKey = getApiKey();
    if (!apiKey) throw new Error("Lägg in en API-nyckel under Inställningar för att använda AI:n");
    const client = new Anthropic({ apiKey, timeout: 240e3, maxRetries: 1, ...clientOptions });
    const now = new Date();
    let webSearch = true;
    let contents;
    try {
      contents = await run(client, settings, focusId, buildPrompt(focusId, range, now, headlines, true), true);
    } catch (err) {
      // Webbsökning kan vara avstängd i Anthropic-kontot: försök igen utan.
      if (err instanceof Anthropic.BadRequestError) {
        webSearch = false;
        try {
          contents = await run(client, settings, focusId, buildPrompt(focusId, range, now, headlines, false), false);
        } catch (err2) {
          throw friendlyError(Anthropic, err2);
        }
      } else {
        throw friendlyError(Anthropic, err);
      }
    }
    const text = contents.filter((b) => b.type === "text").map((b) => b.text).join("");
    const list = parseList(pickTag(text, "agenda") || text);
    if (!list) throw new Error("AI:n svarade i fel format, försök igen");
    const items = list
      .filter((e) => e && typeof e === "object" && str(e.vad))
      .map((e) => ({
        time: str(e.tid, 40) || "Under dagen",
        localTime: str(e.lokal_tid, 60),
        start: str(e.start, 40),
        what: str(e.vad, 200),
        who: str(e.vem),
        where: str(e.var, 200),
        why: str(e.varfor, 600),
        link: /^https?:\/\//.test(str(e.kalla)) ? str(e.kalla, 600) : "",
        uncertain: Boolean(e.osaker),
      }))
      .slice(0, 30);
    return {
      focus: focusId,
      range: range === "tomorrow" ? "tomorrow" : "day",
      items,
      note: pickTag(text, "kommentar").slice(0, 400),
      webSearch,
      searches: contents.filter((b) => b.type === "server_tool_use").length,
      model: settings.model,
      at: now.toISOString(),
    };
  }

  return { generateAgenda };
}

function friendlyError(Anthropic, err) {
  if (err instanceof Anthropic.AuthenticationError) return new Error("Ogiltig API-nyckel");
  if (err instanceof Anthropic.RateLimitError) return new Error("För många anrop just nu, försök igen om en stund");
  if (err instanceof Anthropic.APIError) return new Error(`API-fel ${err.status ?? ""}: ${err.message}`);
  return err;
}
