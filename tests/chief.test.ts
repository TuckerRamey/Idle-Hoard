import { afterEach, describe, expect, it, vi } from 'vitest';
import { foundWarren, generalMult } from '../src/game/economy';
import { advanceTo } from '../src/game/tick';
import { normalize } from '../src/game/save';
import { ratio, resetFloorWarning } from '../src/game/shaman';
import { newGame } from '../src/game/state';
import { TUNING } from '../src/game/tuning';
import { game, H, T0 } from './helpers';

describe('the Chief', () => {
  it('is just a name, and never offers a habit', () => {
    const s = newGame(T0);
    foundWarren(s, { name: 'Vix' });
    expect(s.chief).toEqual({ name: 'Vix' });
    advanceTo(s, T0 + 3 * H);
    expect(s.chief).toEqual({ name: 'Vix' });
  });

  it('old saves keep the name and drop the habits', () => {
    const old = { chief: { name: 'Old', since: T0, perks: ['rallying', 'scavenger'], offer: ['haggler'] } };
    const s = normalize(old, T0);
    expect(s.chief).toEqual({ name: 'Old' });
    expect(generalMult(s)).toBe(generalMult(normalize({ chief: { name: 'Old' } }, T0)));
  });
});

describe('the refine floor', () => {
  const was = TUNING.refineRatio;
  afterEach(() => {
    TUNING.refineRatio = was;
    resetFloorWarning();
    vi.restoreAllMocks();
  });

  it('stays quiet above the floor', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(ratio(game())).toBe(was);
    expect(warn).not.toHaveBeenCalled();
  });

  it('warns once a run when the cuts pass it', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    TUNING.refineRatio = 1;
    const s = game();
    expect(ratio(s)).toBe(1.5);
    ratio(s);
    expect(warn).toHaveBeenCalledTimes(1);
    s.legacy.run += 1;
    ratio(s);
    expect(warn).toHaveBeenCalledTimes(2);
  });
});
