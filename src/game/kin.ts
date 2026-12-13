// Ancestors on screen (plan section 5). Each warren's entry in the Line keeps
// its most storied named kobold, and a warren descended from it starts with
// one named kobold of that line: "Vix the Younger, of Vix's line", then "the
// Third" and on down. A warren with an Archive also keeps every named
// kobold's last few stories for the Line.

import { roomDef } from './data';
import { ordinal } from './words';
import { addHistory, emptySeats, fullName, newKobold } from './named';
import type { GameState, LineEntry, NamedKobold, StoriedKobold } from './state';
import { addChronicle } from './state';
import { TUNING } from './tuning';

/** The named kobold with the most stories (then the most hours worked), kept for the Line. */
export function mostStoried(state: GameState): StoriedKobold | undefined {
  const best = [...state.named].sort((a, b) => b.history.length - a.history.length || b.hours - a.hours)[0];
  if (!best) return undefined;
  return {
    name: best.name,
    title: best.title,
    look: best.look,
    room: best.room,
    line: best.kin?.line ?? best.name,
    depth: best.kin?.depth ?? 0,
  };
}

/** With an Archive: each named kobold's last few stories. */
export function archivedStories(state: GameState): { name: string; lines: string[] }[] | undefined {
  if (!state.rooms.archive || !state.named.length) return undefined;
  const n = TUNING.legacy.archiveStories;
  return state.named.map((k) => ({ name: fullName(k), lines: k.history.slice(-n).map((h) => h.text) }));
}

const ORDINAL = ['Younger', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth'];

/** "Vix the Younger" for the first descendant of Vix, "Vix the Third" for the next, and so on. */
export function kinName(line: string, depth: number): string {
  const word = ORDINAL[depth - 1] ?? ordinal(depth + 1);
  return `${line} the ${word}`.slice(0, 24);
}

/** The storied kobold of a warren: this one's, or a past one's from the Line. */
export function storiedOf(state: GameState, run: number): { k: StoriedKobold; run: number } | undefined {
  const k = run === state.legacy.run ? mostStoried(state) : state.legacy.line.find((e: LineEntry) => e.run === run)?.storied;
  return k && { k, run };
}

/**
 * The new warren's founding band: one named kobold for each ancestor that
 * kept a storied kobold (two lines of the same name bring one). It takes the
 * same room's seat if that's free, or the first free room seat, and starts
 * with no hours toward elder.
 */
export function kinArrive(next: GameState, ancestors: { k: StoriedKobold; run: number }[], t: number): NamedKobold[] {
  const out: NamedKobold[] = [];
  const lines = new Set<string>();
  for (const { k, run } of ancestors) {
    if (lines.has(k.line)) continue;
    const free = emptySeats(next).filter((s) => roomDef(s)?.seat);
    const seat = free.includes(k.room) ? k.room : free[0];
    if (!seat) break;
    lines.add(k.line);
    if (next.idle > 0) next.idle -= 1;
    else if ((next.crews[seat] ?? 0) > 0) next.crews[seat] = (next.crews[seat] ?? 0) - 1;
    const depth = k.depth + 1;
    const kin = newKobold(next, kinName(k.line, depth), `of ${k.line}'s line`, seat, k.look);
    kin.kin = { line: k.line, depth };
    const was = k.title ? `${k.name} ${k.title}` : k.name;
    addHistory(kin, t, `Descended from ${was}, of run ${run}. Came with the egg.`);
    addChronicle(
      next,
      t,
      `${kin.name} came with the egg, of ${k.line}'s line. ${kin.name} has heard a great deal about ${was} and would like everyone else to hear it too.`,
    );
    out.push(kin);
  }
  return out;
}
