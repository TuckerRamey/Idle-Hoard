// The Chief's habits, elders' tricks, and who gets the bench and the wardens' seats.

import { appoint, appointedSeat, emptySeats } from '../../src/game/named';
import { chooseChiefPerk, choosePerk } from '../../src/game/perks';
import type { Skill } from '../types';

/** Best first. Anything not listed comes last, in the order it's offered. */
const TRICKS = [
  'quick-hands',
  'foreman',
  'taskmaster',
  'roomy',
  'snug',
  'prospector',
  'sprawling',
  'light-eaters',
  'careful-feeder',
  'scrap-saver',
  'thrifty',
  'lucky',
  'magpie',
  'packer',
  'tunneler',
  'steady-hands',
];
const HABITS = ['rallying', 'big-talker', 'hard-taskmaster', 'haggler', 'hoard-proud', 'scavenger'];

const best = (list: string[], order: string[]) => [...list].sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99))[0];

export const leaders: Skill = {
  name: 'Chief, elders and wardens',
  visit({ s, now }) {
    const habit = best(s.chief?.offer ?? [], HABITS);
    if (habit) chooseChiefPerk(s, habit);
    for (const k of s.named) {
      const trick = best(k.offer, TRICKS);
      if (trick) choosePerk(s, k.id, trick);
    }
    for (const seat of emptySeats(s)) {
      const asking = s.candidates[seat];
      if (!appointedSeat(seat) || !asking?.length) continue;
      const pick = best(
        asking.map((x) => x.perk),
        TRICKS,
      );
      appoint(
        s,
        seat,
        Math.max(
          0,
          asking.findIndex((x) => x.perk === pick),
        ),
        now,
      );
    }
  },
};
