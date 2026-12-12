// Enkel JSON-fil som databas. Räcker gott för en person och några tusen artiklar,
// och är lätt att byta mot SQLite senare om appen växer.
import fs from "node:fs";
import path from "node:path";
import { DEFAULT_SETTINGS, addLateSeeds, migrateSettings, newId } from "../docs/shared/core.js";
import { seedSources } from "../docs/shared/suggestions.js";

const DATA_DIR = process.env.DATA_DIR || path.resolve("data");
const DB_FILE = path.join(DATA_DIR, "db.json");

let db = null;
let saveTimer = null;

export function load() {
  if (db) return db;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (fs.existsSync(DB_FILE)) {
    const raw = JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
    db = { sources: [], items: [], feedback: [], ...raw, settings: migrateSettings(raw.settings || {}) };
    if (addLateSeeds(db)) saveNow();
  } else {
    db = { settings: { ...DEFAULT_SETTINGS }, sources: [], items: [], feedback: [] };
    if (process.env.SEED_SOURCES !== "false") {
      db.sources = seedSources("kultur").map((s) => ({ ...s, id: newId(), type: "rss", enabled: true, focus: "kultur" }));
      db.seededFocuses = ["kultur"];
      addLateSeeds(db);
    }
    saveNow();
  }
  return db;
}

export const get = load;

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
