// Raids. Once the dragon is big enough it can be sent against the settlements
// above, with kobolds along if you like. Its power comes from its size and
// the hoard's worth, plus the kobolds who go (more with gear). The panel shows
// the odds and the likely losses before it goes; some of the kobolds who go
// don't come back, more the closer the fight. A raid too close to the
// dragon's power can fail and hurt it, and it has to rest.

import { GEMS, TARGETS, targetDef, type TargetDef } from './data';
import { gemFits, population, store } from './economy';
import { pickCause, recordDeath } from './fears';
import { challengeOn, eggRaid, warRaid } from './heirlooms';
import { noteRaidWin } from './legacy';
import { loreFromRaid } from './lore';
import { kogoatStare } from './kogoat';
import { keepsakeMult } from './keepsakes';
import { chiefBonus } from './perks';
import { mult } from './research';
import { eyrieCut, warCampCut } from './rooms';
import { giftBonus, giftRank, isGift } from './forms';
import { adaptBonus, adaptRank, hasTrueForm, isAdaptation, siteIs } from './sites';
import type { GameState } from './state';
import { HOUR, TUNING } from './tuning';
import { relicMight } from './depths';

export function raidsOpen(state: GameState): boolean {
  const d = state.dragon;
  return d.hatched && (d.size >= TUNING.raidSize || Object.keys(d.raided).length > 0);
}

const C = TUNING.combat;

/** The dragon's might: size + size² ÷ dragonSquare. */
export function dragonMight(size: number): number {
  return size + (size * size) / C.dragonSquare;
}

export function dragonPower(state: GameState): number {
  return dragonMight(state.dragon.size);
}

/** Gift and adaptation ranks this warren's line holds. */
export function lineRanks(state: GameState): number {
  let n = 0;
  for (const id of Object.keys(state.legacy.bloodline)) {
    if (isGift(id)) n += giftRank(state, id);
    else if (isAdaptation(id)) n += adaptRank(state, id);
  }
  return n;
}

/** How much harder this line's kobolds hit: hardiness ^ ranks the line holds. */
export function hardiness(state: GameState): number {
  // deep relics: every line's kobolds fight a little harder for each
  return C.hardiness ** lineRanks(state) * relicMight(state);
}

/** How many of `sent` would be trained kobolds from the pit. */
export function trainedSent(state: GameState, sent: number): number {
  return Math.min(sent, Math.floor(state.trained));
}

/** The band's might: kit goes to the trained first, so the best fighters get the best kit. */
export function bandMight(state: GameState, sent: number, geared: number, trained: number): number {
  const g = Math.max(0, Math.min(sent, geared));
  const t = Math.max(0, Math.min(sent, trained));
  const gt = Math.min(g, t);
  const plainTrained = Math.min(sent - g, t - gt);
  const plain = sent - g - plainTrained;
  return (gt * C.kit.iron * C.trained + (g - gt) * C.kit.iron + plainTrained * C.trained + plain * C.kit.none) * hardiness(state);
}

/** Raid boosts: research, gifts, the egg, the war chief, keepsakes. */
export function raidBoost(state: GameState): number {
  return (1 + giftBonus(state, 'tough-hides', TUNING.gifts.toughPower)) * mult(state, 'raidPower') * eggRaid(state) * warRaid(state) * keepsakeMult(state, 'raid');
}

export function raidPower(state: GameState, sent: number, geared = Math.min(sent, state.gear), trained = trainedSent(state, sent)): number {
  return (dragonPower(state) + bandMight(state, sent, geared, trained)) * raidBoost(state);
}

export interface RaidOdds {
  power: number;
  /** Their power ÷ ours. */
  odds: number;
  chance: number;
  /** Share of the kobolds without gear expected to be lost (those with gear lose less). */
  lossShare: number;
  /** Losses before the margin: lossShare = this ÷ margin². */
  lossK: number;
  /** Likely losses, low and high. */
  lossLow: number;
  lossHigh: number;
  geared: number;
  /** The likely result, worst and best luck. */
  worst: FightResult;
  best: FightResult;
}

export type FightResult = 'rout' | 'beaten back' | 'narrow win' | 'clean win' | 'crushing win';

/** A fight's result by its margin (our strength ÷ theirs × luck). */
export function fightResult(margin: number): FightResult {
  if (margin < C.hurtBelow) return 'rout';
  if (margin < 1) return 'beaten back';
  if (margin < 1.25) return 'narrow win';
  if (margin < 2) return 'clean win';
  return 'crushing win';
}

/** Chance to win: luck is even between 1 − luck and 1 + luck. */
export function winChance(ratio: number): number {
  const lo = 1 - C.luck;
  const hi = 1 + C.luck;
  return Math.max(0, Math.min(1, (hi - 1 / Math.max(1e-9, ratio)) / (hi - lo)));
}

/** Share of the loot a win brings home, by margin. */
export function lootShare(margin: number): number {
  return Math.max(C.lootAtEven, Math.min(1, C.lootAtEven + C.lootPerMargin * (margin - 1)));
}

/** Share of the kobolds without kit lost, by margin. */
export function marginLoss(lossK: number, margin: number, won: boolean): number {
  return Math.min(0.95, (lossK / Math.max(0.05, margin) ** 2) * (won ? 1 : C.lostFightLoss));
}

export function raidOdds(state: GameState, target: TargetDef, sent: number): RaidOdds {
  const geared = Math.min(sent, state.gear);
  const power = raidPower(state, sent, geared, trainedSent(state, sent));
  const odds = targetPower(state, target) / Math.max(1e-9, power);
  const ratio = 1 / Math.max(1e-9, odds);
  const chance = winChance(ratio);
  const lossK = TUNING.raidLossBase * mult(state, 'raidLoss') * (1 - giftBonus(state, 'tough-hides'));
  const lossShare = marginLoss(lossK, ratio, true);
  const expected = (sent - geared) * lossShare + geared * lossShare * TUNING.gearLoss;
  // most of the time losses land in this range
  const spread = Math.sqrt(Math.max(expected, 0.25));
  return {
    power,
    odds,
    chance,
    lossShare,
    lossK,
    lossLow: Math.max(0, Math.floor(expected - spread)),
    lossHigh: Math.min(sent, Math.ceil(expected + spread)),
    geared,
    worst: fightResult(ratio * (1 - C.luck)),
    best: fightResult(ratio * (1 + C.luck)),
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
  state.dragon.raid = { target: id, until: t + tripHours(state, target) * HOUR * 1000, sent: n, geared: o.geared, trained, chance: o.chance, lossShare: o.lossShare, lossK: o.lossK, odds: o.odds };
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
  // luck: the roll decides the win (at the chance shown when it set out) and how wide the margin was
  const q = rand();
  const won = q < raid.chance;
  const ratio = 1 / Math.max(1e-9, raid.odds);
  const margin = ratio * (1 + C.luck - q * 2 * C.luck);
  const lossK = raid.lossK ?? raid.lossShare * ratio * ratio;
  const share = marginLoss(lossK, margin, won);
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
    const loot = takeLoot(state, target, rand, lootShare(margin), carryWeight(state, home, raid.geared - lostGeared));
    state.dragon.wins[target.id] = winsAt(state, target.id) + 1;
    state.dragon.restUntil = t + TUNING.raidRestHours * HOUR * 1000;
    const rec = state.oddities['raid-banners'];
    if (rec) rec.count++;
    else state.oddities['raid-banners'] = { count: 1, firstAt: t };
    state.dragon.lastRaid = { target: target.id, at: t, won: true, loot, hurt: false, sent: raid.sent, lost };
    out.lines.push(`${WIN_LINE[fightResult(margin)] ?? 'The dragon'} came back from the ${target.name.toLowerCase()} with ${loot}.${losses}`);
    out.lines.push(...noteRaidWin(state, target.id, t));
    out.lines.push(...loreFromRaid(state, target.id, t));
  } else {
    const hurt = margin < C.hurtBelow;
    state.dragon.lastRaid = { target: target.id, at: t, won: false, loot: '', hurt, sent: raid.sent, lost };
    state.dragon.restUntil = t + (hurt ? TUNING.hurtRestHours * Math.max(1, 1 / Math.max(0.1, margin)) : TUNING.raidRestHours) * HOUR * 1000;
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

/** Weight the raid can carry home: the dragon, and every kobold who came back (less if in kit). */
export function carryWeight(state: GameState, home: number, geared: number): number {
  const g = Math.max(0, Math.min(home, geared));
  return state.dragon.size * C.dragonCarry + (home - g) * C.koboldCarry + g * C.kitCarry;
}

/**
 * Bring home `share` of a place's loot, as much as `carry` weight allows:
 * the best worth for its weight first (platinum, gems, gold, silver, copper,
 * then iron), so a short load leaves the cheap coins behind.
 */
export function takeLoot(state: GameState, target: TargetDef, rand: () => number, share = 1, carry = Infinity): string {
  const parts: string[] = [];
  let full = false;
  let left = carry;
  let heavy = false;
  const loot = targetLoot(state, target);
  const order = ['platinum', 'gems', 'gold', 'silver', 'copper', 'iron'] as const;
  for (const k of order) {
    const n = Math.floor((loot[k] ?? 0) * share);
    if (!n) continue;
    if (k === 'gems') {
      let worth = n;
      let count = 0;
      // gems worth up to the loot's value, biggest that fit first
      for (let guard = 0; guard < 200 && worth > GEMS[0].value; guard++) {
        if (left < C.weight.gem) {
          heavy = true;
          break;
        }
        const fit = GEMS.filter((g) => g.value <= worth);
        const g = fit[Math.floor(rand() * fit.length) % fit.length];
        if (!gemFits(state)) {
          full = true;
          break;
        }
        state.gems[g.id] = (state.gems[g.id] ?? 0) + 1;
        state.totalEarned += g.value;
        worth -= g.value;
        left -= C.weight.gem;
        count++;
      }
      if (count) parts.push(`${count} gem${count === 1 ? '' : 's'}`);
      continue;
    }
    const w = k === 'iron' ? C.weight.iron : C.weight.coin;
    const lift = Math.min(n, Math.floor(left / w));
    if (lift < n) heavy = true;
    if (lift <= 0) continue;
    left -= lift * w;
    if (k === 'iron') {
      state.res.iron += lift;
      parts.push(`${lift.toLocaleString('en-US')} iron`);
      continue;
    }
    const got = Math.floor(store(state, k, lift));
    if (got < lift) full = true;
    if (got > 0) parts.push(`${got.toLocaleString('en-US')} ${k}`);
  }
  return (parts.join(', ') || 'nothing much') + (heavy ? ' (all it could carry; the rest was too heavy)' : '') + (full ? ' (the lair was too full for the rest, so it was left behind)' : '');
}

const WIN_LINE: Partial<Record<FightResult, string>> = {
  'narrow win': 'Bruised but winning, the dragon',
  'clean win': 'The dragon',
  'crushing win': 'Barely winded, the dragon',
};

/** Kobolds available to send: idle ones. */
export function canSend(state: GameState): number {
  return Math.min(state.idle, population(state));
}
