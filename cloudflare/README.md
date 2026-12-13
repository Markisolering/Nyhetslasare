# Egen proxy på Cloudflare (gratis)

> Vill du att flödet uppdateras även när appen är stängd, och att dator och mobil delar samma data? Använd [molnläget](app/README.md) i stället. Då behövs ingen proxy.

När appen körs utan server (GitHub Pages) blockerar de flesta nyhetssajter hämtning direkt från webbläsaren. Då går hämtningen via gratisproxyer som ofta är nere eller överbelastade. Med en egen proxy på Cloudflare blir hämtningen stabil. Gratisnivån tillåter 100 000 anrop per dag. Med alla bevakningsområden och lokaltidningar påslagna blir det några tusen anrop per dag, så det räcker gott.

## Så här gör du (ungefär 5–10 minuter)

Cloudflare byter ibland namn på knapparna. Ser något annorlunda ut, leta efter motsvarande ord.

1. Skapa ett gratis konto på https://dash.cloudflare.com/sign-up och bekräfta e-postadressen. Du behöver inte lägga till någon domän eller något betalkort.
2. Välj **Workers & Pages** i vänstermenyn. Den kan ligga under **Compute** eller **Build**.
3. Klicka på **Create** (eller **Create application**). Välj **Start with Hello World** / **Create Worker**.
4. Ge den namnet `nyhetsproxy` och klicka på **Deploy**. Första gången kan Cloudflare be dig välja ett underdomännamn för `workers.dev`. Välj vad du vill, till exempel ditt namn.
5. Klicka på **Edit code**. Markera all kod i editorn och ta bort den.
6. Öppna https://raw.githubusercontent.com/Markisolering/Nyhetslasare/claude/news-sorting-ai-filter-dnxqn9/cloudflare/worker.js (eller [`worker.js`](worker.js) här i repot). Kopiera allt och klistra in det i editorn. Klicka på **Deploy** uppe till höger.
7. Kopiera adressen till workern. Den ser ut ungefär så här: `https://nyhetsproxy.ditt-namn.workers.dev`.
8. Kontrollera: öppnar du adressen direkt i webbläsaren ska det stå **Inte tillåten**. Det är rätt, eftersom proxyn bara svarar appen.
9. Öppna Nyhetsläsaren och gå till **Inställningar**. Fyll i fältet **Egen CORS-proxy** under det fristående läget med:

   ```
   https://nyhetsproxy.ditt-namn.workers.dev/?url={url}
   ```

   Glöm inte `/?url={url}` på slutet.
10. Tryck på **Spara**. Gå sedan till **Källor** och tryck på **Uppdatera alla**.

## Felsökning

- **"egen proxy: HTTP 403"**: appen körs från en adress som inte finns i `ALLOWED_ORIGINS` överst i `worker.js`. Standard är `https://markisolering.github.io` och `http://localhost:3000`. Lägg till din adress där och tryck på **Deploy** igen.
- **"egen proxy: HTTP 404" för en viss källa**: proxyn fungerar, men flödesadressen är fel. Appen letar då själv upp rätt RSS-adress på sajtens startsida (högst en gång i veckan per källa).
- **Ingen skillnad alls**: kontrollera att adressen i appen innehåller `{url}` och att du tryckt på Spara.
- **Vill du byta bort proxyn**: töm fältet i Inställningar så används gratisproxyerna igen.

Proxyn svarar bara sidor från adresserna i `ALLOWED_ORIGINS`, så andra kan inte använda den. Den skickar inte vidare några kakor eller nycklar och sparar ingenting.
