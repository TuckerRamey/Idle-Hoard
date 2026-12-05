// Sites (plan section 2): where the egg settles. The old cave is the game as
// it was. Each other site starts with its own rooms, changes a few rules, and
// has a goal. Finishing the goal earns a rank of the site's adaptation, which
// the line can keep like a gift. From era 2, a dragon that reaches Ancient on
// a site takes the true form that site and its metal form call for.

import type { MetalId } from './data';
import { DRAGON_FORMS, giftName, type GiftId } from './forms';
import { RESEARCH } from './research';
import type { GameState } from './state';
import { TUNING } from './tuning';

export type AdaptationId = 'fire-hardened' | 'webbed-feet' | 'rune-marked';

export interface SiteDef {
  id: string;
  name: string;
  /** The era a warren needs to settle here. */
  era: number;
  /** One line on how it's different. */
  rules: string;
  /** The goal, for the send-off and the Dragon tab. */
  goal: string;
  adaptation?: AdaptationId;
  /** The five rooms it starts with. */
  rooms: string[];
}

const S = TUNING.sites;

export const SITES: SiteDef[] = [
  {
    id: 'old-cave',
    name: 'The old cave',
    era: 0,
    rules: 'The cave the kobolds have always known. Nothing special, which is its own kind of comfort.',
    goal: '',
    rooms: ['fields', 'pens', 'grove', 'quarry', 'expedition'],
  },
  {
    id: 'fire-vent',
    name: 'The fire vent',
    era: 1,
    rules: `Hot rock and ash. Ash gardens (fewer greens) and lava grubs (more meat). Digging ×${S.ventDig} faster, but seams are ${Math.round((S.ventSeamDanger - 1) * 100)}% more dangerous.`,
    goal: `Grow the dragon to ${S.ventGoalSize} paces.`,
    adaptation: 'fire-hardened',
    rooms: ['ash-garden', 'lava-grubs', 'grove', 'quarry', 'expedition'],
  },
  {
    id: 'drowned-bog',
    name: 'The drowned bog',
    era: 2,
    rules: `Reed beds, frog ponds and mud pits. Wood ×${S.bogWood}, stone half as fast, exploring ${Math.round((S.bogExploreDanger - 1) * 100)}% more dangerous, and colony sites turn up ×${S.bogColonySites} as often.`,
    goal: `Found ${S.bogGoalColonies} colonies and grow the dragon to Adult.`,
    adaptation: 'webbed-feet',
    rooms: ['reed-beds', 'frog-ponds', 'grove', 'mud-pits', 'expedition'],
  },
  {
    id: 'dwarf-ruin',
    name: 'The dwarf ruin',
    era: 3,
    rules: `An old dwarf mine with iron in the walls, and iron seams ×${S.ruinIron} as common. It is haunted: lab mishaps ×${S.ruinMishaps}, and now and then a kobold is spooked off for good.`,
    goal: 'Finish the whole original research tree.',
    adaptation: 'rune-marked',
    rooms: ['fields', 'pens', 'grove', 'dwarf-mine', 'ruin-delving'],
  },
];

export function siteDef(id: string): SiteDef {
  return SITES.find((x) => x.id === id) ?? SITES[0];
}

export function siteIs(state: GameState, id: string): boolean {
  return state.legacy.site === id;
}

/** Can a warren in `era` settle here? The vent also needs a metal form in the bestiary. */
export function siteOpen(state: GameState, id: string, era: number): boolean {
  const d = SITES.find((x) => x.id === id);
  if (!d) return false;
  if (era < d.era) return false;
  if (id === 'fire-vent') return state.legacy.bestiary.some((b) => b in DRAGON_FORMS);
  return true;
}

// ---------- adaptations ----------

const A = TUNING.adaptations;

export const ADAPTATIONS: { id: AdaptationId; name: string; site: string; text: (r: number) => string }[] = [
  { id: 'fire-hardened', name: 'Fire-hardened', site: 'fire-vent', text: (r) => `seams mined ${pct(A['fire-hardened'][r - 1])} faster and ${pct(A.fireDanger[r - 1])} safer` },
  { id: 'webbed-feet', name: 'Webbed feet', site: 'drowned-bog', text: (r) => `kobolds eat ${pct(A['webbed-feet'][r - 1])} less and colonies send ${pct(A.webbedColonies[r - 1])} more` },
  { id: 'rune-marked', name: 'Rune-marked', site: 'dwarf-ruin', text: (r) => `research ${pct(A['rune-marked'][r - 1])} faster` },
];

function pct(x: number) {
  return `${Math.round(x * 100)}%`;
}

export function isAdaptation(id: string): id is AdaptationId {
  return ADAPTATIONS.some((a) => a.id === id);
}

export function adaptName(id: string): string {
  return ADAPTATIONS.find((a) => a.id === id)?.name ?? id;
}

export function maxAdaptRank(id: AdaptationId): number {
  return A[id].length;
}

export function adaptRank(state: GameState, id: AdaptationId): number {
  return Math.min(maxAdaptRank(id), state.legacy.bloodline[id] ?? 0);
}

/** A rank-table value for this warren's rank in `id` (0 without it). */
export function adaptBonus(state: GameState, id: AdaptationId, table: readonly number[] = A[id]): number {
  const r = adaptRank(state, id);
  return r ? table[r - 1] : 0;
}

export function adaptLine(id: AdaptationId, rank: number): string {
  const a = ADAPTATIONS.find((x) => x.id === id)!;
  return `${a.name} ${rank}: ${a.text(Math.min(rank, maxAdaptRank(id)))}`;
}

// ---------- goals ----------

function goalMet(state: GameState): boolean {
  switch (state.legacy.site) {
    case 'fire-vent':
      return state.dragon.size >= S.ventGoalSize - 1e-9;
    case 'drowned-bog':
      return state.colonies.sites.filter((x) => x.colony).length >= S.bogGoalColonies && state.dragon.size >= TUNING.adultSize - 1e-9;
    case 'dwarf-ruin':
      return RESEARCH.filter((p) => !p.fromRun && !p.later).every((p) => state.research.done.includes(p.id));
  }
  return false;
}

/** Has this warren finished its site's goal? */
export function goalDone(state: GameState): boolean {
  const a = siteDef(state.legacy.site).adaptation;
  return !!a && state.legacy.earned.includes(a);
}

// ---------- true forms ----------

export interface TrueFormDef {
  id: string;
  name: string;
  site: string;
  /** The metal form it grows from; 'jewelled' for any jewelled form. */
  from: MetalId | 'jewelled';
  text: string;
  gift: GiftId;
  adaptation: AdaptationId;
}

const TF = TUNING.trueForms;

export const TRUE_FORMS: TrueFormDef[] = [
  { id: 'sun', name: 'Sun dragon', site: 'fire-vent', from: 'gold', text: `The hoard shines ×${TF.sunShine}.`, gift: 'gold-hungry', adaptation: 'fire-hardened' },
  { id: 'forge', name: 'Forge dragon', site: 'fire-vent', from: 'copper', text: 'Raid gear lasts twice as long.', gift: 'tough-hides', adaptation: 'fire-hardened' },
  { id: 'jade', name: 'Jade dragon', site: 'drowned-bog', from: 'jewelled', text: `Colonies send home ×${TF.jadeColonies}.`, gift: 'sharp-eyed', adaptation: 'webbed-feet' },
  { id: 'moss', name: 'Moss dragon', site: 'drowned-bog', from: 'copper', text: `Greens ×${TF.mossGreens}.`, gift: 'magpie-eyed', adaptation: 'webbed-feet' },
  { id: 'rune-king', name: 'Rune king', site: 'dwarf-ruin', from: 'silver', text: 'Lab mishaps never kill anyone.', gift: 'silver-tongued', adaptation: 'rune-marked' },
  { id: 'hoard', name: 'Hoard dragon', site: 'dwarf-ruin', from: 'gold', text: `The lair holds ${Math.round((TF.hoardLair - 1) * 100)}% more.`, gift: 'gold-hungry', adaptation: 'rune-marked' },
];

export function trueFormDef(id: string | null | undefined): TrueFormDef | undefined {
  return TRUE_FORMS.find((f) => f.id === id);
}

export function hasTrueForm(state: GameState, id: string): boolean {
  return state.dragon.trueForm === id;
}

/** The true form this dragon would take at Ancient here, if any (jewelled first, then its metal). */
export function trueFormFor(state: GameState): TrueFormDef | undefined {
  const d = state.dragon;
  if (!d.form || state.legacy.era < TUNING.trueFormsFromEra) return undefined;
  const here = TRUE_FORMS.filter((f) => f.site === state.legacy.site);
  return (d.jewelled ? here.find((f) => f.from === 'jewelled') : undefined) ?? here.find((f) => f.from === d.form);
}

// ---------- each step ----------

/** The site's goal, true forms at Ancient, and the haunting. */
export function sitesStep(state: GameState, h: number, rand: () => number): string[] {
  const out: string[] = [];
  const leg = state.legacy;
  const site = siteDef(leg.site);
  if (site.adaptation && !leg.earned.includes(site.adaptation) && goalMet(state)) {
    leg.earned.push(site.adaptation);
    out.push(`${site.name} has been tamed. The kobolds born here will carry a little of it: ${adaptName(site.adaptation)}, if the line keeps it.`);
  }
  const d = state.dragon;
  if (d.form && !d.trueForm && d.size >= TUNING.ancientSize - 1e-9) {
    const tf = trueFormFor(state);
    if (tf) {
      d.trueForm = tf.id;
      for (const x of [tf.gift, tf.adaptation]) if (!leg.earned.includes(x)) leg.earned.push(x);
      const first = !leg.bestiary.includes(tf.id);
      if (first) leg.bestiary.push(tf.id);
      out.push(`The dragon has grown Ancient, and ${site.name.toLowerCase()} has changed it. It is a ${tf.name.toLowerCase()} now. ${tf.text}${first ? ' A new entry for the bestiary.' : ''} The line could keep ${giftName(tf.gift)} and ${adaptName(tf.adaptation)}.`);
    }
  }
  if (leg.site === 'dwarf-ruin' && rand() < h / S.spookHours) {
    const line = spook(state);
    if (line) out.push(line);
  }
  return out;
}

/** A crowd kobold runs off, from idle or the biggest crew. */
function spook(state: GameState): string | null {
  if (state.idle >= 1) state.idle -= 1;
  else {
    let best = '';
    for (const [room, n] of Object.entries(state.crews)) if (n >= 1 && (!best || n > state.crews[best])) best = room;
    if (!best) return null;
    state.crews[best] -= 1;
  }
  return 'Something in the old ruin breathed on a kobold\'s neck. They ran for the surface and have not come back.';
}


