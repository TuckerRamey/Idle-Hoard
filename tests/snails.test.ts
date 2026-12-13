import { describe, expect, it } from 'vitest';
import { capacity, digCost } from '../src/game/economy';
import { roomSize } from '../src/game/rooms';
import { tick } from '../src/game/tick';
import { buyRank, newRun } from '../src/game/legacy';
import { noteRaidWin } from '../src/game/challenges';
import { deserialize, serialize } from '../src/game/save';
import { JAR_ID, setSnailReserve, shuffleSnails, snailCap, snailFloor, snailsActive, snailsIn, snailStep } from '../src/game/snails';
import type { GameState } from '../src/game/state';
import { TUNING } from '../src/game/tuning';
import { game, H, hatched, T0 } from './helpers';

const S = TUNING.snails;

/** A warren in the run after the jar was found. */
function snailWarren(): GameState {
  const s = hatched(game(), 100);
  noteRaidWin(s, 'wizard-tower', T0);
  return newRun(s, T0 + H);
}

/** Run the snails' own business for `hours`, an hour at a time. */
function snailHours(s: GameState, hours: number, from = T0 + H): string[] {
  const out: string[] = [];
  for (let h = 1; h <= hours; h++) out.push(...snailStep(s, 1, from + h * H, () => 0.5).lines);
  return out;
}

describe('the snails', () => {
  it("come from the first win at the wizard's tower, and only do anything from the next warren", () => {
    const s = hatched(game(), 100);
    expect(noteRaidWin(s, 'wizard-tower', T0).some((l) => l.includes('jar of snails'))).toBe(true);
    expect(s.legacy.snails.jarRun).toBe(1);
    expect(s.oddities[JAR_ID]).toBeTruthy();
    expect(snailsActive(s)).toBe(false);
    // a second win brings nothing new
    expect(noteRaidWin(s, 'wizard-tower', T0).some((l) => l.includes('jar of snails'))).toBe(false);
    const next = newRun(s, T0 + H);
    expect(snailsActive(next)).toBe(true);
    expect(next.snails.n).toBe(S.start);
    expect(next.oddities[JAR_ID]).toBeTruthy();
    expect(next.chronicle.some((c) => c.text.includes('Nobody packed them'))).toBe(true);
  });

  it('start in the smallest rooms, one each', () => {
    const s = snailWarren();
    // the five work rooms all start at 30 paces, smaller than the den and lair
    const smallest = Object.keys(s.snails.rooms);
    expect(smallest.length).toBe(2);
    for (const r of smallest) expect(roomSize(s, r)).toBe(TUNING.roomStart);
  });

  it('multiply by one for every four, rounded up, up to the cap', () => {
    const s = snailWarren();
    const seen: number[] = [];
    // the first step sets the clock
    snailHours(s, 1);
    for (let i = 0; i < 8; i++) {
      snailHours(s, S.breedHours, T0 + H + (1 + i * S.breedHours) * H);
      seen.push(s.snails.n);
    }
    expect(seen).toEqual([3, 4, 5, 7, 8, 8, 8, 8]);
    expect(snailCap(s)).toBe(S.cap);
  });

  it('get a bigger cap from each Snail burrow rank, from the next warren', () => {
    const s = hatched(game(), 100);
    s.legacy.points = 1_000;
    expect(buyRank(s, 'snails')).toBe(false);
    noteRaidWin(s, 'wizard-tower', T0);
    expect(buyRank(s, 'snails')).toBe(true);
    expect(snailCap(s)).toBe(S.cap);
    const next = newRun(s, T0 + H);
    expect(snailCap(next)).toBe(S.cap + TUNING.boosts.snails.each);
    expect(next.chronicle.some((c) => c.text.includes('damp corner'))).toBe(true);
  });

  it('grow the rooms they sit in at the normal dig cost', () => {
    const s = snailWarren();
    setSnailReserve(s, 0);
    s.res.wood = 1_000;
    s.res.stone = 1_000;
    const rooms = Object.keys(s.snails.rooms);
    const before = rooms.map((r) => roomSize(s, r));
    const cost = digCost(s, before[0]!, rooms[0]);
    snailStep(s, 1, T0 + 2 * H, () => 0.5);
    rooms.forEach((r, i) => expect(roomSize(s, r)).toBeCloseTo(before[i]! + S.pacesPerHour));
    expect(s.res.wood).toBeCloseTo(1_000 - 2 * S.pacesPerHour * cost.wood);
  });

  it('leave the reserve alone', () => {
    const s = snailWarren();
    setSnailReserve(s, 0.5);
    const f = snailFloor(s);
    expect(f.wood).toBeCloseTo(0.5 * capacity(s, 'wood'));
    s.res.wood = f.wood + 0.5;
    s.res.stone = 1_000_000;
    const lines = snailStep(s, 10, T0 + 2 * H, () => 0.5).lines;
    expect(s.res.wood).toBeCloseTo(f.wood);
    expect(lines.some((l) => l.includes('The snails have stopped'))).toBe(true);
    // said once a day at most
    expect(snailStep(s, 1, T0 + 3 * H, () => 0.5).lines.some((l) => l.includes('The snails have stopped'))).toBe(false);
  });

  it('set the reserve in steps, from 0 to the most', () => {
    const s = snailWarren();
    setSnailReserve(s, 0.33);
    expect(s.legacy.snails.reserve).toBeCloseTo(0.3);
    setSnailReserve(s, 2);
    expect(s.legacy.snails.reserve).toBeCloseTo(S.reserveMax);
    setSnailReserve(s, -1);
    expect(s.legacy.snails.reserve).toBe(0);
    // and it carries over
    setSnailReserve(s, 0.7);
    expect(newRun(s, T0 + 2 * H).legacy.snails.reserve).toBeCloseTo(0.7);
  });

  it('never stay in the room the Kogoat is in', () => {
    const s = snailWarren();
    s.legacy.kogoat.foundRun = 1;
    s.oddities.kogoat = { count: 1, firstAt: T0 };
    s.snails.n = 8;
    s.kogoat.room = 'fields';
    shuffleSnails(s);
    expect(snailsIn(s, 'fields')).toBe(0);
    // it walks into a room with snails: they leave
    const there = Object.keys(s.snails.rooms)[0]!;
    s.kogoat.room = there;
    snailStep(s, 0, T0 + 2 * H, () => 0.1);
    expect(snailsIn(s, there)).toBe(0);
  });

  it('sit in the lair too', () => {
    const s = snailWarren();
    s.snails.n = 30;
    shuffleSnails(s);
    expect(snailsIn(s, 'lair')).toBeGreaterThan(0);
  });

  it('work through the normal tick', () => {
    const s = snailWarren();
    setSnailReserve(s, 0);
    s.chief = { name: 'Snik' };
    s.res.wood = 5_000;
    s.res.stone = 5_000;
    const room = Object.keys(s.snails.rooms)[0];
    const before = roomSize(s, room!);
    tick(s, 3_600, T0 + 2 * H);
    expect(roomSize(s, room!)).toBeGreaterThan(before);
  });

  it('save and load', () => {
    const s = snailWarren();
    setSnailReserve(s, 0.2);
    const back = deserialize(serialize(s, T0 + 2 * H), T0 + 2 * H);
    expect(back.legacy.snails).toEqual(s.legacy.snails);
    expect(back.snails.n).toBe(s.snails.n);
    expect(back.snails.rooms).toEqual(s.snails.rooms);
  });
});
