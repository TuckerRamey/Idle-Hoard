// Crafting: today's bench. When the workshop from plans/crafting.md is in
// the game, this file is swapped for one that plays it. The rest of the sim only
// asks how much gear and iron are wanted.

import { crafter, craftOpen, setCraft } from '../../src/game/craft';
import { allKit } from '../../src/game/raids';
import { population } from '../../src/game/rooms';
import { unlocked } from '../../src/game/research';
import type { GameState } from '../../src/game/state';
import type { Skill } from '../types';

/** Sets of gear still wanted: enough for most of the warren to go on a big raid. */
export function gearWanted(s: GameState): number {
  if (!unlocked(s, 'gear')) return 0;
  const want = population(s) * 0.7;
  return Math.max(0, want - (craftOpen(s, 'runed') ? Math.floor(s.runed) : allKit(s)));
}

/** Iron it would like to have more of (0 when there's plenty for gear and research). */
export function ironWanted(s: GameState): number {
  return Math.max(0, 1_500 + gearWanted(s) * 25 - s.res.iron);
}

export const workshop: Skill = {
  name: 'Crafting',
  visit({ s }) {
    if (!crafter(s)) return;
    if (s.kits < 2) setCraft(s, 'kits');
    else if (craftOpen(s, 'runed') && gearWanted(s) > 0 && s.res.platinum > 200) setCraft(s, 'runed');
    else if (craftOpen(s, 'gear') && gearWanted(s) > 0) setCraft(s, 'gear');
    else setCraft(s, 'kits');
  },
};
