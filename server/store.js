// Enkel JSON-fil som databas. Räcker gott för en person och några tusen artiklar,
// och är lätt att byta mot SQLite senare om appen växer.
import fs from "node:fs";
import path from "node:path";
import { SUGGESTIONS } from "./suggestions.js";

const DATA_DIR = process.env.DATA_DIR || path.resolve("data");
const DB_FILE = path.join(DATA_DIR, "db.json");

export const DEFAULT_PROFILE = `Jag är kultur- och nöjesjournalist i Sverige.

Intressant för mig:
- Kultur och nöje i Sverige: film, tv, serier, musik, scen, litteratur, konst, design, spel, populärkultur, kändisar och medieindustrin.
- Stora internationella kultur- och nöjesnyheter som svensk publik bryr sig om (Hollywood, streamingtjänster, stora artister, prisgalor, festivaler).
- Kulturpolitik, finansiering, bransch- och mediefrågor, avlidna kulturprofiler, priser och utmärkelser.
- Svenska namn som syns internationellt.

Ointressant:
- Sport, ekonomi, vanlig inrikes- och utrikespolitik som saknar kultur- eller nöjesvinkel.
- Rena recensioner av smala lokala evenemang utomlands, tävlingar, produkttester, shopping- och reklamtexter, horoskop.
- Rutinmässiga listor ("10 bästa ...") utan nyhetsvärde.`;

const DEFAULT_DB = {
  settings: {
    profile: DEFAULT_PROFILE,
    apiKey: "",
    model: "claude-opus-5-5",
    effort: "low",
    refreshMinutes: 15,
    hotThreshold: 3,
    keepDays: 7,
    aiEnabled: true,
  },
  sources: [],
  items: [],
  feedback: [],
};

let db = null;
let saveTimer = null;

export function load() {
  if (db) return db;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (fs.existsSync(DB_FILE)) {
    const raw = JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
    db = {
      ...structuredClone(DEFAULT_DB),
      ...raw,
      settings: { ...DEFAULT_DB.settings, ...(raw.settings || {}) },
    };
  } else {
    db = structuredClone(DEFAULT_DB);
    if (process.env.SEED_SOURCES !== "false") {
      db.sources = SUGGESTIONS.map((s) => ({ ...s, id: newId(), type: "rss", enabled: true }));
    }
    saveNow();
  }
  return db;
}

export function get() {
  return load();
}

export function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 300);
}

export function saveNow() {
  clearTimeout(saveTimer);
  const tmp = DB_FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(db, null, 1));
  fs.renameSync(tmp, DB_FILE);
}

export function newId() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}
