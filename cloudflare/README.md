# Egen proxy på Cloudflare (gratis)

När appen körs utan server (GitHub Pages) blockerar de flesta nyhetssajter hämtning direkt från webbläsaren. Då går hämtningen via gratisproxyer som ofta är nere eller överbelastade. Med en egen proxy på Cloudflare blir hämtningen stabil. Gratisnivån tillåter 100 000 anrop per dag, vilket räcker gott.

## Så här gör du (ungefär 5 minuter)

1. Skapa ett gratis konto på https://dash.cloudflare.com/sign-up.
2. Välj **Workers & Pages** i menyn och klicka på **Create** och sedan **Create Worker** (mallen "Hello World" går bra).
3. Ge den ett namn, till exempel `nyhetsproxy`, och klicka på **Deploy**.
4. Klicka på **Edit code**. Ta bort all kod och klistra in innehållet i [`worker.js`](worker.js). Klicka på **Deploy**.
5. Kopiera adressen, som ser ut ungefär så här: `https://nyhetsproxy.ditt-namn.workers.dev`.
6. Öppna Nyhetsläsaren, gå till **Inställningar** och fyll i fältet **Egen CORS-proxy** med:

   ```
   https://nyhetsproxy.ditt-namn.workers.dev/?url={url}
   ```

7. Spara och tryck på uppdateringsknappen (⟳).

Proxyn svarar bara sidor från adresserna i `ALLOWED_ORIGINS` överst i `worker.js`, så andra kan inte använda den.
