// The longer lines on a room's card, as data, so they can be tested without a page.

import { digBlocked, digCost, digRate } from '../game/economy';
import { deepDigMult, digKey } from '../game/rooms';
import type { GameState } from '../game/state';
import { formatNumber } from './format';
import type { Part } from './rich';

/** How a room's digging goes: its speed and cost, or why it stopped, and the dig crew. Empty when it has no room to grow. */
export function digLine(s: GameState, room: string, size: number, spare: number): Part[] {
  if (spare <= 0) return [];
  const out: Part[] = [];
  const blocked = digBlocked(s, room);
  if (blocked) out.push(`Digging stopped: out of `, { icon: blocked }, ` ${blocked === 'wood' ? 'mushroom wood' : 'stone'}.`);
  else {
    const c = digCost(s, size, room);
    const deep = deepDigMult(s, room);
    out.push(
      { num: formatNumber(digRate(s, room)) },
      ' paces/h · ',
      { num: formatNumber(c.wood), icon: 'wood' },
      ' ',
      { num: formatNumber(c.stone), icon: 'stone' },
      ` per pace${deep > 1 ? ` · deep, harder stone ×${+deep.toFixed(2)}` : ''}`,
    );
  }
  const crew = s.crews[digKey(room)] ?? 0;
  if (crew) out.push(` · ⛏ ${formatNumber(crew)} in the dig crew`);
  return out;
}
