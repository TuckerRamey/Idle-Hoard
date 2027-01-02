// Raids. Once the dragon is big enough it can be sent against the settlements
// above, with kobolds along if you like. Its power comes from its size and
// the hoard's worth, plus the kobolds who go (more with gear). There's no luck in
// it: strength against strength settles the loot and the losses, and the panel
// shows them before anyone goes. At equal strength the place is beaten; weaker
// than that they grab some loot and run, and a raid under half as strong can't
// be sent. The guarded places in the terrors are the kobolds' own to raid,
// without the dragon, and need equal strength (terror-raids.ts).

import { addPride, rivalLairs } from './ages';
import { backsCarry, clawsMight, cutDeaths } from './traits';
import { GEMS, placeName, TARGETS, targetDef, type TargetDef } from './data';
import { aOrAn } from './words';
import { bringEggs, eggRoom } from './eggs';
import { addGem, gemFits, store } from './economy';
import { eyrieCut, population, warCampCut, working } from './rooms';
import { pickCause, recordDeath } from './fears';
import { challengeOn, eggRaid, warRaid } from './heirlooms';
import { noteRaidWin } from './challenges';
import { loreFromRaid } from './lore';
import { kogoatStare } from './kogoat';
import { hasStat } from './kinds';
import { keepsakeMult } from './keepsakes';
import { mult, unlocked } from './research';
import { giftBonus, giftRank, isGift } from './forms';
import { adaptBonus, adaptRank, hasTrueForm, isAdaptation, siteIs } from './sites';
import { countGear, type Gear, GRADES, type Grade, noGear, depthOf, raidersOut, type GameState, type RaidState } from './state';
import { bringDust } from './craft';
import { HOUR, TUNING } from './tuning';
import { deepPlaces, deepScale, reachBlocked, relicMight } from './depths';
import { nth, pick } from './dice';

// ---------- places found ----------

/**
 * What a win at a place brings home that points the way to the next one up.
 * Keyed by the place it points to.
 */
const NOTES: Record<string, string> = {
  hamlet: 'a cart track nobody had noticed before',
  village: 'a signpost, pulled up whole',
  'market-town': "a merchant's ledger full of prices at the market town",
  'dwarf-hold': "a dwarf's bill for iron, with the hold's seal on it",
  'wizard-tower': "a letter addressed to the wizard's tower, unopened and humming",
  'walled-city': 'a map to the walled city',
  'ancient-keep': "an old key, and a guard's drawing of the keep it opens",
  'kings-castle': "a royal summons to the king's castle, for a dragonslayer",
};

/** Does the warren know the way to this place? The Depths' places are always known. */
export function placeFound(state: GameState, id: string): boolean {
  if (!TARGETS.some((t) => t.id === id)) return true;
  return state.legacy.found.includes(id);
}

/** The surface places the kobolds know the way to, in order. */
export function foundPlaces(state: GameState): TargetDef[] {
  return TARGETS.filter((t) => placeFound(state, t.id));
}

/** Everywhere on the dragon's raid list: the Depths' places, or the surface's and any rivals' lairs. */
export function raidPlaces(state: GameState): TargetDef[] {
  return depthOf(state) ? deepPlaces(state) : [...rivalLairs(state), ...foundPlaces(state)];
}

function find(state: GameState, id: string) {
  if (!state.legacy.found.includes(id)) state.legacy.found.push(id);
}

/**
 * Places turn up once the warren's raid power (the dragon and the idle
 * kobolds, with boosts) reaches `findShare` of their strength. Returns
 * chronicle lines.
 */
export function findPlaces(state: GameState): string[] {
  if (!raidsOpen(state) || state.legacy.site === 'depths') return [];
  const hidden = TARGETS.filter((t) => !placeFound(state, t.id));
  if (!hidden.length) return [];
  const power = raidPower(state, state.idle);
  const out: string[] = [];
  for (const t of hidden)
    if (power >= TUNING.raids.findShare * targetPower(state, t)) {
      find(state, t.id);
      out.push(
        `Word reached the warren of ${aOrAn(placeName(t))} further off. The dragon listened, and thinks it could take it. It is on the raid list now.`,
      );
    }
  return out;
}

/** A win can bring home a note that points the way to the next place up. */
function findNext(state: GameState, won: string): string[] {
  const i = TARGETS.findIndex((t) => t.id === won);
  const here = TARGETS[i];
  const next = TARGETS[i + 1];
  if (!here || !next || placeFound(state, next.id)) return [];
  find(state, next.id);
  return [
    `Among the loot from the ${placeName(here)} was ${NOTES[next.id] ?? `the way to the ${placeName(next)}`}. The ${placeName(next)} is on the raid list now.`,
  ];
}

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
  return dragonMight(state.dragon.size) * (hasStat(state, 'fierce') ? TUNING.dragons.kinds.fierce : 1);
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
  return C.hardiness ** lineRanks(state) * relicMight(state) * clawsMight(state);
}

/** Kobolds on the Watch. The room comes with the Depths; until then there are none. */
export function watchGuards(state: GameState): number {
  return state.rooms.watch ? working(state, 'watch') : 0;
}

/** The best `n` sets of `from`. */
export function bestOf(from: Gear, n: number): Gear {
  const out = noGear();
  let left = Math.max(0, n);
  for (const g of GRADES) {
    out[g] = Math.min(left, Math.floor(from[g]));
    left -= out[g];
  }
  return out;
}

function lessGear(a: Gear, b: Gear): Gear {
  const out = noGear();
  for (const g of GRADES) out[g] = Math.max(0, a[g] - b[g]);
  return out;
}

/**
 * The gear and training left for a raid. The Watch keeps its own: a set for
 * each guard, best first, and as many trained kobolds as it has guards.
 */
export function spareForRaid(state: GameState): { gear: Gear; trained: number; kept: number } {
  const guards = watchGuards(state);
  const kept = bestOf(state.gear, guards);
  return {
    gear: lessGear(state.gear, kept),
    trained: Math.max(0, Math.floor(state.trained) - guards),
    kept: countGear(kept),
  };
}

/** How many of `sent` would be trained kobolds from the pit. */
export function trainedSent(state: GameState, sent: number): number {
  return Math.min(sent, spareForRaid(state).trained);
}

/** The gear `sent` kobolds would wear: the best that's ready and the Watch doesn't need. */
export function gearSent(state: GameState, sent: number): Gear {
  return bestOf(spareForRaid(state).gear, sent);
}

/** The band's might: the best gear goes to the trained first, so the best fighters get the best of it. */
export function bandMight(state: GameState, sent: number, gear: Gear, trained: number): number {
  let left = Math.max(0, sent);
  let t = Math.max(0, Math.min(sent, trained));
  let might = 0;
  for (const g of [...GRADES, 'none'] as const) {
    const n = g === 'none' ? left : Math.min(left, gear[g]);
    left -= n;
    const tn = Math.min(n, t);
    t -= tn;
    might += (tn * C.trained + (n - tn)) * C.kit[g];
  }
  return might * hardiness(state);
}

/** One kobold's strength in its parts: gear × training × the line × (on the Watch) × the raid boosts. Parts that change nothing are left out. */
export function fighterParts(state: GameState, grade: Grade | 'none', trained: boolean, watch = false): [string, number][] {
  const parts: [string, number][] = [
    [grade === 'none' ? 'no gear' : `${grade} gear`, C.kit[grade]],
    ['trained', trained ? C.trained : 1],
    ['the line', hardiness(state)],
    ['on Watch', watch ? C.watch * mult(state, 'watch') : 1],
    ['raid boosts', raidBoost(state)],
  ];
  return parts.filter(([, n], i) => i === 0 || Math.abs(n - 1) > 1e-9);
}

/** After a fight, some of the gear that came through is damaged: more the closer it was, and more still when outmatched. */
export function damageShare(margin: number): number {
  const D = TUNING.gearDamage;
  return Math.min(D.most, D.base / Math.max(0.05, margin) ** 2);
}

/**
 * Split a rounded total over groups: each is [how many, the share of them].
 * The counts are whole, never more than a group holds, and add up to the
 * whole total rounded, so nothing is left to luck.
 */
export function shareOut(groups: [number, number][]): number[] {
  let sum = 0;
  return groups.map(([n, share]) => {
    const before = Math.round(sum - 1e-9);
    sum += n * share;
    return Math.round(sum - 1e-9) - before;
  });
}

/** Of `sent` kobolds in this gear, how many fall at this share (those in gear at gearLoss of it): by grade, and those with none. */
export function fallen(sent: number, gear: Gear, share: number): { gear: Gear; none: number; total: number } {
  const counts = shareOut([...GRADES.map((g): [number, number] => [gear[g], share * TUNING.gearLoss]), [sent - countGear(gear), share]]);
  const out = noGear();
  GRADES.forEach((g, i) => (out[g] = nth(counts, i)));
  return { gear: out, none: nth(counts, GRADES.length), total: counts.reduce((a, n) => a + n, 0) };
}

/** Set `share` of these sets aside for mending. Returns the ones still ready, and how many aren't. */
export function damageGear(state: GameState, sets: Gear, share: number): { ready: Gear; damaged: number } {
  // with no workshop to mend it, nothing is set aside
  if (!unlocked(state, 'crafter')) return { ready: sets, damaged: 0 };
  const ready = noGear();
  let damaged = 0;
  const counts = shareOut(GRADES.map((g) => [sets[g], share]));
  for (const [i, g] of GRADES.entries()) {
    const n = nth(counts, i);
    state.mending.sets[g] += n;
    ready[g] = sets[g] - n;
    damaged += n;
  }
  return { ready, damaged };
}

/** "12 sets of gear need mending." for the end of a fight's line, or nothing. */
export function mendingWords(n: number): string {
  return n ? ` ${n} set${n === 1 ? '' : 's'} of gear need${n === 1 ? 's' : ''} mending.` : '';
}

/** Raid boosts: research, gifts, the egg, the war chief, keepsakes. */
export function raidBoost(state: GameState): number {
  return (
    (1 + giftBonus(state, 'tough-hides', TUNING.gifts.toughPower)) *
    mult(state, 'raidPower') *
    eggRaid(state) *
    warRaid(state) *
    keepsakeMult(state, 'raid')
  );
}

export function raidPower(state: GameState, sent: number, gear = gearSent(state, sent), trained = trainedSent(state, sent)): number {
  return (dragonPower(state) + bandMight(state, sent, gear, trained)) * raidBoost(state);
}

/** What `sent` kobolds are worth with no dragon: the terrors' tunnels are too small for it. */
export function bandPower(state: GameState, sent: number, gear = gearSent(state, sent), trained = trainedSent(state, sent)): number {
  return bandMight(state, sent, gear, trained) * raidBoost(state);
}

/** What a raid would do, known before it goes. */
export interface RaidOdds {
  power: number;
  /** Their power ÷ ours. */
  odds: number;
  /** As strong as them or more: the place is beaten. */
  beats: boolean;
  /** Too weak to be sent at all, and the strength it takes to go. */
  tooWeak: boolean;
  need: number;
  /** Share of the loot it can take, before what it can carry. */
  loot: number;
  /** Share of the kobolds without gear lost (those with gear lose less). */
  lossShare: number;
  /** Losses in an even fight, which lossShare follows from (marginLoss). */
  lossK: number;
  /** Kobolds lost. */
  lost: number;
  /** Kobolds in gear who fall, and their gear with them unless a Forge dragon made it. */
  lostGeared: number;
  geared: number;
  gear: Gear;
  /** The dragon comes home hurt, and how long it rests. */
  hurt: boolean;
  restHours: number;
}

export type FightResult = 'rout' | 'beaten back' | 'narrow win' | 'clean win' | 'crushing win';

/** A result as a noun, after "it was" or in brackets: "a rout", "a loss", "a narrow win". */
export function resultWords(r: FightResult): string {
  return r === 'beaten back' ? 'a loss' : aOrAn(r);
}

export function fightResult(margin: number): FightResult {
  if (margin < C.hurtBelow) return 'rout';
  if (margin < 1) return 'beaten back';
  if (margin < 1.25) return 'narrow win';
  if (margin < 2) return 'clean win';
  return 'crushing win';
}

/** At this margin (our strength ÷ theirs), do we win? At equal strength, yes. */
export function beats(margin: number): boolean {
  return margin >= 1 - 1e-9;
}

/** Share of the loot a raid can take: lootAtWeakest at the weakest that can go, lootAtEven at equal strength, all of it a little further on. */
export function lootShare(margin: number): number {
  if (beats(margin)) return Math.max(C.lootAtEven, Math.min(1, C.lootAtEven + C.lootPerMargin * (margin - 1)));
  const up = Math.max(0, (margin - C.weakest) / (1 - C.weakest));
  return C.lootAtWeakest + (C.lootAtEven - C.lootAtWeakest) * up;
}

/** Share of the kobolds without kit lost: lossK ÷ margin² when ahead, lossK ÷ margin when behind. */
export function marginLoss(lossK: number, margin: number): number {
  const m = Math.max(0.05, margin);
  return Math.min(0.95, beats(m) ? lossK / m ** 2 : lossK / m);
}

/** Hours the dragon rests after a raid at this margin: longer when it comes home hurt. */
export function raidRest(margin: number): number {
  return margin < C.hurtBelow ? TUNING.hurtRestHours * Math.max(1, 1 / Math.max(0.1, margin)) : TUNING.raidRestHours;
}

/** Losses in an even fight, after everything that cuts them. */
export function evenLoss(state: GameState): number {
  return TUNING.raidLossBase * cutDeaths(state, mult(state, 'raidLoss') * (1 - giftBonus(state, 'tough-hides')));
}

/** Sets of gear lost with the kobolds who fell in them: a Forge dragon's gear often survives the one wearing it. */
function gearFallen(state: GameState, fell: Gear): Gear {
  const out = noGear();
  const share = hasTrueForm(state, 'forge') ? TUNING.trueForms.forgeGearLost : 1;
  shareOut(GRADES.map((g) => [fell[g], share])).forEach((n, i) => (out[nth(GRADES, i)] = n));
  return out;
}

export function raidOdds(state: GameState, target: TargetDef, sent: number): RaidOdds {
  const gear = gearSent(state, sent);
  const power = (target.guarded ? bandPower : raidPower)(state, sent, gear, trainedSent(state, sent));
  const theirs = targetPower(state, target);
  const ratio = power / Math.max(1e-9, theirs);
  // a secret in the terrors can't be split, so there's no grabbing some of it
  const weakest = target.guarded ? 1 : C.weakest;
  const lossK = evenLoss(state);
  const lossShare = marginLoss(lossK, ratio);
  const fell = fallen(sent, gear, lossShare);
  return {
    power,
    odds: theirs / Math.max(1e-9, power),
    beats: beats(ratio),
    tooWeak: ratio < weakest - 1e-9,
    need: weakest * theirs,
    loot: lootShare(ratio),
    lossShare,
    lossK,
    lost: fell.total,
    lostGeared: countGear(gearFallen(state, fell.gear)),
    geared: countGear(gear),
    gear,
    hurt: !target.guarded && ratio < C.hurtBelow,
    restHours: raidRest(ratio),
  };
}

const R = TUNING.raids;

/** Wins at a place this run. */
export function winsAt(state: GameState, id: string): number {
  return state.dragon.wins[id] ?? 0;
}

/** A place's defenses now: they build up after every win there. */
export function targetPower(state: GameState, target: TargetDef): number {
  return target.power * deepScale(state, target) * R.defenseGrowth ** winsAt(state, target.id);
}

/** How much more a place has to lose now than the first time. */
export function lootMult(state: GameState, target: TargetDef): number {
  return Math.min(R.lootCap, R.lootGrowth ** winsAt(state, target.id));
}

/** Its loot now. */
export function targetLoot(state: GameState, target: TargetDef): TargetDef['loot'] {
  const m = lootMult(state, target) * deepScale(state, target);
  return Object.fromEntries(Object.entries(target.loot).map(([k, n]) => [k, Math.round((n ?? 0) * m)]));
}

/** Hours there and back: a bigger dragon flies faster. */
export function tripHours(state: GameState, target: TargetDef): number {
  const f = Math.max(R.minTrip, Math.min(1, (R.fromSize / Math.max(1, state.dragon.size)) ** R.speedPower));
  // the war camp: raids come home sooner
  // the sky peak reaches twice as far; the eyrie, Storm-born and a Storm dragon bring raids home sooner
  const sky = siteIs(state, 'sky-peak') ? TUNING.sites.skyTrips : 1;
  const storm = hasTrueForm(state, 'storm') ? TUNING.trueForms.stormTrips : 1;
  return (
    target.hours *
    f *
    (1 - warCampCut(state)) *
    (1 - eyrieCut(state)) *
    (1 - adaptBonus(state, 'storm-born')) *
    sky *
    storm *
    (hasStat(state, 'swift') ? TUNING.dragons.kinds.swift : 1) *
    mult(state, 'raidTrip')
  );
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
  if (challengeOn(state, 'unhurt')) return 'No raids: nobody gets hurt this run.';
  if (!placeFound(state, target.id)) return 'Nobody knows the way there yet.';
  const reach = reachBlocked(state, target);
  if (reach) return reach;
  if (d.raid) return 'The dragon is away raiding.';
  if (state.moot.feast) return 'The dragon is hosting a moot.';
  if (t < d.restUntil) return 'The dragon is resting.';
  if (d.why === 'hungry') return "The dragon is hungry: it won't raid until there is meat for it. Put more herders in the animal pens.";
  if (t < (d.cooldowns[target.id] ?? 0)) return 'They are still watching the skies there.';
  return null;
}

/** Up to `sent` idle kobolds take their gear and go, back at `until`. How it goes is fixed as they leave. */
export function bandLeaves(state: GameState, target: TargetDef, sent: number, until: number): RaidState {
  const n = Math.max(0, Math.min(Math.floor(sent), state.idle));
  const o = raidOdds(state, target, n);
  const trained = trainedSent(state, n);
  state.idle -= n;
  // gear is wanted for everyone out at once: a band in the terrors and one with the dragon
  state.craft.band = Math.max(state.craft.band, n + raidersOut(state));
  state.gear = lessGear(state.gear, o.gear);
  state.trained -= trained;
  return {
    target: target.id,
    until,
    sent: n,
    geared: o.geared,
    gear: o.gear,
    trained,
    lossK: o.lossK,
    odds: o.odds,
  };
}

/** Send the dragon, with `sent` kobolds from Idle. A raid that's too weak stays home. */
export function sendRaid(state: GameState, id: string, sent: number, t: number): boolean {
  const target = targetDef(id);
  if (!target || raidBlocked(state, target, t)) return false;
  if (raidOdds(state, target, Math.max(0, Math.min(Math.floor(sent), state.idle))).tooWeak) return false;
  state.dragon.raid = bandLeaves(state, target, sent, t + tripHours(state, target) * HOUR * 1000);
  state.dragon.why = 'away';
  return true;
}

export interface BandHome {
  /** They were at least as strong as the place: it's beaten. */
  won: boolean;
  margin: number;
  lost: number;
  lostGeared: number;
  /** Kobolds who came home. */
  home: number;
  /** For the last raid's record: gear needing mending, if any. */
  mended: { damaged?: number };
  /** The end of the chronicle line: who didn't come back, and what needs mending. */
  tail: string;
}

/** The band comes home, from a dragon's raid or one of their own: who won, by how much, who was lost and what needs mending. */
export function bandHome(state: GameState, raid: RaidState, target: TargetDef, t: number, rand: () => number, lines: string[]): BandHome {
  // strength settles it, as the panel said when they left. A dragon's raid under way from before there was a weakest
  // that could go counts as that.
  const ratio = 1 / Math.max(1e-9, raid.odds);
  const margin = target.guarded ? ratio : Math.max(C.weakest, ratio);
  const won = beats(margin);
  const fell = fallen(raid.sent, raid.gear, marginLoss(raid.lossK ?? evenLoss(state), margin));
  let lost = 0;
  const dead = noGear();
  for (const g of [...GRADES, 'none'] as const) {
    for (let i = 0; i < (g === 'none' ? fell.none : fell.gear[g]); i++) {
      const cause = pickCause(target.fears, rand);
      const saved = kogoatStare(state, cause, t);
      if (saved) {
        lines.push(saved);
        continue;
      }
      lost++;
      if (g !== 'none') dead[g]++;
      const line = recordDeath(state, cause, target.name, t);
      if (line) lines.push(line);
    }
  }
  const gone = gearFallen(state, dead);
  const back = lessGear(raid.gear, gone);
  const lostGeared = countGear(gone);
  const home = raid.sent - lost;
  state.idle += home;
  const { ready, damaged } = damageGear(state, back, damageShare(margin));
  for (const g of GRADES) state.gear[g] += ready[g];
  // the trained come home in the same share as everyone else
  if (raid.trained && raid.sent) state.trained += raid.trained * (home / raid.sent);
  const mended = damaged ? { damaged } : {};
  const losses = lost
    ? ` ${lost} of the ${raid.sent} kobolds who went didn't come back.`
    : raid.sent
      ? ` All ${raid.sent} kobolds came home.`
      : '';
  return { won, margin, lost, lostGeared, home, mended, tail: `${losses}${mendingWords(damaged)}` };
}

/** The dragon comes home: loot, losses, and maybe a hurt dragon. Everything else a raid can bring hangs on beating the place. */
export function raidReturn(state: GameState, t: number, rand: () => number): { lines: string[]; died: number } {
  const out = { lines: [] as string[], died: 0 };
  const raid = state.dragon.raid;
  if (!raid) return out;
  state.dragon.raid = null;
  const target = targetDef(raid.target) ?? nth(TARGETS, 0);
  const { won, margin, lost, lostGeared, home, mended, tail } = bandHome(state, raid, target, t, rand, out.lines);
  out.died = lost;
  state.dragon.raided[target.id] = (state.dragon.raided[target.id] ?? 0) + 1;
  const loot = takeLoot(state, target, rand, lootShare(margin), carryWeight(state, home, raid.geared - lostGeared));
  const hurt = margin < C.hurtBelow;
  state.dragon.restUntil = t + raidRest(margin) * HOUR * 1000;
  state.dragon.lastRaid = { target: target.id, at: t, won, loot, hurt, sent: raid.sent, lost, ...mended };
  if (won) {
    state.dragon.wins[target.id] = winsAt(state, target.id) + 1;
    const rec = state.oddities['raid-banners'];
    if (rec) rec.count++;
    else state.oddities['raid-banners'] = { count: 1, firstAt: t };
    out.lines.push(`${WIN_LINE[fightResult(margin)] ?? 'The dragon'} came back from the ${placeName(target)} with ${loot}.${tail}`);
    const knew = state.legacy.beaten.includes(TUNING.alloys.mithrilFrom);
    out.lines.push(...noteRaidWin(state, target.id, t));
    if (!knew && target.id === TUNING.alloys.mithrilFrom) out.lines.push(MITHRIL_LEARNED);
    out.lines.push(...bringDust(state, target));
    out.lines.push(...findNext(state, target.id));
    out.lines.push(...loreFromRaid(state, target.id, t, rand));
    out.lines.push(...addPride(state, target));
  } else {
    out.lines.push(
      `The dragon grabbed what it could from the ${placeName(target)} and ran: ${loot}.${hurt ? ' It came home hurt and needs to rest.' : ''}${tail}`,
    );
  }
  // they rebuild: longer the more often they've been hit
  state.dragon.cooldowns[target.id] = t + rebuildHours(state, target) * HOUR * 1000;
  if (won && winsAt(state, target.id) > 1) out.lines.push(pick(REBUILT, rand).replace('{place}', placeName(target)));
  return out;
}

const REBUILT = [
  'The {place} is already rebuilding. Bigger, this time. With a fence.',
  'Word is the {place} has hired more guards. And bought more of everything.',
  'The {place} is putting up a wall. Behind it, they are putting up a bigger treasury.',
  'The {place} has started keeping a lookout. The lookout has started keeping a lot of coins.',
];

/** Weight the dragon carries home for each pace of it. */
export function dragonCarry(state: GameState): number {
  return hasStat(state, 'strong') ? TUNING.dragons.kinds.strong : C.dragonCarry;
}

/** Weight the raid can carry home: the dragon, and every kobold who came back (less if in kit). */
export function carryWeight(state: GameState, home: number, geared: number): number {
  const g = Math.max(0, Math.min(home, geared));
  return state.dragon.size * dragonCarry(state) + ((home - g) * C.koboldCarry + g * C.kitCarry) * backsCarry(state);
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
  let noRoom = 0;
  const loot = targetLoot(state, target);
  const D = TUNING.depths;
  for (const k of LOOT_ORDER) {
    const found = Math.floor((loot[k] ?? 0) * share);
    // eggs the warren has no room for stay where they were, and weigh nothing
    const n = k === 'eggs' ? Math.min(found, eggRoom(state)) : found;
    if (n < found) noRoom = found - n;
    if (!n) continue;
    // the Depths' loot: giant-forged arms are as good as adamantite, eggs hatch if there's a bed or wait for one, oil goes in the lamps
    if (k === 'arms' || k === 'eggs' || k === 'oil' || k === 'wood' || k === 'greens') {
      const w = lootWeight(k);
      const lift = Math.min(n, Math.floor(left / w));
      if (lift < n) heavy = true;
      if (lift <= 0) continue;
      left -= lift * w;
      if (k === 'arms') {
        state.gear.adamantite += lift;
        parts.push(`${lift} set${lift === 1 ? '' : 's'} of giant-forged arms`);
      } else if (k === 'eggs') {
        const { hatched, kept } = bringEggs(state, lift);
        const how = !kept
          ? 'hatched on the way home'
          : !hatched
            ? 'waiting for a bed'
            : `${hatched} hatched on the way home, ${kept} waiting for a bed`;
        parts.push(`${lift} kobold egg${lift === 1 ? '' : 's'} (${how})`);
      } else if (k === 'oil') {
        const got = Math.min(lift, Math.max(0, D.oilCap - state.oil));
        state.oil += got;
        if (got > 0) parts.push(`${formatAmount(got)} lantern oil`);
      } else {
        const got = Math.floor(store(state, k, lift));
        if (got > 0) parts.push(`${formatAmount(got)} ${k === 'wood' ? 'mushroom wood' : k}`);
      }
      continue;
    }
    if (k === 'gems') {
      let worth = n;
      let count = 0;
      // gems worth up to the loot's value, biggest that fit first
      for (let guard = 0; guard < 200 && worth > nth(GEMS, 0).value; guard++) {
        if (left < C.weight.gem) {
          heavy = true;
          break;
        }
        const fit = GEMS.filter((g) => g.value <= worth);
        const g = pick(fit, rand);
        if (!gemFits(state)) {
          full = true;
          break;
        }
        addGem(state, g.id);
        worth -= g.value;
        left -= C.weight.gem;
        count++;
      }
      if (count) parts.push(`${count} gem${count === 1 ? '' : 's'}`);
      continue;
    }
    const w = lootWeight(k);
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
  return (
    (parts.join(', ') || 'nothing much') +
    (heavy ? ' (all it could carry; the rest was too heavy)' : '') +
    (full ? ' (the lair was too full for the rest, so it was left behind)' : '') +
    (noRoom
      ? ` (${noRoom.toLocaleString('en-US')} kobold egg${noRoom === 1 ? '' : 's'} left behind: no bed to hatch into, and no room to wait)`
      : '')
  );
}

/**
 * What takeLoot would bring home of each thing, for the raid panel: the same
 * order and weights. Gems are in worth and count as weighing nothing, since
 * which ones they find is a surprise (they weigh next to nothing anyway).
 */
export function lootHome(state: GameState, target: TargetDef, share: number, carry: number): { loot: TargetDef['loot']; heavy: boolean } {
  const all = targetLoot(state, target);
  const loot: TargetDef['loot'] = {};
  let left = carry;
  let heavy = false;
  for (const k of LOOT_ORDER) {
    const found = Math.floor((all[k] ?? 0) * share);
    const n = k === 'eggs' ? Math.min(found, eggRoom(state)) : found;
    const w = lootWeight(k);
    const lift = w > 0 ? Math.min(n, Math.floor(left / w)) : n;
    if (lift < n) heavy = true;
    left -= lift * w;
    if (lift > 0) loot[k] = lift;
  }
  return { loot, heavy };
}

/** Best worth for its weight first. */
const LOOT_ORDER = ['platinum', 'gems', 'arms', 'gold', 'silver', 'copper', 'eggs', 'iron', 'oil', 'wood', 'greens'] as const;

/** Weight of one of these. Gems are counted in worth here, so none. */
function lootWeight(k: (typeof LOOT_ORDER)[number]): number {
  const D = TUNING.depths;
  if (k === 'gems') return 0;
  if (k === 'arms') return D.armsWeight;
  if (k === 'eggs') return D.eggWeight;
  if (k === 'oil' || k === 'wood' || k === 'greens') return D.storeWeight;
  return k === 'iron' ? C.weight.iron : C.weight.coin;
}

const formatAmount = (n: number) => Math.floor(n).toLocaleString('en-US');

const MITHRIL_LEARNED =
  'The dwarves left a recipe behind: mithril. A pinch of silver dust, some iron, and the hottest dragon you can find. Every warren can make it from now on.';

const WIN_LINE: Partial<Record<FightResult, string>> = {
  'narrow win': 'Bruised but winning, the dragon',
  'clean win': 'The dragon',
  'crushing win': 'Barely winded, the dragon',
};

/** Kobolds available to send: idle ones. */
export function canSend(state: GameState): number {
  return Math.min(state.idle, population(state));
}
