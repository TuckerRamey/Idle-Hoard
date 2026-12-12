// Sites (plan section 2): where the egg settles. The old cave is the game as
// it was. Each other site starts with its own rooms, changes a few rules, and
// has a goal. Finishing the goal earns a rank of the site's adaptation, which
// the line can keep like a gift. From era 2, a dragon that reaches Ancient on
// a site takes the true form that site and its metal form call for.

import { GEMS, type MetalId } from './data';
import { aOrAn } from './words';
import { gemFits, working } from './economy';
import { DRAGON_FORMS, giftName, noteTrueForm, type GiftId } from './forms';
import { mult, STARTING_TREE } from './research';
import type { GameState } from './state';
import { TUNING } from './tuning';
import { DEPTHS, depthDone, depthsOpen } from './depths';

export type AdaptationId = 'fire-hardened' | 'webbed-feet' | 'rune-marked' | 'lava-blooded' | 'storm-born' | 'darksight';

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
  /** A locked site: the line must carry this trait at `lockedRank` or more to settle here. */
  needs?: string;
  /** Work of a kind this many times as fast here, on top of its rooms' own rates. */
  res?: Partial<Record<'greens' | 'meat' | 'wood' | 'stone', number>>;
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
    rules: `Hot rock and ash. Ash gardens (fewer greens) and lava grubs (more meat). Digging ×${S.ventDig} as fast, but seams are ${Math.round((S.ventSeamDanger - 1) * 100)}% more dangerous.`,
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
    res: { wood: S.bogWood },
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
  // ---------- locked sites: the line has to carry a trait at rank 2 to settle here ----------
  {
    id: 'volcano',
    name: 'The volcano',
    era: 1,
    needs: 'fire-hardened',
    rules: `Ash gardens give half what they do at the vent, lava grubs ×${S.volcanoMeat}. Charcoal pits for wood, and an obsidian quarry that turns up quartz. Seams ×${S.volcanoSeams} as rich and ×${S.volcanoSeamDanger} as dangerous, and a quake every few days.`,
    goal: `Grow the dragon to ${S.volcanoGoalSize} paces.`,
    adaptation: 'lava-blooded',
    rooms: ['ash-garden', 'lava-grubs', 'charcoal-pits', 'obsidian-quarry', 'expedition'],
    res: { greens: S.volcanoGreens, meat: S.volcanoMeat },
  },
  {
    id: 'sky-peak',
    name: 'The sky peak',
    era: 1,
    needs: 'silver-tongued',
    rules: `Cliff gardens, and an eyrie instead of an expedition room. The den is cold: beds ×${S.skyBeds}. Kobolds arrive ×${S.skyArrivals} as fast, and the dragon reaches twice as far, so raids take half as long.`,
    goal: 'Beat the walled city.',
    adaptation: 'storm-born',
    rooms: ['cliff-gardens', 'pens', 'grove', 'quarry', 'eyrie'],
  },
  // ---------- below: the Depths (plan 6), opened by the Deep gate ----------
  {
    id: 'depths',
    name: 'The Depths',
    era: 3,
    rules: `Below everything. Nobody wanders in: the warren starts with ${TUNING.depths.foundingBand} kobolds and grows from its brood room. Greens ×${TUNING.depths.greens}, every danger ×${TUNING.depths.danger} and ×${TUNING.depths.dangerRise} more each depth down, kobolds eat ×${TUNING.depths.eatRise} more each depth, and no surface place can be raided. It never moves the line's eras or generations on.`,
    goal: `At each depth, grow the dragon (${TUNING.depths.goalSize} paces at depth 1, ${TUNING.depths.goalPerDepth} more a depth) and find the next stair down.`,
    adaptation: 'darksight',
    rooms: ['fields', 'pens', 'grove', 'quarry', 'expedition', 'brood'],
    res: { greens: TUNING.depths.greens },
  },
];

/**
 * Adaptations that can't share a line (plan section 2): sea kobolds and fire
 * kobolds, sky kobolds and deep kobolds. Gills and Darksight come with the sea
 * cave and the Depths, so for now this only stops what isn't built yet.
 */
export const CANT_SHARE: [string, string][] = [
  ['gills', 'lava-blooded'],
  ['storm-born', 'darksight'],
];

/** The adaptation a line with this bloodline can't take, because it carries the other of a pair. */
export function clashes(bloodline: Record<string, number>, id: string): string | null {
  for (const [a, b] of CANT_SHARE) {
    if (id === a && bloodline[b]) return b;
    if (id === b && bloodline[a]) return a;
  }
  return null;
}

export function siteDef(id: string): SiteDef {
  return SITES.find((x) => x.id === id) ?? SITES[0];
}

export function siteIs(state: GameState, id: string): boolean {
  return state.legacy.site === id;
}

/** Can a warren in `era` settle here? The vent also needs a metal form in the bestiary. */
export function siteOpen(state: GameState, id: string, era: number, bloodline?: Record<string, number>): boolean {
  const d = SITES.find((x) => x.id === id);
  if (!d) return false;
  if (era < d.era) return false;
  if (id === DEPTHS) return depthsOpen(state, era, bloodline ?? {});
  // a locked site: the next warren's line must carry its trait at rank 2
  if (d.needs) return (bloodline?.[d.needs] ?? 0) >= S.lockedRank;
  if (id === 'fire-vent') return state.legacy.bestiary.some((b) => b in DRAGON_FORMS);
  return true;
}

// ---------- adaptations ----------

const A = TUNING.adaptations;

export const ADAPTATIONS: { id: AdaptationId; name: string; site: string; text: (r: number) => string }[] = [
  {
    id: 'fire-hardened',
    name: 'Fire-hardened',
    site: 'fire-vent',
    text: (r) => `seams mined ${pct(A['fire-hardened'][r - 1])} faster and ${pct(A.fireDanger[r - 1])} safer`,
  },
  {
    id: 'webbed-feet',
    name: 'Webbed feet',
    site: 'drowned-bog',
    text: (r) => `${pct(A['webbed-feet'][r - 1])} greens saved and colonies send ${pct(A.webbedColonies[r - 1])} more`,
  },
  { id: 'rune-marked', name: 'Rune-marked', site: 'dwarf-ruin', text: (r) => `research ${pct(A['rune-marked'][r - 1])} faster` },
  { id: 'lava-blooded', name: 'Lava-blooded', site: 'volcano', text: (r) => `digging and crafting ×${A['lava-blooded'][r - 1]} as fast` },
  { id: 'darksight', name: 'Darksight', site: 'depths', text: (r) => `the Depths ${pct(A.darksight[r - 1])} less dangerous` },
  { id: 'storm-born', name: 'Storm-born', site: 'sky-peak', text: (r) => `raids come home ${pct(A['storm-born'][r - 1])} sooner` },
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
    case 'volcano':
      return state.dragon.size >= S.volcanoGoalSize - 1e-9;
    case 'sky-peak':
      return (state.dragon.wins['walled-city'] ?? 0) > 0;
    case 'depths':
      return depthDone(state);
    case 'dwarf-ruin':
      return STARTING_TREE.every((p) => state.research.done.includes(p.id));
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
  /** The metal form it grows from; 'jewelled' for any jewelled form; 'any' for any form (with a condition). */
  from: MetalId | 'jewelled' | 'any';
  text: string;
  gift: GiftId;
  adaptation: AdaptationId;
}

const TF = TUNING.trueForms;

export const TRUE_FORMS: TrueFormDef[] = [
  {
    id: 'sun',
    name: 'Sun dragon',
    site: 'fire-vent',
    from: 'gold',
    text: `The hoard shines ×${TF.sunShine}.`,
    gift: 'gold-hungry',
    adaptation: 'fire-hardened',
  },
  {
    id: 'forge',
    name: 'Forge dragon',
    site: 'fire-vent',
    from: 'copper',
    text: 'Raid gear lasts twice as long.',
    gift: 'tough-hides',
    adaptation: 'fire-hardened',
  },
  {
    id: 'jade',
    name: 'Jade dragon',
    site: 'drowned-bog',
    from: 'jewelled',
    text: `Colonies send home ×${TF.jadeColonies}.`,
    gift: 'sharp-eyed',
    adaptation: 'webbed-feet',
  },
  {
    id: 'moss',
    name: 'Moss dragon',
    site: 'drowned-bog',
    from: 'copper',
    text: `Greens ×${TF.mossGreens}.`,
    gift: 'magpie-eyed',
    adaptation: 'webbed-feet',
  },
  {
    id: 'rune-king',
    name: 'Rune king',
    site: 'dwarf-ruin',
    from: 'silver',
    text: 'Lab mishaps never kill anyone.',
    gift: 'silver-tongued',
    adaptation: 'rune-marked',
  },
  {
    id: 'hoard',
    name: 'Hoard dragon',
    site: 'dwarf-ruin',
    from: 'gold',
    text: `The lair holds ${Math.round((TF.hoardLair - 1) * 100)}% more.`,
    gift: 'gold-hungry',
    adaptation: 'rune-marked',
  },
  {
    id: 'magma',
    name: 'Magma dragon',
    site: 'volcano',
    from: 'platinum',
    text: `Seams are mined ×${TF.magmaSeams} as fast.`,
    gift: 'platinum-throated',
    adaptation: 'lava-blooded',
  },
  {
    id: 'ember-king',
    name: 'Ember king',
    site: 'volcano',
    from: 'gold',
    text: `Discoveries are ${Math.round((1 - TF.emberDanger) * 100)}% safer.`,
    gift: 'gold-hungry',
    adaptation: 'lava-blooded',
  },
  {
    id: 'storm',
    name: 'Storm dragon',
    site: 'sky-peak',
    from: 'silver',
    text: `Raids come home ${Math.round((1 - TF.stormTrips) * 100)}% sooner.`,
    gift: 'silver-tongued',
    adaptation: 'storm-born',
  },
  {
    id: 'cloud',
    name: 'Cloud dragon',
    site: 'sky-peak',
    from: 'any',
    text: `Oddities turn up ×${TF.cloudOddities} as often.`,
    gift: 'magpie-eyed',
    adaptation: 'storm-born',
  },
];

/** Raids this run that went badly (the Cloud dragon needs none). */
export function raidsLost(state: GameState): number {
  let n = 0;
  for (const [id, k] of Object.entries(state.dragon.raided)) n += Math.max(0, k - (state.dragon.wins[id] ?? 0));
  return n;
}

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
  return (
    (d.jewelled ? here.find((f) => f.from === 'jewelled') : undefined) ??
    here.find((f) => f.from === d.form) ??
    // the Cloud dragon: any form, if no raid went badly this run
    (raidsLost(state) === 0 ? here.find((f) => f.from === 'any') : undefined)
  );
}

// ---------- each step ----------

/** The site's goal, true forms at Ancient, and the haunting. */
export function sitesStep(state: GameState, h: number, rand: () => number): string[] {
  const out: string[] = [];
  const leg = state.legacy;
  const site = siteDef(leg.site);
  if (site.adaptation && !leg.earned.includes(site.adaptation) && goalMet(state)) {
    leg.earned.push(site.adaptation);
    out.push(
      `${site.name} has been tamed. The kobolds born here will carry a little of it: ${adaptName(site.adaptation)}, if the line keeps it.`,
    );
  }
  const d = state.dragon;
  if (d.form && !d.trueForm && d.size >= TUNING.ancientSize - 1e-9) {
    const tf = trueFormFor(state);
    if (tf) {
      d.trueForm = tf.id;
      for (const x of [tf.gift, tf.adaptation]) if (!leg.earned.includes(x)) leg.earned.push(x);
      const first = !leg.bestiary.includes(tf.id);
      if (first) leg.bestiary.push(tf.id);
      noteTrueForm(state, tf.name, tf.text, tf.gift, tf.adaptation, first);
      out.push(
        `The dragon has grown Ancient, and ${site.name.toLowerCase()} has changed it. It is ${aOrAn(tf.name.toLowerCase())} now. ${tf.text}${first ? ' A new entry for the bestiary. The kobolds will remember what it taught them in every warren after this one.' : ''} The line could keep ${giftName(tf.gift)} and ${adaptName(tf.adaptation)}.`,
      );
    }
  }
  if (leg.site === 'dwarf-ruin' && rand() < (h / S.spookHours) * mult(state, 'haunt')) {
    const line = spook(state);
    if (line) out.push(line);
  }
  if (leg.site === 'volcano') {
    if (rand() < h / S.quakeHours) {
      const [lo, hi] = S.quakeKills;
      let n = 0;
      for (let k = lo + Math.floor(rand() * (hi - lo + 1)); k > 0; k--) if (spook(state)) n++;
      state.losses.died += n;
      out.push(
        n
          ? `The volcano shook. The kobolds held on to the walls, and ${n === 1 ? 'one of them was' : `${n} of them were`} buried before anyone could dig them out.`
          : 'The volcano shook. Everyone held on to the walls, and the walls held on to everyone.',
      );
    }
    // the obsidian quarry turns up quartz now and then
    const q = state.rooms['obsidian-quarry'];
    if (q && !q.refit && rand() < working(state, 'obsidian-quarry') * S.obsidianQuartz * h && gemFits(state)) {
      state.gems.quartz = (state.gems.quartz ?? 0) + 1;
      state.totalEarned += GEMS[0].value;
    }
  }
  return out;
}

/** Site multipliers on a kind of work (the bog's wood, the volcano's greens and meat). */
export function siteRes(state: GameState, target: string): number {
  return siteDef(state.legacy.site).res?.[target as 'greens'] ?? 1;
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
  return "Something in the old ruin breathed on a kobold's neck. They ran for the surface and have not come back.";
}
