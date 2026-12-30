// Crafting: the workshop from plans/crafting.md, played with the settings its
// tab has. The rest of the sim only asks how much gear and iron are wanted,
// and how many makers.

import {
  craftCost,
  craftRate,
  ironFloor,
  keepOf,
  lineOpen,
  lineOrder,
  lineStatus,
  nudgeKeep,
  setStar,
  workshopOpen,
} from '../../src/game/craft';
import { runedKnown } from '../../src/game/depths';
import { allKit } from '../../src/game/raids';
import { inRoom, population } from '../../src/game/rooms';
import type { GameState } from '../../src/game/state';
import { TUNING } from '../../src/game/tuning';
import type { Skill } from '../types';

/** Sets of gear it would like: enough for most of the warren to go on a big raid. */
const gearGoal = (s: GameState) => population(s) * 0.7;

/** Sets of gear still wanted, or still to be swapped for runed ones. */
export function gearWanted(s: GameState): number {
  if (!lineOpen(s, 'gear')) return 0;
  return Math.max(0, gearGoal(s) - (runedKnown(s) ? Math.floor(s.runed) : allKit(s)));
}

/** Iron it would like to have more of (0 when there's plenty for gear, research and what the makers leave alone). */
export function ironWanted(s: GameState): number {
  const spare = workshopOpen(s) ? ironFloor(s) : 0;
  return Math.max(0, spare + 1_500 + gearWanted(s) * craftCost(runedKnown(s) ? 'runed' : 'gear', s).iron - s.res.iron);
}

/** Makers wanted: enough to finish what's being made in a day or so, up to a tenth of the warren. */
export function makersWanted(s: GameState): number {
  const busy = lineOrder(s)
    .map((l) => lineStatus(s, l))
    .find((x) => x.kind === 'ready');
  if (busy?.kind !== 'ready') return 0;
  const pieces = busy.piece === 'kits' ? 5 : gearWanted(s);
  const each = craftRate(s) / Math.max(1, inRoom(s, 'crafter')) || 1;
  return Math.max(1, Math.min(population(s) * 0.1, (pieces * TUNING.craft.hours[busy.piece]) / each / 24));
}

export const workshop: Skill = {
  name: 'Crafting',
  visit({ s }) {
    if (!workshopOpen(s)) return;
    // kits first until there are a couple, then war gear
    setStar(s, s.kits < 2 || !lineOpen(s, 'gear') ? 'kits' : 'gear');
    if (!lineOpen(s, 'gear')) return;
    for (let i = 0; i < 100 && keepOf(s, 'gear') < Math.min(gearGoal(s), TUNING.craft.keepMax); i++) nudgeKeep(s, 'gear', 1);
  },
};
