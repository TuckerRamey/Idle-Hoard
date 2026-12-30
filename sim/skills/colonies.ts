// Colonies: found one as soon as the warren can spare the kobolds, and set
// what it sends home.

import { colonyRoom, foundColony, foundingCost, setFocus } from '../../src/game/colonies';
import { type Focus, siteKind } from '../../src/game/colony-sites';
import { population } from '../../src/game/rooms';
import type { GameState } from '../../src/game/state';
import type { Skill } from '../types';
import { note } from '../util';

/** What each kind of good is worth from a colony kobold, for a site that's average at it. */
const WORTH: Record<Focus, number> = { kobolds: 1.6, copper: 1.2, research: 1.1, greens: 0.9, meat: 0.8, wood: 0.8, stone: 0.8 };

function focuses(kind: string): [Focus, Focus] {
  const f = siteKind(kind).focus;
  const order = (Object.keys(WORTH) as Focus[]).sort((a, b) => WORTH[b] * f[b] - WORTH[a] * f[a]);
  return [order[0]!, order[1]!];
}

/** Does this warren's site goal ask for more colonies? */
const needed = (s: GameState) => s.legacy.site === 'drowned-bog' && !s.legacy.earned.includes('webbed-feet');

export const colonies: Skill = {
  name: 'Colonies',
  visit(c) {
    const { s } = c;
    for (const site of s.colonies.sites) {
      if (!site.colony) {
        const cost = foundingCost(s).kobolds;
        if (population(s) < cost * (needed(s) ? 1.5 : 3)) continue;
        if (foundColony(s, site.id, c.now)) note(c, `Colony founded: ${siteKind(site.kind).name.toLowerCase()} (${cost} kobolds)`);
      }
      if (site.colony && site.colony.pop <= colonyRoom(s, site.id)) setFocus(s, site.id, ...focuses(site.kind));
    }
  },
};
