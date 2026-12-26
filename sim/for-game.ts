// The sim plays on its own calendar. To load one of its warrens in the game,
// every time in the save is moved so the warren was last looked at just now.

import { deserialize, exportSave, importSave } from '../src/game/save';

const DAY = 86_400_000;

/** An exported save of the sim's, as one the game can load at `now`. */
export function forGame(text: string, now: number): string {
  const s = importSave(text, now);
  const from = s.createdAt - DAY;
  const to = s.lastTick + 60 * DAY;
  const by = now - s.lastTick;
  // amounts can be as big as a time, so the stores are left out
  const AMOUNTS = new Set(['res', 'gems', 'pile', 'seed']);
  const move = (v: unknown): unknown => {
    if (typeof v === 'number') return v >= from && v <= to ? v + by : v;
    if (Array.isArray(v)) return v.map((x) => move(x));
    if (typeof v === 'object' && v !== null)
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, AMOUNTS.has(k) ? x : move(x)]));
    return v;
  };
  const file: unknown = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(exportSave(s, now)), (c) => c.charCodeAt(0))));
  const moved = { ...(file as { version: number; savedAt: number }), state: move((file as { state: unknown }).state) };
  return exportSave(deserialize(JSON.stringify(moved), now), now);
}
