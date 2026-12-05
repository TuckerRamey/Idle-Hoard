// Raids. Once the dragon is big enough it can be sent against the settlements
// above, with kobolds along if you like. Its power comes from its size and
// the hoard's worth, plus the kobolds who go (more with gear). The panel shows
// the odds and the likely losses before it goes; some of the kobolds who go
// don't come back, more the closer the fight. A raid too close to the
// dragon's power can fail and hurt it, and it has to rest.

import { GEMS, TARGETS, targetDef, type TargetDef } from './data';
import { gemFits, hoardValue, population, store } from './economy';
import { pickCause, recordDeath } from './fears';
import { challengeOn, eggRaid, warRaid } from './heirlooms';
import { noteRaidWin } from './legacy';
import { loreFromRaid } from './lore';
import { kogoatStare } from './kogoat';
import { keepsakeMult } from './keepsakes';
import { chiefBonus } from './perks';
import { mult } from './research';
import { eyrieCut, warCampCut } from './rooms';
import { giftBonus } from './forms';
import { adaptBonus, hasTrueForm, siteIs } from './sites';
import type { GameState } from './state';
import { HOUR, TUNING } from './tuning';

export function raidsOpen(state: GameState): boolean {
  const d = state.dragon;
  return d.hatched && (d.size >= TUNING.raidSize || Object.keys(d.raided).length > 0);
}

export function dragonPower(state: GameState): number {
  return state.dragon.size * TUNING.powerPerPace * (1 + TUNING.powerPerWorthDecade * Math.log10(1 + hoardValue(state)));
}

/** How many of `sent` would be trained kobolds from the pit. */
export function trainedSent(state: GameState, sent: number): number {
  return Math.min(sent, Math.floor(state.trained));
}

export function raidPower(state: GameState, sent: number, geared = Math.min(sent, state.gear), trained = trainedSent(state, sent)): number {
  const g = Math.min(sent, geared);
  // trained kobolds fight at +1, with or without gear (plan 2b)
  return (dragonPower(state) + (sent - g) * TUNING.koboldPower + g * TUNING.gearedPower + Math.min(sent, trained) * TUNING.newRooms.trainedPower) * (1 + giftBonus(state, 'tough-hides', TUNING.gifts.toughPower)) * mult(state, 'raidPower') * eggRaid(state) * warRaid(state) * keepsakeMult(state, 'raid');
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
  const power = raidPower(state, sent, geared, trainedSent(state, sent));
  const odds = targetPower(state, target) / Math.max(1e-9, power);
  const chance = Math.max(0, Math.min(1, 0.5 + TUNING.raids.oddsSlope * (1 / odds - 1)));
  const lossShare = Math.min(0.95, TUNING.raidLossBase * Math.min(1.5, odds) ** 2 * mult(state, 'raidLoss') * (1 - giftBonus(state, 'tough-hides')));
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

const R = TUNING.raids;

/** Wins at a place this run. */
export function winsAt(state: GameState, id: string): number {
  return state.dragon.wins[id] ?? 0;
}

/** A place's defenses now: they build up after every win there. */
export function targetPower(state: GameState, target: TargetDef): number {
  return target.power * R.defenseGrowth ** winsAt(state, target.id);
}

/** How much more a place has to lose now than the first time. */
export function lootMult(state: GameState, target: TargetDef): number {
  return Math.min(R.lootCap, R.lootGrowth ** winsAt(state, target.id));
}

/** Its loot now. */
export function targetLoot(state: GameState, target: TargetDef): TargetDef['loot'] {
  const m = lootMult(state, target) * chiefBonus(state, 'haggler', TUNING.chiefPerk.haggler);
  return Object.fromEntries(Object.entries(target.loot).map(([k, n]) => [k, Math.round((n ?? 0) * m)])) as TargetDef['loot'];
}

/** Hours there and back: a bigger dragon flies faster. */
export function tripHours(state: GameState, target: TargetDef): number {
  const f = Math.max(R.minTrip, Math.min(1, (R.fromSize / Math.max(1, state.dragon.size)) ** R.speedPower));
  // the war camp: raids come home sooner
  // the sky peak reaches twice as far; the eyrie, Storm-born and a Storm dragon bring raids home sooner
  const sky = siteIs(state, 'sky-peak') ? TUNING.sites.skyTrips : 1;
  const storm = hasTrueForm(state, 'storm') ? TUNING.trueForms.stormTrips : 1;
  return target.hours * f * (1 - warCampCut(state)) * (1 - eyrieCut(state)) * (1 - adaptBonus(state, 'storm-born')) * sky * storm * mult(state, 'raidTrip');
}

/** Hours before a place can be raided again: longer the more it has to rebuild. */
export function rebuildHours(state: GameState, target: TargetDef): number {
  return target.hours * R.rebuildPerTripHour * R.rebuildGrowth ** winsAt(state, target.id);
}

/** Why a place can't be raided right now, or null if it can. */
export function raidBlocked(state: GameState, target: TargetDef, t: number): string | null {
  const d = state.dragon;
  if (!raidsOpen(state)) return `The dragon needs to be ${TUNING.raidSize} paces before it can raid.`;
  if (challengeOn(state, 'peaceful')) return 'No raids: this is a Peaceful hoard run.';
  if (state.legacy.site === 'depths') return 'No surface place can be reached from the Depths.';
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
  const trained = trainedSent(state, n);
  state.idle -= n;
  state.gear -= o.geared;
  state.trained -= trained;
  state.dragon.raid = { target: id, until: t + tripHours(state, target) * HOUR * 1000, sent: n, geared: o.geared, trained, chance: o.chance, lossShare: o.lossShare, odds: o.odds };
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
      const cause = pickCause(target.fears, rand);
      const saved = kogoatStare(state, cause, t);
      if (saved) {
        out.lines.push(saved);
        continue;
      }
      lost++;
      // a Forge dragon's gear often survives the one wearing it
      if (geared && (!hasTrueForm(state, 'forge') || rand() < TUNING.trueForms.forgeGearLost)) lostGeared++;
      const line = recordDeath(state, cause, target.name, t);
      if (line) out.lines.push(line);
    }
  }
  out.died = lost;
  const home = raid.sent - lost;
  state.idle += home;
  state.gear += raid.geared - lostGeared;
  // the trained come home in the same share as everyone else
  if (raid.trained && raid.sent) state.trained += raid.trained * (home / raid.sent);
  state.dragon.raided[target.id] = (state.dragon.raided[target.id] ?? 0) + 1;
  const losses = lost ? ` ${lost} of the ${raid.sent} kobolds who went didn't come back.` : raid.sent ? ` All ${raid.sent} kobolds came home.` : '';
  if (won) {
    const loot = takeLoot(state, target, rand);
    state.dragon.wins[target.id] = winsAt(state, target.id) + 1;
    state.dragon.restUntil = t + TUNING.raidRestHours * HOUR * 1000;
    const rec = state.oddities['raid-banners'];
    if (rec) rec.count++;
    else state.oddities['raid-banners'] = { count: 1, firstAt: t };
    state.dragon.lastRaid = { target: target.id, at: t, won: true, loot, hurt: false, sent: raid.sent, lost };
    out.lines.push(`The dragon came back from the ${target.name.toLowerCase()} with ${loot}.${losses}`);
    out.lines.push(...noteRaidWin(state, target.id, t));
    out.lines.push(...loreFromRaid(state, target.id, t));
  } else {
    const hurt = raid.odds > 0.8;
    state.dragon.lastRaid = { target: target.id, at: t, won: false, loot: '', hurt, sent: raid.sent, lost };
    state.dragon.restUntil = t + (hurt ? TUNING.hurtRestHours * Math.max(1, raid.odds) : TUNING.raidRestHours) * HOUR * 1000;
    out.lines.push(
      `The raid on the ${target.name.toLowerCase()} went badly.${hurt ? ' The dragon came home hurt and needs to rest.' : ' The dragon came home empty-handed.'}${losses}`,
    );
  }
  // they rebuild: longer the more often they've been hit
  state.dragon.cooldowns[target.id] = t + rebuildHours(state, target) * HOUR * 1000;
  if (won && winsAt(state, target.id) > 1) out.lines.push(REBUILT[Math.floor(rand() * REBUILT.length) % REBUILT.length].replace('{place}', target.name.toLowerCase()));
  return out;
}

const REBUILT = [
  'The {place} is already rebuilding. Bigger, this time. With a fence.',
  'Word is the {place} has hired more guards. And bought more of everything.',
  'The {place} is putting up a wall. Behind it, they are putting up a bigger treasury.',
  'The {place} has started keeping a lookout. The lookout has started keeping a lot of coins.',
];

export function takeLoot(state: GameState, target: TargetDef, rand: () => number): string {
  const parts: string[] = [];
  let full = false;
  for (const [k, n] of Object.entries(targetLoot(state, target))) {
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
      if (count) parts.push(`${count} gem${count === 1 ? '' : 's'}`);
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
