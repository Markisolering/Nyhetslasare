// Bevakningsområden. Varje område har egna källor, en egen profil för AI:n,
// egna kategorier och en egen roll i sammanfattningarna. Bara det valda
// området hämtas, sorteras och visas.

export const FOCUSES = {
  kultur: {
    label: "Kultur och nöje",
    journalist: "kultur- och nöjesjournalist",
    desk: "kultur- och nöjesredaktion",
    audience: "en svensk kultur- och nöjespublik",
    categories: "Film, TV & streaming, Musik, Scen, Litteratur, Konst, Spel, Kändisar, Influencers, Media, Reklam, Kulturpolitik, Dödsfall, Priser, Övrigt",
    // Extra regler till AI:n, oavsett om profilen är ändrad.
    guidance: `- Nyheter om mediebranschen, reklambranschen och mediebyråer (personal, ägare, affärer, etableringar) är "relevant" eller "maybe", aldrig "irrelevant", eftersom journalisten bevakar mediefrågor.
- Influencers och kändisar är nöje, även när nyheten handlar om brott, rättegångar eller pengar.
- Priser, galor och utmärkelser är nyheter (type "news"), även när rubriken säger "årets bästa".`,
    profile: `Jag är intresserad av kultur och nöje i Sverige.

Intressant för mig:
- Kultur och nöje i Sverige: film, tv, serier, musik, scen, litteratur, konst, design, spel, populärkultur, kändisar och medieindustrin.
- Stora internationella kultur- och nöjesnyheter som svensk publik bryr sig om (Hollywood, streamingtjänster, stora artister, prisgalor, festivaler).
- Kulturpolitik, finansiering, bransch- och mediefrågor, avlidna kulturprofiler, priser och utmärkelser.
- Mediebranschen i bred mening: chefsbyten, rekryteringar, ägarförändringar, uppköp, etableringar och nedskärningar hos medieföretag, förlag, mediebyråer och reklambranschen – även när det är affärsnyheter.
- Influencers, kändisar och kända personer i skandaler, rättsfall och bråk.
- Svenska namn som syns internationellt.
- Spel (dataspel och tv-spel): stora släpp och avslöjanden, konsoler, priser och mässor, uppköp, nedskärningar och chefsbyten i spelbranschen, särskilt svenska spelbolag och studior (t.ex. Embracer, Paradox, Mojang, King, DICE, Avalanche och MachineGames).

Ointressant:
- Sport, ekonomi, vanlig inrikes- och utrikespolitik som saknar kultur- eller nöjesvinkel.
- Rena recensioner av smala lokala evenemang utomlands, tävlingar, produkttester, shopping- och reklamtexter, horoskop.
- Rutinmässiga listor ("10 bästa ...") utan nyhetsvärde.
- Spelguider, tips, rabatter och erbjudanden, rena spelrecensioner och små uppdateringar av enskilda spel.`,
  },
  sport: {
    label: "Sport",
    journalist: "sportjournalist",
    desk: "sportredaktion",
    audience: "en svensk sportpublik",
    categories: "Fotboll, Ishockey, Handboll, Friidrott, Skidor, Tennis, Golf, Motorsport, Bandy, Innebandy, Basket, Cykel, Kampsport, OS & mästerskap, Övergångar, Dopning, Idrottspolitik, Dödsfall, Övrigt",
    guidance: `- Internationella sportnyheter är intressanta i sig: bedöm dem efter nyhetsvärde, inte bara efter om de rör Sverige. Stora internationella nyheter är "relevant" även utan svensk koppling.
- Svensk koppling väger tyngst: svenska idrottare, tränare, domare, lag eller ledare i utländska ligor och tävlingar, svenska framgångar och motgångar och internationella beslut som påverkar svensk idrott ska få högre score än en motsvarande nyhet utan svensk koppling.
- Nämn den svenska kopplingen i reason när den finns.
- Ishockey är ett av journalistens viktigaste bevakningsområden: SHL, HockeyAllsvenskan, Tre Kronor, Damkronorna, SDHL, NHL (särskilt svenska spelare), KHL och Champions Hockey League, VM och OS. Ge ishockeynyheter högre score än motsvarande nyheter från andra idrotter, och sortera inte bort dem som är på elitnivå.
- Skador på spelare är viktiga nyheter: skador, operationer, rehabilitering, comebacks och spelare som missar matcher eller mästerskap ska vara "relevant" när det gäller elitspelare, och särskilt svenska spelare eller ishockeyspelare.
- Baseball, cricket, rugby och amerikansk fotboll är nästan alltid "irrelevant", även med svensk koppling i periferin. Undantag: Super Bowl och riktigt stora nyheter inom de sporterna som når bred publik i Sverige (t.ex. en världsstjärnas död, en historisk skandal eller en svensk som slår igenom på toppnivå) – de kan vara "maybe" eller "relevant".
- Skilj på amerikansk fotboll och fotboll i USA: amerikansk fotboll (NFL, college football) är ointressant enligt regeln ovan, men vanlig fotboll (soccer) i USA – MLS, NWSL, USA:s landslag, VM 2026 och svenska spelare där – är fotboll och bedöms som all annan fotboll.`,
    profile: `Jag är intresserad av sport i Sverige.

Intressant för mig:
- Ishockey är ett av mina viktigaste områden: SHL, HockeyAllsvenskan, Tre Kronor, Damkronorna, NHL (särskilt svenska spelare), VM och OS.
- Skador på spelare: skador, operationer, rehabilitering och comebacks, särskilt för svenska spelare och ishockeyspelare.
- Svensk idrott på elitnivå: Allsvenskan, SHL, landslagen, svenska stjärnor utomlands och svenska framgångar i mästerskap.
- Internationella sportnyheter i stort: Premier League, Champions League, NHL, NBA, OS, VM och EM, Grand Slam, Formel 1, cykel, golf, friidrott och andra stora idrotter.
- Särskilt intresserad av internationella nyheter med svensk koppling: svenska idrottare, tränare och ledare utomlands, svenska lag i Europa, svenska framgångar och motgångar.
- Övergångar, tränarbyten, avstängningar, dopning, matchfixning och idrottspolitik.
- Avlidna idrottsprofiler, rekord och historiska prestationer.

Ointressant:
- Kultur, nöje och ekonomi utan sportvinkel.
- Rutinmässiga matchförhandsvisningar, odds- och spelreklam, fantasy-tips, produkttester av träningsprylar.
- Lägre serier och smala idrotter utomlands utan svensk koppling.
- Baseball, cricket, rugby och amerikansk fotboll (NFL), utom Super Bowl och riktigt stora nyheter. Vanlig fotboll (soccer) i USA, som MLS, är däremot intressant.`,
  },
  ekonomi: {
    label: "Ekonomi",
    journalist: "ekonomijournalist",
    desk: "ekonomiredaktion",
    audience: "en svensk ekonomipublik",
    categories: "Makro, Räntor & centralbanker, Börs & marknad, Bostad, Företag, Rapporter, Uppköp & affärer, Arbetsmarknad, Handel & tullar, Energi, Bank & finans, Tech & startup, Privatekonomi, Konkurser, Näringspolitik, Övrigt",
    profile: `Jag är intresserad av ekonomi i Sverige.

Intressant för mig:
- Svensk ekonomi: Riksbanken, räntor, inflation, BNP, arbetslöshet, bostadsmarknaden, statsbudgeten och näringspolitik.
- Stora svenska bolag: rapporter, vinstvarningar, varsel, uppköp, vd-byten, börsnoteringar och konkurser.
- Stora internationella ekonominyheter som påverkar Sverige: Fed och ECB, handelskrig och tullar, energipriser, globala börsrörelser, stora techbolag.
- Privatekonomi med bred räckvidd, t.ex. elpriser, matpriser och bolåneräntor.

Ointressant:
- Kultur, nöje och sport utan ekonomivinkel.
- Rutinmässiga aktietips, kursrörelser i små bolag, pressmeddelanden utan nyhetsvärde, reklam och sponsrade texter.`,
  },
  inrikes: {
    label: "Inrikes",
    journalist: "inrikesreporter",
    desk: "inrikesredaktion",
    audience: "en bred svensk nyhetspublik",
    categories: "Politik, Regeringen, Riksdagen, Brott, Rättsväsende, Polis, Olyckor, Väder & kris, Vård, Skola, Migration, Försvar, Klimat & miljö, Infrastruktur, Kommuner & regioner, Samhälle, Övrigt",
    profile: `Jag är intresserad av inrikesnyheter i Sverige.

Intressant för mig:
- Svensk politik: regeringen, riksdagen, partierna, utspel, opinionsmätningar, utredningar och nya lagar.
- Större brott, rättegångar, domar, polisinsatser, olyckor, bränder och extremväder.
- Grövre brott i Sverige, även lokala: mord och mordförsök, skjutningar, sprängningar, grov misshandel, knivattacker och händelser där personer skadats allvarligt.
- Vård, skola, omsorg, migration, försvar och beredskap, klimat och miljö.
- Myndigheter, kommuner och regioner när beslut eller skandaler får nationell betydelse.
- Händelser som många svenskar berörs av eller pratar om.

Ointressant:
- Utrikesnyheter utan tydlig svensk koppling.
- Sport, kultur, nöje och ekonomi utan bred samhällsvinkel.
- Små lokala notiser utan nationellt intresse, trafikstörningar, rutinmässiga polisnotiser.`,
    guidance: `- Grövre brott i Sverige är alltid intressanta, även när de är lokala: mord, mordförsök, skjutningar, sprängningar, grov misshandel, knivattacker och händelser där personer skadats. Sådana är "relevant" eller minst "maybe", även när de kommer som polisnotiser.
- Skottlossning i Sverige som just har hänt eller pågår (en färsk händelse, inte en rättegång, dom eller senare uppföljning) får alltid score minst 70, även om ingen har skadats. Samma gäller sprängningar.
- Andra lokala händelser är "relevant" bara när de har nationellt intresse (stora olyckor, beslut som berör många).
- Polisens och myndigheters rutinnotiser (stölder, trafik, mindre bränder utan skadade) är "irrelevant".`,
  },
  utrikes: {
    label: "Utrikes",
    journalist: "utrikesreporter",
    desk: "utrikesredaktion",
    audience: "en bred svensk nyhetspublik",
    categories: "Krig & konflikt, Ukraina, Mellanöstern, USA, EU, Norden, Asien, Afrika, Latinamerika, Val, Diplomati, Terror, Katastrofer, Klimat, Migration, Mänskliga rättigheter, Övrigt",
    profile: `Jag är intresserad av utrikesnyheter ur ett svenskt perspektiv.

Intressant för mig:
- Krig och konflikter, t.ex. Ukraina och Mellanöstern, och stora säkerhetspolitiska skeenden (Nato, försvar, sanktioner).
- Stormakterna: USA, Kina, Ryssland och EU – val, regeringsskiften, toppmöten och viktiga beslut.
- Norden och närområdet, och allt som har en tydlig svensk koppling (svenskar utomlands, Sveriges utrikespolitik).
- Stora katastrofer, terrordåd, klimathändelser, flyktingströmmar och humanitära kriser.

Ointressant:
- Inrikesnyheter i Sverige utan internationell vinkel.
- Lokala nyheter i andra länder utan större betydelse, kändisskvaller, sport, livsstil och konsumentråd.`,
    guidance: `- Bedöm nyhetsvärdet ur ett svenskt perspektiv: stora världshändelser och händelser med svensk koppling går före lokala nyheter i andra länder.
- Samma händelse rapporteras ofta av både svenska och internationella medier – ge dem samma etikett.`,
  },
};

export const DEFAULT_FOCUS = "kultur";

export function focusOf(id) {
  return FOCUSES[id] || FOCUSES[DEFAULT_FOCUS];
}

// Områdena som hämtas och sorteras: det valda (focus) plus de som visas i
// extra flöden bredvid (extraFocuses, högst tre).
// Ett ämne i en kolumn räknas som aktivt så länge något fönster eller någon
// enhet har meddelat det inom FOCUS_KEEP_MS. Tiden är lång så att molnet
// fortsätter när appen är stängd (nätter, helger); stängs en kolumn säger
// fönstret till direkt (dropFocuses). Ett tidigare huvudämne vilar snabbare.
export const FOCUS_KEEP_MS = 7 * 864e5;
export const OLD_MAIN_KEEP_MS = 3 * 3600e3;
const focusFresh = (settings, f, now = Date.now()) => {
  const seen = settings.focusSeen?.[f];
  return !seen || now - new Date(seen).getTime() < FOCUS_KEEP_MS;
};
export function activeFocusList(settings) {
  const main = FOCUSES[settings.focus] ? settings.focus : DEFAULT_FOCUS;
  const extra = (Array.isArray(settings.extraFocuses) ? settings.extraFocuses : []).filter((f) => FOCUSES[f] && f !== main && focusFresh(settings, f));
  return [main, ...new Set(extra)].slice(0, 5);
}

// Bevakningsområdet för en källa eller artikel. Äldre data saknar fältet och
// räknas till kultur och nöje.
export function itemFocus(x) {
  return x?.focus || DEFAULT_FOCUS;
}

// Profilen för valt område: egen text om användaren har skrivit en, annars standardtexten.
export function profileFor(settings) {
  const f = settings.focus || DEFAULT_FOCUS;
  return settings.profiles?.[f] || focusOf(f).profile;
}
