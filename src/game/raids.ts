// Raids. Once the dragon is big enough it can be sent against the settlements
// above, with kobolds along if you like. Its power comes from its size and
// the hoard's worth, plus the kobolds who go (more with gear). The panel shows
// the odds and the likely losses before it goes; some of the kobolds who go
// don't come back, more the closer the fight. A raid too close to the
// dragon's power can fail and hurt it, and it has to rest.

import { GEMS, TARGETS, targetDef, type TargetDef } from './data';
import { gemFits, hoardValue, population, store } from './economy';
import { pickCause, recordDeath } from './fears';
import { addHistory, fullName, nameKobold } from './named';
import { challengeOn, eggRaid, warRaid } from './heirlooms';
import { noteRaidWin } from './legacy';
import { mult } from './research';
import type { GameState } from './state';
import { HOUR, TUNING } from './tuning';

export function raidsOpen(state: GameState): boolean {
  const d = state.dragon;
  return d.hatched && (d.size >= TUNING.raidSize || Object.keys(d.raided).length > 0);
}

export function dragonPower(state: GameState): number {
  return state.dragon.size * TUNING.powerPerPace * (1 + TUNING.powerPerWorthDecade * Math.log10(1 + hoardValue(state)));
}

export function raidPower(state: GameState, sent: number, geared = Math.min(sent, state.gear)): number {
  const g = Math.min(sent, geared);
  return (dragonPower(state) + (sent - g) * TUNING.koboldPower + g * TUNING.gearedPower) * mult(state, 'raidPower') * eggRaid(state) * warRaid(state);
}

export interface RaidOdds {
  power: number;
  /** Their power ÷ ours. */
  odds: number;
  chance: number;
  /** Share of the kobolds without gear expected to be lost (those with gear lose less). */
  lossShare: number;
  /** Likely losses, low and high. */
  lossLow: number;
  lossHigh: number;
  geared: number;
}

export function raidOdds(state: GameState, target: TargetDef, sent: number): RaidOdds {
  const geared = Math.min(sent, state.gear);
  const power = raidPower(state, sent, geared);
  const odds = target.power / Math.max(1e-9, power);
  const chance = Math.max(0.02, Math.min(0.98, 0.5 + 0.75 * (1 / odds - 1)));
  const lossShare = Math.min(0.95, TUNING.raidLossBase * Math.min(1.5, odds) ** 2 * mult(state, 'raidLoss'));
  const expected = (sent - geared) * lossShare + geared * lossShare * TUNING.gearLoss;
  // most of the time losses land in this range
  const spread = Math.sqrt(Math.max(expected, 0.25));
  return {
    power,
    odds,
    chance,
    lossShare,
    lossLow: Math.max(0, Math.floor(expected - spread)),
    lossHigh: Math.min(sent, Math.ceil(expected + spread)),
    geared,
  };
}

/** Why a place can't be raided right now, or null if it can. */
export function raidBlocked(state: GameState, target: TargetDef, t: number): string | null {
  const d = state.dragon;
  if (!raidsOpen(state)) return `The dragon needs to be ${TUNING.raidSize} paces before it can raid.`;
  if (challengeOn(state, 'peaceful')) return 'No raids: this is a Peaceful hoard run.';
  if (d.raid) return 'The dragon is away raiding.';
  if (t < d.restUntil) return 'The dragon is resting.';
  if (t < (d.cooldowns[target.id] ?? 0)) return 'They are still watching the skies there.';
  return null;
}

/** Send the dragon, with `sent` kobolds from Idle. */
export function sendRaid(state: GameState, id: string, sent: number, t: number): boolean {
  const target = targetDef(id);
  if (!target || raidBlocked(state, target, t)) return false;
  const n = Math.max(0, Math.min(Math.floor(sent), state.idle));
  const o = raidOdds(state, target, n);
  state.idle -= n;
  state.gear -= o.geared;
  state.dragon.raid = { target: id, until: t + target.hours * HOUR * 1000, sent: n, geared: o.geared, chance: o.chance, lossShare: o.lossShare, odds: o.odds };
  state.dragon.why = 'away';
  return true;
}

/** The dragon comes home: loot, losses, and maybe a hurt dragon. */
export function raidReturn(state: GameState, t: number, rand: () => number): { lines: string[]; died: number } {
  const out = { lines: [] as string[], died: 0 };
  const raid = state.dragon.raid;
  if (!raid) return out;
  state.dragon.raid = null;
  const target = targetDef(raid.target) ?? TARGETS[0];
  const won = rand() < raid.chance;
  // a lost fight is bloodier
  const share = Math.min(0.95, raid.lossShare * (won ? 1 : 1.5));
  let lost = 0;
  let lostGeared = 0;
  for (let i = 0; i < raid.sent; i++) {
    const geared = i < raid.geared;
    if (rand() < share * (geared ? TUNING.gearLoss : 1)) {
      lost++;
      if (geared) lostGeared++;
      const line = recordDeath(state, pickCause(target.fears, rand), target.name, t);
      if (line) out.lines.push(line);
    }
  }
  out.died = lost;
  const home = raid.sent - lost;
  state.idle += home;
  state.gear += raid.geared - lostGeared;
  state.dragon.raided[target.id] = (state.dragon.raided[target.id] ?? 0) + 1;
  state.dragon.cooldowns[target.id] = t + TUNING.targetCooldownHours * HOUR * 1000;
  const losses = lost ? ` ${lost} of the ${raid.sent} kobolds who went didn't come back.` : raid.sent ? ` All ${raid.sent} kobolds came home.` : '';
  if (won) {
    const loot = takeLoot(state, target, rand);
    state.dragon.restUntil = t + TUNING.raidRestHours * HOUR * 1000;
    const rec = state.oddities['raid-banners'];
    if (rec) rec.count++;
    else state.oddities['raid-banners'] = { count: 1, firstAt: t };
    out.lines.push(`The dragon came back from the ${target.name.toLowerCase()} with ${loot}.${losses}`);
    out.lines.push(...noteRaidWin(state, target.id, t));
    if (home > 0 && rand() < 0.5) {
      const k = nameKobold(state, 'idle', 'Raid-rider', '', t, rand);
      if (k) {
        addHistory(k, t, `Rode on the dragon's back to the ${target.name.toLowerCase()} and came home.`);
        out.lines.push(`One of the raiders won't stop talking about it. They're ${fullName(k)} now.`);
      }
    }
  } else {
    const hurt = raid.odds > 0.8;
    state.dragon.restUntil = t + (hurt ? TUNING.hurtRestHours * Math.max(1, raid.odds) : TUNING.raidRestHours) * HOUR * 1000;
    out.lines.push(
      `The raid on the ${target.name.toLowerCase()} went badly.${hurt ? ' The dragon came home hurt and needs to rest.' : ' The dragon came home empty-handed.'}${losses}`,
    );
  }
  return out;
}

function takeLoot(state: GameState, target: TargetDef, rand: () => number): string {
  const parts: string[] = [];
  let full = false;
  for (const [k, n] of Object.entries(target.loot)) {
    if (!n) continue;
    if (k === 'gems') {
      let worth = n;
      let count = 0;
      // gems worth up to the loot's value, biggest that fit first
      for (let guard = 0; guard < 200 && worth > GEMS[0].value; guard++) {
        const fit = GEMS.filter((g) => g.value <= worth);
        const g = fit[Math.floor(rand() * fit.length) % fit.length];
        if (!gemFits(state)) {
          full = true;
          break;
        }
        state.gems[g.id] = (state.gems[g.id] ?? 0) + 1;
        state.totalEarned += g.value;
        worth -= g.value;
        count++;
      }
      if (count) parts.push(`${count} gems`);
      continue;
    }
    const res = k as 'copper' | 'silver' | 'gold' | 'platinum' | 'iron';
    if (res === 'iron') {
      state.res.iron += n;
      parts.push(`${n.toLocaleString('en-US')} iron`);
      continue;
    }
    const got = Math.floor(store(state, res, n));
    if (got < n) full = true;
    if (got > 0) parts.push(`${got.toLocaleString('en-US')} ${res}`);
  }
  return (parts.join(', ') || 'nothing much') + (full ? ' (the lair was too full for the rest, so it was left behind)' : '');
}

/** Kobolds available to send: idle ones. */
export function canSend(state: GameState): number {
  return Math.min(state.idle, population(state));
}
