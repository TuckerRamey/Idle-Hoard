// Research: a tech tree. Every project lists the projects it needs, so only
// some can be picked at a time, and the player chooses which way the warren
// grows. Projects cost research points from the lab and a real amount of the
// resources they're about. A project costs more the deeper it sits in the tree
// (its tier), whatever else has been done.
// Multiplying bonuses multiply with each other, so nothing ever reaches 0.

import { depthOf } from './state';
import type { ResourceId } from './data';
import { challengeOn, hasMilestone, loreCost } from './heirlooms';
import type { GameState } from './state';
import { TUNING } from './tuning';
import { anyWorkDone } from './works';

export type MultTarget = 'greens' | 'meat' | 'wood' | 'stone' | 'research' | 'explore' | 'shinies' | 'dig' | 'refine' | 'mining';
export type Unlock =
  'silver' | 'gold' | 'platinum' | 'crafter' | 'gear' | 'iron' | 'deep' | 'colonies' | 'seasoning' | 'garnish' | 'wide-halls' | 'kitchen';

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
  /** The hoard counts for this much more. */
  | { kind: 'shine'; mult: number }
  | { kind: 'gemWorth'; mult: number }
  | { kind: 'grow'; mult: number }
  | { kind: 'colonySites'; mult: number }
  /** New discoveries hold this much more. */
  | { kind: 'findSize'; mult: number }
  | { kind: 'lairDig'; mult: number }
  /** Dragon-taught: the Chief's own copper, gems found, iron for gear and kits, colony output, the ruin's haunting,
   *  arrivals, the Chief's habits, the lair's room for hoard, raid trip time, oddities found (all ×). */
  | {
      kind:
        | 'chiefCopper'
        | 'gems'
        | 'gearIron'
        | 'colonies'
        | 'haunt'
        | 'arrivals'
        | 'chiefPerks'
        | 'hoardSpace'
        | 'raidTrip'
        | 'oddities'
        | 'oil'
        | 'stair'
        | 'watch'
        | 'kiln';
      mult: number;
    }
  /** The dragon can fill this share of the lair (the biggest one done counts). */
  | { kind: 'lairShare'; share: number }
  | { kind: 'unlock'; what: Unlock };

/** The categories the Research tab is split into, in the order they usually open. */
export type Branch = 'food' | 'building' | 'exploring' | 'mining' | 'learning' | 'shamanry' | 'war' | 'hoard' | 'dragon';

export const BRANCHES: { id: Branch; name: string }[] = [
  { id: 'food', name: 'Food' },
  { id: 'building', name: 'Digging and building' },
  { id: 'exploring', name: 'Exploring' },
  { id: 'mining', name: 'Mining' },
  { id: 'learning', name: 'Learning and elders' },
  { id: 'shamanry', name: 'Shamanry' },
  { id: 'war', name: 'Crafting and war' },
  { id: 'hoard', name: 'Hoard and dragon' },
  { id: 'dragon', name: 'Dragon-taught' },
];

export interface ResearchDef {
  id: string;
  name: string;
  branch: Branch | 'root';
  description: string;
  requires: string[];
  /** Research points at tier 1, before the rise for its tier. */
  points: number;
  /** Resources spent when the project is started, at tier 1, before the rise for its tier. */
  cost: Partial<Record<ResourceId, number>>;
  effects: Effect[];
  doneText: string;
  /** Lineage projects: the run they first appear in. */
  fromRun?: number;
  /** Can be done again and again, each round costing more. */
  repeats?: boolean;
  /**
   * One of the starting tree's projects: "finish every project" (the notebook milestone and
   * the first key) counts only these. Anything added later leaves it off.
   */
  start?: boolean;
  /** Dragon-taught: in the tree from the run after this form first went in the bestiary (Legacy.taught). */
  taughtBy?: string;
  /** Its tier, when it isn't set by the projects it needs (dragon-taught projects need only the root). */
  tier?: number;
  /** Only in the tree once this milestone has been reached in any run (a key, like finishing the starting tree). */
  afterMilestone?: string;
  /** Only in the tree once any dragon in any run has reached Adult. */
  afterAdult?: boolean;
  /** Only in the tree once this has happened in any run (see Legacy.seen). */
  afterSeen?: string;
  /** Only in the tree of a warren in the Depths. */
  depthsOnly?: boolean;
  /** From the shop of ages: in the tree of a warren outside the Depths only once this shop item is bought. */
  shop?: string;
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
  // ---------- the first tree (the Tab groups by `branch`, not by this order) ----------
  // fields and pens
  {
    id: 'moss-terraces',
    name: 'Moss terraces',
    branch: 'food',
    description: 'Stone shelves up the walls, so the moss has more to grow on. Greens +25%.',
    start: true,
    requires: ['scientific-method'],
    points: 4,
    cost: { stone: 150 },
    effects: [m('greens', 1.25)],
    doneText: 'The moss fields got terraces. The moss seems pleased.',
  },
  {
    id: 'better-cooking',
    name: 'Better cooking',
    branch: 'food',
    description: 'Moss stew instead of raw moss. 10% greens saved.',
    start: true,
    requires: ['moss-terraces'],
    points: 6,
    cost: { greens: 300, wood: 100 },
    effects: [{ kind: 'eat', mult: 0.9 }],
    doneText: 'Somebody invented moss stew. Everyone eats a little less, mostly because of the taste.',
  },
  {
    id: 'grub-breeding',
    name: 'Grub breeding',
    branch: 'food',
    description: 'Bigger grubs from bigger parents. Meat +30%.',
    start: true,
    requires: ['moss-terraces'],
    points: 8,
    cost: { greens: 400 },
    effects: [m('meat', 1.3)],
    doneText: 'The herders worked out which grubs to put together. The results are large.',
  },
  {
    id: 'fat-grubs',
    name: 'Fat grubs',
    branch: 'food',
    description: 'Grubs so rich the dragon is full sooner. The dragon needs 15% less meat.',
    start: true,
    requires: ['grub-breeding', 'better-cooking'],
    points: 14,
    cost: { greens: 800, meat: 200 },
    effects: [{ kind: 'dragonMeat', mult: 0.85 }],
    doneText: 'The grubs got fat. The dragon is full sooner, and pleased about it.',
  },
  {
    id: 'glowmoss',
    name: 'Glowmoss',
    branch: 'food',
    description: 'A moss from the deep caves that grows in its own light. Greens +40%, and each field kobold grows 5 more an hour.',
    start: true,
    requires: ['fat-grubs', 'deep-expeditions'],
    points: 30,
    cost: { greens: 2_000, iron: 200 },
    effects: [m('greens', 1.4), { kind: 'flat', target: 'greens', add: 5 }],
    doneText: 'Glowmoss took root in the fields. The warren is never quite dark anymore.',
  },
  // ---------- digging ----------
  {
    id: 'shoring',
    name: 'Shoring',
    branch: 'building',
    description: 'Props in the right places. Digging costs 20% less wood and stone.',
    start: true,
    requires: ['scientific-method'],
    points: 4,
    cost: { wood: 200 },
    effects: [{ kind: 'digCost', mult: 0.8 }],
    doneText: 'The diggers learned where the props go. Fewer ceilings fall in.',
  },
  {
    id: 'bunk-beds',
    name: 'Bunk beds',
    branch: 'building',
    description: 'Kobolds stacked two high. Beds +25%.',
    start: true,
    requires: ['shoring'],
    points: 6,
    cost: { wood: 300 },
    effects: [{ kind: 'beds', mult: 1.25 }],
    doneText: 'Bunk beds. Everyone wants the top one.',
  },
  {
    id: 'stone-stairs',
    name: 'Stone stairs',
    branch: 'building',
    description: 'Carrying rubble out is easier with stairs. Digging 50% faster.',
    start: true,
    requires: ['shoring'],
    points: 8,
    cost: { stone: 400 },
    effects: [m('dig', 1.5)],
    doneText: 'Stairs! The diggers carry rubble out twice as fast and fall down them half as often.',
  },
  {
    id: 'big-picks',
    name: 'Big picks',
    branch: 'building',
    description: 'Each quarrier cuts 5 more stone an hour, and each woodcutter fells 5 more wood.',
    start: true,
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
    branch: 'building',
    description: 'Cellars under every room. Rooms hold 50% more.',
    start: true,
    requires: ['bunk-beds'],
    points: 12,
    cost: { stone: 600, wood: 300 },
    effects: [{ kind: 'storage', mult: 1.5 }],
    doneText: 'Every room got a cellar. Things go in, and mostly come back out.',
  },
  {
    id: 'iron-bracing',
    name: 'Iron bracing',
    branch: 'building',
    description: 'Iron where the props were. Digging costs 25% less again.',
    start: true,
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
    branch: 'exploring',
    description: 'Scratched on bark, mostly accurate. Explorers find things 50% faster.',
    start: true,
    requires: ['scientific-method'],
    points: 4,
    cost: { wood: 150 },
    effects: [m('explore', 1.5)],
    doneText: 'The explorers drew maps. Some of them are even the right way up.',
  },
  {
    id: 'lucky-charms',
    name: 'Lucky charms',
    branch: 'exploring',
    description: 'Explorers bring back 50% more shiny things.',
    start: true,
    requires: ['tunnel-maps'],
    points: 6,
    cost: { copper: 1_500 },
    effects: [m('shinies', 1.5)],
    doneText: 'Every explorer carries a lucky charm now. The shiny things seem to agree.',
  },
  {
    id: 'iron-sense',
    name: 'Iron sense',
    branch: 'mining',
    description: 'How to tell rock with iron in it. Iron seams can turn up on expeditions.',
    start: true,
    requires: ['tunnel-maps'],
    points: 8,
    cost: { stone: 300 },
    effects: [{ kind: 'unlock', what: 'iron' }],
    doneText: 'The explorers can smell iron now. It smells like blood, which upset some of them.',
  },
  {
    id: 'crafting-elder',
    name: 'The crafting elder',
    branch: 'war',
    description:
      "Opens a workshop, which takes no slot, with a crew of makers and an elder's seat. They make expedition kits (and later war gear) out of iron and wood. Kits make discoveries less dangerous.",
    start: true,
    requires: ['iron-sense'],
    points: 12,
    cost: { iron: 150, wood: 200 },
    effects: [{ kind: 'unlock', what: 'crafter' }],
    doneText: 'A workshop opened below the shaman circle, with a seat for an elder who knows what they are doing.',
  },
  {
    id: 'wayfinding',
    name: 'Wayfinding',
    branch: 'exploring',
    description:
      'Explorers learn to tell a good place to live from a bad one. Now and then a discovery turns up a site for a whole new colony.',
    start: true,
    requires: ['tunnel-maps'],
    points: 20,
    cost: { wood: 800, stone: 800, greens: 1000 },
    effects: [{ kind: 'unlock', what: 'colonies' }],
    doneText: 'The explorers came back arguing about which caves would be nice to live in. They have strong opinions.',
  },
  {
    id: 'sure-footing',
    name: 'Sure footing',
    branch: 'exploring',
    description: 'Ropes and better boots. Every discovery is 30% less dangerous.',
    start: true,
    requires: ['crafting-elder'],
    points: 14,
    cost: { iron: 200, wood: 300 },
    effects: [{ kind: 'danger', mult: 0.7 }],
    doneText: 'Ropes, boots and a lot of shouting "careful". Fewer kobolds fall down things.',
  },
  {
    id: 'deep-expeditions',
    name: 'Deep expeditions',
    branch: 'exploring',
    description: 'Going further down. Discoveries hold twice as much but are 50% more dangerous, and platinum seams can turn up.',
    start: true,
    requires: ['sure-footing'],
    points: 22,
    cost: { iron: 500, wood: 500 },
    effects: [{ kind: 'unlock', what: 'deep' }],
    doneText: 'The explorers went deeper than anyone had. Some of them came back.',
  },
  {
    id: 'seam-reading',
    name: 'Seam reading',
    branch: 'mining',
    description: 'Working a discovery 40% faster.',
    start: true,
    requires: ['iron-sense'],
    points: 10,
    cost: { stone: 400, iron: 100 },
    effects: [m('mining', 1.4)],
    doneText: 'The kobolds learned to read a seam like a book, which is to say slowly, with their lips moving, but it works.',
  },
  {
    id: 'mine-carts',
    name: 'Mine carts',
    branch: 'mining',
    description: 'Iron carts on wooden rails. Working a discovery 30% faster.',
    start: true,
    requires: ['seam-reading', 'iron-bracing'],
    points: 18,
    cost: { iron: 400, wood: 400 },
    effects: [m('mining', 1.3)],
    doneText: 'The miners built carts. Then they rode the carts. Then, eventually, they put rocks in the carts.',
  },
  {
    id: 'deep-shafts',
    name: 'Deep shafts',
    branch: 'mining',
    description: 'Shafts straight down into the seams. Working a discovery 30% faster, and new discoveries hold 25% more.',
    start: true,
    requires: ['mine-carts', 'deep-expeditions'],
    points: 30,
    cost: { iron: 800, stone: 1_500 },
    effects: [m('mining', 1.3), { kind: 'findSize', mult: 1.25 }],
    doneText: 'The shafts went down further than the light does. Somebody dropped a pebble and is still listening.',
  },
  {
    id: 'charting',
    name: 'Charting',
    branch: 'exploring',
    repeats: true,
    description: 'Another sheet for the great map of the deeps. Explorers find things 15% faster each time.',
    start: true,
    requires: ['wayfinding'],
    points: 20,
    cost: { wood: 500, stone: 500 },
    effects: [m('explore', 1.15)],
    doneText: 'The map got another sheet. It is now too big to unroll anywhere but the lair.',
  },
  // ---------- shamanry ----------
  {
    id: 'kobold-shaman',
    name: 'The kobold shaman',
    branch: 'shamanry',
    description: 'Opens the shaman circle. Shamans turn copper into silver, a little better than even.',
    start: true,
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
    start: true,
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
    start: true,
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
    start: true,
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
    start: true,
    requires: ['bone-drums', 'deep-expeditions'],
    points: 140,
    cost: { gold: 3_000 },
    effects: [{ kind: 'unlock', what: 'platinum' }],
    doneText: "Gold went pale and heavy and strange in the shamans' hands. Platinum. The dragon sat up.",
  },
  {
    id: 'true-names',
    name: 'True names of metal',
    branch: 'shamanry',
    description: 'Shamans need 20% less metal again for each piece.',
    requires: ['gold-to-platinum'],
    afterMilestone: 'research:tree',
    points: 200,
    cost: { platinum: 100 },
    effects: [{ kind: 'ratio', mult: 0.8 }],
    doneText: 'The shamans learned what copper calls itself. They will not say.',
  },
  // ---------- war ----------
  {
    id: 'raid-gear',
    name: 'War gear',
    branch: 'war',
    description: 'The workshop can make war gear: spears and shields for kobolds who go raiding and for the Watch.',
    start: true,
    requires: ['crafting-elder'],
    points: 12,
    cost: { iron: 300 },
    effects: [{ kind: 'unlock', what: 'gear' }],
    doneText: 'The makers worked out how to make a spear. Then a shield. Then, eventually, which end of the spear goes forward.',
  },
  {
    id: 'firebrick-lining',
    name: 'Firebrick lining',
    branch: 'war',
    description: "The dragon's fire is 10% hotter, so a smaller dragon can make mithril and adamantite.",
    requires: ['raid-gear'],
    points: 18,
    cost: { stone: 600, iron: 150 },
    effects: [{ kind: 'kiln', mult: 1.1 }],
    doneText: 'The kobolds lined the fire pit with the good bricks. It holds the heat in. It also holds the smell in.',
  },
  {
    id: 'war-drums',
    name: 'War drums',
    branch: 'war',
    description: 'The whole raid is 25% stronger.',
    start: true,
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
    start: true,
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
    start: true,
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
    branch: 'learning',
    description: "Elders tell stories by the fire. Every elder's bonus is 25% bigger.",
    start: true,
    requires: ['scientific-method'],
    points: 6,
    cost: { greens: 300 },
    effects: [{ kind: 'elder', mult: 1.25 }],
    doneText: 'The elders started telling stories around the fire. The stories are mostly about themselves.',
  },
  {
    id: 'fireproof-aprons',
    name: 'Fireproof aprons',
    branch: 'learning',
    description: 'Lab mishaps happen half as often.',
    start: true,
    requires: ['storytelling'],
    points: 8,
    cost: { wood: 300 },
    effects: [{ kind: 'mishap', mult: 0.5 }],
    doneText: 'The researchers got aprons. They still explode, but less often, and more tidily.',
  },
  {
    id: 'lab-notebooks',
    name: 'Lab notebooks',
    branch: 'learning',
    description: 'Writing things down. Research 40% faster.',
    start: true,
    requires: ['fireproof-aprons'],
    points: 14,
    cost: { wood: 500 },
    effects: [m('research', 1.4)],
    doneText: 'The researchers started writing things down. Mostly drawings of the dragon, but some notes too.',
  },
  {
    id: 'elder-council',
    name: 'The elder council',
    branch: 'learning',
    description: "The elders meet once a week and argue. Every elder's bonus is 40% bigger again.",
    start: true,
    requires: ['lab-notebooks', 'crafting-elder'],
    points: 30,
    cost: { copper: 50_000 },
    effects: [{ kind: 'elder', mult: 1.4 }],
    doneText: 'The elders formed a council. They meet weekly, argue loudly, and somehow things go better.',
  },
  // ---------- added after the starting tree ----------
  {
    id: 'spiced-meat',
    name: 'Spiced meat',
    branch: 'hoard',
    afterAdult: true,
    description:
      'Past Adult the dragon grows at a quarter speed. Metal mixed into its meat keeps it growing, faster for each metal up the ladder. Pick the seasoning on the Dragon tab.',
    requires: ['fat-grubs'],
    points: 40,
    cost: { meat: 1_000, copper: 20_000 },
    effects: [{ kind: 'unlock', what: 'seasoning' }],
    doneText: "The kobolds started mixing metal into the dragon's meat. It crunches. The dragon has decided it likes the crunch.",
  },
  {
    id: 'jewelled-feasts',
    name: 'Jewelled feasts',
    branch: 'hoard',
    afterSeen: 'gem-vein',
    description:
      "A garnish of gems on the dragon's meat, 1 a day for every 100 paces of dragon. Ten of a kind set a jewel in its hide (+2% shine each), and five jewels make it jewelled: gems turn up half again as often. Turn it on in the Dragon tab.",
    requires: ['spiced-meat', 'seam-reading'],
    points: 60,
    cost: { meat: 2_000, silver: 5_000 },
    effects: [{ kind: 'unlock', what: 'garnish' }],
    doneText:
      "Somebody put a sapphire in the dragon's dinner. Two days later it turned up in its scales, and the dragon would not stop admiring it.",
  },
  {
    id: 'wide-halls',
    name: 'Wide halls',
    branch: 'building',
    description:
      'Halls wide enough for two kobolds to pass without a fight. One more work room sits near the surface: every deeper room is a step shallower, cheaper to fit out and to dig.',
    requires: ['stone-stairs'],
    points: 40,
    cost: { wood: 2_000, stone: 2_000 },
    effects: [{ kind: 'unlock', what: 'wide-halls' }],
    doneText:
      'The diggers widened the main hall. Two kobolds passed each other in it without a fight. There was a small celebration, and then a fight.',
  },
  {
    id: 'proper-kitchen',
    name: 'Proper kitchen',
    branch: 'food',
    description:
      'A real kitchen, with a fire that stays where it is put. Opens the kitchen, a room where cooks make the greens go further.',
    requires: ['better-cooking'],
    points: 30,
    cost: { greens: 2_000, stone: 1_000 },
    effects: [{ kind: 'unlock', what: 'kitchen' }],
    doneText: 'The kobolds built a proper kitchen. The fire stayed where it was put, mostly.',
  },
  // ---------- from later runs (each sits in the category it's about) ----------
  {
    id: 'polishing-rags',
    name: 'Polishing rags',
    branch: 'hoard',
    fromRun: 2,
    description: 'Rubbing the hoard makes it shinier. Shine ×1.15.',
    requires: ['kobold-shaman'],
    points: 20,
    cost: { copper: 20_000 },
    effects: [{ kind: 'shine', mult: 1.15 }],
    doneText: 'The researchers found that rubbing the hoard makes it shinier. The dragon found that it likes being rubbed too.',
  },
  {
    id: 'gem-cutting',
    name: 'Gem cutting',
    branch: 'mining',
    fromRun: 2,
    description: 'More sides, more sparkle. Gems are worth 50% more.',
    requires: ['seam-reading'],
    points: 30,
    cost: { stone: 2_000 },
    effects: [{ kind: 'gemWorth', mult: 1.5 }],
    doneText: 'A kobold cut a gem by sitting on it. It came out better. Nobody is sure how.',
  },
  {
    id: 'high-vault',
    name: 'High vault',
    branch: 'building',
    fromRun: 2,
    description: 'A taller ceiling over the hoard. The dragon can fill 90% of the lair, and digging the lair costs 25% less.',
    requires: ['stone-stairs'],
    points: 30,
    cost: { stone: 3_000, wood: 3_000 },
    effects: [
      { kind: 'lairShare', share: 0.9 },
      { kind: 'lairDig', mult: 0.75 },
    ],
    doneText: 'The lair got a vaulted ceiling. The dragon stretched for the first time in weeks.',
  },
  {
    id: 'hoard-mosaics',
    name: 'Hoard mosaics',
    branch: 'hoard',
    fromRun: 3,
    description: 'Coins set in patterns on the floor. Shine ×1.2.',
    requires: ['polishing-rags', 'chanting'],
    points: 60,
    cost: { silver: 5_000 },
    effects: [{ kind: 'shine', mult: 1.2 }],
    doneText: 'The hoard has a mosaic now. It shows the dragon. The dragon has stared at it for a whole day.',
  },
  {
    id: 'dragon-broth',
    name: 'Dragon broth',
    branch: 'food',
    fromRun: 3,
    description: 'Grub broth, very thick. The dragon eats 20% less meat.',
    requires: ['fat-grubs'],
    points: 40,
    cost: { meat: 1_000 },
    effects: [{ kind: 'dragonMeat', mult: 0.8 }],
    doneText: 'Somebody boiled the grubs. The dragon drank the whole pot and then the pot.',
  },
  {
    id: 'old-roads',
    name: 'Old roads',
    branch: 'exploring',
    fromRun: 3,
    description: 'The paths the last warren took. Colony sites turn up twice as often.',
    requires: ['wayfinding'],
    points: 40,
    cost: { wood: 2_000 },
    effects: [{ kind: 'colonySites', mult: 2 }],
    doneText: 'The explorers found the old roads, marked with scratches that only a kobold would understand.',
  },
  {
    id: 'gilded-walls',
    name: 'Gilded walls',
    branch: 'hoard',
    fromRun: 4,
    description: 'Gold leaf on the lair walls. Shine ×1.25.',
    requires: ['hoard-mosaics', 'silver-to-gold'],
    points: 100,
    cost: { gold: 2_000 },
    effects: [{ kind: 'shine', mult: 1.25 }],
    doneText: 'The lair walls are gold now. The kobolds have to squint to find the hoard.',
  },
  {
    id: 'egg-songs',
    name: 'Egg songs',
    branch: 'hoard',
    fromRun: 4,
    description: 'The songs the old warren sang to its egg. The dragon grows 50% faster.',
    requires: ['storytelling'],
    points: 80,
    cost: { greens: 5_000 },
    effects: [{ kind: 'grow', mult: 1.5 }],
    doneText: 'The elders remembered the egg songs. The dragon pretends not to listen, and grows.',
  },
  {
    id: 'platinum-leaf',
    name: 'Platinum leaf',
    branch: 'hoard',
    fromRun: 5,
    description: 'Gold leaf, but better. Shine ×1.3.',
    requires: ['gilded-walls', 'gold-to-platinum'],
    points: 160,
    cost: { platinum: 300 },
    effects: [{ kind: 'shine', mult: 1.3 }],
    doneText: 'Platinum leaf went over the gold leaf. The researchers are now arguing about what to put over the platinum.',
  },
  {
    id: 'hoard-lore',
    name: 'Hoard lore',
    branch: 'hoard',
    fromRun: 5,
    repeats: true,
    description: 'Another chapter on how best to pile a hoard. Shine ×1.05 each time.',
    requires: ['platinum-leaf'],
    points: 100,
    cost: { platinum: 1_000 },
    effects: [{ kind: 'shine', mult: 1.05 }],
    doneText: 'The researchers wrote another chapter of hoard lore. It says to put the shiny bits on top.',
  },
  // ---------- dragon-taught: one for each form, in every run after it first appears ----------
  {
    id: 'coin-sniffing',
    name: 'Coin sniffing',
    branch: 'dragon',
    taughtBy: 'copper',
    tier: 4,
    description: 'The Copper dragon could smell a coin through a wall. The Chief brings in 25% more copper.',
    requires: ['scientific-method'],
    points: 30,
    cost: { copper: 10_000 },
    effects: [{ kind: 'chiefCopper', mult: 1.25 }],
    doneText: 'The Chief learned to sniff out coins the way the Copper dragon did. It looks undignified. It works.',
  },
  {
    id: 'sweet-talk',
    name: 'Sweet talk',
    branch: 'dragon',
    taughtBy: 'silver',
    tier: 4,
    description: 'How the Silver dragon talked anyone into anything. Kobolds arrive 15% faster.',
    requires: ['scientific-method'],
    points: 30,
    cost: { greens: 800 },
    effects: [{ kind: 'arrivals', mult: 1.15 }],
    doneText:
      "The Silver dragon could talk a kobold into anything. The kobolds picked up a few of its phrases, and now newcomers can't seem to leave.",
  },
  {
    id: 'golden-coo',
    name: 'Golden coo',
    branch: 'dragon',
    taughtBy: 'gold',
    tier: 4,
    description: 'The soft coo the Gold dragon made over its gold. Shamans refine 20% faster.',
    requires: ['scientific-method'],
    points: 30,
    cost: { silver: 2_000 },
    effects: [m('refine', 1.2)],
    doneText:
      'The Gold dragon used to coo at its gold. The shamans copied the tune into their chanting, and the copper turns faster. The screaming parts are still their own.',
  },
  {
    id: 'platinum-decrees',
    name: 'Platinum decrees',
    branch: 'dragon',
    taughtBy: 'platinum',
    tier: 4,
    description: "How the Platinum dragon gave orders. The Chief's habits are 20% stronger.",
    requires: ['scientific-method'],
    points: 30,
    cost: { gold: 500 },
    effects: [{ kind: 'chiefPerks', mult: 1.2 }],
    doneText:
      'The Chief has started speaking the way the Platinum dragon did, slowly, as if every word cost platinum. Everyone listens harder.',
  },
  {
    id: 'gem-songs',
    name: 'Gem songs',
    branch: 'dragon',
    taughtBy: 'jewelled',
    tier: 4,
    description: 'The humming of a jewelled hide. Explorers find 30% more gems.',
    requires: ['scientific-method'],
    points: 30,
    cost: { stone: 500 },
    effects: [{ kind: 'gems', mult: 1.3 }],
    doneText: 'The kobolds hum the note a jewelled hide made in the dark. Gems hum back, faintly, if you know how to listen.',
  },
  {
    id: 'battle-roars',
    name: 'Battle roars',
    branch: 'dragon',
    taughtBy: 'forge',
    tier: 6,
    description: "The Forge dragon's war cry, in kobold-sized pieces. Raids hit 10% harder.",
    requires: ['scientific-method'],
    points: 40,
    cost: { meat: 300 },
    effects: [{ kind: 'raidPower', mult: 1.1 }],
    doneText:
      "The kobolds copied the Forge dragon's roar for their own war cry. It comes out as more of a squeak, but they mean it, and the defenders can tell.",
  },
  {
    id: 'sunforge',
    name: 'Sunforge',
    branch: 'dragon',
    taughtBy: 'sun',
    tier: 6,
    description: "How the Sun dragon's light showed every flaw in the metal. War gear and kits take 25% less iron.",
    requires: ['scientific-method'],
    points: 40,
    cost: { iron: 200, wood: 300 },
    effects: [{ kind: 'gearIron', mult: 0.75 }],
    doneText:
      'The Sun dragon showed them every crack in the iron. Now the crafter holds each piece up to the light first, and wastes a lot less of it.',
  },
  {
    id: 'jade-terraces',
    name: 'Jade terraces',
    branch: 'dragon',
    taughtBy: 'jade',
    tier: 6,
    description: "How the Jade dragon's bog grew in green steps. Colonies send home 25% more.",
    requires: ['scientific-method'],
    points: 40,
    cost: { greens: 400, stone: 300 },
    effects: [{ kind: 'colonies', mult: 1.25 }],
    doneText:
      "The colonies cut their fields into steps like the Jade dragon's bog. Everything grows on them, including the colonists' opinion of themselves.",
  },
  {
    id: 'rune-wards',
    name: 'Rune wards',
    branch: 'dragon',
    taughtBy: 'rune-king',
    tier: 6,
    description: 'The marks the Rune king left on the walls. Lab mishaps and the haunting happen half as often.',
    requires: ['scientific-method'],
    points: 40,
    cost: { stone: 400 },
    effects: [
      { kind: 'mishap', mult: 0.5 },
      { kind: 'haunt', mult: 0.5 },
    ],
    doneText:
      "The kobolds copied the Rune king's marks over the lab door and the dark corners. Nothing in the dark has stopped being there. It just knocks first.",
  },
  {
    id: 'moss-bedding',
    name: 'Moss bedding',
    branch: 'dragon',
    taughtBy: 'moss',
    tier: 6,
    description: 'How the Moss dragon built its nest. Each bed holds 10% more.',
    requires: ['scientific-method'],
    points: 40,
    cost: { greens: 400, wood: 200 },
    effects: [{ kind: 'beds', mult: 1.1 }],
    doneText: "The kobolds copied the Moss dragon's nest. The den is carpeted in moss now. It is very soft and slightly damp.",
  },
  {
    id: 'coin-towers',
    name: 'Coin towers',
    branch: 'dragon',
    taughtBy: 'hoard',
    tier: 6,
    description: 'How the Hoard dragon stacked its coins. The lair holds 10% more hoard.',
    requires: ['scientific-method'],
    points: 40,
    cost: { stone: 300, gold: 300 },
    effects: [{ kind: 'hoardSpace', mult: 1.1 }],
    doneText: 'The Hoard dragon kept its coins in neat towers. The kobolds learned the trick. The dragon knocks them over on purpose.',
  },
  {
    id: 'fire-setting',
    name: 'Fire-setting',
    branch: 'dragon',
    taughtBy: 'magma',
    tier: 7,
    description: 'How the Magma dragon cracked rock with heat, then cold. Quarry workers cut 20% more stone.',
    requires: ['scientific-method'],
    points: 40,
    cost: { wood: 300 },
    effects: [m('stone', 1.2)],
    doneText:
      "The kobolds watched the Magma dragon crack a boulder by breathing on it and then sitting in a puddle. Now they light fires against the rock and throw water on it. The rock cracks. So do some of the kobolds' nerves.",
  },
  {
    id: 'banked-coals',
    name: 'Banked coals',
    branch: 'dragon',
    taughtBy: 'ember-king',
    tier: 7,
    description: 'How the Ember king never let its fire go out. Exploring is 15% safer.',
    requires: ['scientific-method'],
    points: 40,
    cost: { wood: 200, meat: 100 },
    effects: [{ kind: 'danger', mult: 0.85 }],
    doneText:
      'The Ember king never let its fire go out. The kobolds learned to bank a coal in ash so it burns all day. Explorers carry one into the dark.',
  },
  {
    id: 'thunder-drums',
    name: 'Thunder drums',
    branch: 'dragon',
    taughtBy: 'storm',
    tier: 7,
    description: "The sound of the Storm dragon's thunder. Raids come home 15% sooner.",
    requires: ['scientific-method'],
    points: 40,
    cost: { meat: 200, wood: 200 },
    effects: [{ kind: 'raidTrip', mult: 0.85 }],
    doneText: "The kobolds copied the sound of the Storm dragon's thunder on their war drums, and now raids seem to travel faster.",
  },
  {
    id: 'sky-reading',
    name: 'Sky reading',
    branch: 'dragon',
    taughtBy: 'cloud',
    tier: 7,
    description: 'How the Cloud dragon read omens in the clouds. Oddities turn up 25% more often.',
    requires: ['scientific-method'],
    points: 40,
    cost: { greens: 300 },
    effects: [{ kind: 'oddities', mult: 1.25 }],
    doneText:
      'The Cloud dragon read the clouds like a book. The kobolds can only read them like a very short book, but they keep spotting strange things.',
  },
  // ---------- only found in the Depths (step 6) ----------
  {
    id: 'brood-keeping',
    name: 'Brood-keeping',
    branch: 'food',
    depthsOnly: true,
    tier: 4,
    description: 'Turning the eggs at the right times. Eggs hatch 30% faster, and down here every new kobold comes from an egg.',
    requires: ['scientific-method'],
    points: 30,
    cost: { greens: 300, stone: 100 },
    effects: [{ kind: 'arrivals', mult: 1.3 }],
    doneText: 'The brood-keepers worked out that eggs like to be turned. The eggs had been trying to tell them for some time.',
  },
  {
    id: 'clear-oil',
    name: 'Clear oil',
    branch: 'food',
    depthsOnly: true,
    tier: 4,
    description: 'Straining the grub fat twice. Herders render 50% more lantern oil.',
    requires: ['scientific-method'],
    points: 30,
    cost: { meat: 200, wood: 200 },
    effects: [{ kind: 'oil', mult: 1.5 }],
    doneText:
      'The oil burns clear now, with hardly any smoke. The kobolds can see each other properly for the first time down here, and are a little disappointed.',
  },
  {
    id: 'echo-sounding',
    name: 'Echo-sounding',
    branch: 'exploring',
    depthsOnly: true,
    tier: 4,
    description: 'Shouting into the dark and listening for where it goes. The next stair down is 25% quicker to find.',
    requires: ['scientific-method'],
    points: 30,
    cost: { wood: 200, stone: 200 },
    effects: [{ kind: 'stair', mult: 0.75 }],
    doneText: 'The explorers shout into every crack now. Most of the cracks shout back. One of them is the way down.',
  },
  {
    id: 'deep-tactics',
    name: 'Deep tactics',
    branch: 'war',
    depthsOnly: true,
    tier: 4,
    description: 'Fighting in tunnels, where the walls are close and the ceiling is closer. Raids +30%.',
    requires: ['scientific-method'],
    points: 30,
    cost: { iron: 200, stone: 200 },
    effects: [{ kind: 'raidPower', mult: 1.3 }],
    doneText: 'The kobolds have stopped charging down tunnels three abreast. The tunnels were never three abreast.',
  },
  // ---------- from the shop of ages: the Depths' research, bought for every other warren ----------
  {
    id: 'surface-brood-keeping',
    name: 'Brood-keeping',
    branch: 'food',
    shop: 'brood-keeping',
    tier: 5,
    description: 'Turning the eggs at the right times, as they learned in the Depths. Kobolds arrive 30% faster.',
    requires: ['scientific-method'],
    points: 40,
    cost: { greens: 1_000, stone: 300 },
    effects: [{ kind: 'arrivals', mult: 1.3 }],
    doneText: 'Somebody remembered how the deep warrens turn their eggs. The nursery smells of it now.',
  },
  {
    id: 'surface-deep-tactics',
    name: 'Deep tactics',
    branch: 'war',
    shop: 'deep-tactics',
    requires: ['siege-tactics'],
    points: 55,
    cost: { iron: 2_000, stone: 2_500 },
    description: 'Tunnel fighting, as the Depths taught it. Raids +30%.',
    effects: [{ kind: 'raidPower', mult: 1.3 }],
    doneText: 'The kobolds fight the way the deep warrens do now: low, close, and mostly from behind.',
  },
  {
    id: 'watch-drills',
    name: 'Watch drills',
    branch: 'war',
    depthsOnly: true,
    tier: 4,
    description: 'Every guard knows every tunnel, and where to stand in it. The Watch fights 25% harder.',
    requires: ['scientific-method'],
    points: 30,
    cost: { iron: 150, greens: 300 },
    effects: [{ kind: 'watch', mult: 1.25 }],
    doneText: 'The Watch drills twice a day now. The rest of the warren has learned to walk around them.',
  },
];

/**
 * Projects that work differently in the Depths (T's pick 7): what they do
 * down there instead. Sky reading, Old roads and Siege tactics do nothing (no
 * sky, no old roads, no walls); Moss terraces needs light (in the economy);
 * Sunforge is weaker; Thunder drums and Glowmoss are stronger; Deep
 * expeditions is how the Depths are anyway, so it makes exploring safer.
 */
const DEEP_EFFECTS: Record<string, Effect[]> = {
  'sky-reading': [],
  'old-roads': [],
  'siege-tactics': [],
  'moss-terraces': [],
  sunforge: [{ kind: 'gearIron', mult: 0.9 }],
  'thunder-drums': [{ kind: 'raidTrip', mult: 0.7 }],
  glowmoss: [m('greens', 1.6), { kind: 'flat', target: 'greens', add: 7.5 }],
  'deep-expeditions': [{ kind: 'danger', mult: 0.75 }],
};

export function researchDef(id: string): ResearchDef | undefined {
  return RESEARCH.find((r) => r.id === id);
}

export function isDone(state: GameState, id: string): boolean {
  return state.research.done.includes(id);
}

/** Times a project has been finished this run (repeating ones can be more than 1). */
export function timesDone(state: GameState, id: string): number {
  let n = 0;
  for (const x of state.research.done) if (x === id) n++;
  return n;
}

/** Is the project in this run's tree at all? Lineage projects appear from a given run. */
export function inTree(state: GameState, def: ResearchDef): boolean {
  if (def.depthsOnly && !depthOf(state)) return false;
  if (def.shop && (depthOf(state) || !state.legacy.shopBought.includes(def.shop))) return false;
  if (def.afterAdult && Math.max(state.legacy.record, state.dragon.size) < TUNING.adultSize) return false;
  if (def.afterSeen && !state.legacy.seen.includes(def.afterSeen)) return false;
  if (def.afterMilestone && !hasMilestone(state, def.afterMilestone)) return false;
  if (def.taughtBy && !state.legacy.taught.includes(def.taughtBy)) return false;
  if (tierOf(def) > deepestTier(state)) return false;
  return !def.fromRun || state.legacy.run >= def.fromRun;
}

/** Can this project be picked: open, not done, and everything it needs done? */
export function available(state: GameState, def: ResearchDef): boolean {
  if (!researchOpen(state) || !inTree(state, def) || (!def.repeats && isDone(state, def.id))) return false;
  if (def.id === 'kobold-shaman' && challengeOn(state, 'copper-hearted')) return false;
  return def.requires.every((r) => isDone(state, r));
}

export function researchOpen(state: GameState): boolean {
  return isDone(state, 'scientific-method');
}

/**
 * Keys to deep kobold knowledge, kept for good by every line. Each opens one tier deeper.
 * 1: finish the starting tree in one run. 2: a dragon's first true form.
 * 3: the first grand work finished. 4 (the first cataclysm) waits for cataclysms.
 */
export const KEYS: { id: number; name: string; has: (state: GameState) => boolean }[] = [
  { id: 1, name: 'Finish the starting tree in one run', has: (s) => hasMilestone(s, 'research:tree') },
  { id: 2, name: "A dragon's first true form", has: (s) => s.legacy.bestiary.some((b) => TRUE_FORM_IDS.has(b)) },
  { id: 3, name: 'The first grand work finished', has: anyWorkDone },
  { id: 4, name: 'The first cataclysm weathered', has: () => false },
];
// the true forms' ids, written out here so research doesn't import sites (which imports research)
const TRUE_FORM_IDS = new Set(['sun', 'forge', 'jade', 'moss', 'rune-king', 'hoard', 'magma', 'ember-king', 'storm', 'cloud']);

/** Keys held, in order: each one only counts once the ones before it are held. */
export function keysHeld(state: GameState): number {
  let n = 0;
  for (const k of KEYS) {
    if (!k.has(state)) break;
    n++;
  }
  return n;
}

/** The deepest tier of research open to this line. */
export function deepestTier(state: GameState): number {
  return TUNING.openTiers + keysHeld(state);
}

/** The starting tree: what "finish every project" counts. */
export const STARTING_TREE = RESEARCH.filter((p) => p.start);

const TIER = new Map<string, number>();
/** Steps from the root along the longest line of projects it needs: the root is 0, its children 1. */
export function tierOf(def: ResearchDef): number {
  const known = TIER.get(def.id);
  if (known !== undefined) return known;
  let t = def.tier ?? 0;
  for (const r of def.requires) {
    const need = researchDef(r);
    if (need) t = Math.max(t, tierOf(need) + 1);
  }
  TIER.set(def.id, t);
  return t;
}

/** A project's points and resource cost right now: its base, risen for its tier (and for rounds done, if it repeats). */
export function projectCost(state: GameState, def: ResearchDef): { points: number; cost: Partial<Record<ResourceId, number>> } {
  const steps = Math.max(0, tierOf(def) - 1);
  const again = def.repeats ? TUNING.legacy.loreRise ** timesDone(state, def.id) : 1;
  const rise = TUNING.tierResourceRise ** steps * again;
  const cost: Partial<Record<ResourceId, number>> = {};
  for (const [r, n] of Object.entries(def.cost)) cost[r as ResourceId] = Math.ceil((n ?? 0) * rise);
  return { points: def.points * TUNING.tierCostRise ** steps * again * loreCost(state), cost };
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
  if (!def || !available(state, def) || state.research.current || state.research.side?.id === id) return false;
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
    finish(state, cur.id, done);
  }
  return done;
}

function finish(state: GameState, id: string, done: ResearchDef[]) {
  const def = researchDef(id);
  if (!def) return;
  state.research.done.push(def.id);
  bumpEffects();
  done.push(def);
}

/** Start a second project on the side (a Juggler's lab). It's paid for like any other, and never uses saved-up research. */
export function startSide(state: GameState, id: string): boolean {
  const def = researchDef(id);
  if (!def || !available(state, def) || state.research.side || state.research.current?.id === id || shortOf(state, def).length) return false;
  const { points, cost } = projectCost(state, def);
  for (const [r, n] of Object.entries(cost)) state.res[r as ResourceId] -= n ?? 0;
  state.research.side = { id, need: points, have: 0 };
  return true;
}

/**
 * Put points into the side project. With no Juggler (`on` false) it waits, and
 * becomes the lab's project once that's free, so what was paid isn't lost.
 */
export function addSide(state: GameState, points: number, on: boolean): ResearchDef[] {
  const done: ResearchDef[] = [];
  const side = state.research.side;
  if (!side) return done;
  if (!on) {
    if (!state.research.current) {
      state.research.current = side;
      state.research.side = null;
    }
    return done;
  }
  side.have += points;
  if (side.have >= side.need - 1e-9) {
    state.research.side = null;
    finish(state, side.id, done);
  }
  return done;
}

/** Mark the root done (the dragon teaches it). */
export function openResearch(state: GameState): boolean {
  if (researchOpen(state) || challengeOn(state, 'unscientific')) return false;
  state.research.done.push('scientific-method');
  bumpEffects();
  return true;
}

// Finished research's effects are asked for constantly (thousands of times a
// tick), so they're remembered until research changes. The list of finished
// projects only ever grows by push or gets replaced whole (a load, a new run),
// so checking the list itself, its length and its last item is enough; no
// string key has to be built on every call.
let cachedDone: string[] | null = null;
let cachedLength = -1;
let cachedLast: string | undefined;
let cachedDeep = false;
let cachedGen = -1;
let effectsCache: Effect[] = [];
let effectsGen = 0;
function bumpEffects() {
  effectsGen++;
}

export function effects(state: GameState): Effect[] {
  const done = state.research.done;
  const deep = depthOf(state) > 0;
  const last = done[done.length - 1];
  if (done !== cachedDone || done.length !== cachedLength || last !== cachedLast || deep !== cachedDeep || effectsGen !== cachedGen) {
    cachedDone = done;
    cachedLength = done.length;
    cachedLast = last;
    cachedDeep = deep;
    cachedGen = effectsGen;
    effectsCache = done.flatMap((id) => (deep ? DEEP_EFFECTS[id] : undefined) ?? researchDef(id)?.effects ?? []);
  }
  return effectsCache;
}

/** Product of every multiplying effect of a kind (and target). */
export function mult(state: GameState, kind: Exclude<Effect['kind'], 'flat' | 'unlock' | 'lairShare'>, target?: MultTarget): number {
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

/** The share of the lair the dragon can fill. */
export function lairShare(state: GameState): number {
  let x = TUNING.lairShare;
  for (const e of effects(state)) if (e.kind === 'lairShare') x = Math.max(x, e.share);
  return x;
}

export function unlocked(state: GameState, what: Unlock): boolean {
  // the Depths are deep expeditions all the time
  if (what === 'deep' && depthOf(state) > 0) return true;
  return effects(state).some((e) => e.kind === 'unlock' && e.what === what);
}
