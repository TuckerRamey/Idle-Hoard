// The Chief's perks. They earn one on taking charge and another every few
// days, up to a handful. Each one helps the whole warren a little. None
// repeat. (Elders have ways instead: ways.ts.)

import type { GameState } from './state';
import { TUNING } from './tuning';
import { hasForm, perkCap } from './forms';
import { mult } from './research';
import { take } from './dice';

export interface PerkDef {
  id: string;
  name: string;
  text: string;
}

const CP = TUNING.chiefPerk;

export const CHIEF_PERKS: PerkDef[] = [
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
  while (offer.length < TUNING.chiefPerkChoices && pool.length) offer.push(take(pool, rand).id);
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
