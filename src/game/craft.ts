// The workshop (plans/crafting.md): a room whose makers turn iron and wood
// into two lines of goods. Kits make discoveries safer; war gear makes
// fighters stronger and harder to kill. Each line is made up to a number to
// keep, then stops. The crafting elder leads: they're one of the makers and
// the whole crew works faster for having them, but it works without one too.

import { runedKnown } from './depths';
import { capacity, roomMult } from './economy';
import { CRAFTER } from './named';
import { perkCount } from './perks';
import { mult, unlocked } from './research';
import { forgeIronCut, forgeSpeed, inRoom, working } from './rooms';
import { adaptBonus } from './sites';
import type { CraftLine, GameState } from './state';
import { TUNING } from './tuning';

const C = TUNING.craft;

export const LINES: { id: CraftLine; name: string }[] = [
  { id: 'kits', name: 'Kits' },
  { id: 'gear', name: 'War gear' },
];

/** What the makers can make: each line's grades. */
export type Piece = 'kits' | 'gear' | 'runed';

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

/** War gear the warren has, counting what's out on a raid or being mended. */
function gearHeld(state: GameState): number {
  return Math.floor(state.gear) + Math.floor(state.runed) + toMend(state) + (state.dragon.raid?.geared ?? 0);
}

/** Damaged sets waiting to be mended. */
export function toMend(state: GameState): number {
  return state.mending.gear + state.mending.runed;
}

/** The grade the makers mend next (the best first), or null when nothing is damaged. */
export function mendingNow(state: GameState): 'gear' | 'runed' | null {
  return state.mending.runed >= 1 ? 'runed' : state.mending.gear >= 1 ? 'gear' : null;
}

/** Maker-hours to mend every damaged set. */
export function mendHours(state: GameState): number {
  const { gear, runed, work } = state.mending;
  return Math.max(0, C.mend * (gear * C.hours.gear + runed * C.hours.runed) - work);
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

/**
 * What a line makes next, or null when it's full. War gear is iron until
 * there are enough sets; then each iron set is swapped for a better one, if
 * the warren knows how.
 */
export function nextPiece(state: GameState, line: CraftLine): Piece | null {
  const keep = keepOf(state, line);
  if (held(state, line) < keep) return line;
  if (
    line === 'gear' &&
    keep > 0 &&
    runedKnown(state) &&
    state.gear >= 1 &&
    Math.floor(state.runed) + state.mending.runed + (state.dragon.raid?.runed ?? 0) < keep
  )
    return 'runed';
  return null;
}

/** Iron the workshop never touches. */
export function ironFloor(state: GameState): number {
  return state.craft.reserve * capacity(state, 'iron');
}

export type LineStatus =
  | { kind: 'off' }
  | { kind: 'full' }
  | { kind: 'waiting'; piece: Piece; short: 'iron' | 'wood'; by: number }
  | { kind: 'ready'; piece: Piece };

/** Is a line switched off, full, short of something, or ready to work on? */
export function lineStatus(state: GameState, line: CraftLine): LineStatus {
  if (!state.craft.lines[line].on) return { kind: 'off' };
  const piece = nextPiece(state, line);
  if (!piece) return { kind: 'full' };
  const c = craftCost(piece, state);
  const iron = c.iron + ironFloor(state) - state.res.iron;
  if (iron > 1e-9) return { kind: 'waiting', piece, short: 'iron', by: Math.ceil(iron) };
  const wood = c.wood - state.res.wood;
  if (wood > 1e-9) return { kind: 'waiting', piece, short: 'wood', by: Math.ceil(wood) };
  return { kind: 'ready', piece };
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
    m[grade] -= 1;
    state[grade] += 1;
  }
  return work;
}

/** `hours` of the crew's time (already slowed by food). */
export function craftStep(state: GameState, hours: number) {
  if (!(hours > 0) || !workshopOpen(state)) return;
  let work = mendStep(state, hours * craftRate(state));
  while (work > 0) {
    const line = workingOn(state);
    if (!line) return;
    const piece = nextPiece(state, line)!;
    const l = state.craft.lines[line];
    const need = Math.max(0, C.hours[piece] - l.work);
    if (work < need) {
      l.work += work;
      return;
    }
    // paid for as it's finished; work only goes in while there's enough for it
    work -= need;
    l.work = Math.max(0, l.work - C.hours[piece]);
    const c = craftCost(piece, state);
    state.res.iron -= c.iron;
    state.res.wood -= c.wood;
    if (piece === 'kits') state.kits += 1;
    else if (piece === 'gear') state.gear += 1;
    else {
      // the better set takes an iron one's place, and uses it up
      state.gear -= 1;
      state.runed += 1;
    }
  }
}
