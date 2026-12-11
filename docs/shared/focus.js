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
    profile: `Jag är kultur- och nöjesjournalist i Sverige.

Intressant för mig:
- Kultur och nöje i Sverige: film, tv, serier, musik, scen, litteratur, konst, design, spel, populärkultur, kändisar och medieindustrin.
- Stora internationella kultur- och nöjesnyheter som svensk publik bryr sig om (Hollywood, streamingtjänster, stora artister, prisgalor, festivaler).
- Kulturpolitik, finansiering, bransch- och mediefrågor, avlidna kulturprofiler, priser och utmärkelser.
- Mediebranschen i bred mening: chefsbyten, rekryteringar, ägarförändringar, uppköp, etableringar och nedskärningar hos medieföretag, förlag, mediebyråer och reklambranschen – även när det är affärsnyheter.
- Influencers, kändisar och kända personer i skandaler, rättsfall och bråk.
- Svenska namn som syns internationellt.

Ointressant:
- Sport, ekonomi, vanlig inrikes- och utrikespolitik som saknar kultur- eller nöjesvinkel.
- Rena recensioner av smala lokala evenemang utomlands, tävlingar, produkttester, shopping- och reklamtexter, horoskop.
- Rutinmässiga listor ("10 bästa ...") utan nyhetsvärde.`,
  },
  sport: {
    label: "Sport",
    journalist: "sportjournalist",
    desk: "sportredaktion",
    audience: "en svensk sportpublik",
    categories: "Fotboll, Ishockey, Handboll, Friidrott, Skidor, Tennis, Golf, Motorsport, Bandy, Innebandy, Basket, Cykel, Kampsport, OS & mästerskap, Övergångar, Dopning, Idrottspolitik, Dödsfall, Övrigt",
    profile: `Jag är sportjournalist i Sverige.

Intressant för mig:
- Svensk idrott på elitnivå: Allsvenskan, SHL, landslagen, svenska stjärnor utomlands och svenska framgångar i mästerskap.
- Stora internationella sportnyheter som svensk publik bryr sig om: Premier League, Champions League, NHL, OS, VM och EM, Grand Slam, Formel 1.
- Övergångar, tränarbyten, skador på nyckelspelare, avstängningar, dopning, matchfixning och idrottspolitik.
- Avlidna idrottsprofiler, rekord och historiska prestationer.

Ointressant:
- Kultur, nöje och ekonomi utan sportvinkel.
- Rutinmässiga matchförhandsvisningar, odds- och spelreklam, fantasy-tips, produkttester av träningsprylar.
- Lägre serier och smala idrotter utomlands utan svensk koppling.`,
  },
  ekonomi: {
    label: "Ekonomi",
    journalist: "ekonomijournalist",
    desk: "ekonomiredaktion",
    audience: "en svensk ekonomipublik",
    categories: "Makro, Räntor & centralbanker, Börs & marknad, Bostad, Företag, Rapporter, Uppköp & affärer, Arbetsmarknad, Handel & tullar, Energi, Bank & finans, Tech & startup, Privatekonomi, Konkurser, Näringspolitik, Övrigt",
    profile: `Jag är ekonomijournalist i Sverige.

Intressant för mig:
- Svensk ekonomi: Riksbanken, räntor, inflation, BNP, arbetslöshet, bostadsmarknaden, statsbudgeten och näringspolitik.
- Stora svenska bolag: rapporter, vinstvarningar, varsel, uppköp, vd-byten, börsnoteringar och konkurser.
- Stora internationella ekonominyheter som påverkar Sverige: Fed och ECB, handelskrig och tullar, energipriser, globala börsrörelser, stora techbolag.
- Privatekonomi med bred räckvidd, t.ex. elpriser, matpriser och bolåneräntor.

Ointressant:
- Kultur, nöje och sport utan ekonomivinkel.
- Rutinmässiga aktietips, kursrörelser i små bolag, pressmeddelanden utan nyhetsvärde, reklam och sponsrade texter.`,
  },
};

export const DEFAULT_FOCUS = "kultur";

export function focusOf(id) {
  return FOCUSES[id] || FOCUSES[DEFAULT_FOCUS];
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
