// Heirlooms and the Chieftain's legacy boosts: the bonuses that carry from
// run to run. Each heirloom climbs copper, silver, gold and platinum, one tier
// for every milestone reached on its track. Every bonus here is a multiplier,
// read by the rules that need it; this file changes nothing on its own.

import { nth } from './dice';
import type { GameState } from './state';
import { TUNING } from './tuning';

export type Track = 'raids' | 'research' | 'size' | 'challenges' | 'crown';

export interface MilestoneDef {
  id: string;
  track: Track;
  name: string;
  /** Chronicle line when it's reached. */
  text: string;
}

export const TIER_NAMES = ['', 'Copper', 'Silver', 'Gold', 'Platinum'];

/**
 * Challenges: personal challenges the Chieftain sets, to learn to run the
 * warren when things aren't perfect (T, 1 Jan). None can be failed by
 * tripping over something: the game blocks what's forbidden, and only
 * "Give up" (or In a hurry's deadline) ends one.
 */
export const CHALLENGES: { id: string; name: string; flavour: string; rule: string; goal: string }[] = [
  {
    id: 'small-band',
    name: 'Small band',
    flavour:
      "An old chieftain once claimed to have raised a dragon with twenty kobolds and no room for more. The Chief thinks that's nonsense, and means to prove it, or at least find out.",
    rule: "The den can't be dug.",
    goal: 'Raise the dragon to Adult (200 paces).',
  },
  {
    id: 'peaceful',
    name: 'Peaceful hoard',
    flavour:
      'The villages have started getting really angry about the raids. What if the warren were peaceful instead? The Chief wants to see if it can be done.',
    rule: 'No raids, so no Age of Dragons.',
    goal: 'Raise the dragon to 250 paces.',
  },
  {
    id: 'copper-hearted',
    name: 'Copper-hearted',
    flavour:
      "What's so bad about copper? Copper is great. The Chief locks the shaman circle to prove a dragon can grow up on good honest copper.",
    rule: 'No shamans.',
    goal: 'Raise the dragon to Adult (200 paces).',
  },
  {
    id: 'unhurt',
    name: 'Nobody gets hurt',
    flavour: 'The Chief wants to see how a warren does when everyone stays somewhere safe. The kobolds are delighted.',
    rule: "Everything that could get a kobold killed is off: no raids, nobody works a find, the lab works carefully (research at half speed, and no mishap kills), and the volcano, the Depths and the Age of Dragons can't be picked.",
    goal: 'Raise the dragon to Adult (200 paces).',
  },
  {
    id: 'hurry',
    name: 'In a hurry',
    flavour:
      'The Chief bet another chieftain that this warren could take the market town in five days. The stakes were a very good hat. The Chief likes this hat.',
    rule: 'Five days.',
    goal: 'Beat the market town by the end of day 5.',
  },
  {
    id: 'unscientific',
    name: 'Unscientific',
    flavour:
      'Dragons just figure things out faster. The Chief wants to know if the kobolds can work it out on their own, so the dragon is told to keep its ideas to itself. It sulks.',
    rule: 'The dragon never teaches science.',
    goal: 'Raise the dragon to 150 paces.',
  },
];

/** Sites a Nobody gets hurt warren can't settle: they kill kobolds by themselves. */
export const UNSAFE_SITES = ['volcano', 'depths'];

/** Challenges with no raids. The Age of Dragons runs on them, so these stay out of it. */
export const RAIDLESS = ['peaceful', 'unhurt'];

const L = TUNING.legacy;

export const MILESTONES: MilestoneDef[] = [
  {
    id: 'raid:village',
    track: 'raids',
    name: 'Beat the village',
    text: "Among the village's loot was a copper-coloured egg the villagers had stolen from somewhere. The kobolds have opinions about stealing eggs.",
  },
  {
    id: 'raid:market-town',
    track: 'raids',
    name: 'Beat the market town',
    text: "The market town had been selling the egg's silver twin, one look at a time. Not anymore. The egg on the hoard turned silver to match.",
  },
  {
    id: 'raid:dwarf-hold',
    track: 'raids',
    name: 'Beat the dwarf hold',
    text: 'The dwarves had a ledger about the egg in their vault. Half of it was about gold. The egg turned gold out of spite.',
  },
  {
    id: 'raid:wizard-tower',
    track: 'raids',
    name: "Beat the wizard's tower",
    text: "The wizard's tower rang every bell it had. The egg on the hoard rang back, and turned platinum.",
  },
  {
    id: 'raid:kings-castle',
    track: 'crown',
    name: "Beat the king's castle",
    text: "The dragon came home wearing the old king's crown. It is far too small. Every heirloom on the hoard shines a little brighter for it.",
  },
  {
    id: 'research:tree',
    track: 'research',
    name: 'Finish every project in the starting tree in one run',
    text: 'The lab ran out of things to find out. A researcher wrote it all down in a notebook, then set the notebook on fire, then saved it.',
  },
  {
    id: 'research:gold-to-platinum',
    track: 'research',
    name: 'Finish Gold into platinum',
    text: 'The singed notebook got a new chapter, mostly about platinum and partly about eyebrows.',
  },
  {
    id: 'research:true-names',
    track: 'research',
    name: 'Finish True names of metal',
    text: 'The singed notebook now knows its own true name. It will not say what it is.',
  },
  {
    id: 'research:lore',
    track: 'research',
    name: `Finish Hoard lore ${L.loreRounds} times in one run`,
    text: 'The singed notebook is full. The researchers started writing on the covers.',
  },
  ...L.sizeMilestones.map((n, i) => ({
    id: `size:${n}`,
    track: 'size' as const,
    name: `Raise a dragon to ${n} paces`,
    text: nth(
      [
        'The dragon shed a scale the size of a door. The kobolds are keeping it for the next one.',
        'The old scale on the hoard turned silver overnight.',
        'The old scale is gold now, and warm to the touch.',
        'The old scale turned platinum. The dragon sniffs it every morning.',
      ],
      i,
    ),
  })),
  ...CHALLENGES.map((c) => ({
    id: `challenge:${c.id}`,
    track: 'challenges' as const,
    name: `Challenge: ${c.name}`,
    text: `The ${c.name.toLowerCase()} challenge is done. The Chief learned something, and the Chief's hat looks a little grander.`,
  })),
];

export function milestoneDef(id: string): MilestoneDef | undefined {
  return MILESTONES.find((m) => m.id === id);
}

export const HEIRLOOMS: { id: string; track: Track; name: string; lines: string[] }[] = [
  {
    id: 'egg',
    track: 'raids',
    name: 'egg',
    lines: [
      "It hatched once already, somehow. It is warm when the Chief isn't looking.",
      'The hoard shines brighter with the strange silver egg in it.',
      'Kobolds walk the long way around the hoard just to look at it.',
      'The hoard shines brighter with the strange platinum egg in it. The dragon sleeps on it like a pillow.',
    ],
  },
  {
    id: 'notebook',
    track: 'research',
    name: 'singed notebook',
    lines: [
      'Mostly scorch marks.',
      'Mostly scorch marks, and a diagram.',
      'The diagram has been redrawn in gold leaf.',
      'Nobody reads it. Everybody knows what it says.',
    ],
  },
  {
    id: 'scale',
    track: 'size',
    name: "old dragon's scale",
    lines: [
      'Kept by the hoard, for the next dragon.',
      'It catches the light from across the cave.',
      'The new dragon sleeps curled around it.',
      'It has never once been dropped.',
    ],
  },
  {
    id: 'hat',
    track: 'challenges',
    name: "Chief's hat",
    lines: [
      "The Chief's own hat. It has never quite fit.",
      'Somebody sewed a silver thread around the brim.',
      'Gold buckle. Nobody admits to adding it.',
      'It is mostly platinum now, and very heavy.',
    ],
  },
];

export function hasMilestone(state: GameState, id: string): boolean {
  return state.legacy.milestones.includes(id);
}

/** A milestone from an earlier run: its heirloom works this run. Ones reached this run wait for the next warren. */
function settled(state: GameState, id: string): boolean {
  return hasMilestone(state, id) && !state.legacy.reached.includes(id);
}

/** Milestones reached on an heirloom's track, ever (or, with `settledOnly`, before this run). */
export function trackMilestones(state: GameState, id: string, settledOnly = false): number {
  const h = HEIRLOOMS.find((x) => x.id === id);
  if (!h) return 0;
  let n = 0;
  for (const m of state.legacy.milestones) if (milestoneDef(m)?.track === h.track && (!settledOnly || settled(state, m))) n++;
  return n;
}

/**
 * 0 (not found yet) to 4 (platinum): the tier in effect this run. It rises
 * by at most one a run, while there are milestones on its track to show for
 * it; extra ones wait for later warrens. With `next`, the tier the next
 * warren will have.
 */
export function heirloomTier(state: GameState, id: string, next = false): number {
  if (!HEIRLOOMS.some((x) => x.id === id)) return 0;
  const cur = Math.min(4, state.legacy.heirTiers[id] ?? 0);
  if (!next) return cur;
  return Math.min(4, cur + (trackMilestones(state, id) > cur ? 1 : 0));
}

/** The tiers for the next warren: each heirloom up by one, if it has a milestone to show for it. */
export function nextHeirTiers(state: GameState): Record<string, number> {
  return Object.fromEntries(HEIRLOOMS.map((h) => [h.id, heirloomTier(state, h.id, true)]));
}

export function heirloomName(state: GameState, id: string, next = false): string {
  const h = HEIRLOOMS.find((x) => x.id === id)!;
  const t = heirloomTier(state, id, next);
  const tier = nth(TIER_NAMES, t).toLowerCase();
  if (id === 'egg') return `The strange ${tier} egg`;
  return `The ${h.name} (${tier})`;
}

/** The crown makes every heirloom's bonus bigger. */
function crown(state: GameState): number {
  return settled(state, 'raid:kings-castle') ? 1 + L.crown : 1;
}

/** Does the crown work this run (or, with `next`, from the next warren)? */
export function hasCrown(state: GameState, next = false): boolean {
  return next ? hasMilestone(state, 'raid:kings-castle') : settled(state, 'raid:kings-castle');
}

/** A bonus from a tier table, with the crown on top. Works for bonuses above 1 and cuts below it. */
function tierBonus(state: GameState, id: string, table: number[]): number {
  const x = table[heirloomTier(state, id)] ?? 1;
  return 1 + (x - 1) * crown(state);
}

export const eggShine = (s: GameState) => tierBonus(s, 'egg', L.egg.shine);
export const eggRaid = (s: GameState) => tierBonus(s, 'egg', L.egg.raid);
export const notebookResearch = (s: GameState) => tierBonus(s, 'notebook', L.notebook.research);
export const notebookMishap = (s: GameState) => tierBonus(s, 'notebook', L.notebook.mishap);
export const scaleGrow = (s: GameState) => tierBonus(s, 'scale', L.scale.grow);
export const scaleMeat = (s: GameState) => tierBonus(s, 'scale', L.scale.meat);
export const hatBeds = (s: GameState) => tierBonus(s, 'hat', L.hat.beds);

// ---------- the Chieftain's legacy ----------

export type BoostId = keyof typeof TUNING.boosts;

export const BOOSTS: { id: BoostId; name: string; text: (each: number) => string }[] = [
  { id: 'band', name: 'A bigger band', text: (n) => `${n} more kobolds come with each new Chief.` },
  {
    id: 'stores',
    name: 'Old stores',
    text: (n) => `Each new warren starts with ${n.toLocaleString('en-US')} more wood, stone and greens.`,
  },
  { id: 'den', name: 'A deeper den', text: (n) => `Each new den starts ${n} paces bigger.` },
  { id: 'friend', name: 'Dragon-friend', text: (n) => `The dragon grows ${Math.round(n * 100)}% faster.` },
  { id: 'lore', name: 'Remembered lore', text: (n) => `Research takes ${Math.round(n * 100)}% fewer points.` },
  { id: 'war', name: 'War chief', text: (n) => `Raids are ${Math.round(n * 100)}% stronger.` },
  { id: 'eye', name: "Chief's eye", text: (n) => `Everything works ${Math.round(n * 100)}% better.` },
  {
    id: 'keepsake',
    name: 'Keepsake slot',
    text: () =>
      'One more special oddity from the shelf can come along to each new warren. Each time one comes along, its perk gets a little stronger.',
  },
  {
    id: 'snails',
    name: 'Snail burrow',
    text: (n) => `The snails get a damp corner of their own: ${n} more can live in each new warren. They did not say thank you.`,
  },
];

/** Ranks in effect this run. */
export function rank(state: GameState, id: BoostId): number {
  return state.legacy.ranks[id] ?? 0;
}

/** Ranks bought this run: they take effect from the next warren. */
export function pendingRank(state: GameState, id: BoostId): number {
  return state.legacy.bought[id] ?? 0;
}

/** Points the next rank costs, or null at the most ranks. */
export function rankCost(state: GameState, id: BoostId): number | null {
  const b = TUNING.boosts[id];
  const r = rank(state, id) + pendingRank(state, id);
  if (b.max && r >= b.max) return null;
  return Math.ceil(b.cost * ('rise' in b ? b.rise : L.rankRise) ** r);
}

export const friendGrow = (s: GameState) => 1 + TUNING.boosts.friend.each * rank(s, 'friend');
export const loreCost = (s: GameState) => (1 - TUNING.boosts.lore.each) ** rank(s, 'lore');
export const warRaid = (s: GameState) => 1 + TUNING.boosts.war.each * rank(s, 'war');
export const eyeAll = (s: GameState) => 1 + TUNING.boosts.eye.each * rank(s, 'eye');

/** The challenge running this run, if it's still on. */
export function challengeOn(state: GameState, id: string): boolean {
  const c = state.legacy.challenge;
  return !!c && c.id === id && c.status === 'on';
}
