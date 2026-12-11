// Förslag på källor, grupperade. Källor märkta seed läggs in automatiskt första
// gången appen startar, så att det finns något att titta på direkt.
// Adresserna kan ändras av sajterna – fel visas under Källor.
const KULTUR_GROUPS = [
  {
    name: "Sverige – kultur",
    sources: [
      { name: "SVT Kultur", url: "https://www.svt.se/kultur/rss.xml", seed: true },
      { name: "SR Kulturnytt", url: "https://api.sr.se/api/rss/program/478", seed: true },
      { name: "DN Kultur", url: "https://www.dn.se/rss/kultur/", seed: true },
      { name: "Expressen Kultur", url: "https://feeds.expressen.se/kultur/" },
      { name: "Aftonbladet Kultur", url: "https://rss.aftonbladet.se/rss2/small/pages/sections/kultur/" },
      { name: "SvD Kultur", url: "https://www.svd.se/feed/section/kultur.rss" },
      { name: "GP Kultur", url: "https://www.gp.se/rss/kultur" },
      { name: "Sydsvenskan Kultur & Nöje", url: "https://www.sydsvenskan.se/rss/kultur-noje" },
    ],
  },
  {
    name: "Sverige – nöje, musik & media",
    sources: [
      { name: "Expressen Nöje", url: "https://feeds.expressen.se/noje/", seed: true },
      { name: "Aftonbladet Nöjesbladet", url: "https://rss.aftonbladet.se/rss2/small/pages/sections/nojesbladet/", seed: true },
      { name: "SVT Nöje", url: "https://www.svt.se/noje/rss.xml" },
      { name: "Musikindustrin", url: "https://www.musikindustrin.se/feed/" },
      { name: "Journalisten", url: "https://www.journalisten.se/rss.xml" },
      { name: "Dagens Media", url: "https://www.dagensmedia.se/rss" },
      { name: "Resumé", url: "https://www.resume.se/rss/" },
    ],
  },
  {
    name: "Norden",
    sources: [
      { name: "NRK Kultur", url: "https://www.nrk.no/kultur/toppsaker.rss" },
      { name: "DR Kultur", url: "https://www.dr.dk/nyheder/service/feeds/kultur" },
      { name: "Yle Kultur (svenska)", url: "https://svenska.yle.fi/rss/kultur" },
    ],
  },
  {
    name: "Internationellt – allmän kultur",
    sources: [
      { name: "The Guardian Culture", url: "https://www.theguardian.com/culture/rss", seed: true },
      { name: "BBC Entertainment & Arts", url: "https://feeds.bbci.co.uk/news/entertainment_and_arts/rss.xml", seed: true },
      { name: "New York Times Arts", url: "https://rss.nytimes.com/services/xml/rss/nyt/Arts.xml" },
      { name: "The Guardian Books", url: "https://www.theguardian.com/books/rss" },
      { name: "The Guardian Stage", url: "https://www.theguardian.com/stage/rss" },
      { name: "New York Times Books", url: "https://rss.nytimes.com/services/xml/rss/nyt/Books.xml" },
      { name: "ARTnews", url: "https://www.artnews.com/feed/" },
    ],
  },
  {
    name: "Internationellt – film & tv",
    sources: [
      { name: "Variety", url: "https://variety.com/feed/", seed: true },
      { name: "The Hollywood Reporter", url: "https://www.hollywoodreporter.com/feed/", seed: true },
      { name: "Deadline", url: "https://deadline.com/feed/" },
      { name: "IndieWire", url: "https://www.indiewire.com/feed/" },
      { name: "The Wrap", url: "https://www.thewrap.com/feed/" },
      { name: "The Guardian Film", url: "https://www.theguardian.com/film/rss" },
      { name: "The Guardian TV & Radio", url: "https://www.theguardian.com/tv-and-radio/rss" },
      { name: "New York Times Movies", url: "https://rss.nytimes.com/services/xml/rss/nyt/Movies.xml" },
      { name: "New York Times Television", url: "https://rss.nytimes.com/services/xml/rss/nyt/Television.xml" },
    ],
  },
  {
    name: "Internationellt – musik",
    sources: [
      { name: "Pitchfork News", url: "https://pitchfork.com/feed/feed-news/rss", seed: true },
      { name: "Billboard", url: "https://www.billboard.com/feed/" },
      { name: "Rolling Stone", url: "https://www.rollingstone.com/feed/" },
      { name: "NME", url: "https://www.nme.com/feed" },
      { name: "Stereogum", url: "https://www.stereogum.com/feed/" },
      { name: "Consequence", url: "https://consequence.net/feed/" },
      { name: "The Guardian Music", url: "https://www.theguardian.com/music/rss" },
      { name: "New York Times Music", url: "https://rss.nytimes.com/services/xml/rss/nyt/Music.xml" },
    ],
  },
];

const SPORT_GROUPS = [
  {
    name: "Sverige – sport",
    sources: [
      { name: "SVT Sport", url: "https://www.svt.se/sport/rss.xml", seed: true },
      { name: "SR Radiosporten", url: "https://api.sr.se/api/rss/program/179", seed: true },
      { name: "Aftonbladet Sportbladet", url: "https://rss.aftonbladet.se/rss2/small/pages/sections/sportbladet/", seed: true },
      { name: "Expressen Sport", url: "https://feeds.expressen.se/sport/", seed: true },
      { name: "DN Sport", url: "https://www.dn.se/rss/sport/", seed: true },
      { name: "SvD Sport", url: "https://www.svd.se/feed/section/sport.rss" },
      { name: "GP Sport", url: "https://www.gp.se/rss/sport" },
      { name: "Fotbollskanalen", url: "https://www.fotbollskanalen.se/rss/" },
    ],
  },
  {
    name: "Norden – sport",
    sources: [
      { name: "NRK Sport", url: "https://www.nrk.no/sport/toppsaker.rss" },
      { name: "DR Sporten", url: "https://www.dr.dk/nyheder/service/feeds/sporten" },
      { name: "Yle Sport (svenska)", url: "https://svenska.yle.fi/rss/sport" },
    ],
  },
  {
    name: "Internationellt – sport",
    sources: [
      { name: "BBC Sport", url: "https://feeds.bbci.co.uk/sport/rss.xml", seed: true },
      { name: "The Guardian Sport", url: "https://www.theguardian.com/sport/rss", seed: true },
      { name: "ESPN", url: "https://www.espn.com/espn/rss/news", seed: true },
      { name: "Sky Sports", url: "https://www.skysports.com/rss/12040" },
      { name: "The Guardian Football", url: "https://www.theguardian.com/football/rss" },
      { name: "BBC Football", url: "https://feeds.bbci.co.uk/sport/football/rss.xml" },
      { name: "New York Times Sports", url: "https://rss.nytimes.com/services/xml/rss/nyt/Sports.xml" },
    ],
  },
];

const EKONOMI_GROUPS = [
  {
    name: "Sverige – ekonomi",
    sources: [
      { name: "SVT Ekonomi", url: "https://www.svt.se/nyheter/ekonomi/rss.xml", seed: true },
      { name: "DN Ekonomi", url: "https://www.dn.se/rss/ekonomi/", seed: true },
      { name: "Dagens industri", url: "https://www.di.se/rss", seed: true },
      { name: "SvD Näringsliv", url: "https://www.svd.se/feed/section/naringsliv.rss", seed: true },
      { name: "Expressen Ekonomi", url: "https://feeds.expressen.se/ekonomi/" },
      { name: "Breakit", url: "https://www.breakit.se/feed/artiklar" },
      { name: "SR Ekot", url: "https://api.sr.se/api/rss/program/83" },
    ],
  },
  {
    name: "Norden – ekonomi",
    sources: [
      { name: "NRK Økonomi", url: "https://www.nrk.no/okonomi/toppsaker.rss" },
      { name: "Yle Ekonomi (svenska)", url: "https://svenska.yle.fi/rss/ekonomi" },
    ],
  },
  {
    name: "Internationellt – ekonomi",
    sources: [
      { name: "BBC Business", url: "https://feeds.bbci.co.uk/news/business/rss.xml", seed: true },
      { name: "The Guardian Business", url: "https://www.theguardian.com/business/rss", seed: true },
      { name: "CNBC", url: "https://www.cnbc.com/id/100003114/device/rss/rss.html", seed: true },
      { name: "MarketWatch", url: "https://feeds.content.dowjones.io/public/rss/mw_topstories" },
      { name: "Bloomberg Markets", url: "https://feeds.bloomberg.com/markets/news.rss" },
      { name: "The Economist Finance", url: "https://www.economist.com/finance-and-economics/rss.xml" },
      { name: "New York Times Business", url: "https://rss.nytimes.com/services/xml/rss/nyt/Business.xml" },
    ],
  },
];

// Källförslag per bevakningsområde (se focus.js).
export const SUGGESTIONS_BY_FOCUS = { kultur: KULTUR_GROUPS, sport: SPORT_GROUPS, ekonomi: EKONOMI_GROUPS };
// Bakåtkompatibelt namn: förslagen för kultur och nöje.
export const SUGGESTION_GROUPS = KULTUR_GROUPS;

const regionFor = (group) => (group.name.startsWith("Sverige") ? "se" : "int");

// Platt lista, med grupp, region och bevakningsområde på varje källa.
export const SUGGESTIONS = Object.entries(SUGGESTIONS_BY_FOCUS).flatMap(([focus, groups]) =>
  groups.flatMap((g) => g.sources.map((s) => ({ ...s, region: regionFor(g), group: g.name, focus }))),
);

// Källor som läggs in automatiskt första gången ett bevakningsområde används.
export function seedSources(focus = "kultur") {
  return SUGGESTIONS.filter((s) => s.seed && s.focus === focus).map(({ seed, group, ...s }) => s);
}

export const SEED_SOURCES = seedSources("kultur");
