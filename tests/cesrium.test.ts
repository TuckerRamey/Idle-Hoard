// Cesrium: legacy points under a new name and look. Nothing about the
// balance changes; these check the Kogoat of Ages' pile and the pile sprites.
import { describe, expect, it } from 'vitest';
import { BURIALS, kogoatOfAges } from '../src/game/kogoat';
import { spendablePoints } from '../src/game/legacy';
import type { GameState } from '../src/game/state';
import { TUNING } from '../src/game/tuning';
import { PILE_MATERIALS, PILE_SIZES, SPRITES } from '../src/render/manifest';
import { buildScene, cesriumPileSize } from '../src/render/scene';
import { game, hatched, T0 } from './helpers';

/** A third-run warren whose Kogoat (found in the second) is the Kogoat of Ages, standing in the lair. */
function ages(points: number): GameState {
  const s = hatched(game(), 100);
  s.legacy.run = 3;
  s.legacy.kogoat.foundRun = 2;
  s.legacy.kogoat.evolution = BURIALS.length;
  s.oddities.kogoat = { count: 1, firstAt: T0 };
  s.kogoat.room = 'lair';
  s.legacy.points = points;
  return s;
}

const piles = (s: GameState) =>
  buildScene(s, T0)
    .ops.map((o) => o.sprite)
    .filter((x) => x.startsWith('pile_'));

describe('Cesrium', () => {
  it('every Kogoat pile sprite has a real frame size (a pile sheet uses "size" for a word)', () => {
    for (const m of [...PILE_MATERIALS, 'cesrium'])
      for (const z of PILE_SIZES) {
        const d = SPRITES[`pile_${m}_${z}`]!;
        expect(typeof d.frameW).toBe('number');
        expect(d.frameW).toBeGreaterThan(0);
        expect(d.frameH).toBeGreaterThan(0);
      }
    // the Cesrium piles shimmer: a few slow frames
    expect(SPRITES.pile_cesrium_large!.animations.main!.frames).toBe(4);
  });

  it('the Kogoat of Ages sits on the Cesrium there is to spend, sized by it', () => {
    const [small, medium, large, huge] = TUNING.kogoat.cesriumPile;
    const s = ages(0);
    expect(kogoatOfAges(s)).toBe(true);
    s.legacy.points = small! - spendablePoints(s) + s.legacy.points;
    expect(cesriumPileSize(s)).toBe(0);
    expect(piles(s)).toEqual(['pile_cesrium_small']);
    s.legacy.points += medium!;
    expect(cesriumPileSize(s)).toBe(1);
    s.legacy.points += large!;
    expect(cesriumPileSize(s)).toBe(2);
    s.legacy.points += huge!;
    expect(piles(s)).toEqual(['pile_cesrium_huge']);
  });

  it('spending it all leaves no pile; before the Kogoat of Ages its metal pile shows instead', () => {
    const s = ages(0);
    s.legacy.points = -spendablePoints(s) + s.legacy.points;
    expect(cesriumPileSize(s)).toBe(-1);
    expect(piles(s)).toEqual([]);
    const early = ages(1_000);
    early.legacy.kogoat.evolution = 1;
    early.legacy.kogoat.pile.copper = 50_000;
    expect(piles(early).every((p) => !p.includes('cesrium'))).toBe(true);
    expect(piles(early).length).toBe(1);
  });
});
