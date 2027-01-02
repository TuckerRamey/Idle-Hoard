// Dragon forms. At Elder the dragon takes the form of the metal it ate most
// since Adult (plain meat counts as copper), and the form helps the warren for
// the rest of the run. Jewelled is a modifier on top of any form. The first
// time a form appears it goes in the bestiary, which every later run keeps.
// Each form also earns a rank of a gift; the line keeps those in a later step.

import { nth } from './dice';
import { METALS, type MetalId } from './data';
import type { GameState } from './state';
import { adaptLine, adaptRank, clashes, isAdaptation, maxAdaptRank, trueFormDef, type AdaptationId } from './sites';
import { TUNING } from './tuning';

export interface FormDef {
  id: string;
  name: string;
  /** What it does for this run. */
  text: string;
  /** The gift it earns a rank of. */
  gift: string;
}

const F = TUNING.forms;

export const DRAGON_FORMS: Record<MetalId, FormDef> = {
  copper: {
    id: 'copper',
    name: 'Copper dragon',
    text: `The Chief's habits are ${Math.round(F.copperChief * 100)}% stronger.`,
    gift: 'magpie-eyed',
  },
  silver: { id: 'silver', name: 'Silver dragon', text: `The shamans refine ×${F.silverRefine} as fast.`, gift: 'silver-tongued' },
  gold: { id: 'gold', name: 'Gold dragon', text: `Appeal +${F.goldAppeal}.`, gift: 'gold-hungry' },
  platinum: {
    id: 'platinum',
    name: 'Platinum dragon',
    text: 'The Chief can earn one more habit, and every elder can take up both ways of running their room.',
    gift: 'platinum-throated',
  },
};

export const JEWELLED: FormDef = { id: 'jewelled', name: 'Jewelled', text: `Gems turn up ×${TUNING.jewelledGems}.`, gift: 'sharp-eyed' };

export type GiftId = 'magpie-eyed' | 'silver-tongued' | 'gold-hungry' | 'platinum-throated' | 'sharp-eyed' | 'tough-hides';

/** Gifts: what a form leaves in the line. Every warren descended from one that had a gift starts with it. */
export const GIFTS: { id: GiftId; name: string; text: (x: number) => string }[] = [
  { id: 'magpie-eyed', name: 'Magpie-eyed', text: (x) => `explorers bring back ${pct(x)} more shinies` },
  { id: 'silver-tongued', name: 'Silver-tongued', text: (x) => `kobolds arrive ${pct(x)} faster` },
  { id: 'gold-hungry', name: 'Gold-hungry', text: (x) => `shamans refine ${pct(x)} faster` },
  { id: 'platinum-throated', name: 'Platinum-throated', text: (x) => `shamans need ${pct(x)} less metal for each piece` },
  { id: 'sharp-eyed', name: 'Sharp-eyed', text: (x) => `explorers find things ${pct(x)} faster` },
  { id: 'tough-hides', name: 'Tough hides', text: (x) => `raids lose ${pct(x)} fewer kobolds and hit ${pct(x / 3)} harder` },
];

function pct(x: number) {
  return `${Math.round(x * 100)}%`;
}

export function giftName(id: string): string {
  return GIFTS.find((g) => g.id === id)?.name ?? id;
}

export function isGift(id: string): id is GiftId {
  return GIFTS.some((g) => g.id === id);
}

/** The highest rank a gift can reach. */
export function maxGiftRank(id: GiftId): number {
  return TUNING.gifts[id].length;
}

/** This warren's rank in a gift (0 if the line doesn't carry it). */
export function giftRank(state: GameState, id: GiftId): number {
  return Math.min(maxGiftRank(id), state.legacy.bloodline[id] ?? 0);
}

/** A gift's bonus at this warren's rank (0 without it). */
export function giftBonus(state: GameState, id: GiftId, table: readonly number[] = TUNING.gifts[id]): number {
  const r = giftRank(state, id);
  return r ? nth(table, r - 1) : 0;
}

/** "Magpie-eyed 2: explorers bring back 30% more shinies". */
export function giftLine(id: GiftId, rank: number): string {
  const g = GIFTS.find((x) => x.id === id)!;
  return `${g.name} ${rank}: ${g.text(nth(TUNING.gifts[id], Math.min(rank, maxGiftRank(id)) - 1))}`;
}

/** Gifts earned this run that the line could keep: not already at their top rank. */
export function keepable(state: GameState): GiftId[] {
  return state.legacy.earned.filter(isGift).filter((g) => giftRank(state, g) < maxGiftRank(g));
}

/** Does keeping `keep` need another gift let go (the line is full)? */
export function needsDrop(state: GameState, keep: string | null): boolean {
  if (!keep || !isGift(keep) || state.legacy.bloodline[keep]) return false;
  return Object.keys(state.legacy.bloodline).filter(isGift).length >= TUNING.gifts.slots;
}

/** Adaptations earned this run that the line could keep: not already at their top rank. */
export function keepableAdapt(state: GameState): AdaptationId[] {
  // an adaptation that can't share the line with one it already carries can't be kept
  return state.legacy.earned
    .filter(isAdaptation)
    .filter((a) => adaptRank(state, a) < maxAdaptRank(a) && !clashes(state.legacy.bloodline, a));
}

/** Does keeping adaptation `keep` need another let go? */
export function needsDropAdapt(state: GameState, keep: string | null): boolean {
  if (!keep || !isAdaptation(keep) || state.legacy.bloodline[keep]) return false;
  return Object.keys(state.legacy.bloodline).filter(isAdaptation).length >= TUNING.adaptations.slots;
}

/**
 * The next warren's bloodline: this one's, plus the gift rank and the
 * adaptation rank picked at the send-off (each letting one go if the line is
 * full of that kind).
 */
export function inheritBloodline(state: GameState): Record<string, number> {
  const leg = state.legacy;
  const next = { ...leg.bloodline };
  const keep = leg.keep && keepable(state).includes(leg.keep as GiftId) ? (leg.keep as GiftId) : null;
  if (keep && (!needsDrop(state, keep) || (leg.drop && next[leg.drop] && isGift(leg.drop)))) {
    if (needsDrop(state, keep)) delete next[leg.drop!];
    next[keep] = Math.min(maxGiftRank(keep), (next[keep] ?? 0) + TUNING.gifts.inherit);
  }
  const ka = leg.keepAdapt && keepableAdapt(state).includes(leg.keepAdapt as AdaptationId) ? (leg.keepAdapt as AdaptationId) : null;
  if (ka && (!needsDropAdapt(state, ka) || (leg.dropAdapt && next[leg.dropAdapt] && isAdaptation(leg.dropAdapt)))) {
    if (needsDropAdapt(state, ka)) delete next[leg.dropAdapt!];
    next[ka] = Math.min(maxAdaptRank(ka), (next[ka] ?? 0) + TUNING.adaptations.inherit);
  }
  return next;
}

/** The form the dragon would take now: the metal it has eaten most hours of since Adult (plain meat counts as copper). */
export function formFromSeasoning(state: GameState): MetalId {
  const h = state.dragon.seasoned;
  let best: MetalId = 'copper';
  let most = (h.copper ?? 0) + (h.none ?? 0);
  for (const m of METALS) {
    const x = m === 'copper' ? most : (h[m] ?? 0);
    if (x > most) {
      best = m;
      most = x;
    }
  }
  return best;
}

export function hasForm(state: GameState, m: MetalId): boolean {
  return state.dragon.form === m;
}

/** "Jewelled gold dragon", "Copper dragon", or null before Elder (and not jewelled). */
export function formName(state: GameState, jewelled: boolean): string | null {
  // a true form is its own thing, jewelled or not
  const tf = trueFormDef(state.dragon.trueForm);
  if (tf) return tf.name;
  const f = state.dragon.form ? DRAGON_FORMS[state.dragon.form].name : null;
  if (!jewelled) return f;
  return f ? `Jewelled ${f.toLowerCase()}` : 'Jewelled';
}

/** Note a form or modifier in the bestiary and the run's gifts. Returns true the first time it's ever seen. */
/** The gift line a form or true form brings, at the rank the line would reach by keeping it. */
export function giftGain(state: GameState, id: GiftId): string {
  return `For the line to keep, if it chooses: ${giftLine(id, Math.min(maxGiftRank(id), giftRank(state, id) + 1))}.`;
}

const BESTIARY = 'A new entry in the bestiary: every warren after this one remembers what it taught.';

/** Queue the evolution window: what it became, and each thing gained, plainly, with its number. */
export function noteEvolution(state: GameState, title: string, gains: string[]) {
  state.evolved.push({ title, gains });
  if (state.evolved.length > 5) state.evolved.shift();
}

/** The Elder form's window. */
export function noteElder(state: GameState, def: FormDef, first: boolean) {
  noteEvolution(state, `The dragon is a ${def.name.toLowerCase()}`, [
    def.text,
    giftGain(state, def.gift as GiftId),
    ...(first ? [BESTIARY] : []),
  ]);
}

/** The jewelled hide's window. */
export function noteJewelled(state: GameState, jewelCount: number, first: boolean) {
  noteEvolution(state, "The dragon's hide is jewelled", [
    `Gems turn up ×${TUNING.jewelledGems} as often, from exploring and raids.`,
    `The ${jewelCount} jewels in its hide make the hoard shine +${Math.round(jewelCount * TUNING.jewelShine * 100)}% (each one +${Math.round(TUNING.jewelShine * 100)}%).`,
    giftGain(state, JEWELLED.gift as GiftId),
    ...(first ? [BESTIARY] : []),
  ]);
}

/** The true form's window. */
export function noteTrueForm(state: GameState, name: string, text: string, gift: GiftId, adaptation: AdaptationId, first: boolean) {
  noteEvolution(state, `The dragon is ${/^[AEIOU]/i.test(name) ? 'an' : 'a'} ${name.toLowerCase()}`, [
    text,
    giftGain(state, gift),
    `Also for the line to keep: ${adaptLine(adaptation, Math.min(maxAdaptRank(adaptation), adaptRank(state, adaptation) + 1))}.`,
    ...(first ? [BESTIARY] : []),
  ]);
}

export function recordForm(state: GameState, def: FormDef): boolean {
  const leg = state.legacy;
  if (!leg.earned.includes(def.gift)) leg.earned.push(def.gift);
  if (leg.bestiary.includes(def.id)) return false;
  leg.bestiary.push(def.id);
  return true;
}

/** How many perks the Chief can earn: one more with a Platinum dragon. */
export function perkCap(state: GameState): number {
  return TUNING.elderPerks + (hasForm(state, 'platinum') ? 1 : 0);
}
