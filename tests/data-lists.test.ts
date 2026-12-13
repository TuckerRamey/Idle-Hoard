// The game picks from these lists with pick(), which needs a list that isn't
// empty. A new target, discovery kind or site with an empty list fails here,
// not in a raid hours into a game.
import { describe, expect, it } from 'vitest';
import { SITE_KINDS } from '../src/game/colony-sites';
import { DISCOVERY_KINDS, TARGETS } from '../src/game/data';

describe('lists the dice pick from', () => {
  it('every raid target has fears', () => {
    expect(TARGETS.filter((t) => !t.fears.length).map((t) => t.id)).toEqual([]);
  });
  it('every discovery kind has fears', () => {
    expect(DISCOVERY_KINDS.filter((k) => !k.fears.length).map((k) => k.id)).toEqual([]);
  });
  it('there are colony sites to find', () => {
    expect(SITE_KINDS.length).toBeGreaterThan(0);
  });
});
