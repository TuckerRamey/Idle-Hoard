// Raids. A place never beaten this run is worth going to as soon as it can
// probably be won. A repeat has to pay: what its loot lets the dragon grow by,
// against the growing it misses while it's away and the kobolds lost.

import { DEEP_TARGETS, RESOURCES, type TargetDef, TARGETS } from '../../src/game/data';
import { hoardNeed, sizeForHoard } from '../../src/game/dragon';
import { growRate } from '../../src/game/dragon-step';
import { beds, hoardValue, perWorker, shine } from '../../src/game/economy';
import { findSize } from '../../src/game/expeditions';
import { carryWeight, raidBlocked, raidOdds, raidsOpen, sendRaid, targetLoot, tripHours, winsAt } from '../../src/game/raids';
import { population, roomFor } from '../../src/game/rooms';
import type { GameState } from '../../src/game/state';
import type { Ctx, Skill } from '../types';
import { tryOut } from '../tryout';
import { note } from '../util';

const VALUE = new Map(RESOURCES.map((r) => [r.id as string, r.value ?? 0]));

/** What a place's loot is worth, and what of it a band can carry. */
function lootWorth(s: GameState, t: TargetDef, sent: number, geared: number): number {
  let worth = 0;
  let weight = 0;
  for (const [k, n] of Object.entries(targetLoot(s, t))) {
    if (k === 'gems') worth += n ?? 0;
    else if (VALUE.get(k)) {
      worth += (n ?? 0) * VALUE.get(k)!;
      weight += n ?? 0;
    } else worth += (n ?? 0) * (k === 'arms' ? 20_000 : k === 'eggs' ? 5_000 : 10);
  }
  return worth * Math.min(1, carryWeight(s, sent, geared) / Math.max(1, weight));
}

/** The fewest kobolds that reach the odds wanted, or null if everyone who can go isn't enough. */
export function bandFor(s: GameState, t: TargetDef, most: number, odds: number): number | null {
  if (raidOdds(s, t, most).chance < odds) return null;
  let lo = 0;
  let hi = most;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (raidOdds(s, t, mid).chance >= odds) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

/** Kobolds the warren can send and still eat: everyone idle, less the fields' and pens' workers. */
export function canGo(s: GameState): number {
  const eat = (population(s) * 10) / Math.max(1, perWorker(s, roomFor(s, 'fields')));
  const herd = s.dragon.size / Math.max(1, perWorker(s, roomFor(s, 'pens')));
  return Math.max(0, Math.floor(s.idle - (eat + herd) * 0.8));
}

/** How many paces a raid is worth to the dragon: what the loot allows, less what it misses. */
function pays(c: Ctx, t: TargetDef, n: number): number {
  const { s, knobs: k } = c;
  const o = raidOdds(s, t, n);
  const hoard = hoardValue(s);
  const more = lootWorth(s, t, n, o.geared) * shine(s) * o.chance * 0.8;
  const gain = sizeForHoard(hoard + more) - sizeForHoard(hoard);
  // a hoard far ahead of the dragon's size is no hurry
  const ahead = hoard / Math.max(1, hoardNeed(s.dragon.size + growRate(s) * 48));
  const trip = tripHours(s, t);
  const missed = s.dragon.why === 'hoard' || s.dragon.why === 'lair' ? 0 : growRate(s) * trip;
  const work = 150 * findSize(s) * (k.lossHours * (o.lossLow + o.lossHigh) * 0.5 + n * trip * 0.5);
  const cost = sizeForHoard(hoard + work * shine(s)) - sizeForHoard(hoard);
  return gain * (ahead > 1 ? 1 / Math.sqrt(ahead) : 1) - missed - cost;
}

export const raids: Skill = {
  name: 'Raids',
  visit(c) {
    const { s, knobs: k, now } = c;
    if (!raidsOpen(s) || s.dragon.raid || now < s.dragon.restUntil) return;
    // drums in the deep: keep the dragon home for the fight
    if (s.deepRaid.warned) return;
    // eggs hatch on the way home, bed or no bed: past what the den and the fields can take, they starve the warren
    const crowded = (t: TargetDef) => !!t.loot.eggs && population(s) + (targetLoot(s, t).eggs ?? 0) > beds(s) * 1.1;
    const open = [...TARGETS, ...DEEP_TARGETS].filter((t) => !raidBlocked(s, t, now) && !crowded(t));
    const most = canGo(s);
    // the strongest place not beaten yet that it can win at
    for (const t of [...open].reverse()) {
      if (winsAt(s, t.id) > 0) continue;
      const n = bandFor(s, t, most, k.firstOdds);
      if (n === null) continue;
      const band = Math.min(most, Math.max(n, Math.ceil(n * 1.15)));
      const odds = raidOdds(s, t, band).chance;
      if (sendRaid(s, t.id, band, now))
        note(c, `First raid on ${t.name.toLowerCase()} with ${band || 'no'} kobolds (${Math.round(odds * 100)}% odds)`);
      return;
    }
    const paying = open
      .map((t) => ({ t, n: bandFor(s, t, most, k.repeatOdds) }))
      .filter((x): x is { t: TargetDef; n: number } => x.n !== null)
      .map((x) => ({ ...x, pays: pays(c, x.t, x.n) }))
      .filter((x) => x.pays > 0)
      .sort((a, b) => b.pays - a.pays);
    const [a, b] = paying;
    if (!a) return;
    // two that look about as good: try both on a copy
    let pick = a;
    if (b && b.pays > a.pays * 0.8 && !c.trying && c.gap >= 4) {
      const won = tryOut(
        c,
        12,
        [a, b].map((x) => ({ name: x.t.id, act: (y: Ctx) => void sendRaid(y.s, x.t.id, x.n, y.now) })),
      );
      if (won === b.t.id) pick = b;
    }
    sendRaid(s, pick.t.id, pick.n, now);
  },
};
