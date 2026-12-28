// Uppdaterar källorna i ett enda ämne när användaren trycker på ämnets
// uppdateringsknapp. Går vid sidan av de vanliga köerna, så att trycket ger
// svar direkt även när en lång hämtrunda pågår. Används av alla tre lägena.
import { pickFocus, queueOrder, sourcesIn } from "./core.js";

// getDb: datan. refreshSource(källa): hämtar en källa och ger antalet nya.
// save: sparar. after: körs när ämnet är klart (sortering).
// concurrency och pauseMs: hur många åt gången och hur lång paus emellan.
export function createFocusRefresher({ getDb, refreshSource, save, after, concurrency = 6, pauseMs = 0 }) {
  const runs = {}; // ämne -> { id, running, total, done, added, failed }

  function start(wanted) {
    const db = getDb();
    const focus = pickFocus(db, wanted);
    if (runs[focus]?.running) return { focus, run: runs[focus], job: null };
    const queue = sourcesIn(db, focus)
      .filter((s) => s.enabled)
      .sort((a, b) => Number(Boolean(b.priority)) - Number(Boolean(a.priority)) || queueOrder(a, b));
    const run = { id: Date.now(), running: queue.length > 0, total: queue.length, done: 0, added: 0, failed: 0 };
    runs[focus] = run;
    if (!queue.length) return { focus, run, job: null };
    const worker = async () => {
      while (queue.length) {
        const source = queue.shift();
        if (getDb().sources.includes(source) && source.enabled) {
          try {
            // Vänta först: flera källor hämtas samtidigt och delar summan.
            const added = await refreshSource(source);
            run.added += added || 0;
            if (source.lastError) run.failed++;
          } catch (err) {
            run.failed++;
            console.error("[ämne]", source.name, err);
          }
          save();
        }
        run.done++;
        if (pauseMs && queue.length) await new Promise((r) => setTimeout(r, pauseMs));
      }
    };
    const job = Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, worker))
      .finally(() => (run.running = false))
      .then(() => after?.())
      .catch((err) => console.error("[ämne]", err));
    return { focus, run, job };
  }

  return { start, runs };
}
