// Dragon kinds (plans/age-of-dragons.md): what an egg can hatch as, once a
// rival of that kind has been beaten in the Age of Dragons. Each kind has one
// stat for the whole run and its own colour. It has nothing to do with the
// forms a dragon grows into at Elder and Ancient, which still come as they do.

import type { GameState } from './state';
import { TUNING } from './tuning';

const K = TUNING.dragons.kinds;

export type KindStat = 'swift' | 'strong' | 'fierce' | 'lean' | 'shiny';

export interface KindDef {
  id: string;
  /** "copper dragon", after "a" or "an". */
  name: string;
  stat: KindStat;
  /** Its colour in the cave, painted over the dragon's own. */
  colour: string;
}

export const KINDS: KindDef[] = [
  { id: 'copper', name: 'copper dragon', stat: 'lean', colour: '#c8703a' },
  { id: 'silver', name: 'silver dragon', stat: 'swift', colour: '#b9c4d0' },
  { id: 'moss', name: 'moss dragon', stat: 'lean', colour: '#6f9a45' },
  { id: 'gold', name: 'gold dragon', stat: 'shiny', colour: '#e6b832' },
  { id: 'storm', name: 'storm dragon', stat: 'swift', colour: '#5573b8' },
  { id: 'forge', name: 'forge dragon', stat: 'fierce', colour: '#8a5148' },
  { id: 'hoard', name: 'hoard dragon', stat: 'strong', colour: '#a8863c' },
  { id: 'jade', name: 'jade dragon', stat: 'lean', colour: '#3fa98a' },
  { id: 'cloud', name: 'cloud dragon', stat: 'swift', colour: '#a3c6dc' },
  { id: 'magma', name: 'magma dragon', stat: 'fierce', colour: '#e0562a' },
  { id: 'platinum', name: 'platinum dragon', stat: 'strong', colour: '#d9dde6' },
  { id: 'rune-king', name: 'rune king', stat: 'swift', colour: '#8a66c9' },
  { id: 'ember-king', name: 'ember king', stat: 'fierce', colour: '#b5303a' },
  { id: 'sun', name: 'sun dragon', stat: 'fierce', colour: '#f2cf5a' },
  { id: 'jewelled', name: 'jewelled dragon', stat: 'shiny', colour: '#c95fa8' },
];

export function kindDef(id: string | null | undefined): KindDef | undefined {
  return id ? KINDS.find((k) => k.id === id) : undefined;
}

const pct = (x: number) => `${Math.round(Math.abs(1 - x) * 100)}%`;

export const STAT_NAMES: Record<KindStat, string> = { swift: 'Swift', strong: 'Strong', fierce: 'Fierce', lean: 'Lean', shiny: 'Shiny' };

export const STAT_TEXT: Record<KindStat, string> = {
  swift: `its raids take ${pct(K.swift)} less time.`,
  strong: `it carries ${K.strong} weight of loot a pace home, not ${TUNING.combat.dragonCarry}.`,
  fierce: `its might on a raid is ${pct(K.fierce)} higher.`,
  lean: `it eats ${pct(K.lean)} less.`,
  shiny: 'the hoard sparkles more around it. That is all.',
};

/** "Swift: its raids take 25% less time." */
export function statLine(k: KindDef): string {
  return `${STAT_NAMES[k.stat]}: ${STAT_TEXT[k.stat]}`;
}

/** What this run's dragon hatched as, or undefined for an ordinary one. */
export function kindOfDragon(state: GameState): KindDef | undefined {
  return kindDef(state.dragon.kind);
}

export function hasStat(state: GameState, stat: KindStat): boolean {
  return kindOfDragon(state)?.stat === stat;
}
