import { describe, expect, it } from 'vitest';
import { arrivalBoost, roomMult, shinyRate } from '../src/game/economy';
import { giftBonus, inheritBloodline, keepable, needsDrop } from '../src/game/forms';
import { newRun } from '../src/game/legacy';
import { ratio } from '../src/game/shaman';
import { normalize } from '../src/game/save';
import { TUNING } from '../src/game/tuning';
import { game, T0 } from './helpers';

describe('gifts in the line', () => {
  it('each gift does what it says, by rank', () => {
    const s = game();
    s.idle = 0;
    s.crews.expedition = 10;
    const plain = {
      shiny: shinyRate(s),
      arrive: arrivalBoost(s),
      shrine: roomMult(s, 'shrine'),
      explore: roomMult(s, 'expedition'),
      ratio: ratio(s),
    };
    s.legacy.bloodline = { 'magpie-eyed': 3, 'silver-tongued': 2, 'gold-hungry': 1, 'platinum-throated': 3, 'sharp-eyed': 2 };
    const G = TUNING.gifts;
    expect(shinyRate(s) / plain.shiny).toBeCloseTo(1 + G['magpie-eyed'][2]!, 5);
    expect(arrivalBoost(s) / plain.arrive).toBeCloseTo(1 + G['silver-tongued'][1]!, 5);
    expect(roomMult(s, 'shrine') / plain.shrine).toBeCloseTo(1 + G['gold-hungry'][0]!, 5);
    expect(roomMult(s, 'expedition') / plain.explore).toBeCloseTo(1 + G['sharp-eyed'][1]!, 5);
    expect(ratio(s) / plain.ratio).toBeCloseTo(1 - G['platinum-throated'][2]!, 5);
  });

  it('ranks past the top count as the top', () => {
    const s = game();
    s.legacy.bloodline = { 'gold-hungry': 9 };
    expect(giftBonus(s, 'gold-hungry')).toBe(TUNING.gifts['gold-hungry'][2]);
  });

  it('passes down one chosen rank a run, or none', () => {
    const s = game();
    s.legacy.earned = ['gold-hungry', 'sharp-eyed'];
    expect(inheritBloodline(s)).toEqual({});
    s.legacy.keep = 'sharp-eyed';
    expect(inheritBloodline(s)).toEqual({ 'sharp-eyed': 1 });
    const next = newRun(s, T0 + 86_400_000);
    expect(next.legacy.bloodline).toEqual({ 'sharp-eyed': 1 });
    expect(next.legacy.keep).toBe(null);
    expect(next.legacy.line[next.legacy.line.length - 1]!.gifts).toEqual(['gold-hungry', 'sharp-eyed']);
  });

  it("can't keep a gift that wasn't earned, or one at its top rank", () => {
    const s = game();
    s.legacy.earned = ['gold-hungry'];
    s.legacy.keep = 'sharp-eyed';
    expect(inheritBloodline(s)).toEqual({});
    s.legacy.bloodline = { 'gold-hungry': 3 };
    expect(keepable(s)).toEqual([]);
  });

  it('a full line has to let one go to take a new gift', () => {
    const s = game();
    s.legacy.bloodline = { 'magpie-eyed': 2, 'silver-tongued': 1, 'gold-hungry': 1 };
    s.legacy.earned = ['sharp-eyed', 'gold-hungry'];
    s.legacy.keep = 'gold-hungry';
    expect(needsDrop(s, 'gold-hungry')).toBe(false);
    expect(inheritBloodline(s)['gold-hungry']).toBe(2);
    s.legacy.keep = 'sharp-eyed';
    expect(needsDrop(s, 'sharp-eyed')).toBe(true);
    expect(inheritBloodline(s)).toEqual(s.legacy.bloodline); // nothing let go: nothing kept
    s.legacy.drop = 'silver-tongued';
    expect(inheritBloodline(s)).toEqual({ 'magpie-eyed': 2, 'gold-hungry': 1, 'sharp-eyed': 1 });
  });

  it('old saves have an empty bloodline; unknown gifts are dropped', () => {
    expect(normalize({}, T0).legacy.bloodline).toEqual({});
    const s = normalize({ legacy: { bloodline: { 'gold-hungry': 2, nonsense: 1 }, keep: 'nope' } }, T0);
    expect(s.legacy.bloodline).toEqual({ 'gold-hungry': 2 });
    expect(s.legacy.keep).toBe(null);
  });
});
