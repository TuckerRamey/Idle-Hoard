// Game content: resources, rooms, the kinds of discovery and the places the
// dragon can raid. Numbers that tune pacing live in tuning.ts.

export type ResourceId = 'copper' | 'silver' | 'gold' | 'platinum' | 'wood' | 'stone' | 'iron' | 'greens' | 'meat';
export type MetalId = 'copper' | 'silver' | 'gold' | 'platinum';

export interface ResourceDef {
  id: ResourceId;
  name: string;
  /** Worth in copper, for hoard metals. They're never spent, only hoarded. */
  value?: number;
}

export const RESOURCES: ResourceDef[] = [
  { id: 'copper', name: 'Copper', value: 1 },
  { id: 'silver', name: 'Silver', value: 10 },
  { id: 'gold', name: 'Gold', value: 100 },
  { id: 'platinum', name: 'Platinum', value: 1_000 },
  { id: 'wood', name: 'Mushroom wood' },
  { id: 'stone', name: 'Stone' },
  { id: 'iron', name: 'Iron' },
  { id: 'greens', name: 'Greens' },
  { id: 'meat', name: 'Meat' },
];

export const METALS: MetalId[] = ['copper', 'silver', 'gold', 'platinum'];

export function resourceDef(id: ResourceId): ResourceDef {
  return RESOURCES.find((r) => r.id === id)!;
}

/** Gems: treasure on the hoard, only ever found. */
export interface GemDef {
  id: string;
  name: string;
  value: number;
}

export const GEMS: GemDef[] = [
  { id: 'quartz', name: 'Quartz', value: 50 },
  { id: 'amber', name: 'Amber', value: 80 },
  { id: 'garnet', name: 'Garnet', value: 400 },
  { id: 'amethyst', name: 'Amethyst', value: 500 },
  { id: 'sapphire', name: 'Sapphire', value: 3_000 },
  { id: 'emerald', name: 'Emerald', value: 4_000 },
  { id: 'ruby', name: 'Ruby', value: 20_000 },
  { id: 'star-diamond', name: 'Star diamond', value: 50_000 },
];

/** How a room's kobolds move in the cave scene. Purely visual. */
export type MotionDef = { kind: 'haul'; lane: number; speed: number } | { kind: 'station'; x: number; y: number; spacing: number };

/**
 * Rooms. Every room works the same way: kobolds put in a room work it up to
 * what its size fits, and the rest dig it bigger. The lair and the den have
 * no work, so everyone put there digs.
 */
export interface RoomDef {
  id: string;
  name: string;
  /** What a worker here is called. */
  worker: string;
  description: string;
  /** What the room's work makes. */
  makes?: ResourceId | 'research' | 'explore' | 'refine';
  /** Research that opens it. */
  requires?: string;
  /** Whether it has an elder's seat. */
  seat: boolean;
  sprite: string;
  motion: MotionDef;
  /** Chronicle line the first time anyone works here. {chief} is the Chief's name. */
  firstText: string;
}

export const ROOMS: RoomDef[] = [
  {
    id: 'lair',
    name: 'Dragon lair',
    worker: 'digger',
    description: 'Holds the hoard and the dragon. The dragon can only grow as big as the lair lets it. Kobolds here dig it bigger.',
    seat: false,
    sprite: 'kobold-digger',
    motion: { kind: 'station', x: 222, y: 98, spacing: 5 },
    firstText: '{chief} pointed at the lair wall and said "bigger". The first digger got to work.',
  },
  {
    id: 'den',
    name: 'Kobold den',
    worker: 'digger',
    description: 'Where kobolds sleep, eat, and do everything kobolds do when not working. Beds set how many can stay. Kobolds here dig it bigger.',
    seat: true,
    sprite: 'kobold-digger',
    motion: { kind: 'station', x: 236, y: 112, spacing: 5 },
    firstText: 'Somebody started digging out a second sleeping nook. It is mostly a hole, but it is their hole.',
  },
  {
    id: 'fields',
    name: 'Moss fields',
    worker: 'field kobold',
    description: 'Edible moss on every surface. Greens feed the kobolds and the animals in the pens.',
    makes: 'greens',
    seat: true,
    sprite: 'kobold-herder',
    motion: { kind: 'station', x: 70, y: 100, spacing: 6 },
    firstText: 'The first field kobold smeared moss on a wall and sat down to watch it grow. It may take a while.',
  },
  {
    id: 'pens',
    name: 'Animal pens',
    worker: 'herder',
    description: 'Kobold herders keep cave beasts here, mostly giant grubs, and fatten them up for the dragon. The beasts eat greens too.',
    makes: 'meat',
    seat: true,
    sprite: 'kobold-herder',
    motion: { kind: 'station', x: 104, y: 96, spacing: 7 },
    firstText: 'The first herder has named every grub. This will make dinner awkward.',
  },
  {
    id: 'grove',
    name: 'Mushroom field',
    worker: 'woodcutter',
    description: 'Mushroom trees, grown and felled for timber. Digging needs it to hold the ceiling up.',
    makes: 'wood',
    seat: true,
    sprite: 'kobold-woodcutter',
    motion: { kind: 'haul', lane: 1, speed: 13 },
    firstText: 'The first woodcutter came back with a mushroom twice their size and a very proud face.',
  },
  {
    id: 'quarry',
    name: 'Deep hole',
    worker: 'quarrier',
    description: 'Where stone is quarried. Digging needs it.',
    makes: 'stone',
    seat: true,
    sprite: 'kobold-miner',
    motion: { kind: 'haul', lane: 2, speed: 11 },
    firstText: 'The first quarrier got a pick nearly bigger than they are. They love it.',
  },
  {
    id: 'expedition',
    name: 'Expedition room',
    worker: 'explorer',
    description: 'Kobolds grab what they need here and go exploring. They bring back shiny things for the hoard, oddities, and now and then a discovery.',
    makes: 'explore',
    seat: true,
    sprite: 'kobold-scout',
    motion: { kind: 'haul', lane: 0, speed: 16 },
    firstText: 'The first explorer went off into the dark with a sack and a candle, and came back with both, plus three coins.',
  },
  {
    id: 'lab',
    name: 'Laboratory',
    worker: 'researcher',
    description: 'Where the kobolds try out what the dragon taught them, usually in ways that are hazardous to their health.',
    makes: 'research',
    requires: 'scientific-method',
    seat: true,
    sprite: 'kobold-researcher',
    motion: { kind: 'station', x: 200, y: 112, spacing: 9 },
    firstText: 'The first researcher set up a lab in a corner. Nobody is allowed to sit near it.',
  },
  {
    id: 'shrine',
    name: 'Shaman circle',
    worker: 'shaman',
    description: 'Shamans chant over the hoard, turning metal into better metal.',
    makes: 'refine',
    requires: 'kobold-shaman',
    seat: true,
    sprite: 'kobold-shaman',
    motion: { kind: 'station', x: 186, y: 112, spacing: 8 },
    firstText: 'The first shaman painted their face with soot and chanted at a copper coin until it went a bit silvery.',
  },
];

export function roomDef(id: string): RoomDef | undefined {
  return ROOMS.find((r) => r.id === id);
}

/** Kinds of discovery an expedition can turn up. */
export interface DiscoveryKind {
  id: string;
  name: string;
  /** What working it gives. */
  gives: ResourceId;
  /** Per worker per hour. */
  rate: number;
  /** How much it holds, [min, max]. */
  amount: [number, number];
  /** Deaths per kobold-hour, [min, max]. */
  danger: [number, number];
  /** How often it turns up, relative to the others. */
  weight: number;
  /** Research needed before it can turn up. */
  requires?: string;
  /** Ways kobolds die here, for the fear wall. */
  fears: string[];
  /** Gives gems (by kind, cheap ones commonest) instead of `gives`. */
  gems?: boolean;
}

export const DISCOVERY_KINDS: DiscoveryKind[] = [
  {
    id: 'mushroom-wood',
    name: 'Mushroom wood field',
    gives: 'wood',
    rate: 25,
    amount: [1_500, 5_000],
    danger: [0.002, 0.01],
    weight: 3,
    fears: ['falling mushrooms', 'spore clouds', 'a mushroom that was a toad'],
  },
  {
    id: 'stone-shelf',
    name: 'Loose stone shelf',
    gives: 'stone',
    rate: 25,
    amount: [1_500, 5_000],
    danger: [0.003, 0.012],
    weight: 3,
    fears: ['rockfalls', 'the floor', 'very heavy stones'],
  },
  {
    id: 'copper-seam',
    name: 'Copper seam',
    gives: 'copper',
    rate: 180,
    amount: [5_000, 25_000],
    danger: [0.004, 0.015],
    weight: 3,
    fears: ['cave-ins', 'copper snakes', 'the dark bit of the seam'],
  },
  {
    id: 'silver-seam',
    name: 'Silver seam',
    gives: 'silver',
    rate: 20,
    amount: [500, 3_000],
    danger: [0.006, 0.02],
    weight: 1.5,
    fears: ['bad air', 'silver spiders', 'echoes'],
  },
  {
    id: 'gold-seam',
    name: 'Gold seam',
    gives: 'gold',
    rate: 2.3,
    amount: [50, 400],
    danger: [0.01, 0.03],
    weight: 0.6,
    fears: ['the gold-eating worm', 'greed', 'a very deep drop'],
  },
  {
    id: 'iron-seam',
    name: 'Iron seam',
    gives: 'iron',
    rate: 12,
    amount: [1_000, 5_000],
    danger: [0.005, 0.018],
    weight: 2,
    requires: 'iron-sense',
    fears: ['rust monsters', 'magnetism', 'the iron golem that was asleep'],
  },
  {
    id: 'platinum-seam',
    name: 'Platinum seam',
    gives: 'platinum',
    rate: 0.27,
    amount: [10, 60],
    danger: [0.02, 0.05],
    weight: 0.3,
    requires: 'deep-expeditions',
    fears: ['the deep things', 'hot rock', 'something that whispers'],
  },
  {
    // explorers find these once they can read a seam, about a third as often as iron; the Kogoat finds them too
    id: 'gem-vein',
    name: 'Gem vein',
    gives: 'copper',
    gems: true,
    rate: 2,
    amount: [100, 400],
    danger: [0.006, 0.02],
    weight: 0.67,
    requires: 'seam-reading',
    fears: ['the deep things', 'hot rock', 'something that whispers'],
  },
];

export function discoveryKind(id: string): DiscoveryKind | undefined {
  return DISCOVERY_KINDS.find((k) => k.id === id);
}

/** Places the dragon can raid. */
export interface TargetDef {
  id: string;
  name: string;
  power: number;
  /** Loot, by metal. Gems come as a worth, turned into gems. */
  loot: Partial<Record<MetalId | 'iron', number>> & { gems?: number };
  hours: number;
  /** Ways kobolds die here, for the fear wall. */
  fears: string[];
}

export const TARGETS: TargetDef[] = [
  { id: 'farmstead', name: 'Lonely farmstead', power: 30, loot: { copper: 2_000 }, hours: 1, fears: ['angry farmers', 'pitchforks', 'a goose'] },
  { id: 'hamlet', name: 'Hamlet', power: 80, loot: { copper: 5_000, silver: 300 }, hours: 2, fears: ['the hamlet dog', 'a rolling cart'] },
  { id: 'village', name: 'Village', power: 200, loot: { copper: 15_000, silver: 2_000 }, hours: 3, fears: ['the village militia', 'church bells'] },
  { id: 'market-town', name: 'Market town', power: 500, loot: { silver: 10_000, gold: 500 }, hours: 4, fears: ['town guards', 'merchants with crossbows'] },
  { id: 'dwarf-hold', name: 'Dwarf hold', power: 1_200, loot: { gold: 4_000, iron: 2_000, gems: 20_000 }, hours: 6, fears: ['dwarf crossbows', 'dwarf axes', 'dwarf grudges'] },
  { id: 'wizard-tower', name: "Wizard's tower", power: 3_000, loot: { gold: 10_000, platinum: 200, gems: 100_000 }, hours: 6, fears: ['fireballs', 'being turned into a newt'] },
  { id: 'walled-city', name: 'Walled city', power: 8_000, loot: { gold: 60_000, platinum: 3_000 }, hours: 8, fears: ['siege engines', 'boiling oil', 'heroes'] },
  { id: 'ancient-keep', name: 'The ancient keep', power: 12_000, loot: { gold: 80_000, platinum: 8_000, gems: 400_000 }, hours: 10, fears: ['the keep\'s old guardians', 'stairs that go the wrong way', 'yesterday'] },
  { id: 'kings-castle', name: "The king's castle", power: 20_000, loot: { platinum: 40_000, gems: 2_000_000 }, hours: 12, fears: ['knights', 'the king himself', 'dragonslayers'] },
];

export function targetDef(id: string): TargetDef | undefined {
  return TARGETS.find((t) => t.id === id);
}

/** The dragon's look by size (cubic paces). Purely visual. */
export const DRAGON_LOOKS: { from: number; name: string; sprite: string }[] = [
  { from: 0, name: 'Wyrmling', sprite: 'wyrmling' },
  { from: 60, name: 'Young dragon', sprite: 'young-dragon' },
  { from: 200, name: 'Adult dragon', sprite: 'adult-dragon' },
  { from: 600, name: 'Elder dragon', sprite: 'elder-dragon' },
  { from: 1_000, name: 'Ancient dragon', sprite: 'ancient-dragon' },
];

/** Hoard pile frame by worth. */
export const HOARD_SIZE_THRESHOLDS = [0, 50, 1_000, 20_000, 500_000, 10_000_000];
