// The workshop (plans/crafting.md): a room whose makers turn iron and wood
// into two lines of goods. Kits make discoveries safer; war gear makes
// fighters stronger and harder to kill. Each line is made up to a number to
// keep, then stops. The crafting elder leads: they're one of the makers and
// the whole crew works faster for having them, but it works without one too.
//
// Mithril and adamantite gear takes three steps: the makers stack a pile of
// iron, wood and dust in the lair, the dragon breathes on it, and the makers
// beat the metal into sets, each taking the place of a lesser one.
//
// When nothing needs mending and every line is full, off or short of
// something, the makers make pieces for the hoard instead (art.ts).

import { dustAt, fireBlocked, fireHolds, hotEnough, recipeKnown } from './alloys';
import { ART_KINDS, artCost, type ArtId, artKind, artMetal, artWorth, isMetal } from './art';
import { bedazzling, layerHours } from './pageant';
import { METALS, resourceDef, type TargetDef } from './data';
import { capacity, lairFree, rawHoardValue, roomMult } from './economy';
import { CRAFTER } from './named';
import { perkCount } from './perks';
import { mult, unlocked } from './research';
import { forgeIronCut, forgeSpeed, inRoom, working } from './rooms';
import { adaptBonus } from './sites';
import { type Alloy, ALLOYS, countGear, type CraftLine, type GameState, type Grade, GRADES } from './state';
import { TUNING } from './tuning';

const C = TUNING.craft;
const A = TUNING.alloys;

export const LINES: { id: CraftLine; name: string }[] = [
  { id: 'kits', name: 'Kits' },
  { id: 'gear', name: 'War gear' },
];

/** What the makers can make: kits, or a grade of war gear. */
export type Piece = 'kits' | Grade;

/** One bit of work: making a kit or an iron set outright, or stacking the pile, or beating its metal into a set. */
export interface Job {
  piece: Piece;
  step: 'make' | 'stack' | 'beat';
}

export function workshopOpen(state: GameState): boolean {
  return unlocked(state, 'crafter');
}

export function lineOpen(state: GameState, line: CraftLine): boolean {
  return workshopOpen(state) && (line === 'kits' || unlocked(state, 'gear'));
}

export function craftCost(piece: Piece, state?: GameState): { iron: number; wood: number } {
  const c = C.cost[piece];
  const save = state
    ? (1 - TUNING.perk.scrapSaver * perkCount(state, CRAFTER, 'scrap-saver')) *
      (piece !== 'kits' ? 1 - forgeIronCut(state) : 1) *
      mult(state, 'gearIron')
    : 1;
  return { iron: Math.ceil(c.iron * save), wood: c.wood };
}

/** Sets of one grade the warren has, counting those out on a raid or being mended. */
function heldOf(state: GameState, g: Grade): number {
  return Math.floor(state.gear[g]) + state.mending.sets[g] + (state.dragon.raid?.gear[g] ?? 0) + (state.explore.raid?.gear[g] ?? 0);
}

/** War gear the warren has, counting what's out on a raid or being mended. */
function gearHeld(state: GameState): number {
  return GRADES.reduce((n, g) => n + heldOf(state, g), 0);
}

/** Damaged sets waiting to be mended. */
export function toMend(state: GameState): number {
  return countGear(state.mending.sets);
}

/** The grade the makers mend next (the best first), or null when nothing is damaged. */
export function mendingNow(state: GameState): Grade | null {
  return GRADES.find((g) => state.mending.sets[g] >= 1) ?? null;
}

/** Maker-hours to mend every damaged set. */
export function mendHours(state: GameState): number {
  const { sets, work } = state.mending;
  return Math.max(0, C.mend * GRADES.reduce((n, g) => n + sets[g] * C.hours[g], 0) - work);
}

/** How many of a line the warren has. */
export function held(state: GameState, line: CraftLine): number {
  return line === 'kits' ? Math.floor(state.kits) : gearHeld(state);
}

/** What Auto keeps: a few kits, and a set for each guard and each of the biggest band sent raiding. */
export function autoKeep(state: GameState, line: CraftLine): number {
  return line === 'kits' ? C.autoKits : inRoom(state, 'watch') + Math.max(C.autoGear, state.craft.band);
}

/** How many of a line the workshop keeps. */
export function keepOf(state: GameState, line: CraftLine): number {
  const l = state.craft.lines[line];
  return l.auto ? autoKeep(state, line) : l.keep;
}

// ---------- the special metals ----------

/** Sets still wanted in this metal or better, past those there are and those in the pile. */
export function wanted(state: GameState, metal: Alloy): number {
  let n = keepOf(state, 'gear');
  for (const g of GRADES) {
    n -= heldOf(state, g);
    if (state.craft.pile?.metal === g) n -= state.craft.pile.sets;
    if (g === metal) break;
  }
  return Math.max(0, n);
}

/**
 * The metal war gear is working on: the pile's, or else the best one the
 * kobolds know, want, can heat and have dust for. If there's none, `short`
 * says what the best one still wanted lacks.
 */
export function metalNow(state: GameState): { metal: Alloy; short: 'dust' | 'heat' | null } | null {
  if (state.craft.pile) return { metal: state.craft.pile.metal, short: null };
  const list = ALLOYS.filter((m) => recipeKnown(state, m) && wanted(state, m) > 0);
  const hot = list.filter((m) => hotEnough(state, m));
  const ready = hot.find((m) => state.craft.dust[m] >= 1);
  if (ready) return { metal: ready, short: null };
  if (hot[0]) return { metal: hot[0], short: 'dust' };
  return list.length ? { metal: list[list.length - 1]!, short: 'heat' } : null;
}

/** Sets the pile is stacked to before the dragon breathes on it. */
export function pileFull(state: GameState, metal: Alloy): number {
  const stacked = state.craft.pile?.sets ?? 0;
  return Math.min(fireHolds(state.dragon.size, metal), stacked + Math.min(wanted(state, metal), state.craft.dust[metal]));
}

/** The worst sets ready to be swapped for this metal's, or null if there are none here. */
function swapFor(state: GameState, metal: Alloy): Grade | null {
  const worse = GRADES.slice(GRADES.indexOf(metal) + 1).reverse();
  return worse.find((g) => state.gear[g] >= 1) ?? null;
}

/** Are there any lesser sets at all, here, out raiding or being mended? */
function lesserHeld(state: GameState, metal: Alloy): boolean {
  return GRADES.slice(GRADES.indexOf(metal) + 1).some((g) => heldOf(state, g) > 0);
}

/** Is a metal's dust wanted? Enough for every set still to make, and a pinch spare. */
function dustWanted(state: GameState, metal: Alloy): boolean {
  return (
    lineOpen(state, 'gear') &&
    state.craft.lines.gear.on &&
    recipeKnown(state, metal) &&
    state.craft.dust[metal] < wanted(state, metal) + A.sparePinches * A.setsPerPinch
  );
}

/** The dust found next, out of the metals `from` allows: the best the dragon can heat, or failing that the easiest. */
function dustFor(state: GameState, from: (m: Alloy) => boolean): Alloy | null {
  const list = ALLOYS.filter((m) => from(m) && dustWanted(state, m));
  return list.find((m) => hotEnough(state, m)) ?? list[list.length - 1] ?? null;
}

/** The dust a win at this place would bring home now, or null. */
export function raidDust(state: GameState, target: TargetDef): Alloy | null {
  return dustFor(state, (m) => dustAt(target, m));
}

function addDust(state: GameState, metal: Alloy, pinches: number): string {
  const sets = pinches * A.setsPerPinch;
  state.craft.dust[metal] += sets;
  return `${pinches === 1 ? 'a pinch' : `${pinches} pinches`} of ${metal} dust, enough for ${sets} sets`;
}

/** A won raid brings dust for the metal war gear wants. Returns chronicle lines. */
export function bringDust(state: GameState, target: TargetDef): string[] {
  const metal = raidDust(state, target);
  return metal ? [`The raiders also brought back ${addDust(state, metal, A.winPinches)}.`] : [];
}

/** Now and then, while dust is wanted, the explorers' find is a pocket of it. Returns what they found, or null for an ordinary find. */
export function dustPocket(state: GameState, rand: () => number): string | null {
  const metal = dustFor(state, () => true);
  return metal && rand() < A.pocket ? addDust(state, metal, 1) : null;
}

/**
 * What a line works on next, or null when there's nothing to do. War gear is
 * iron until there are enough sets; then lesser sets are swapped for the best
 * metal the warren can make.
 */
export function nextJob(state: GameState, line: CraftLine): Job | null {
  const keep = keepOf(state, line);
  if (line === 'kits') return held(state, line) < keep ? { piece: 'kits', step: 'make' } : null;
  if (held(state, line) < keep) return { piece: 'iron', step: 'make' };
  const now = metalNow(state);
  if (!now || now.short) return null;
  const { metal } = now;
  const pile = state.craft.pile;
  if (pile?.stage === 'beat') return swapFor(state, metal) || !lesserHeld(state, metal) ? { piece: metal, step: 'beat' } : null;
  if (pile?.stage === 'fire') return null;
  return (pile?.sets ?? 0) < pileFull(state, metal) ? { piece: metal, step: 'stack' } : null;
}

/** Maker-hours a job takes. */
export function jobHours(job: Job): number {
  const h = C.hours[job.piece];
  return job.step === 'make' ? h : h * (job.step === 'stack' ? A.stackShare : 1 - A.stackShare);
}

/** Iron and wood a job uses. The pile's are paid as it's stacked, so beating the metal takes none. */
function jobCost(state: GameState, job: Job): { iron: number; wood: number } {
  return job.step === 'beat' ? { iron: 0, wood: 0 } : craftCost(job.piece, state);
}

/** Iron the workshop never touches. */
export function ironFloor(state: GameState): number {
  return state.craft.reserve * capacity(state, 'iron');
}

export type LineStatus =
  | { kind: 'off' }
  | { kind: 'full' }
  /** War gear only: the pile waits for the dragon, the metal for a set to swap, or the best metal for dust or heat. */
  | { kind: 'fire' | 'swap' }
  | { kind: 'metal'; metal: Alloy; short: 'dust' | 'heat' }
  | { kind: 'waiting'; job: Job; short: 'iron' | 'wood'; by: number }
  | { kind: 'ready'; job: Job };

/** Is a line switched off, full, short of something, or ready to work on? */
export function lineStatus(state: GameState, line: CraftLine): LineStatus {
  if (!state.craft.lines[line].on) return { kind: 'off' };
  const job = nextJob(state, line);
  if (!job) {
    if (line === 'kits') return { kind: 'full' };
    const pile = state.craft.pile;
    if (pile && pile.stage !== 'beat') return { kind: 'fire' };
    if (pile) return { kind: 'swap' };
    const now = metalNow(state);
    return now?.short ? { kind: 'metal', metal: now.metal, short: now.short } : { kind: 'full' };
  }
  const c = jobCost(state, job);
  const iron = c.iron ? c.iron + ironFloor(state) - state.res.iron : 0;
  if (iron > 1e-9) return { kind: 'waiting', job, short: 'iron', by: Math.ceil(iron) };
  const wood = c.wood - state.res.wood;
  if (wood > 1e-9) return { kind: 'waiting', job, short: 'wood', by: Math.ceil(wood) };
  return { kind: 'ready', job };
}

/** The lines in the order they're worked on: the starred one first. */
export function lineOrder(state: GameState): CraftLine[] {
  return LINES.map((l) => l.id)
    .filter((l) => lineOpen(state, l))
    .sort((a, b) => Number(b === state.craft.star) - Number(a === state.craft.star));
}

/** The line the makers are on now, or null if they're resting. */
export function workingOn(state: GameState): CraftLine | null {
  return lineOrder(state).find((l) => lineStatus(state, l).kind === 'ready') ?? null;
}

// ---------- hoard pieces ----------

/** Is a switched-on line held up for want of this? Then hoard pieces leave it alone. */
function lineShort(state: GameState, res: 'iron' | 'wood'): boolean {
  return lineOrder(state).some((l) => {
    const st = lineStatus(state, l);
    return st.kind === 'waiting' && st.short === res;
  });
}

/** What hoard pieces may use of a store: what's over the share left alone, and none that a line is waiting for. */
function spareFor(state: GameState, res: 'wood' | 'stone' | 'iron'): number {
  if (res !== 'stone' && lineShort(state, res)) return 0;
  return state.res[res] - state.craft.reserve * capacity(state, res);
}

/** The metal the next metal piece is made of: the one the hoard has the most worth of. Null once enough is shut away, or there's too little. */
function artMetalNow(state: GameState): ArtId | null {
  const { metalWorth, metalShare } = C.art;
  if (artMetal(state) + metalWorth > metalShare * rawHoardValue(state)) return null;
  const worth = (m: (typeof METALS)[number]) => state.res[m] * resourceDef(m).value!;
  const most = METALS.reduce((a, b) => (worth(b) > worth(a) ? b : a));
  return worth(most) >= metalWorth ? most : null;
}

/** Is there room on the hoard for it? A metal piece also frees the room its metal took. */
function artFits(state: GameState, id: ArtId): boolean {
  const freed = isMetal(id) ? artCost(id)[id]! / TUNING.hoardSpace.piecesPerPace : 0;
  return lairFree(state) + freed >= 1 / TUNING.hoardSpace.gemsPerPace;
}

/** The hoard piece that's next: the kinds take turns, skipping any there's too little for. Null if none can be made. */
export function nextArt(state: GameState): ArtId | null {
  const { on, turn } = state.craft.art;
  if (!on) return null;
  for (let i = 0; i < ART_KINDS.length; i++) {
    const kind = ART_KINDS[(turn + i) % ART_KINDS.length]!;
    const id = kind === 'metal' ? artMetalNow(state) : kind;
    if (!id || !artFits(state, id)) continue;
    const cost = artCost(id);
    if ((['wood', 'stone', 'iron'] as const).every((r) => !cost[r] || spareFor(state, r) >= cost[r] - 1e-9)) return id;
  }
  return null;
}

/** Is there sewing for the pageant to do, and the iron and wood for the next layer? It comes after every line, and before hoard pieces. */
export function sewingNext(state: GameState): boolean {
  const c = TUNING.dragons.pageant.layerCost;
  return workshopOpen(state) && bedazzling(state) && spareFor(state, 'iron') >= c.iron && spareFor(state, 'wood') >= c.wood;
}

/** Are the makers on the pageant outfit now? */
export function sewingNow(state: GameState): boolean {
  return !mendingNow(state) && !workingOn(state) && sewingNext(state);
}

/** The hoard piece the makers are on now, or null if they have something better to do, or nothing at all. */
export function artNow(state: GameState): ArtId | null {
  return mendingNow(state) || workingOn(state) || sewingNext(state) ? null : nextArt(state);
}

function finishArt(state: GameState, id: ArtId): string[] {
  const art = state.craft.art;
  const cost = artCost(id);
  for (const r of ['wood', 'stone', 'iron', ...METALS] as const) state.res[r] -= cost[r] ?? 0;
  const kind = artKind(id);
  // only the first of each kind in a run, or it would fill the chronicle
  const first = !(kind === 'metal' ? METALS.some((m) => art.made[m]) : art.made[id]);
  art.made[id] += 1;
  art.turn = (ART_KINDS.indexOf(kind) + 1) % ART_KINDS.length;
  state.totalEarned += artWorth(id) - (isMetal(id) ? C.art.metalWorth : 0);
  return first ? [FIRST_ART[kind]] : [];
}

const FIRST_ART: Record<(typeof ART_KINDS)[number], string> = {
  portrait: 'With nothing left to make, a maker painted a portrait of another maker. It has too many teeth. It went straight on the hoard.',
  idol: 'The makers carved a stone idol of the dragon. From behind it looks like the Chief. The dragon is keeping it anyway.',
  chalice: 'The makers hammered out an iron chalice. It leaks, so nobody is allowed to drink from it, so it must be treasure.',
  metal: 'The makers borrowed some of the hoard and gave it back fancier. The dragon counted it twice.',
};

export function setArtOn(state: GameState, on: boolean) {
  state.craft.art.on = on;
}

/** Maker-hours of work the whole crew does in an hour, before food. */
export function craftRate(state: GameState): number {
  return (
    working(state, CRAFTER) *
    roomMult(state, CRAFTER) *
    (1 + TUNING.perk.quickHands * perkCount(state, CRAFTER, 'quick-hands')) *
    (1 + forgeSpeed(state)) *
    (adaptBonus(state, 'lava-blooded') || 1) *
    (working(state, 'heat-forge') > 0 ? TUNING.depths.heatForge : 1)
  );
}

// ---------- the player's settings ----------

export function setLineOn(state: GameState, line: CraftLine, on: boolean) {
  state.craft.lines[line].on = on;
}

export function setLineAuto(state: GameState, line: CraftLine) {
  state.craft.lines[line].auto = true;
}

export function setStar(state: GameState, line: CraftLine) {
  if (lineOpen(state, line)) state.craft.star = line;
}

/** How far one press of − or + moves a number to keep: bigger steps for bigger numbers. */
function keepStep(n: number): number {
  return n < 10 ? 1 : n < 50 ? 5 : n < 200 ? 10 : n < 1000 ? 50 : 100;
}

/** Press − or + on a line's number to keep. It starts from the number shown, and turns Auto off. */
export function nudgeKeep(state: GameState, line: CraftLine, dir: 1 | -1) {
  const now = keepOf(state, line);
  const l = state.craft.lines[line];
  // going down from 50 steps like the forties do, so − undoes +
  const step = keepStep(dir > 0 ? now : now - 1);
  const to = dir > 0 ? (Math.floor(now / step) + 1) * step : (Math.ceil(now / step) - 1) * step;
  l.keep = Math.max(0, Math.min(C.keepMax, to));
  l.auto = false;
}

export function setIronReserve(state: GameState, share: number) {
  state.craft.reserve = snapReserve(share);
}

/** A share of the iron store, on one of the setting's steps. */
export function snapReserve(share: number): number {
  const v = Math.round(share / C.reserveStep) * C.reserveStep;
  return Math.max(0, Math.min(1, Math.round(v * 100) / 100));
}

// ---------- each step ----------

/** Mending comes before either line, whatever is switched off, and takes no materials. Returns the work left over. */
function mendStep(state: GameState, work: number): number {
  const m = state.mending;
  for (let grade = mendingNow(state); grade; grade = mendingNow(state)) {
    const need = Math.max(0, C.mend * C.hours[grade] - m.work);
    if (work < need) {
      m.work += work;
      return 0;
    }
    work -= need;
    m.work = 0;
    m.sets[grade] -= 1;
    state.gear[grade] += 1;
  }
  return work;
}

/** `hours` of the crew's time (already slowed by food). Returns the hoard pieces made, and chronicle lines. */
export function craftStep(state: GameState, hours: number): { pieces: number; lines: string[] } {
  const out = { pieces: 0, lines: [] as string[] };
  if (!(hours > 0) || !workshopOpen(state)) return out;
  let work = mendStep(state, hours * craftRate(state));
  while (work > 0) {
    const line = workingOn(state);
    if (!line && sewingNext(state)) {
      const m = state.moot;
      const need = Math.max(0, layerHours(state) - m.sewing);
      if (work < need) {
        m.sewing += work;
        return out;
      }
      work -= need;
      m.sewing = 0;
      m.layers += 1;
      state.res.iron -= TUNING.dragons.pageant.layerCost.iron;
      state.res.wood -= TUNING.dragons.pageant.layerCost.wood;
      if (m.layers === 1)
        out.lines.push(
          'The makers have sewn the first layer of sparkle onto the pageant outfit. It can be seen from the other end of the warren.',
        );
      continue;
    }
    if (!line) {
      // nothing better to do: a piece for the hoard, then look again
      const id = nextArt(state);
      if (!id) return out;
      const art = state.craft.art;
      const need = Math.max(0, C.art.hours[artKind(id)] - art.work);
      if (work < need) {
        art.work += work;
        return out;
      }
      work -= need;
      art.work = 0;
      out.pieces += 1;
      out.lines.push(...finishArt(state, id));
      continue;
    }
    const job = nextJob(state, line)!;
    const l = state.craft.lines[line];
    const need = Math.max(0, jobHours(job) - l.work);
    if (work < need) {
      l.work += work;
      return out;
    }
    // paid for as it's finished; work only goes in while there's enough for it
    work -= need;
    l.work = Math.max(0, l.work - jobHours(job));
    finish(state, job);
  }
  return out;
}

function finish(state: GameState, job: Job) {
  const c = jobCost(state, job);
  state.res.iron -= c.iron;
  state.res.wood -= c.wood;
  if (job.piece === 'kits') state.kits += 1;
  else if (job.piece === 'iron') state.gear.iron += 1;
  else if (job.step === 'stack') {
    state.craft.pile ??= { metal: job.piece, sets: 0, stage: 'stack', fire: A.fireHours };
    state.craft.pile.sets += 1;
    state.craft.dust[job.piece] -= 1;
  } else {
    // the better set takes a lesser one's place, and uses it up; metal left once there are none makes a set outright
    const old = swapFor(state, job.piece);
    const pile = state.craft.pile;
    if (!pile) return;
    if (old) state.gear[old] -= 1;
    state.gear[job.piece] += 1;
    pile.sets -= 1;
    if (pile.sets < 1) state.craft.pile = null;
  }
}

/** Is the pile as big as it's going to get? Full, or short of what the next set takes. */
export function pileReady(state: GameState): boolean {
  const pile = state.craft.pile;
  if (!pile || pile.sets < 1) return false;
  if (pile.sets >= pileFull(state, pile.metal)) return true;
  const c = craftCost(pile.metal, state);
  return state.res.iron < c.iron + ironFloor(state) || state.res.wood < c.wood;
}

/** `h` hours of the dragon at home: it breathes on a stacked pile until it's metal. A raid or a rest only pauses it. */
export function fireStep(state: GameState, h: number, t: number): string[] {
  const pile = state.craft.pile;
  if (!pile || pile.stage === 'beat') return [];
  if (pile.stage === 'stack') {
    if (!state.craft.lines.gear.on || !pileReady(state)) return [];
    pile.stage = 'fire';
  }
  if (fireBlocked(state, t)) return [];
  pile.fire -= h;
  if (pile.fire > 1e-9) return [];
  pile.fire = 0;
  pile.stage = 'beat';
  // only the first time it's made in a run, or it would fill the chronicle
  return heldOf(state, pile.metal) ? [] : [FIRST_FIRE[pile.metal]];
}

const FIRST_FIRE: Record<Alloy, string> = {
  mithril: 'The dragon breathed on the pile until it went white. It is mithril now. The Chief asked if the dragon could do soup.',
  adamantite:
    'The dragon breathed on the pile until it stopped being iron. It is adamantite now, and so is the shovel somebody left in it.',
};
