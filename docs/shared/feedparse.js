// Enkel RSS/Atom-tolk utan DOM, för miljöer som saknar DOMParser
// (Cloudflare-tjänsten). Klarar vanliga flöden: RSS 2.0, RSS 1.0/RDF och Atom.
import { parseSitemap, stripHtml, toDate } from "./core.js";

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decode(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1));
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

// Innehållet i en tagg: CDATA behålls som det är, annars avkodas entiteter.
function content(raw) {
  const cdata = [...raw.matchAll(/<!\[CDATA\[([\s\S]*?)\]\]>/g)];
  if (cdata.length) return cdata.map((m) => m[1]).join("").trim();
  return decode(raw).trim();
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Första förekomsten av någon av taggarna (med eller utan namnrymd som "dc:").
function tag(block, ...names) {
  for (const name of names) {
    const re = new RegExp(`<${escapeRe(name)}(?:\\s[^>]*)?>([\\s\\S]*?)</${escapeRe(name)}>`, "i");
    const m = block.match(re);
    if (m && m[1].trim()) return content(m[1]);
  }
  return "";
}

function attr(tagText, name) {
  const m = tagText.match(new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i"));
  return m ? decode(m[2] ?? m[3] ?? "") : "";
}

function atomLink(block) {
  const links = [...block.matchAll(/<link\b[^>]*\/?>/gi)].map((m) => m[0]);
  const alt = links.find((l) => (attr(l, "rel") || "alternate") === "alternate") || links[0];
  return alt ? attr(alt, "href") : "";
}

export function parseFeedText(xml) {
  const text = String(xml || "");
  if (/<urlset[\s>]/.test(text)) return parseSitemap(text);
  if (!/<(rss|feed|rdf:RDF)[\s>]/i.test(text)) throw new Error("Svaret är inte ett giltigt RSS/Atom-flöde");

  const items = [...text.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)].map((m) => m[1]);
  if (items.length) {
    return items.map((it) => {
      const link = tag(it, "link") || attr(it.match(/<link\b[^>]*>/i)?.[0] || "", "href") || tag(it, "guid");
      const source = it.match(/<source\b[^>]*>([\s\S]*?)<\/source>/i);
      return {
        title: stripHtml(tag(it, "title")),
        link,
        guid: tag(it, "guid") || link,
        summary: stripHtml(tag(it, "description", "content:encoded", "summary")).slice(0, 600),
        published: toDate(tag(it, "pubDate", "dc:date", "published", "updated")),
        outletUrl: source ? attr(source[0], "url") || undefined : undefined,
        outletName: source ? content(source[1]) || undefined : undefined,
      };
    });
  }
  return [...text.matchAll(/<entry(?:\s[^>]*)?>([\s\S]*?)<\/entry>/gi)].map((m) => {
    const it = m[1];
    const link = atomLink(it);
    return {
      title: stripHtml(tag(it, "title")),
      link,
      guid: tag(it, "id") || link,
      summary: stripHtml(tag(it, "summary", "content")).slice(0, 600),
      published: toDate(tag(it, "published", "updated")),
    };
  });
}
