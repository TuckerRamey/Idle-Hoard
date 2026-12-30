// Ending a run: what goes in the tomb, what the points buy, and what comes along.

import { BOOSTS, type BoostId, rankCost } from '../src/game/heirlooms';
import { packable, keepsakeLevelEver, keepsakeSlots, togglePack } from '../src/game/keepsakes';
import { buyRank, newRun, pourTomb, sendDownStair, spendablePoints } from '../src/game/legacy';
import { foundWarren } from '../src/game/economy';
import type { GameState } from '../src/game/state';
import { callBack } from './skills/crews';
import type { Ctx, Path } from './types';
import { helpWork } from './works';

/** How much a rank is worth to this player, next to its price. */
const WANT: Record<BoostId, number> = {
  friend: 3,
  eye: 2.2,
  war: 2,
  lore: 1.2,
  band: 0.8,
  den: 0.6,
  stores: 0.5,
  keepsake: 1,
  snails: 0.4,
};

export function spend(s: GameState) {
  for (let i = 0; i < 200; i++) {
    const next = BOOSTS.map((b) => ({ id: b.id, c: rankCost(s, b.id) }))
      .filter((x) => x.c !== null && x.c <= spendablePoints(s) && (x.id !== 'snails' || s.legacy.snails.jarRun > 0))
      .sort((a, b) => WANT[b.id] / b.c! - WANT[a.id] / a.c!)[0];
    if (!next || !buyRank(s, next.id)) return;
  }
}

/** End this warren and start the next one, on `path`. */
export function sendOff(c: Ctx, path: Path): GameState {
  const { s } = c;
  helpWork(c);
  callBack(s);
  pourTomb(s, 1);
  sendDownStair(s, s.idle, c.now);
  spend(s);
  // the shelf's best-travelled oddities, up to the slots there are
  const shelf = packable(s).sort((a, b) => keepsakeLevelEver(s, b.id) - keepsakeLevelEver(s, a.id) || b.all - a.all);
  for (const k of shelf) if (s.legacy.keepsakes.packed.length < keepsakeSlots(s)) togglePack(s, k.id);
  path.sendOff(s);
  const next = newRun(s, c.now);
  foundWarren(next, { name: `Chief ${next.legacy.run}` }, c.now);
  next.newcomer = 'auto';
  return next;
}
