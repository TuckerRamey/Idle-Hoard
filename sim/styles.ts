// How often this player looks at the game. Everyone sleeps, and everyone
// stays for the first two hours of a new warren.

import type { Ctx, Style } from './types';
import { DAY_MS, HOUR_MS } from './util';

/** Midnight before the sim's first morning. */
export const MIDNIGHT = 1_700_006_400_000;
/** The first warren starts at 8 in the morning. */
export const T0 = MIDNIGHT + 8 * HOUR_MS;

const every = (from: number, to: number, step: number) =>
  Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => from + i * step);

export const STYLES: Style[] = [
  { id: 'keen', name: 'Keen (every 30 minutes while awake)', hours: every(8, 23.5, 0.5) },
  { id: 'steady', name: 'Steady (four times a day)', hours: [8, 13, 18, 23] },
  { id: 'idle', name: 'Idle (once a day)', hours: [20] },
];

export function styleOf(id: string): Style {
  const s = STYLES.find((x) => x.id === id);
  if (!s) throw new Error(`No way of playing called ${id}. There is ${STYLES.map((x) => x.id).join(', ')}.`);
  return s;
}

/** The next time this player looks in, after `now`. */
export function nextVisit(style: Style, start: number, now: number): number {
  const day = Math.floor((now - MIDNIGHT) / DAY_MS);
  let next = Infinity;
  for (const d of [day, day + 1])
    for (const h of style.hours) {
      const at = MIDNIGHT + d * DAY_MS + h * HOUR_MS;
      if (at > now + 1000 && at < next) next = at;
    }
  return now - start < 2 * HOUR_MS - 1000 ? Math.min(next, now + HOUR_MS / 2) : next;
}

export const gapAfter = (c: Ctx) => (nextVisit(c.style, c.start, c.now) - c.now) / HOUR_MS;
