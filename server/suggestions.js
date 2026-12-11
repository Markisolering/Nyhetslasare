// Förslag på källor. Läggs in automatiskt första gången appen startar
// (med en tom databas) så att det finns något att titta på direkt.
// Adresserna kan ändras av sajterna – fel visas under Källor.
export const SUGGESTIONS = [
  { name: "SVT Kultur", url: "https://www.svt.se/kultur/rss.xml", region: "se" },
  { name: "SR Kulturnytt", url: "https://api.sr.se/api/rss/program/478", region: "se" },
  { name: "DN Kultur", url: "https://www.dn.se/rss/kultur/", region: "se" },
  { name: "Expressen Nöje", url: "https://feeds.expressen.se/noje/", region: "se" },
  { name: "Aftonbladet Nöjesbladet", url: "https://rss.aftonbladet.se/rss2/small/pages/sections/nojesbladet/", region: "se" },
  { name: "The Guardian Culture", url: "https://www.theguardian.com/culture/rss", region: "int" },
  { name: "BBC Entertainment & Arts", url: "https://feeds.bbci.co.uk/news/entertainment_and_arts/rss.xml", region: "int" },
  { name: "Variety", url: "https://variety.com/feed/", region: "int" },
  { name: "The Hollywood Reporter", url: "https://www.hollywoodreporter.com/feed/", region: "int" },
  { name: "Pitchfork News", url: "https://pitchfork.com/feed/feed-news/rss", region: "int" },
];
