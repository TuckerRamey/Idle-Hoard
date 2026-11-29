// Research: a tech tree. Every project lists the projects it needs, so only
// some can be picked at a time, and the player chooses which way the warren
// grows. Projects cost research points from the lab and a real amount of the
// resources they're about, and every project done makes the rest cost more.
// Multiplying bonuses multiply with each other, so nothing ever reaches 0.

import type { ResourceId } from './data';
import type { GameState } from './state';
import { TUNING } from './tuning';

export type MultTarget = 'greens' | 'meat' | 'wood' | 'stone' | 'research' | 'explore' | 'shinies' | 'dig' | 'refine' | 'mining';
export type Unlock = 'silver' | 'gold' | 'platinum' | 'crafter' | 'gear' | 'iron' | 'deep' | 'colonies';

export type Effect =
  /** That kind of work goes this much faster (×). */
  | { kind: 'mult'; target: MultTarget; mult: number }
  /** Each worker makes this much more per hour (+). */
  | { kind: 'flat'; target: 'greens' | 'meat' | 'wood' | 'stone'; add: number }
  | { kind: 'eat'; mult: number }
  | { kind: 'dragonMeat'; mult: number }
  | { kind: 'digCost'; mult: number }
  | { kind: 'storage'; mult: number }
  | { kind: 'beds'; mult: number }
  | { kind: 'danger'; mult: number }
  | { kind: 'raidPower'; mult: number }
  | { kind: 'raidLoss'; mult: number }
  | { kind: 'ratio'; mult: number }
  | { kind: 'elder'; mult: number }
  | { kind: 'mishap'; mult: number }
  | { kind: 'unlock'; what: Unlock };

export type Branch = 'fields' | 'digging' | 'expeditions' | 'shamanry' | 'war' | 'lore';

export const BRANCHES: { id: Branch; name: string }[] = [
  { id: 'fields', name: 'Fields and pens' },
  { id: 'digging', name: 'Digging' },
  { id: 'expeditions', name: 'Expeditions' },
  { id: 'shamanry', name: 'Shamanry' },
  { id: 'war', name: 'War' },
  { id: 'lore', name: 'Lore' },
];

export interface ResearchDef {
  id: string;
  name: string;
  branch: Branch | 'root';
  description: string;
  requires: string[];
  /** Research points, before the rise for projects already done. */
  points: number;
  /** Resources spent when the project is started, before the same rise. */
  cost: Partial<Record<ResourceId, number>>;
  effects: Effect[];
  doneText: string;
}

const m = (target: MultTarget, mult: number): Effect => ({ kind: 'mult', target, mult });

export const RESEARCH: ResearchDef[] = [
  {
    id: 'scientific-method',
    name: 'The scientific method',
    branch: 'root',
    description: 'The dragon explains how to find things out. The kobolds take what they can from it.',
    requires: [],
    points: 0,
    cost: {},
    effects: [],
    doneText: 'The dragon explained the scientific method. The kobolds took notes, ate some of the notes, and opened a laboratory.',
  },
  // ---------- fields and pens ----------
  {
    id: 'moss-terraces',
    name: 'Moss terraces',
    branch: 'fields',
    description: 'Stone shelves up the walls, so the moss has more to grow on. Greens +25%.',
    requires: ['scientific-method'],
    points: 4,
    cost: { stone: 150 },
    effects: [m('greens', 1.25)],
    doneText: 'The moss fields got terraces. The moss seems pleased.',
  },
  {
    id: 'better-cooking',
    name: 'Better cooking',
    branch: 'fields',
    description: 'Moss stew instead of raw moss. Kobolds eat 10% fewer greens.',
    requires: ['moss-terraces'],
    points: 6,
    cost: { greens: 300, wood: 100 },
    effects: [{ kind: 'eat', mult: 0.9 }],
    doneText: 'Somebody invented moss stew. Everyone eats a little less, mostly because of the taste.',
  },
  {
    id: 'grub-breeding',
    name: 'Grub breeding',
    branch: 'fields',
    description: 'Bigger grubs from bigger parents. Meat +30%.',
    requires: ['moss-terraces'],
    points: 8,
    cost: { greens: 400 },
    effects: [m('meat', 1.3)],
    doneText: 'The herders worked out which grubs to put together. The results are large.',
  },
  {
    id: 'fat-grubs',
    name: 'Fat grubs',
    branch: 'fields',
    description: 'Grubs so rich the dragon is full sooner. The dragon eats 15% less meat.',
    requires: ['grub-breeding', 'better-cooking'],
    points: 14,
    cost: { greens: 800, meat: 200 },
    effects: [{ kind: 'dragonMeat', mult: 0.85 }],
    doneText: 'The grubs got fat. The dragon is full sooner, and pleased about it.',
  },
  {
    id: 'glowmoss',
    name: 'Glowmoss',
    branch: 'fields',
    description: 'A moss from the deep caves that grows in its own light. Greens +40%, and each field kobold grows 5 more an hour.',
    requires: ['fat-grubs', 'deep-expeditions'],
    points: 30,
    cost: { greens: 2_000, iron: 200 },
    effects: [m('greens', 1.4), { kind: 'flat', target: 'greens', add: 5 }],
    doneText: 'Glowmoss took in the fields. The warren is never quite dark any more.',
  },
  // ---------- digging ----------
  {
    id: 'shoring',
    name: 'Shoring',
    branch: 'digging',
    description: 'Props in the right places. Digging costs 20% less wood and stone.',
    requires: ['scientific-method'],
    points: 4,
    cost: { wood: 200 },
    effects: [{ kind: 'digCost', mult: 0.8 }],
    doneText: 'The diggers learned where the props go. Fewer ceilings fall in.',
  },
  {
    id: 'bunk-beds',
    name: 'Bunk beds',
    branch: 'digging',
    description: 'Kobolds stacked two high. Beds +25%.',
    requires: ['shoring'],
    points: 6,
    cost: { wood: 300 },
    effects: [{ kind: 'beds', mult: 1.25 }],
    doneText: 'Bunk beds. Everyone wants the top one.',
  },
  {
    id: 'stone-stairs',
    name: 'Stone stairs',
    branch: 'digging',
    description: 'Carrying rubble out is easier with stairs. Digging 50% faster.',
    requires: ['shoring'],
    points: 8,
    cost: { stone: 400 },
    effects: [m('dig', 1.5)],
    doneText: 'Stairs! The diggers carry rubble out twice as fast and fall down them half as often.',
  },
  {
    id: 'big-picks',
    name: 'Big picks',
    branch: 'digging',
    description: 'Each quarrier cuts 5 more stone an hour, and each woodcutter fells 5 more wood.',
    requires: ['stone-stairs'],
    points: 10,
    cost: { stone: 300, wood: 300 },
    effects: [
      { kind: 'flat', target: 'stone', add: 5 },
      { kind: 'flat', target: 'wood', add: 5 },
    ],
    doneText: 'The picks got bigger. So did the axes. So did the arguments about who gets them.',
  },
  {
    id: 'deep-storage',
    name: 'Deep storage',
    branch: 'digging',
    description: 'Cellars under every room. Rooms hold 50% more.',
    requires: ['bunk-beds'],
    points: 12,
    cost: { stone: 600, wood: 300 },
    effects: [{ kind: 'storage', mult: 1.5 }],
    doneText: 'Every room got a cellar. Things go in, and mostly come back out.',
  },
  {
    id: 'iron-bracing',
    name: 'Iron bracing',
    branch: 'digging',
    description: 'Iron where the props were. Digging costs 25% less again.',
    requires: ['stone-stairs', 'iron-sense'],
    points: 16,
    cost: { iron: 300 },
    effects: [{ kind: 'digCost', mult: 0.75 }],
    doneText: 'Iron braces went up. The ceilings stay where they are told.',
  },
  // ---------- expeditions ----------
  {
    id: 'tunnel-maps',
    name: 'Tunnel maps',
    branch: 'expeditions',
    description: 'Scratched on bark, mostly accurate. Explorers find things 50% faster.',
    requires: ['scientific-method'],
    points: 4,
    cost: { wood: 150 },
    effects: [m('explore', 1.5)],
    doneText: 'The explorers drew maps. Some of them are even the right way up.',
  },
  {
    id: 'lucky-charms',
    name: 'Lucky charms',
    branch: 'expeditions',
    description: 'Explorers bring back 50% more shiny things.',
    requires: ['tunnel-maps'],
    points: 6,
    cost: { copper: 1_500 },
    effects: [m('shinies', 1.5)],
    doneText: 'Every explorer carries a lucky charm now. The shiny things seem to agree.',
  },
  {
    id: 'iron-sense',
    name: 'Iron sense',
    branch: 'expeditions',
    description: 'How to tell rock with iron in it. Iron seams can turn up on expeditions.',
    requires: ['tunnel-maps'],
    points: 8,
    cost: { stone: 300 },
    effects: [{ kind: 'unlock', what: 'iron' }],
    doneText: 'The explorers can smell iron now. It smells like blood, which upset some of them.',
  },
  {
    id: 'crafting-elder',
    name: 'The crafting elder',
    branch: 'expeditions',
    description: 'A seat for an elder who makes expedition kits out of iron and wood. Kits make discoveries less dangerous.',
    requires: ['iron-sense'],
    points: 12,
    cost: { iron: 150, wood: 200 },
    effects: [{ kind: 'unlock', what: 'crafter' }],
    doneText: 'A crafting bench went up by the expedition room, with a seat for an elder who knows what they are doing.',
  },
  {
    id: 'wayfinding',
    name: 'Wayfinding',
    branch: 'expeditions',
    description: 'Explorers learn to tell a good place to live from a bad one. Now and then a discovery turns up a site for a whole new colony.',
    requires: ['tunnel-maps'],
    points: 20,
    cost: { wood: 800, stone: 800, greens: 1000 },
    effects: [{ kind: 'unlock', what: 'colonies' }],
    doneText: 'The explorers came back arguing about which caves would be nice to live in. They have strong opinions.',
  },
  {
    id: 'sure-footing',
    name: 'Sure footing',
    branch: 'expeditions',
    description: 'Ropes and better boots. Every discovery is 30% less dangerous.',
    requires: ['crafting-elder'],
    points: 14,
    cost: { iron: 200, wood: 300 },
    effects: [{ kind: 'danger', mult: 0.7 }],
    doneText: 'Ropes, boots and a lot of shouting "careful". Fewer kobolds fall down things.',
  },
  {
    id: 'deep-expeditions',
    name: 'Deep expeditions',
    branch: 'expeditions',
    description: 'Going further down. Discoveries hold twice as much but are 50% more dangerous, and platinum seams can turn up.',
    requires: ['sure-footing'],
    points: 22,
    cost: { iron: 500, wood: 500 },
    effects: [{ kind: 'unlock', what: 'deep' }],
    doneText: 'The explorers went deeper than anyone had. Some of them came back.',
  },
  {
    id: 'seam-reading',
    name: 'Seam reading',
    branch: 'expeditions',
    description: 'Working a discovery 40% faster.',
    requires: ['iron-sense'],
    points: 10,
    cost: { stone: 400, iron: 100 },
    effects: [m('mining', 1.4)],
    doneText: 'The kobolds learned to read a seam like a book, which is to say slowly, with their lips moving, but it works.',
  },
  // ---------- shamanry ----------
  {
    id: 'kobold-shaman',
    name: 'The kobold shaman',
    branch: 'shamanry',
    description: 'Opens the shaman circle. Shamans turn copper into silver, a little better than even.',
    requires: ['scientific-method'],
    points: 10,
    cost: { copper: 5_000 },
    effects: [{ kind: 'unlock', what: 'silver' }],
    doneText: 'A kobold chanted at a copper coin for a whole day until it went silver. They are a shaman now, and insufferable.',
  },
  {
    id: 'chanting',
    name: 'Chanting',
    branch: 'shamanry',
    description: 'Better words. Shamans need 15% less metal for each piece they make.',
    requires: ['kobold-shaman'],
    points: 14,
    cost: { silver: 500 },
    effects: [{ kind: 'ratio', mult: 0.85 }],
    doneText: 'The shamans found better words to chant. Nobody else can stand them.',
  },
  {
    id: 'silver-to-gold',
    name: 'Silver into gold',
    branch: 'shamanry',
    description: 'A much harder working. Shamans can turn silver into gold.',
    requires: ['chanting'],
    points: 40,
    cost: { silver: 4_000 },
    effects: [{ kind: 'unlock', what: 'gold' }],
    doneText: 'After a week of chanting, a silver coin went gold. The shamans fainted.',
  },
  {
    id: 'bone-drums',
    name: 'Bone drums',
    branch: 'shamanry',
    description: 'Shamans refine 50% faster.',
    requires: ['silver-to-gold'],
    points: 50,
    cost: { gold: 300 },
    effects: [m('refine', 1.5)],
    doneText: 'The shamans made drums out of something. Nobody asked what.',
  },
  {
    id: 'gold-to-platinum',
    name: 'Gold into platinum',
    branch: 'shamanry',
    description: 'The hardest working of all. Shamans can turn gold into platinum.',
    requires: ['bone-drums', 'deep-expeditions'],
    points: 140,
    cost: { gold: 3_000 },
    effects: [{ kind: 'unlock', what: 'platinum' }],
    doneText: 'Gold went pale and heavy and strange in the shamans’ hands. Platinum. The dragon sat up.',
  },
  {
    id: 'true-names',
    name: 'True names of metal',
    branch: 'shamanry',
    description: 'Shamans need 20% less metal again for each piece.',
    requires: ['gold-to-platinum'],
    points: 200,
    cost: { platinum: 100 },
    effects: [{ kind: 'ratio', mult: 0.8 }],
    doneText: 'The shamans learned what copper calls itself. They will not say.',
  },
  // ---------- war ----------
  {
    id: 'raid-gear',
    name: 'Raid gear',
    branch: 'war',
    description: 'The crafting elder can make spears and shields for kobolds who go raiding.',
    requires: ['crafting-elder'],
    points: 12,
    cost: { iron: 300 },
    effects: [{ kind: 'unlock', what: 'gear' }],
    doneText: 'The crafting elder worked out how to make a spear. Then a shield. Then, eventually, which end of the spear goes forward.',
  },
  {
    id: 'war-drums',
    name: 'War drums',
    branch: 'war',
    description: 'The whole raid is 25% stronger.',
    requires: ['raid-gear'],
    points: 18,
    cost: { wood: 600, meat: 300 },
    effects: [{ kind: 'raidPower', mult: 1.25 }],
    doneText: 'War drums. The dragon likes them. The neighbours do not.',
  },
  {
    id: 'shield-walls',
    name: 'Shield walls',
    branch: 'war',
    description: '30% fewer kobolds lost on raids.',
    requires: ['war-drums'],
    points: 24,
    cost: { iron: 800 },
    effects: [{ kind: 'raidLoss', mult: 0.7 }],
    doneText: 'The raiders learned to hide behind each other. It works surprisingly well.',
  },
  {
    id: 'siege-tactics',
    name: 'Siege tactics',
    branch: 'war',
    description: 'The whole raid is 30% stronger again.',
    requires: ['shield-walls', 'stone-stairs'],
    points: 40,
    cost: { iron: 1_500, stone: 2_000 },
    effects: [{ kind: 'raidPower', mult: 1.3 }],
    doneText: 'Ladders, rams and a very loud plan. Walls are just slow doors now.',
  },
  // ---------- lore ----------
  {
    id: 'storytelling',
    name: 'Storytelling',
    branch: 'lore',
    description: 'Elders tell stories by the fire. Every elder’s bonus is 25% bigger.',
    requires: ['scientific-method'],
    points: 6,
    cost: { greens: 300 },
    effects: [{ kind: 'elder', mult: 1.25 }],
    doneText: 'The elders started telling stories around the fire. The stories are mostly about themselves.',
  },
  {
    id: 'fireproof-aprons',
    name: 'Fireproof aprons',
    branch: 'lore',
    description: 'Lab mishaps happen half as often.',
    requires: ['storytelling'],
    points: 8,
    cost: { wood: 300 },
    effects: [{ kind: 'mishap', mult: 0.5 }],
    doneText: 'The researchers got aprons. They still explode, but less often, and more tidily.',
  },
  {
    id: 'lab-notebooks',
    name: 'Lab notebooks',
    branch: 'lore',
    description: 'Writing things down. Research 40% faster.',
    requires: ['fireproof-aprons'],
    points: 14,
    cost: { wood: 500 },
    effects: [m('research', 1.4)],
    doneText: 'The researchers started writing things down. Mostly drawings of the dragon, but some notes too.',
  },
  {
    id: 'elder-council',
    name: 'The elder council',
    branch: 'lore',
    description: 'The elders meet once a week and argue. Every elder’s bonus is 40% bigger again.',
    requires: ['lab-notebooks', 'crafting-elder'],
    points: 30,
    cost: { copper: 50_000 },
    effects: [{ kind: 'elder', mult: 1.4 }],
    doneText: 'The elders formed a council. They meet weekly, argue loudly, and somehow things go better.',
  },
];

export function researchDef(id: string): ResearchDef | undefined {
  return RESEARCH.find((r) => r.id === id);
}

export function isDone(state: GameState, id: string): boolean {
  return state.research.done.includes(id);
}

/** Can this project be picked: open, not done, and everything it needs done? */
export function available(state: GameState, def: ResearchDef): boolean {
  return researchOpen(state) && !isDone(state, def.id) && def.requires.every((r) => isDone(state, r));
}

export function researchOpen(state: GameState): boolean {
  return isDone(state, 'scientific-method');
}

/** How much more research every project takes for the projects already done. */
export function costRise(state: GameState): number {
  const done = Math.max(0, state.research.done.length - 1); // the free root doesn't count
  return (1 + TUNING.researchCostRise) ** done;
}

/** A project's points and resource cost right now. */
export function projectCost(state: GameState, def: ResearchDef): { points: number; cost: Partial<Record<ResourceId, number>> } {
  const done = Math.max(0, state.research.done.length - 1);
  const rise = (1 + TUNING.researchResourceRise) ** done;
  const cost: Partial<Record<ResourceId, number>> = {};
  for (const [r, n] of Object.entries(def.cost)) cost[r as ResourceId] = Math.ceil((n ?? 0) * rise);
  return { points: def.points * costRise(state), cost };
}

/** What a project still needs before it can be started. */
export function shortOf(state: GameState, def: ResearchDef): ResourceId[] {
  const { cost } = projectCost(state, def);
  return (Object.entries(cost) as [ResourceId, number][]).filter(([r, n]) => state.res[r] < n).map(([r]) => r);
}

/**
 * Start a project: pay its resources up front. Points banked while nothing was
 * being researched go into it. Returns false if it can't be started.
 */
export function startResearch(state: GameState, id: string): boolean {
  const def = researchDef(id);
  if (!def || !available(state, def) || state.research.current) return false;
  if (shortOf(state, def).length) return false;
  const { points, cost } = projectCost(state, def);
  for (const [r, n] of Object.entries(cost)) state.res[r as ResourceId] -= n ?? 0;
  state.research.current = { id, need: points, have: 0 };
  // saved-up research goes in straight away, and may finish the project on the spot
  addPoints(state, 0);
  return true;
}

/** Give up the current project. Resources aren't returned; the points made are banked. */
export function cancelResearch(state: GameState): boolean {
  const cur = state.research.current;
  if (!cur) return false;
  state.research.banked += cur.have;
  state.research.current = null;
  return true;
}

/**
 * Put research points in. With no project picked, they're banked for the next
 * one, so researchers left alone never waste their work. Returns projects finished.
 */
export function addPoints(state: GameState, points: number): ResearchDef[] {
  const done: ResearchDef[] = [];
  const cur = state.research.current;
  if (!cur) {
    state.research.banked += points;
    return done;
  }
  cur.have += points + state.research.banked;
  state.research.banked = 0;
  if (cur.have >= cur.need - 1e-9) {
    state.research.banked += cur.have - cur.need;
    state.research.current = null;
    const def = researchDef(cur.id);
    if (def) {
      state.research.done.push(def.id);
      bumpEffects();
      done.push(def);
    }
  }
  return done;
}

/** Mark the root done (the dragon teaches it). */
export function openResearch(state: GameState): boolean {
  if (researchOpen(state)) return false;
  state.research.done.push('scientific-method');
  bumpEffects();
  return true;
}

// Finished research's effects are asked for constantly; remember them until research changes.
let effectsKey = '';
let effectsCache: Effect[] = [];
let effectsGen = 0;
function bumpEffects() {
  effectsGen++;
}

export function effects(state: GameState): Effect[] {
  const key = `${effectsGen}|${state.research.done.join()}`;
  if (key !== effectsKey) {
    effectsKey = key;
    effectsCache = state.research.done.flatMap((id) => researchDef(id)?.effects ?? []);
  }
  return effectsCache;
}

/** Product of every multiplying effect of a kind (and target). */
export function mult(state: GameState, kind: Exclude<Effect['kind'], 'flat' | 'unlock'>, target?: MultTarget): number {
  let x = 1;
  for (const e of effects(state)) {
    if (e.kind !== kind) continue;
    if (e.kind === 'mult' && e.target !== target) continue;
    x *= (e as { mult: number }).mult;
  }
  return x;
}

export function flat(state: GameState, target: 'greens' | 'meat' | 'wood' | 'stone'): number {
  let x = 0;
  for (const e of effects(state)) if (e.kind === 'flat' && e.target === target) x += e.add;
  return x;
}

export function unlocked(state: GameState, what: Unlock): boolean {
  return effects(state).some((e) => e.kind === 'unlock' && e.what === what);
}
