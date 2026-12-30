// What goes on the dragon's meat.

import { METALS } from '../../src/game/data';
import { isJewelled, seasonCost } from '../../src/game/dragon';
import { unlocked } from '../../src/game/research';
import type { Skill } from '../types';

export const dragon: Skill = {
  name: "The dragon's meat",
  visit(c) {
    const { s } = c;
    const d = s.dragon;
    if (unlocked(s, 'seasoning')) {
      // the best metal there's a day of, unless the path wants a certain form
      const lasts = METALS.filter((m) => s.res[m] >= seasonCost(s, m) * Math.max(24, c.gap));
      const want = d.form ? null : c.path.metal(c);
      d.seasoning = want && lasts.includes(want) ? want : (lasts[lasts.length - 1] ?? 'copper');
    }
    if (unlocked(s, 'garnish')) d.garnish = !isJewelled(s);
  },
};
