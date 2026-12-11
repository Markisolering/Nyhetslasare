// Förslag på källor, grupperade. Källor märkta seed läggs in automatiskt första
// gången appen startar, så att det finns något att titta på direkt.
// Adresserna kan ändras av sajterna – fel visas under Källor.
export const SUGGESTION_GROUPS = [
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

const regionFor = (group) => (group.name.startsWith("Sverige") ? "se" : "int");

// Platt lista, med grupp och region på varje källa.
export const SUGGESTIONS = SUGGESTION_GROUPS.flatMap((g) =>
  g.sources.map((s) => ({ ...s, region: regionFor(g), group: g.name })),
);

export const SEED_SOURCES = SUGGESTIONS.filter((s) => s.seed).map(({ seed, group, ...s }) => s);
