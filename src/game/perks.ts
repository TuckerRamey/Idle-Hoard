// Elder perks. An elder earns a perk on taking their seat and another every
// few days, up to a handful. Each time the player picks one of two, drawn
// from what suits that seat. Taskmaster stacks, so always taking it matches
// a plain, steady bonus. Every perk only changes the elder's own room.

import type { GameState, NamedKobold } from './state';
import { TUNING } from './tuning';
import { kindOf } from './data';
import { hasForm, perkCap } from './forms';
import { mult } from './research';

export interface PerkDef {
  id: string;
  name: string;
  text: string;
  /** Seats it can be offered for. */
  seats: string[];
  /** Can be taken more than once. */
  stacks?: boolean;
}

const WORK = ['fields', 'pens', 'grove', 'quarry', 'expedition', 'lab', 'shrine'];
const DUG = ['den', ...WORK];

export const PERKS: PerkDef[] = [
  {
    id: 'taskmaster',
    name: 'Taskmaster',
    text: `Their room or colony works ${Math.round(TUNING.perk.taskmaster * 100)}% better.`,
    seats: [...WORK, 'site'],
    stacks: true,
  },
  {
    id: 'sprawling',
    name: 'Sprawling',
    text: `The colony can grow ${Math.round(TUNING.colony.sprawling * 100)}% bigger.`,
    seats: ['site'],
    stacks: true,
  },
  { id: 'roomy', name: 'Roomy', text: `The room fits ${Math.round(TUNING.perk.roomy * 100)}% more workers.`, seats: WORK },
  { id: 'tunneler', name: 'Tunneler', text: `Diggers in this room dig ${Math.round(TUNING.perk.tunneler * 100)}% faster.`, seats: DUG },
  {
    id: 'thrifty',
    name: 'Thrifty',
    text: `Digging this room costs ${Math.round(TUNING.perk.thrifty * 100)}% less wood and stone.`,
    seats: DUG,
  },
  { id: 'snug', name: 'Snug', text: `The den sleeps ${Math.round(TUNING.perk.snug * 100)}% more.`, seats: ['den'], stacks: true },
  {
    id: 'light-eaters',
    name: 'Light eaters',
    text: `${Math.round(TUNING.perk.lightEaters * 100)}% greens saved on the kobolds working the fields.`,
    seats: ['fields'],
  },
  {
    id: 'careful-feeder',
    name: 'Careful feeder',
    text: `Knows just how much the grubs need, so they're fed ${Math.round(TUNING.perk.carefulFeeder * 100)}% fewer greens.`,
    seats: ['pens'],
  },
  {
    id: 'packer',
    name: 'Packer',
    text: `This room's store holds ${Math.round(TUNING.perk.packer * 100)}% more.`,
    seats: ['fields', 'pens', 'grove', 'quarry'],
  },
  {
    id: 'lucky',
    name: 'Lucky',
    text: `Explorers turn up oddities and gems ${Math.round(TUNING.perk.lucky * 100)}% more often.`,
    seats: ['expedition'],
  },
  {
    id: 'magpie',
    name: 'Magpie',
    text: `Explorers bring back ${Math.round(TUNING.perk.magpie * 100)}% more shinies.`,
    seats: ['expedition'],
  },
  {
    id: 'foreman',
    name: 'Foreman',
    text: `Kobolds on the discoveries mine ${Math.round(TUNING.perk.foreman * 100)}% faster.`,
    seats: ['expedition'],
    stacks: true,
  },
  {
    id: 'prospector',
    name: 'Prospector',
    text: `New discoveries hold ${Math.round(TUNING.perk.prospector * 100)}% more.`,
    seats: ['expedition'],
  },
  {
    id: 'steady-hands',
    name: 'Steady hands',
    text: `Lab mishaps happen ${Math.round(TUNING.perk.steadyHands * 100)}% less often.`,
    seats: ['lab'],
  },
  {
    id: 'quick-hands',
    name: 'Quick hands',
    text: `Crafts ${Math.round(TUNING.perk.quickHands * 100)}% faster.`,
    seats: ['crafter'],
    stacks: true,
  },
  {
    id: 'scrap-saver',
    name: 'Scrap saver',
    text: `Kits and gear take ${Math.round(TUNING.perk.scrapSaver * 100)}% less iron.`,
    seats: ['crafter'],
  },
];

export function perkDef(id: string): PerkDef | undefined {
  return PERKS.find((p) => p.id === id);
}

/** How many times the elder of `seat` has taken `perk`. */
export function perkCount(state: GameState, seat: string, perk: string): number {
  const k = state.named.find((x) => x.elderSince !== null && x.room === seat);
  return k ? k.perks.filter((p) => p === perk).length : 0;
}

/** Perks an elder has earned by now (one on taking the seat, then one every few days). */
export function perksEarned(k: NamedKobold, now: number, cap = TUNING.elderPerks): number {
  if (k.elderSince === null) return 0;
  const days = Math.max(0, now - k.elderSince) / 86_400_000;
  return Math.min(cap, 1 + Math.floor(days / TUNING.elderPerkDays));
}

/** Every perk that suits a seat. */
export function perksForSeat(seat: string): PerkDef[] {
  // a site room's elder learns the tricks of the starting room it stands in for
  const kind = seat.startsWith('site:') ? 'site' : kindOf(seat);
  return PERKS.filter((p) => p.seats.includes(kind));
}

export function perkChoices(k: NamedKobold): PerkDef[] {
  return perksForSeat(k.room).filter((p) => p.stacks || !k.perks.includes(p.id));
}

/** Put two perks in front of the player if the elder has earned one. Returns whether a new offer was made. */
export function offerPerk(k: NamedKobold, now: number, rand: () => number, cap = TUNING.elderPerks): boolean {
  if (k.offer.length || k.perks.length >= perksEarned(k, now, cap)) return false;
  const pool = perkChoices(k);
  if (!pool.length) return false;
  const a = pool.splice(Math.floor(rand() * pool.length) % pool.length, 1)[0];
  const b = pool.length ? pool[Math.floor(rand() * pool.length) % pool.length] : undefined;
  k.offer = b ? [a.id, b.id] : [a.id];
  return true;
}

/** The player picks one of the offered perks. */
export function choosePerk(state: GameState, id: number, perk: string): boolean {
  const k = state.named.find((x) => x.id === id);
  if (!k || k.elderSince === null || !k.offer.includes(perk)) return false;
  k.perks.push(perk);
  k.offer = [];
  return true;
}

// ---------- the Chief's perks ----------
// The Chief earns perks on the elders' clock, from when they took charge.
// Unlike an elder's, each one helps the whole warren a little. None repeat.

const CP = TUNING.chiefPerk;

export const CHIEF_PERKS: Omit<PerkDef, 'seats'>[] = [
  { id: 'rallying', name: 'Rallying', text: `All work goes ${Math.round(CP.rallying * 100)}% better.` },
  { id: 'haggler', name: 'Haggler', text: `Raids bring back ${Math.round(CP.haggler * 100)}% more loot.` },
  { id: 'big-talker', name: 'Big talker', text: `Kobolds arrive ${Math.round(CP.bigTalker * 100)}% faster.` },
  { id: 'scavenger', name: 'Scavenger', text: `The Chief scavenges ×${CP.scavenger} copper by hand.` },
  { id: 'hoard-proud', name: 'Hoard-proud', text: `Appeal +${CP.hoardProud}.` },
  { id: 'hard-taskmaster', name: 'Hard taskmaster', text: `Digging goes ${Math.round(CP.hardTaskmaster * 100)}% faster.` },
];

export function chiefPerkDef(id: string) {
  return CHIEF_PERKS.find((p) => p.id === id);
}

/** Has the Chief taken this perk? */
export function chiefHas(state: GameState, id: string): boolean {
  return !!state.chief?.perks?.includes(id);
}

/** How strong the Chief's perks are (1 = as listed; stronger with a Copper dragon). */
export function chiefPerkStrength(state: GameState): number {
  return (hasForm(state, 'copper') ? 1 + TUNING.forms.copperChief : 1) * mult(state, 'chiefPerks');
}

/** 1 + the perk's bonus if the Chief has it, else 1. */
export function chiefBonus(state: GameState, id: string, amount: number): number {
  return chiefHas(state, id) ? 1 + amount * chiefPerkStrength(state) : 1;
}

/** Perks the Chief has earned by now: one on taking charge, then one every few days. */
export function chiefPerksEarned(state: GameState, now: number): number {
  const c = state.chief;
  if (!c || c.since === undefined) return 0;
  const days = Math.max(0, now - c.since) / 86_400_000;
  return Math.min(perkCap(state), 1 + Math.floor(days / TUNING.elderPerkDays));
}

/** Put a few perks in front of the player if the Chief has earned one. Returns the chronicle line, or null. */
export function offerChiefPerk(state: GameState, now: number, rand: () => number): string | null {
  const c = state.chief;
  if (!c) return null;
  const taken = (c.perks ??= []);
  c.offer ??= [];
  if (c.offer.length || taken.length >= chiefPerksEarned(state, now)) return null;
  const pool = CHIEF_PERKS.filter((p) => !taken.includes(p.id));
  if (!pool.length) return null;
  const offer: string[] = [];
  while (offer.length < TUNING.chiefPerkChoices && pool.length)
    offer.push(pool.splice(Math.floor(rand() * pool.length) % pool.length, 1)[0].id);
  c.offer = offer;
  return taken.length
    ? "{chief} has picked up a new habit. Pick one on the Chief's card in the Kobolds tab."
    : "{chief} is settling in as Chief. Pick their first habit on the Chief's card in the Kobolds tab.";
}

/** The player picks one of the Chief's offered perks. */
export function chooseChiefPerk(state: GameState, perk: string): boolean {
  const c = state.chief;
  if (!c?.offer?.includes(perk)) return false;
  (c.perks ??= []).push(perk);
  c.offer = [];
  return true;
}
