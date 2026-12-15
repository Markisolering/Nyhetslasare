# Nyhetsläsare

En mobilvänlig webbapp (PWA) som samlar kultur- och nöjesnyheter från RSS-flöden och JSON-API:er i ett flöde och låter en AI (Claude) sortera det.

## Vad den gör

- **Källor:** lägg in RSS/Atom-flöden eller JSON-API:er. Varje källa märks *Sverige* eller *Internationellt*. För API:er anger du var i svaret artiklarna, rubriken, länken och så vidare finns (t.ex. `data.articles`), och eventuella headers som en API-nyckel. Om en flödesadress inte fungerar (t.ex. HTTP 404) letar appen själv upp rätt RSS-adress på sajtens startsida, högst en gång i veckan per källa, och byter till den. Källor kan också vara en nyhetskarta (news sitemap); delen efter # i adressen väljer då ut artiklar vars adress innehåller orden (t.ex. `#/world/`). Med **Pausa** i källistan hoppar du över en källa tills vidare utan att ta bort den.
- **AI-sortering:** varje ny artikel får ett omdöme (*Viktigt / Kanske / Ointressant*), en poäng (0–100), en typ (t.ex. Film eller Fotboll) och en kort motivering. AI:n utgår från **din profil** (fritext under Inställningar) och från det du har markerat med 👍/👎.
- **"Många medier":** artiklar om samma händelse grupperas, både med AI:ns etikett och med likhet mellan rubrikerna. Fliken **Stort nu** visar det som flera av dina källor skriver om.
- **Byråtexter:** när samma text (t.ex. från TT, AP eller Reuters) publiceras hos flera medier räknas den som *en* rapportering. 🔥 visas först när tillräckligt många medier har rapporterat *självständigt* (3 om du inte ändrar det). AI:n känner också igen byråtexter och höjer inte nyhetsvärdet bara för att samma text finns på flera ställen.
- **Texttyper:** AI:n märker varje artikel som nyhet, analys, åsiktstext, recension eller reportage. Under Inställningar kan du välja att sortera bort till exempel analyser och åsiktstexter. Utan AI känns de igen med enkla regler, som "Krönika:" i rubriken eller /debatt/ i adressen.
- **Sammanfatta:** en knapp på varje artikel och händelse. AI:n skriver en kort nyhetsingress på svenska, förklarar varför nyheten är viktig och ger bakgrund och turer (utfällbart), gärna med hjälp av webbsökning. Det görs bara när du trycker, och resultatet sparas.
- **Visning:** under Inställningar → Visning väljer du Automatisk, Mobil eller Dator (sparas per enhet). Där finns också designprofiler: Standard (följer enhetens ljusa/mörka läge), Ljus, Mörk, Ljusblå, Midnattsblå, Salvia, Sand och Lavendel. I datorvyn blir artiklarna bredare och sammanfattningar visas i en egen kolumn till höger när du trycker på dem.
- **AI-kostnad:** under Inställningar visas tokens och kostnad i kronor för idag, den här månaden och totalt, uppdelat på sortering och sammanfattningar. Räknas på listpriserna, och växelkursen går att ändra.
- **Flödet:** filter för *Sorterat* (allt utom det bortsorterade), *Viktigt*, *Många medier*, *Allt* och *Bortsorterat*, plus *🇸🇪-koppling* (utom för Inrikes), menyerna Ämne (byter bevakningsområde), Region (svenska eller utländska källor) och Typ och fritextsökning. Knappen med tre streck visar bara rubriker; ett tryck på en rubrik fäller ut inlägget. En flagga uppe till höger visar vilket land nyheten gäller (två om den gäller flera länder).
- **Larm:** aviseringar när något viktigt kommer in, även när appen är stängd (i molnläge eller med servern; i fristående läge bara medan appen är öppen). Varje regel ställs in för sig under Inställningar → Larm: AI-poäng, många medier, 🇸🇪-koppling, prioriterade källor och bevakningsord, plus vilka ämnen som larmar och ett tak per timme. Klockan överst i Flöde slår av och på larmen för alla enheter. Samma händelse larmar bara en gång. Larmtiderna väljs fritt (hela dygnet eller t.ex. 07–22).
- **Bevakning:** under Inställningar väljer du *Kultur och nöje*, *Sport*, *Ekonomi*, *Inrikes* eller *Utrikes*. Varje område har egna källor, en egen profil för AI:n och egna typer. Området kan också bytas med menyn Ämne i Flöde. Bara valt område hämtas och sorteras. Första gången du väljer ett område läggs några standardkällor in. Under Källor kan du byta ämne för att se och ändra källorna i ett annat område utan att appen byter bevakning; de hämtas först när området väljs.
- **Sparat och Läst:** bokmärket sparar en artikel under fliken Sparat och sammanfattar den direkt i bakgrunden, så att sammanfattningen är klar när du vill läsa. Bocken markerar den som läst och tar bort den ur flödet efter 30 sekunder (går att ångra; tiden ställs in under Inställningar → Visning). Där kan du också välja två tryck: första gör den grön och den ligger kvar, andra tar bort den. Lästa och borttagna artiklar finns under Sparat → Läst och kan återställas därifrån. Bocken påverkar inte vad AI:n tror att du är intresserad av; det gör bara tummarna.
- **Tummarna:** 👎 tar inte bort artikeln direkt; den ligger kvar en stund (samma ångra-tid som bocken) med en Ångra-knapp. Tummarna kan döljas under Inställningar → Visning.
- **Fler flöden (dator):** knappen "Lägg till flöde bredvid" i raden under rubriken lägger till ett flöde, upp till fyra flöden plus AI-kolumnen. Varje extra flöde har eget ämne, egen visning, region och typ (till exempel Sport bredvid Kultur, Utland, Många medier eller bara Film) och stängs med Stäng. Ett annat ämne i en kolumn hämtas och AI-sorteras också, med det ämnets egen profil, så det kostar mer AI. Ämnen som bara syns i datorns kolumner bevakas även när datorn är stängd (molnläge) tills kolumnen stängs eller byter ämne. Med tre eller fyra flöden blir inläggen smalare och tätare. Valen sparas.
- **Stort nu med flera ämnen (dator):** knappen "Lägg till ämne bredvid" i Stort nu lägger till upp till tre kolumner med andra ämnen, till exempel Sport bredvid Kultur. Varje kolumn har en Ämne-meny och stängs med Stäng. Precis som i Flöde hämtas och AI-sorteras ämnen som visas i en kolumn, så det kostar mer AI.
- **Agenda:** egen flik där AI:n, bara när du ber om det, tar fram planerade nyhetshändelser för närmaste dygnet eller i morgon, för ett eller flera ämnen. Den söker på webben i officiella kalendrar och pressprogram (t.ex. regeringar, EU, FN, Riksbanken, SCB, ligor och prisgalor, olika per ämne) och läser appens hämtade nyheter. Varje punkt svarar på vad, vem, när, var och varför, med källa. En tom agenda är bättre än en med irrelevanta punkter. Kostar ungefär 1–5 kr per ämne.
- **Artiklar åt gången:** varje flöde visar 25 artiklar åt gången (10–300 under Inställningar → Visning). Knappen längst ned visar 25 till. Färre artiklar gör appen snabbare.
- **Ingen dubbelanalys:** artiklar som redan finns hämtas inte in igen, så AI:n bedömer dem bara en gång. När appen öppnas hämtas bara källor som inte hämtats inom uppdateringsintervallet. Har fler medier rapporterat om en nyhet sedan den sammanfattades visas en knapp för att uppdatera sammanfattningen.
- **Molnläge (Cloudflare):** med en egen tjänst hos Cloudflare hämtas och sorteras flödet dygnet runt, även när appen är stängd, och dator och mobil delar samma källor, sparade och lästa artiklar. Se [cloudflare/app/README.md](cloudflare/app/README.md).
- **Kontrollpanel:** under Inställningar slår du av och på flödet och AI:n var för sig, till exempel när du är ledig. Av/på-knappen på raden under rubriken i Flöde stänger av eller slår på båda på en gång, även i molnet. Avstängt flöde hämtar ingenting och låter molntjänsten sova helt; avstängd AI sorterar och sammanfattar inget. När du slår på dem igen hämtas och sorteras bara de senaste timmarna (6 som standard, går att ändra).
- **Inställningar i kategorier:** Inställningar är uppdelad i fällbara kategorier (Kontrollpanel, Larm, Bevakning, AI-sortering med underflikar, Flöde och uppdatering m.fl.). Appen minns vilka som är utfällda, och ändringar sparas direkt.
- **Begränsa AI:n:** under Inställningar finns en dagsbudget i kronor, ett tak för hur många artiklar som sorteras per dygn och en åldersgräns för vilka artiklar som sorteras. Uppdateringsintervallet väljs i en lista (varje minut till en gång per dygn). Källor kan markeras som prioriterade (Prio under Källor) och hämtas då i en egen, tätare takt. Flödet kan ordnas efter publiceringstid eller Senast inkommet, och en nattpaus stoppar den automatiska uppdateringen under valda timmar. I molnläget sover tjänsten då helt tills pausen är slut.
- **Pausa uppdateringen:** medan källorna hämtas visas en **Pausa**-knapp under Källor. Pausad uppdatering kan **fortsätta** där den var, eller **stoppas** helt (det som hunnit hämtas behålls och sorteras). Gäller det fristående läget, där källorna hämtas en i taget.
- Utan API-nyckel fungerar appen som en vanlig flödesläsare, och grupperingen av rubriker fungerar ändå.

## Prova direkt, utan server

Appen kan köras helt i webbläsaren. Öppna sidan på GitHub Pages:

**https://markisolering.github.io/Nyhetslasare/**

I det läget:
- sparas allt (källor, inställningar, API-nyckel, 👍/👎) bara i den webbläsare du använder
- hämtas nya artiklar bara när appen är öppen
- går hämtningen via gratis, publika CORS-proxyer när en nyhetssajt blockerar hämtning direkt från webbläsare. De är opålitliga. För stabil hämtning: sätt upp en egen gratis proxy på Cloudflare enligt [cloudflare/README.md](cloudflare/README.md).
- går AI-anropen direkt från din webbläsare till Anthropic med din egen nyckel

Samma kod körs i båda lägena. Appen ser själv om den har en server bakom sig.

## Kom igång lokalt

Kräver Node.js 20 eller senare.

```bash
npm install
npm start            # http://localhost:3000
```

Öppna appen och gå till **Inställningar**. Klistra in en Anthropic API-nyckel (skapa den på https://console.anthropic.com) eller sätt den som miljövariabel. Lägg sedan till källor under **Källor**, där det också finns förslag.

### Miljövariabler

| Variabel | Betydelse |
|---|---|
| `ANTHROPIC_API_KEY` | API-nyckel till Claude. Går också att lägga in i appen. |
| `APP_PASSWORD` | Om den är satt måste man logga in. **Sätt den alltid när appen ligger på internet.** |
| `PORT` | Port, 3000 om inget annat anges. |
| `SEED_SOURCES` | `false` om du inte vill få förslag på källor vid första starten. |
| `DATA_DIR` | Mappen där `db.json` sparas, `./data` om inget annat anges. |

## Prova gratis på Render (ingen programmering)

1. Skapa ett konto på https://render.com och logga in med ditt GitHub-konto.
2. Välj **New → Blueprint** och sedan repot `nyhetslasare`.
3. Render frågar efter två värden:
   - `APP_PASSWORD`: ett lösenord som du hittar på (skyddar appen)
   - `ANTHROPIC_API_KEY`: din nyckel från https://console.anthropic.com (kan lämnas tom, då sorterar inte AI:n)
4. Klicka **Apply**. Efter några minuter får du en adress som `https://nyhetslasare-xxxx.onrender.com`.
5. Öppna adressen i mobilen, logga in och välj **Lägg till på hemskärmen**.

Gratisnivån har två begränsningar. Appen somnar efter 15 minuter utan besök och tar då ungefär en halv minut att vakna. Den har inte heller någon beständig disk, så källor, inställningar och 👍/👎 nollställs när appen startas om. Lösenordet och API-nyckeln ligger i Render och följer med. För att behålla allt: lägg till en disk (Render, betald nivå) monterad på `/data` och sätt `DATA_DIR=/data`, eller kör med Docker enligt nedan.

Första gången appen startar läggs ett tiotal förslag på källor in automatiskt (stäng av med `SEED_SOURCES=false`).

## På mobilen, med egen server

Appen behöver köras på en server så att den kan hämta flöden i bakgrunden. Det enklaste är en tjänst som kör Docker-containrar med en beständig disk, till exempel Fly.io, Render eller Railway, eller en egen VPS:

```bash
docker build -t nyhetslasare .
docker run -p 3000:3000 -v nyhetsdata:/data \
  -e APP_PASSWORD=ditt-lösenord -e ANTHROPIC_API_KEY=sk-ant-... nyhetslasare
```

Öppna adressen i mobilens webbläsare och välj **Lägg till på hemskärmen**. Då beter den sig som en app.

## Kostnad för AI

AI:n bedömer bara **nya** artiklar, 40 åt gången, med låg noggrannhet om du inte ändrar det. Modellen väljer du under Inställningar:

- **Claude Haiku 5.5** (förvalt): klart billigast, cirka 0,10 $/0,50 $ per miljon tokens in/ut, och räcker ofta gott för sortering.
- **Claude Sonnet 5.5**: cirka 2 $/10 $, ett mellanläge.
- **Claude Opus 5.5**: bäst omdöme, cirka 4 $/20 $.

Om modellen avböjer att bedöma en grupp artiklar körs gruppen om på en reservmodell (gäller inte Haiku).

## Struktur

```
server/
  index.js    Express-server, API och schemaläggning
  fetcher.js  hämtar RSS/JSON och tar bort dubbletter
  ai.js       kopplar AI-sortering och sammanfattning till serverns lagring
  store.js    lagring i en JSON-fil
docs/         mobilgränssnittet (PWA) – publiceras även på GitHub Pages
  shared/     logik som delas av server- och webbläsarversionen
              (sortering, gruppering, AI-prompter, sammanfattning)
  local/      "servern" i webbläsaren för det fristående läget
  vendor/     Anthropic-SDK paketerat för webbläsaren (npm run build:sdk)
```

## Idéer att bygga vidare på

- Pushnotiser när något får 🔥 eller får en hög poäng
- Dagliga sammanfattningar ("det här hände inom kultur i dag")
- Bevakningsord (namn, verk, institutioner) som alltid lyfts fram
- Flera profiler eller flikar (t.ex. film, musik)
- Byta JSON-filen mot SQLite när datamängden växer
