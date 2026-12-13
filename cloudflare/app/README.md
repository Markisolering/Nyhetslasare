# Molnläge: Nyhetsläsaren på Cloudflare

Med molnläget körs Nyhetsläsaren hos Cloudflare dygnet runt:

- Källorna i ditt valda bevakningsområde hämtas och sorteras av AI:n med jämna mellanrum (inställningen *Uppdatera var … minuter*), även när appen är stängd.
- Dator och mobil delar samma källor, profiler, tummar, sparade och lästa artiklar och sammanfattningar.
- Sparade artiklar sammanfattas i bakgrunden.
- Webbläsarens spärrar och gratisproxyerna behövs inte längre, eftersom hämtningen sker hos Cloudflare.

Appen på https://markisolering.github.io/Nyhetslasare/ används som vanligt. Den ansluts till tjänsten under **Inställningar → Molnläge**.

## Vad det kostar

- **Cloudflare:** gratisnivån är troligen för snål. Där får varje körning bara använda en mycket liten mängd processortid, och med många källor blir det fel ("Exceeded CPU"). **Workers Paid** (cirka 5 dollar i månaden) rekommenderas. Den uppgraderar du under *Workers & Pages → Plans* i Cloudflare.
- **AI:** som i dag, men sorteringen pågår även när du inte läser. Med Haiku rör det sig om några kronor till några tiotal kronor i månaden. Du ser beloppet under Inställningar → AI-kostnad.

## Så sätter du upp den (cirka 15 minuter)

Cloudflare byter ibland namn på knapparna. Ser något annorlunda ut, leta efter motsvarande ord.

### 1. Skapa tjänsten från GitHub

1. Logga in på https://dash.cloudflare.com och gå till **Workers & Pages** (kan ligga under *Compute* eller *Build*).
2. Klicka på **Create** och välj **Import a repository** (eller *Connect to Git*).
3. Koppla ditt GitHub-konto och ge Cloudflare tillgång till repot **Markisolering/Nyhetslasare**.
4. Välj repot och fyll i:
   - **Project name:** `nyhetslasare` (måste heta exakt så).
   - **Production branch:** `claude/news-sorting-ai-filter-dnxqn9`.
   - **Root directory** / **Path** (under avancerade inställningar): `cloudflare/app`.
   - **Build command:** lämna tomt.
   - **Deploy command:** `npx wrangler deploy` (brukar vara förifyllt).
5. Klicka på **Deploy** och vänta tills bygget är klart, ungefär en minut.

Varje gång koden uppdateras i repot bygger Cloudflare om tjänsten automatiskt.

### 2. Lägg in lösenord (och eventuellt API-nyckel)

1. Öppna workern **nyhetslasare** och gå till **Settings → Variables and Secrets**.
2. Klicka på **Add** och välj typen **Secret**:
   - **Name:** `APP_PASSWORD`
   - **Value:** ett långt, eget lösenord. Det är det enda som skyddar ditt flöde och din AI-nyckel.
3. Valfritt: lägg till en till hemlighet, `ANTHROPIC_API_KEY`, med din Claude-nyckel. Gör du inte det följer nyckeln från appen med när du flyttar över dina data.
4. Spara och tryck på **Deploy** om Cloudflare frågar.

### 3. Kontrollera

Kopiera tjänstens adress. Den ser ut ungefär så här: `https://nyhetslasare.ditt-namn.workers.dev`. Öppnar du den i webbläsaren ska det stå **Nyhetsläsarens molntjänst körs.**

### 4. Anslut appen

**Först datorn, där dina källor och sparade artiklar finns:**

1. Öppna appen och gå till **Inställningar → Molnläge (Cloudflare)**.
2. Fyll i adressen och lösenordet och tryck på **Anslut**.
3. Svara **OK** på frågan om att flytta över dina data.

Källor, profiler, sparade och lästa artiklar och inställningar flyttas då till molnet. Appen laddas om i molnläge och hämtar allt en gång direkt.

**Sedan mobilen och andra enheter:**

1. Gör likadant under Inställningar → Molnläge.
2. På frågan om molnets data trycker du **Avbryt**, så att molnets data används.

Den gamla proxyn (`nyhetsproxy`) behövs inte i molnläge. Du kan låta den vara kvar eller ta bort den.

## Felsökning

- **"Kunde inte ansluta: Failed to fetch":** kontrollera adressen. Öppnar du appen från en annan adress än markisolering.github.io måste den adressen läggas till i `ALLOWED_ORIGINS` i `wrangler.toml`.
- **"APP_PASSWORD saknas":** hemligheten i steg 2 är inte sparad, eller så har du inte tryckt på Deploy efteråt.
- **"Fel lösenord":** samma lösenord som `APP_PASSWORD` ska användas i appen. Byter du det i Cloudflare frågar appen efter det nya.
- **Källor visar fel:** se Källor i appen. Hämtningen sker nu från Cloudflare, så vissa sajter som spärrade webbläsare fungerar, medan några kan spärra Cloudflare.
- **Inget händer i bakgrunden:** öppna workern i Cloudflare och titta under **Logs**. Står det "Exceeded CPU", uppgradera till Workers Paid.
- **Gå tillbaka till fristående läge:** Inställningar → Molnläge → **Koppla från den här enheten**. Molnets data ligger kvar, och det som fanns i webbläsaren innan används igen.

## Hur det fungerar

- **Workern** (`src/index.js`) sköter inloggning och CORS och skickar vidare till ett Durable Object, **NewsDB**. Det är en enda liten "server" med egen lagring, och där finns hela databasen.
- **NewsDB** kör samma kod som appen (`docs/shared`). Ett larm väcker den var femte minut. Då hämtas källor som är äldre än uppdateringsintervallet, sex åt gången, och AI:n sorterar det nya.
- **"Uppdatera alla"** i appen startar en hämtning direkt. Pausa, Fortsätt och Stoppa fungerar som vanligt.
- **Säkerhetslina:** ett schemalagt anrop var tionde minut ser till att larmet aldrig stannar.

## Driftsätta själv (för den som har Node installerat)

```
cd cloudflare/app
npm install
npx wrangler login
npx wrangler deploy
npx wrangler secret put APP_PASSWORD
```

För att testa lokalt: skapa `cloudflare/app/.dev.vars` med `APP_PASSWORD=...` och kör `npx wrangler dev`.
