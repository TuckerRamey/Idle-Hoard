import { describe, expect, it } from 'vitest';
import { newRun } from '../src/game/legacy';
import { inTree, researchDef, tierOf } from '../src/game/research';
import { buyShopItem, SHOP, shopItem, shopPrice, shopStep } from '../src/game/shop';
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
