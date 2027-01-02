import { describe, expect, it } from 'vitest';
import { newRun } from '../src/game/legacy';
import { inTree, researchDef, tierOf } from '../src/game/research';
import { buyShopItem, buyTrait, SHOP, shopItem, shopPrice, shopStep } from '../src/game/shop';
import { normalize } from '../src/game/save';
import { clawsMight, cutDeaths, cutLight, traitLevel, traitPrice, traitsOpen } from '../src/game/traits';
import { DEPTHS, newGame } from '../src/game/state';
import { TUNING } from '../src/game/tuning';

const T0 = Date.UTC(2026, 0, 1);

describe('the shop of ages', () => {
  it('prices research by the tier it sits at in the main tree', () => {
    expect(tierOf(researchDef('surface-brood-keeping')!)).toBe(5);
    expect(tierOf(researchDef('surface-deep-tactics')!)).toBe(8);
    expect(shopPrice(shopItem('brood-keeping')!)).toBe(5 * TUNING.shop.perTier);
    expect(shopPrice(shopItem('deep-tactics')!)).toBe(8 * TUNING.shop.perTier);
    for (const item of SHOP) expect(researchDef(item.research)).toBeDefined();
  });

  it('is earned by finishing the research in its age, then bought once for every other warren', () => {
    const s = newGame(T0);
    const surface = researchDef('surface-brood-keeping')!;
    expect(inTree(s, surface)).toBe(false);
    expect(buyShopItem(s, 'brood-keeping')).toBe(false); // not earned
    s.research.done.push('brood-keeping');
    shopStep(s);
    expect(s.legacy.shopEarned).toContain('brood-keeping');
    s.legacy.points = 100;
    expect(buyShopItem(s, 'brood-keeping')).toBe(true);
    expect(s.legacy.points).toBe(100 - 25);
    expect(buyShopItem(s, 'brood-keeping')).toBe(false); // once
    const next = newRun(s, T0 + 86_400_000);
    expect(next.legacy.shopBought).toContain('brood-keeping');
    // the tier gate still applies; the shop only lets it into the tree
    expect(surface.shop).toBe('brood-keeping');
    // in the Depths the original stays, and the copy is hidden
    next.legacy.site = DEPTHS;
    next.legacy.depth = 1;
    expect(inTree(next, surface)).toBe(false);
  });
});

describe('kobold traits', () => {
  it('open a level per layer first finished, cost more each level, and work from the next warren', () => {
    const s = newGame(T0);
    s.legacy.points = 1000;
    expect(traitsOpen(s)).toBe(0);
    expect(buyTrait(s, 'claws')).toBe(false);
    s.legacy.relics = [1, 2];
    expect(traitPrice(s)).toBe(TUNING.traits.price);
    expect(buyTrait(s, 'claws')).toBe(true);
    expect(traitPrice(s)).toBe(TUNING.traits.price * TUNING.traits.rise);
    expect(buyTrait(s, 'scales')).toBe(true);
    expect(buyTrait(s, 'scales')).toBe(false); // no more open
    expect(s.legacy.points).toBe(1000 - 20 - 30);
    expect(traitLevel(s, 'claws')).toBe(0); // not this warren
    const n = newRun(s, T0 + 86_400_000);
    expect(traitLevel(n, 'claws')).toBe(1);
    expect(clawsMight(n)).toBeCloseTo(TUNING.traits.clawsMight);
    expect(cutDeaths(n, 1)).toBeCloseTo(TUNING.traits.scalesDeaths);
  });

  it('never cut deaths or light by more than the cap', () => {
    const s = newGame(T0);
    s.legacy.traitsNow = { scales: 40, eyes: 40 };
    expect(cutDeaths(s, 0.5)).toBeCloseTo(1 - TUNING.traits.cap);
    expect(cutLight(s, 1)).toBeCloseTo(1 - TUNING.traits.cap);
  });

  it('old saves get a free level for each depth already finished', () => {
    const s = newGame(T0);
    s.legacy.relics = [1, 2, 3];
    const raw = JSON.parse(JSON.stringify(s));
    delete raw.legacy.traits;
    delete raw.legacy.traitGift;
    const n = normalize(raw, T0);
    expect(n.legacy.traitGift).toBe(3);
    expect(traitPrice(n)).toBe(0);
    n.legacy.points = 0;
    expect(buyTrait(n, 'eyes')).toBe(true);
    expect(buyTrait(n, 'eyes')).toBe(true);
    expect(buyTrait(n, 'backs')).toBe(true);
    expect(traitsOpen(n)).toBe(0);
    n.legacy.relics.push(4);
    expect(traitPrice(n)).toBe(TUNING.traits.price);
  });
});
