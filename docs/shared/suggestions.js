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
  {
    name: "Sverige – spel",
    sources: [
      { name: "FZ Nyheter", url: "https://www.fz.se/feeds/nyheter" },
      { name: "Gamereactor Sverige", url: "https://www.gamereactor.se/rss/rss.php?texttype=4" },
    ],
  },
  {
    name: "Internationellt – spel",
    sources: [
      { name: "The Guardian Games", url: "https://www.theguardian.com/games/rss" },
      { name: "Eurogamer", url: "https://www.eurogamer.net/feed" },
      { name: "Video Games Chronicle", url: "https://www.videogameschronicle.com/feed/" },
      { name: "GamesIndustry.biz", url: "https://www.gamesindustry.biz/feed" },
      { name: "Game Developer", url: "https://www.gamedeveloper.com/rss.xml" },
      { name: "IGN", url: "https://feeds.feedburner.com/ign/news" },
      { name: "GameSpot", url: "https://www.gamespot.com/feeds/game-news" },
      { name: "Polygon", url: "https://www.polygon.com/rss/index.xml" },
      { name: "Kotaku", url: "https://kotaku.com/rss" },
      { name: "PC Gamer", url: "https://www.pcgamer.com/rss/" },
      { name: "Rock Paper Shotgun", url: "https://www.rockpapershotgun.com/feed" },
      { name: "The Verge Games", url: "https://www.theverge.com/rss/games/index.xml" },
      { name: "Nintendo Life", url: "https://www.nintendolife.com/feeds/latest" },
      { name: "Push Square", url: "https://www.pushsquare.com/feeds/latest" },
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
      { name: "Sydsvenskan Sport", url: "https://www.sydsvenskan.se/rss/sport" },
      { name: "Hockeysverige", url: "https://hockeysverige.se/feed/" },
      { name: "Expressen Fotboll", url: "https://feeds.expressen.se/fotboll/" },
      { name: "Expressen Hockey", url: "https://feeds.expressen.se/hockey/" },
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
      { name: "ESPN Fotboll", url: "https://www.espn.com/espn/rss/soccer/news" },
      { name: "ESPN NHL", url: "https://www.espn.com/espn/rss/nhl/news" },
      { name: "BBC Formel 1", url: "https://feeds.bbci.co.uk/sport/formula1/rss.xml" },
      { name: "BBC Tennis", url: "https://feeds.bbci.co.uk/sport/tennis/rss.xml" },
      { name: "The Guardian Tennis", url: "https://www.theguardian.com/sport/tennis/rss" },
      { name: "Autosport", url: "https://www.autosport.com/rss/feed/all" },
      { name: "Eurosport", url: "https://www.eurosport.com/rss.xml" },
    ],
  },
  {
    name: "Internationellt – fler sporter och ligor",
    sources: [
      { name: "Sky Sports Fotboll", url: "https://www.skysports.com/rss/11095" },
      { name: "BBC Golf", url: "https://feeds.bbci.co.uk/sport/golf/rss.xml" },
      { name: "BBC Friidrott", url: "https://feeds.bbci.co.uk/sport/athletics/rss.xml" },
      { name: "BBC Cykel", url: "https://feeds.bbci.co.uk/sport/cycling/rss.xml" },
      { name: "BBC Boxning", url: "https://feeds.bbci.co.uk/sport/boxing/rss.xml" },
      { name: "The Guardian Formel 1", url: "https://www.theguardian.com/sport/formulaone/rss" },
      { name: "The Guardian Cykel", url: "https://www.theguardian.com/sport/cycling/rss" },
      { name: "The Guardian Golf", url: "https://www.theguardian.com/sport/golf/rss" },
      { name: "The Guardian Friidrott", url: "https://www.theguardian.com/sport/athletics/rss" },
      { name: "Motorsport.com F1", url: "https://www.motorsport.com/rss/f1/news/" },
      { name: "Cyclingnews", url: "https://www.cyclingnews.com/rss/" },
    ],
  },
  {
    name: "USA – sport",
    sources: [
      { name: "CBS Sports", url: "https://www.cbssports.com/rss/headlines/" },
      { name: "Yahoo Sports", url: "https://sports.yahoo.com/rss/" },
      { name: "ESPN NBA", url: "https://www.espn.com/espn/rss/nba/news" },
      { name: "ESPN NFL", url: "https://www.espn.com/espn/rss/nfl/news" },
      { name: "ESPN MLB", url: "https://www.espn.com/espn/rss/mlb/news" },
      { name: "ESPN Golf", url: "https://www.espn.com/espn/rss/golf/news" },
      { name: "ESPN Tennis", url: "https://www.espn.com/espn/rss/tennis/news" },
      { name: "ESPN F1", url: "https://www.espn.com/espn/rss/f1/news" },
    ],
  },
  {
    name: "Europa – sport",
    sources: [
      { name: "Kicker (Tyskland)", url: "https://newsfeed.kicker.de/news/aktuell" },
      { name: "L'Équipe (Frankrike)", url: "https://www.lequipe.fr/rss/actu_rss.xml" },
      { name: "La Gazzetta dello Sport (Italien)", url: "https://www.gazzetta.it/rss/home.xml" },
      { name: "Marca (Spanien)", url: "https://e00-marca.uecdn.es/rss/portada.xml" },
      { name: "Mundo Deportivo (Spanien)", url: "https://www.mundodeportivo.com/rss/home.xml" },
      { name: "Sport1 (Tyskland)", url: "https://www.sport1.de/news.rss" },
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
      { name: "Aftonbladet Ekonomi", url: "https://rss.aftonbladet.se/rss2/small/pages/sections/minekonomi/" },
      { name: "Affärsvärlden", url: "https://www.affarsvarlden.se/rss.xml" },
      { name: "Realtid", url: "https://www.realtid.se/rss" },
      { name: "Privata Affärer", url: "https://www.privataaffarer.se/rss" },
      { name: "GP Ekonomi", url: "https://www.gp.se/rss/ekonomi" },
    ],
  },
  {
    name: "Norden – ekonomi",
    sources: [
      { name: "NRK Økonomi", url: "https://www.nrk.no/okonomi/toppsaker.rss" },
      { name: "E24 (Norge)", url: "https://e24.no/rss" },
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
      { name: "Financial Times", url: "https://www.ft.com/rss/home" },
      { name: "Wall Street Journal Markets", url: "https://feeds.content.dowjones.io/public/rss/RSSMarketsMain" },
      { name: "The Economist Business", url: "https://www.economist.com/business/rss.xml" },
      { name: "The Guardian Economics", url: "https://www.theguardian.com/business/economics/rss" },
      { name: "Fortune", url: "https://fortune.com/feed/" },
      { name: "Yahoo Finance", url: "https://finance.yahoo.com/news/rssindex" },
    ],
  },
];

const INRIKES_GROUPS = [
  {
    name: "Sverige – riksmedier",
    sources: [
      { name: "SVT Inrikes", url: "https://www.svt.se/nyheter/inrikes/rss.xml", seed: true },
      { name: "SR Ekot", url: "https://api.sr.se/api/rss/program/83", seed: true },
      { name: "DN Sverige", url: "https://www.dn.se/rss/sverige/", seed: true },
      { name: "Aftonbladet Nyheter", url: "https://rss.aftonbladet.se/rss2/small/pages/sections/nyheter/", seed: true },
      { name: "Expressen Nyheter", url: "https://feeds.expressen.se/nyheter/", seed: true },
      { name: "SvD Sverige", url: "https://www.svd.se/feed/section/sverige.rss", seed: true },
      { name: "SVT Nyheter (toppnyheter)", url: "https://www.svt.se/rss.xml" },
      { name: "DN Politik", url: "https://www.dn.se/rss/politik/" },
    ],
  },
  {
    name: "SVT:s lokala redaktioner",
    sources: [
      { name: "SVT Stockholm", url: "https://www.svt.se/nyheter/lokalt/stockholm/rss.xml" },
      { name: "SVT Uppsala", url: "https://www.svt.se/nyheter/lokalt/uppsala/rss.xml" },
      { name: "SVT Sörmland", url: "https://www.svt.se/nyheter/lokalt/sormland/rss.xml" },
      { name: "SVT Öst", url: "https://www.svt.se/nyheter/lokalt/ost/rss.xml" },
      { name: "SVT Jönköping", url: "https://www.svt.se/nyheter/lokalt/jonkoping/rss.xml" },
      { name: "SVT Småland", url: "https://www.svt.se/nyheter/lokalt/smaland/rss.xml" },
      { name: "SVT Blekinge", url: "https://www.svt.se/nyheter/lokalt/blekinge/rss.xml" },
      { name: "SVT Skåne", url: "https://www.svt.se/nyheter/lokalt/skane/rss.xml" },
      { name: "SVT Helsingborg", url: "https://www.svt.se/nyheter/lokalt/helsingborg/rss.xml" },
      { name: "SVT Halland", url: "https://www.svt.se/nyheter/lokalt/halland/rss.xml" },
      { name: "SVT Väst", url: "https://www.svt.se/nyheter/lokalt/vast/rss.xml" },
      { name: "SVT Värmland", url: "https://www.svt.se/nyheter/lokalt/varmland/rss.xml" },
      { name: "SVT Örebro", url: "https://www.svt.se/nyheter/lokalt/orebro/rss.xml" },
      { name: "SVT Västmanland", url: "https://www.svt.se/nyheter/lokalt/vastmanland/rss.xml" },
      { name: "SVT Dalarna", url: "https://www.svt.se/nyheter/lokalt/dalarna/rss.xml" },
      { name: "SVT Gävleborg", url: "https://www.svt.se/nyheter/lokalt/gavleborg/rss.xml" },
      { name: "SVT Västernorrland", url: "https://www.svt.se/nyheter/lokalt/vasternorrland/rss.xml" },
      { name: "SVT Jämtland", url: "https://www.svt.se/nyheter/lokalt/jamtland/rss.xml" },
      { name: "SVT Västerbotten", url: "https://www.svt.se/nyheter/lokalt/vasterbotten/rss.xml" },
      { name: "SVT Norrbotten", url: "https://www.svt.se/nyheter/lokalt/norrbotten/rss.xml" },
    ],
  },
  {
    name: "Sveriges Radio – Ekot och P4:s lokala nyheter",
    sources: [
      { name: "SR Ekot", url: "https://api.sr.se/api/rss/program/83" },
      { name: "SR P4 Blekinge", url: "https://api.sr.se/api/rss/program/105" },
      { name: "SR P4 Dalarna", url: "https://api.sr.se/api/rss/program/161" },
      { name: "SR P4 Gotland", url: "https://api.sr.se/api/rss/program/94" },
      { name: "SR P4 Gävleborg", url: "https://api.sr.se/api/rss/program/99" },
      { name: "SR P4 Göteborg", url: "https://api.sr.se/api/rss/program/104" },
      { name: "SR P4 Halland", url: "https://api.sr.se/api/rss/program/128" },
      { name: "SR P4 Jämtland", url: "https://api.sr.se/api/rss/program/78" },
      { name: "SR P4 Jönköping", url: "https://api.sr.se/api/rss/program/91" },
      { name: "SR P4 Kalmar", url: "https://api.sr.se/api/rss/program/86" },
      { name: "SR P4 Kristianstad", url: "https://api.sr.se/api/rss/program/101" },
      { name: "SR P4 Kronoberg", url: "https://api.sr.se/api/rss/program/106" },
      { name: "SR P4 Malmöhus", url: "https://api.sr.se/api/rss/program/96" },
      { name: "SR P4 Norrbotten", url: "https://api.sr.se/api/rss/program/98" },
      { name: "SR P4 Sjuhärad", url: "https://api.sr.se/api/rss/program/95" },
      { name: "SR P4 Skaraborg", url: "https://api.sr.se/api/rss/program/97" },
      { name: "SR P4 Stockholm", url: "https://api.sr.se/api/rss/program/103" },
      { name: "SR P4 Sörmland", url: "https://api.sr.se/api/rss/program/87" },
      { name: "SR P4 Uppland", url: "https://api.sr.se/api/rss/program/114" },
      { name: "SR P4 Värmland", url: "https://api.sr.se/api/rss/program/93" },
      { name: "SR P4 Väst", url: "https://api.sr.se/api/rss/program/125" },
      { name: "SR P4 Västerbotten", url: "https://api.sr.se/api/rss/program/109" },
      { name: "SR P4 Västernorrland", url: "https://api.sr.se/api/rss/program/110" },
      { name: "SR P4 Västmanland", url: "https://api.sr.se/api/rss/program/112" },
      { name: "SR P4 Örebro", url: "https://api.sr.se/api/rss/program/159" },
      { name: "SR P4 Östergötland", url: "https://api.sr.se/api/rss/program/160" },
    ],
  },
  {
    name: "Lokaltidningar – Götaland",
    sources: [
      { name: "GP Nyheter", url: "https://www.gp.se/rss/nyheter" },
      { name: "Expressen GT", url: "https://feeds.expressen.se/gt/" },
      { name: "Sydsvenskan", url: "https://www.sydsvenskan.se/rss" },
      { name: "Expressen Kvällsposten", url: "https://feeds.expressen.se/kvallsposten/" },
      { name: "Helsingborgs Dagblad", url: "https://www.hd.se/rss" },
      { name: "Hallandsposten", url: "https://www.hallandsposten.se/rss/nyheter" },
      { name: "Bohusläningen", url: "https://www.bohuslaningen.se/rss/nyheter" },
      { name: "TTELA", url: "https://www.ttela.se/rss/nyheter" },
      { name: "Alingsås Tidning", url: "https://www.alingsastidning.se/rss/nyheter" },
      { name: "Strömstads Tidning", url: "https://www.stromstadstidning.se/rss/nyheter" },
      { name: "Corren", url: "https://www.corren.se/rss" },
      { name: "Norrköpings Tidningar", url: "https://nt.se/rss" },
      { name: "Gotlands Allehanda", url: "https://www.helagotland.se/rss" },
      { name: "Barometern", url: "https://www.barometern.se/rss" },
      { name: "Smålandsposten", url: "https://www.smp.se/rss" },
    ],
  },
  {
    name: "Lokaltidningar – Svealand och Norrland",
    sources: [
      { name: "Mitt i Stockholm", url: "https://www.mitti.se/rss" },
      { name: "Upsala Nya Tidning", url: "https://unt.se/rss" },
      { name: "Norran", url: "https://norran.se/rss" },
      { name: "Norrbottens-Kuriren", url: "https://kuriren.nu/rss" },
      { name: "Piteå-Tidningen", url: "https://pt.se/rss" },
      { name: "Västerbottens-Kuriren", url: "https://www.vk.se/rss" },
      { name: "Nerikes Allehanda", url: "https://www.na.se/rss" },
      { name: "VLT", url: "https://www.vlt.se/rss" },
      { name: "Gefle Dagblad", url: "https://www.gd.se/rss" },
      { name: "Sundsvalls Tidning", url: "https://www.st.nu/rss" },
      { name: "Östersunds-Posten", url: "https://www.op.se/rss" },
      { name: "Dalarnas Tidningar", url: "https://www.dt.se/rss" },
      { name: "Nya Wermlands-Tidningen", url: "https://www.nwt.se/rss" },
    ],
  },
  {
    name: "Fler lokaltidningar – Skåne, Blekinge och Halland",
    sources: [
      { name: "Kristianstadsbladet", url: "https://www.kristianstadsbladet.se/rss" },
      { name: "Ystads Allehanda", url: "https://www.ystadsallehanda.se/rss" },
      { name: "Trelleborgs Allehanda", url: "https://www.trelleborgsallehanda.se/rss" },
      { name: "Skånska Dagbladet", url: "https://www.skd.se/rss" },
      { name: "Norra Skåne", url: "https://www.nsk.se/rss" },
      { name: "Blekinge Läns Tidning", url: "https://www.blt.se/rss" },
      { name: "Sydöstran", url: "https://www.sydostran.se/rss" },
      { name: "Hallands Nyheter", url: "https://www.hn.se/rss" },
      { name: "Kungsbacka-Posten", url: "https://www.kungsbackaposten.se/rss" },
    ],
  },
  {
    name: "Fler lokaltidningar – Småland, Östergötland och Västergötland",
    sources: [
      { name: "Jönköpings-Posten", url: "https://www.jp.se/rss" },
      { name: "Smålands-Tidningen", url: "https://www.smt.se/rss" },
      { name: "Värnamo Nyheter", url: "https://www.vn.se/rss" },
      { name: "Vetlanda-Posten", url: "https://www.vetlandaposten.se/rss" },
      { name: "Tranås Tidning", url: "https://www.tranastidning.se/rss" },
      { name: "Vimmerby Tidning", url: "https://www.vimmerbytidning.se/rss" },
      { name: "Västerviks-Tidningen", url: "https://www.vt.se/rss" },
      { name: "Motala & Vadstena Tidning", url: "https://www.mvt.se/rss" },
      { name: "Borås Tidning", url: "https://www.bt.se/rss" },
      { name: "Skaraborgs Allehanda", url: "https://www.sla.se/rss" },
      { name: "Nya Lidköpings-Tidningen", url: "https://www.nlt.se/rss" },
      { name: "Falköpings Tidning", url: "https://www.falkopingstidning.se/rss" },
      { name: "Mariestads-Tidningen", url: "https://www.mariestadstidningen.se/rss" },
      { name: "Göteborgs Fria", url: "https://www.goteborgsfria.se/rss" },
    ],
  },
  {
    name: "Fler lokaltidningar – Svealand",
    sources: [
      { name: "Eskilstuna-Kuriren", url: "https://www.ekuriren.se/rss" },
      { name: "Södermanlands Nyheter", url: "https://www.sn.se/rss" },
      { name: "Katrineholms-Kuriren", url: "https://www.kkuriren.se/rss" },
      { name: "Länstidningen Södertälje", url: "https://www.lt.se/rss" },
      { name: "Norrtelje Tidning", url: "https://www.norrteljetidning.se/rss" },
      { name: "Nynäshamns Posten", url: "https://www.nynashamnsposten.se/rss" },
      { name: "Enköpings-Posten", url: "https://www.eposten.se/rss" },
      { name: "Sala Allehanda", url: "https://www.salaallehanda.com/rss" },
      { name: "Fagersta-Posten", url: "https://www.fagerstaposten.se/rss" },
      { name: "Bärgslagsbladet", url: "https://www.bblat.se/rss" },
      { name: "Karlskoga Tidning", url: "https://www.kt.se/rss" },
      { name: "Värmlands Folkblad", url: "https://www.vf.se/rss" },
      { name: "Arvika Nyheter", url: "https://www.arvikanyheter.se/rss" },
    ],
  },
  {
    name: "Fler lokaltidningar – Norrland",
    sources: [
      { name: "Arbetarbladet", url: "https://www.arbetarbladet.se/rss" },
      { name: "Hudiksvalls Tidning", url: "https://www.ht.se/rss" },
      { name: "Ljusnan", url: "https://www.ljusnan.se/rss" },
      { name: "Örnsköldsviks Allehanda", url: "https://www.allehanda.se/rss" },
      { name: "Tidningen Ångermanland", url: "https://www.tidningenangermanland.se/rss" },
      { name: "Länstidningen Östersund", url: "https://www.ltz.se/rss" },
      { name: "Norrländska Socialdemokraten", url: "https://www.nsd.se/rss" },
      { name: "Haparandabladet", url: "https://www.haparandabladet.se/rss" },
    ],
  },
  {
    name: "Sverige – politik och samhälle",
    sources: [
      { name: "Altinget", url: "https://www.altinget.se/rss" },
      { name: "Dagens Samhälle", url: "https://www.dagenssamhalle.se/rss" },
      { name: "Dagens ETC", url: "https://www.etc.se/rss" },
    ],
  },
  {
    name: "Sverige – myndigheter",
    sources: [
      { name: "Polisen – händelser i hela landet", url: "https://polisen.se/aktuellt/rss/hela-landet/handelser-i-hela-landet/" },
      { name: "Polisen – nyheter", url: "https://polisen.se/aktuellt/rss/hela-landet/nyheter-hela-landet/" },
    ],
  },
];

const UTRIKES_GROUPS = [
  {
    name: "Sverige – utrikes",
    sources: [
      { name: "SVT Utrikes", url: "https://www.svt.se/nyheter/utrikes/rss.xml", seed: true },
      { name: "DN Världen", url: "https://www.dn.se/rss/varlden/", seed: true },
      { name: "SvD Världen", url: "https://www.svd.se/feed/section/varlden.rss" },
      { name: "Expressen Världen", url: "https://feeds.expressen.se/varlden/" },
      { name: "Aftonbladet Utrikes", url: "https://rss.aftonbladet.se/rss2/small/pages/sections/nyheter/utrikes/" },
    ],
  },
  {
    name: "Norden – utrikes",
    sources: [
      { name: "NRK Urix", url: "https://www.nrk.no/urix/toppsaker.rss" },
      { name: "DR Udland", url: "https://www.dr.dk/nyheder/service/feeds/udland" },
    ],
  },
  {
    name: "Internationellt – stora nyhetssajter",
    sources: [
      { name: "BBC World", url: "https://feeds.bbci.co.uk/news/world/rss.xml", seed: true },
      { name: "The Guardian World", url: "https://www.theguardian.com/world/rss", seed: true },
      { name: "New York Times World", url: "https://rss.nytimes.com/services/xml/rss/nyt/World.xml", seed: true },
      { name: "Al Jazeera", url: "https://www.aljazeera.com/xml/rss/all.xml", seed: true },
      { name: "Deutsche Welle", url: "https://rss.dw.com/rdf/rss-en-all", seed: true },
      { name: "France 24", url: "https://www.france24.com/en/rss" },
      { name: "NPR World", url: "https://feeds.npr.org/1004/rss.xml" },
      { name: "Washington Post World", url: "https://feeds.washingtonpost.com/rss/world" },
      { name: "CNN World", url: "https://rss.cnn.com/rss/edition_world.rss" },
      { name: "Politico Europe", url: "https://www.politico.eu/feed/" },
      { name: "Euronews", url: "https://www.euronews.com/rss" },
      { name: "BBC Europe", url: "https://feeds.bbci.co.uk/news/world/europe/rss.xml" },
      { name: "BBC Middle East", url: "https://feeds.bbci.co.uk/news/world/middle_east/rss.xml" },
    ],
  },
  {
    name: "USA",
    sources: [
      { name: "Axios", url: "https://api.axios.com/feed/", seed: true },
      { name: "CBS News", url: "https://www.cbsnews.com/latest/rss/main", seed: true },
      { name: "CBS News World", url: "https://www.cbsnews.com/latest/rss/world" },
      { name: "CBS News Politics", url: "https://www.cbsnews.com/latest/rss/politics" },
      { name: "ABC News International", url: "https://abcnews.go.com/abcnews/internationalheadlines" },
      { name: "ABC News Top Stories", url: "https://abcnews.go.com/abcnews/topstories" },
      { name: "NBC News World", url: "https://feeds.nbcnews.com/nbcnews/public/world" },
      { name: "NBC News Politics", url: "https://feeds.nbcnews.com/nbcnews/public/politics" },
      { name: "Fox News World", url: "https://moxie.foxnews.com/google-publisher/world.xml" },
      { name: "Fox News Politics", url: "https://moxie.foxnews.com/google-publisher/politics.xml" },
      { name: "New York Times US", url: "https://rss.nytimes.com/services/xml/rss/nyt/US.xml" },
      { name: "New York Times Politics", url: "https://rss.nytimes.com/services/xml/rss/nyt/Politics.xml" },
      { name: "Washington Post Politics", url: "https://feeds.washingtonpost.com/rss/politics" },
      { name: "Wall Street Journal World", url: "https://feeds.content.dowjones.io/public/rss/RSSWorldNews" },
      { name: "NPR News", url: "https://feeds.npr.org/1001/rss.xml" },
      { name: "NPR Politics", url: "https://feeds.npr.org/1014/rss.xml" },
      { name: "PBS NewsHour World", url: "https://www.pbs.org/newshour/feeds/rss/world" },
      { name: "PBS NewsHour Politics", url: "https://www.pbs.org/newshour/feeds/rss/politics" },
      { name: "CNN US", url: "https://rss.cnn.com/rss/cnn_us.rss" },
      { name: "CNN Politics", url: "https://rss.cnn.com/rss/cnn_allpolitics.rss" },
      { name: "Politico", url: "https://rss.politico.com/politics-news.xml" },
      { name: "The Hill", url: "https://thehill.com/news/feed/" },
      { name: "Los Angeles Times World", url: "https://www.latimes.com/world-nation/rss2.0.xml" },
      { name: "Bloomberg Politics", url: "https://feeds.bloomberg.com/politics/news.rss" },
      { name: "Time", url: "https://time.com/feed/" },
      { name: "The Atlantic", url: "https://www.theatlantic.com/feed/all/" },
      { name: "Vox", url: "https://www.vox.com/rss/index.xml" },
    ],
  },
];

// Källförslag per bevakningsområde (se focus.js).

export const SUGGESTIONS_BY_FOCUS = {
  kultur: KULTUR_GROUPS,
  sport: SPORT_GROUPS,
  ekonomi: EKONOMI_GROUPS,
  inrikes: INRIKES_GROUPS,
  utrikes: UTRIKES_GROUPS,
};
// Bakåtkompatibelt namn: förslagen för kultur och nöje.
export const SUGGESTION_GROUPS = KULTUR_GROUPS;

// Svenska grupper (riksmedier, SVT/SR lokalt, lokaltidningar) är "se", övriga "int".
export const regionFor = (group) => (/^(Internationellt|Norden|USA|Europa)/.test(group.name) ? "int" : "se");

// Platt lista, med grupp, region och bevakningsområde på varje källa.
export const SUGGESTIONS = Object.entries(SUGGESTIONS_BY_FOCUS).flatMap(([focus, groups]) =>
  groups.flatMap((g) => g.sources.map((s) => ({ ...s, region: regionFor(g), group: g.name, focus }))),
);

// Källor som läggs in automatiskt första gången ett bevakningsområde används.
export function seedSources(focus = "kultur") {
  return SUGGESTIONS.filter((s) => s.seed && s.focus === focus).map(({ seed, group, late, ...s }) => s);
}

export const SEED_SOURCES = seedSources("kultur");

// Standardkällor som tillkommit senare. De läggs in en gång i områden som redan
// används, så att befintliga användare också får dem.
export function lateSeeds() {
  return SUGGESTIONS.filter((s) => s.seed && s.late).map(({ seed, group, ...s }) => s);
}
