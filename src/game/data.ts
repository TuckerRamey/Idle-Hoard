// Game content: resources, rooms, the kinds of discovery and the places the
// dragon can raid. Numbers that tune pacing live in tuning.ts.

import { rivalLair } from './rivals';
import type { Guarded } from './state';
import { TUNING } from './tuning';
/** The rooms that open later's tuning, for the subrooms' gates. */
const NEW_ROOMS = TUNING.newRooms;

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
  /**
   * What the room's work makes. 'effect' rooms make nothing: their workers
   * give a bonus, a little per worker up to a cap (plan 2b).
   */
  makes?: ResourceId | 'research' | 'explore' | 'refine' | 'effect' | 'trade' | 'train' | 'craft';
  /** Research that opens it (the lab, the shaman circle and the workshop, which take no slot). */
  requires?: string;
  /** Takes a work-room slot. */
  slot?: boolean;
  /**
   * A subroom (T, 6 Dec): built inside the warren's room of this kind, taking
   * no slot. Its kobolds use the parent's working spots, and the parent's
   * spare kobolds dig the whole room. One subroom per parent.
   */
  parent?: string;
  /** Not one of the starting rooms: what lets it be built or swapped in. */
  needs?: { research?: string[]; win?: string; clutch?: boolean; parentSpots?: number };
  /** One line on what it does, for the build list. */
  does?: string;
  /** A site room: the site it belongs to (it exists nowhere else)... */
  site?: string;
  /** ...and any other sites that have it too (the volcano has the vent's ash garden). */
  alsoAt?: string[];
  /** The starting room it stands in for (a site room): it does that job, and the two can't be held together. */
  kind?: string;
  /** What a worker makes an hour, in place of the usual for its kind. */
  rate?: number;
  /** A second good each worker makes an hour. */
  also?: { res: ResourceId; rate: number };
  /** Its beasts eat no greens (the frog ponds). */
  noGreens?: boolean;
  /** A Depths room: only in this band (0 fungal deep, 1 sunless sea, 2 buried city, 3 magma roots). */
  band?: number;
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
    description:
      'Where kobolds sleep, eat, and do everything kobolds do when not working. Beds set how many can stay. Kobolds here dig it bigger.',
    seat: true,
    sprite: 'kobold-digger',
    motion: { kind: 'station', x: 236, y: 112, spacing: 5 },
    firstText: 'Somebody started digging out a second sleeping nook. It is mostly a hole, but it is their hole.',
  },
  {
    id: 'fields',
    slot: true,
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
    slot: true,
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
    slot: true,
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
    slot: true,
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
    slot: true,
    name: 'Expedition room',
    worker: 'explorer',
    description:
      'Kobolds grab what they need here and go exploring. They bring back shiny things for the hoard, oddities, and now and then a discovery.',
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
  {
    id: 'crafter',
    name: 'Workshop',
    worker: 'maker',
    description:
      'Makers hammer iron and wood into kits for the explorers and war gear for the fighters, and treasures for the hoard when nothing else needs making. The crafting elder leads them.',
    makes: 'craft',
    requires: 'crafting-elder',
    seat: true,
    sprite: 'kobold-miner',
    motion: { kind: 'station', x: 0, y: 0, spacing: 8 },
    firstText: 'The first maker sat down in the workshop, picked up the hammer by the wrong end, and got to work.',
  },
  // ---------- rooms that open later (plan 2b): each takes a slot ----------
  {
    id: 'kitchen',
    name: 'Kitchen',
    worker: 'cook',
    description:
      'The cooks have learned what can and can\'t be eaten around the cave, and they make the greens go further by getting creative with "additives" they find lying around.',
    does: `${TUNING.newRooms.kitchen.per * 100}% greens saved per cook, up to ${TUNING.newRooms.kitchen.cap * 100}% at ${Math.round(TUNING.newRooms.kitchen.cap / TUNING.newRooms.kitchen.per)} cooks, the most it takes.`,
    makes: 'effect',
    parent: 'fields',
    needs: { research: ['proper-kitchen'], parentSpots: NEW_ROOMS.subroomSpots },
    seat: false,
    sprite: 'kobold-herder',
    motion: { kind: 'station', x: 0, y: 0, spacing: 8 },
    firstText: 'The first cook put a lid on a pot. The kobolds had never seen a lid. They gathered round to watch it.',
  },
  // ---------- the Depths' band rooms: each band swaps two starting rooms for its own ----------
  {
    id: 'mushroom-farm',
    name: 'Mushroom farm',
    worker: 'field kobold',
    description: 'Pale caps in neat rows, grown on whatever the warren leaves lying about. Better eating than moss down here.',
    does: '40 greens a worker, before the Depths halve it (the moss fields give 30).',
    makes: 'greens',
    kind: 'fields',
    rate: 40,
    slot: true,
    site: 'depths',
    band: 0,
    seat: true,
    sprite: 'kobold-herder',
    motion: { kind: 'station', x: 0, y: 0, spacing: 6 },
    firstText: 'The first mushroom farmer talked to the mushrooms. Nobody knows if it helps. Nobody is willing to stop.',
  },
  {
    id: 'spore-cellar',
    name: 'Spore cellar',
    worker: 'woodcutter',
    description: 'A damp cellar where the great woody stalks grow fast in the spore-fog. Wear something over your snout.',
    does: '26 wood a worker (the mushroom field gives 22).',
    makes: 'wood',
    kind: 'grove',
    rate: 26,
    slot: true,
    site: 'depths',
    band: 0,
    seat: true,
    sprite: 'kobold-woodcutter',
    motion: { kind: 'haul', lane: 1, speed: 13 },
    firstText: 'The first woodcutter came out of the spore cellar sneezing green. It wore off by evening, mostly.',
  },
  {
    id: 'fish-weirs',
    name: 'Fish weirs',
    worker: 'herder',
    description:
      'Stake fences across the black water, where blind white fish swim in and cannot work out how to swim out. They eat no greens.',
    does: '14 meat a herder, and the fish eat no greens.',
    makes: 'meat',
    kind: 'pens',
    rate: 14,
    noGreens: true,
    slot: true,
    site: 'depths',
    band: 1,
    seat: true,
    sprite: 'kobold-herder',
    motion: { kind: 'station', x: 0, y: 0, spacing: 7 },
    firstText: 'The first fish came out of the weir and looked at the herder with no eyes at all. The herder looked away first.',
  },
  {
    id: 'pumps',
    name: 'Pumps',
    worker: 'pumper',
    description: 'The sunless sea leaks into everything. Pumpers keep the warren dry and cut stone from the rock they pump around.',
    does: `15 stone a worker. Without ${TUNING.depths.pumpers} pumpers working, the other work rooms flood and work at ${Math.round(TUNING.depths.flooded * 100)}%.`,
    makes: 'stone',
    kind: 'quarry',
    rate: 15,
    slot: true,
    site: 'depths',
    band: 1,
    seat: true,
    sprite: 'kobold-miner',
    motion: { kind: 'haul', lane: 2, speed: 11 },
    firstText: 'The first pumper pumped all day. The water went down a finger-width. They were very proud of the finger-width.',
  },
  {
    id: 'salvage-pits',
    name: 'Salvage pits',
    worker: 'quarrier',
    description: 'The buried city is already cut into blocks. Somebody just has to dig them out, and the odd iron hinge with them.',
    does: '22 stone and 1 iron a worker.',
    makes: 'stone',
    kind: 'quarry',
    also: { res: 'iron', rate: 1 },
    slot: true,
    site: 'depths',
    band: 2,
    seat: true,
    sprite: 'kobold-miner',
    motion: { kind: 'haul', lane: 2, speed: 11 },
    firstText: 'The first salvager dug out a block with writing on it. Nobody can read it. They put it in the den anyway.',
  },
  {
    id: 'heat-forge',
    name: 'Heat forge',
    worker: 'stoker',
    description: 'Magma close enough to cook on. Stokers bake the woody stalks hard, and the workshop works hotter for it.',
    does: `18 wood a worker, and the workshop works ×${TUNING.depths.heatForge} while it's worked.`,
    makes: 'wood',
    kind: 'grove',
    rate: 18,
    slot: true,
    site: 'depths',
    band: 3,
    seat: true,
    sprite: 'kobold-woodcutter',
    motion: { kind: 'haul', lane: 1, speed: 13 },
    firstText:
      'The first stoker leaned too close to the magma and lost their eyebrows. Kobolds do not have eyebrows. Nobody knows what they lost.',
  },
  {
    id: 'ash-pits',
    name: 'Ash pits',
    worker: 'quarrier',
    description: 'Cooled lava, soft enough to cut when it is new. Hot enough to cook on when it is very new.',
    does: '26 stone a worker (the deep hole gives 22).',
    makes: 'stone',
    kind: 'quarry',
    rate: 26,
    slot: true,
    site: 'depths',
    band: 3,
    seat: true,
    sprite: 'kobold-miner',
    motion: { kind: 'haul', lane: 2, speed: 11 },
    firstText: "The first ash-pit cutter found a footprint in the rock, much bigger than a kobold's. They filled it in.",
  },
  {
    id: 'brood',
    name: 'Brood room',
    worker: 'brood-keeper',
    description: 'Warm stones and a great many eggs. Nobody wanders into the Depths, so every new kobold down here hatches in this room.',
    does: `Each brood-keeper hatches a kobold every ${TUNING.depths.broodHours} hours, while there are beds and spare food.`,
    makes: 'effect',
    parent: 'den',
    site: 'depths',
    seat: false,
    sprite: 'kobold-herder',
    motion: { kind: 'station', x: 0, y: 0, spacing: 8 },
    firstText: 'The first brood-keeper sat on an egg to keep it warm. It hatched under them. They were both very surprised.',
  },
  {
    id: 'watch',
    name: 'The Watch',
    worker: 'guard',
    description: 'A ring of posts at every tunnel mouth, and guards who know which noises are the warren and which are not.',
    does: `Guards make nothing and still eat. When something comes up out of the dark they fight at ×${TUNING.combat.watch} with their kit, and hold the warren while the dragon is out raiding. Kit goes to them first. A full Watch also loses half as many on the stair down.`,
    makes: 'effect',
    slot: true,
    site: 'depths',
    seat: false,
    sprite: 'kobold-scout',
    motion: { kind: 'station', x: 0, y: 0, spacing: 8 },
    firstText:
      'The first guard stood at the tunnel mouth all night, spear ready. Nothing came. The guard is now convinced this is because of the spear.',
  },
  {
    id: 'nursery',
    name: 'Nursery',
    worker: 'nurse',
    description:
      "The warren's own eggs, kept warm, and the hatchlings kept out of trouble. Between the newcomers and the hatchlings, the warren grows faster.",
    does: 'Arrivals 2% faster per nurse, up to 40% at 20 nurses, the most it takes.',
    makes: 'effect',
    parent: 'den',
    needs: { clutch: true },
    seat: false,
    sprite: 'kobold-herder',
    motion: { kind: 'station', x: 0, y: 0, spacing: 8 },
    firstText: 'The first nurse sang the hatchlings a song about the dragon. They all want to be dragons now.',
  },
  {
    id: 'archive',
    name: 'Archive',
    worker: 'scribe',
    description: 'Shelves of scratched slates: everything the lab ever learned, and some of what it only thought it learned.',
    does: 'Research 3% faster per scribe, up to 30% at 10 scribes, the most it takes.',
    makes: 'effect',
    parent: 'lab',
    needs: { research: ['lab-notebooks'], parentSpots: NEW_ROOMS.subroomSpots },
    seat: false,
    sprite: 'kobold-researcher',
    motion: { kind: 'station', x: 0, y: 0, spacing: 8 },
    firstText: "The first scribe filed the lab's notes in order. Nobody can find anything now, but it looks very tidy.",
  },
  {
    id: 'training-pit',
    name: 'Training pit',
    worker: 'trainer',
    description: 'A sandy pit where kobolds practise biting, scratching and running away in formation.',
    does: 'Every trainer who spends a day here fights half again as hard from then on, with or without gear.',
    makes: 'train',
    parent: 'pens',
    needs: { research: ['war-drums'], parentSpots: NEW_ROOMS.subroomSpots },
    seat: false,
    sprite: 'kobold-digger',
    motion: { kind: 'station', x: 0, y: 0, spacing: 8 },
    firstText: 'The first trainer bit a practice dummy. The dummy did not bite back. Confidence is high.',
  },
  {
    id: 'trading-post',
    name: 'Trading post',
    worker: 'trader',
    description:
      'Since the market town learned to fear the dragon, it trades with the warren rather than lose everything. Traders swap what the warren has too much of.',
    does: 'Each trader swaps a surplus good for another, 3 for 1, 30 an hour.',
    makes: 'trade',
    slot: true,
    needs: { win: 'market-town' },
    seat: false,
    sprite: 'kobold-scout',
    motion: { kind: 'station', x: 0, y: 0, spacing: 8 },
    firstText: 'The first trader came back from the market town with exactly what they went for, and a hat. Nobody asked about the hat.',
  },
  {
    id: 'dwarf-forge',
    name: 'Dwarf forge',
    worker: 'smith',
    description: "The dwarf hold's forge, carried home in pieces and put back together mostly right. Smiths help the workshop.",
    does: 'The workshop works 10% faster per smith (twice as fast at 10), and gear takes 2% less iron per smith, up to 20%. It takes 10 smiths at most.',
    makes: 'effect',
    parent: 'quarry',
    needs: { win: 'dwarf-hold', parentSpots: NEW_ROOMS.subroomSpots },
    seat: false,
    sprite: 'kobold-miner',
    motion: { kind: 'station', x: 0, y: 0, spacing: 8 },
    firstText: 'The first smith lit the dwarf forge. It roared. The smith roared back. They are getting on well.',
  },
  {
    id: 'scrying-pool',
    name: 'Scrying pool',
    worker: 'seer',
    description: "A still pool from the wizard's tower. Seers stare into it and tell the explorers where to look.",
    does: 'Discoveries turn up 5% more often per seer, up to 50% at 10 seers, the most it takes.',
    makes: 'effect',
    parent: 'shrine',
    needs: { win: 'wizard-tower', parentSpots: NEW_ROOMS.subroomSpots },
    seat: false,
    sprite: 'kobold-shaman',
    motion: { kind: 'station', x: 0, y: 0, spacing: 8 },
    firstText: 'The first seer stared into the pool for an hour and announced that there was a kobold in it. There was. It was them.',
  },
  {
    id: 'war-camp',
    name: 'War camp',
    worker: 'quartermaster',
    description: 'Maps of the walled city, packed sacks by the door, and quartermasters who know where everything is.',
    does: 'Raids come home 2.5% sooner per quartermaster, up to 25% at 10 quartermasters, the most it takes.',
    makes: 'effect',
    slot: true,
    needs: { win: 'walled-city' },
    seat: false,
    sprite: 'kobold-scout',
    motion: { kind: 'station', x: 0, y: 0, spacing: 8 },
    firstText: 'The first quartermaster counted the sacks, then counted them again. Now there is a list. The list has a list.',
  },
  // ---------- site rooms (plan 2b): each only on its own site, standing in for a starting room ----------
  {
    id: 'ash-garden',
    name: 'Ash garden',
    worker: 'field kobold',
    description: 'Tough grey moss that grows in the ash by the vent. It feeds the warren, slowly.',
    does: '18 greens a worker (the moss fields give 30).',
    makes: 'greens',
    kind: 'fields',
    rate: 18,
    slot: true,
    site: 'fire-vent',
    alsoAt: ['volcano'],
    seat: true,
    sprite: 'kobold-herder',
    motion: { kind: 'station', x: 0, y: 0, spacing: 6 },
    firstText: 'The first field kobold planted moss in the ash. It came up grey and crunchy. They ate it anyway.',
  },
  {
    id: 'lava-grubs',
    name: 'Lava-grub pens',
    worker: 'herder',
    description: 'Grubs that bask on the warm rocks and grow fat on very little. The dragon loves them.',
    does: '16 meat a herder (the animal pens give 11).',
    makes: 'meat',
    kind: 'pens',
    rate: 16,
    slot: true,
    site: 'fire-vent',
    alsoAt: ['volcano'],
    seat: true,
    sprite: 'kobold-herder',
    motion: { kind: 'station', x: 0, y: 0, spacing: 7 },
    firstText: 'The first herder picked up a lava grub. They have since learned to wear gloves.',
  },
  {
    id: 'reed-beds',
    name: 'Reed beds',
    worker: 'field kobold',
    description: 'Reeds in the shallows: the shoots are greens, and the stalks are good for building.',
    does: '24 greens and 6 wood a worker.',
    makes: 'greens',
    kind: 'fields',
    rate: 24,
    also: { res: 'wood', rate: 6 },
    slot: true,
    site: 'drowned-bog',
    seat: true,
    sprite: 'kobold-herder',
    motion: { kind: 'station', x: 0, y: 0, spacing: 6 },
    firstText: 'The first field kobold waded into the reeds and came back with an armful, and a leech.',
  },
  {
    id: 'frog-ponds',
    name: 'Frog ponds',
    worker: 'herder',
    description: 'Big bog frogs that catch their own flies. They eat no greens at all.',
    does: '11 meat a herder, and the frogs eat no greens.',
    makes: 'meat',
    kind: 'pens',
    noGreens: true,
    slot: true,
    site: 'drowned-bog',
    seat: true,
    sprite: 'kobold-herder',
    motion: { kind: 'station', x: 0, y: 0, spacing: 7 },
    firstText: 'The first herder caught a frog. The frog caught a fly. Everyone was very pleased.',
  },
  {
    id: 'mud-pits',
    name: 'Mud pits',
    worker: 'quarrier',
    description: 'There is no good stone in the bog, only mud that dries into something like stone if you are patient.',
    does: '11 stone a worker (the deep hole gives 22).',
    makes: 'stone',
    kind: 'quarry',
    rate: 11,
    slot: true,
    site: 'drowned-bog',
    seat: true,
    sprite: 'kobold-miner',
    motion: { kind: 'haul', lane: 2, speed: 11 },
    firstText: 'The first quarrier made a brick out of mud. It is drying. They are watching it dry.',
  },
  {
    id: 'dwarf-mine',
    name: 'Old dwarf mine',
    worker: 'quarrier',
    description: 'The dwarves dug this mine long ago and left in a hurry. There is still iron in the walls.',
    does: '22 stone and 2 iron a worker.',
    makes: 'stone',
    kind: 'quarry',
    also: { res: 'iron', rate: 2 },
    slot: true,
    site: 'dwarf-ruin',
    seat: true,
    sprite: 'kobold-miner',
    motion: { kind: 'haul', lane: 2, speed: 11 },
    firstText: 'The first quarrier found a dwarf pick in the old mine. It is far too big for them. They use it anyway.',
  },
  {
    id: 'ruin-delving',
    name: 'Ruin delving',
    worker: 'explorer',
    description: 'Explorers set out into the halls of the ruin, which go on further than anyone would like.',
    does: 'Exploring ×1.3, but the ruin is haunted.',
    makes: 'explore',
    kind: 'expedition',
    rate: 1.43,
    slot: true,
    site: 'dwarf-ruin',
    seat: true,
    sprite: 'kobold-scout',
    motion: { kind: 'haul', lane: 0, speed: 16 },
    firstText: 'The first explorer went into the ruin and came back very fast, holding a coin and saying nothing.',
  },
  {
    id: 'charcoal-pits',
    name: 'Charcoal pits',
    worker: 'woodcutter',
    description: 'Nothing grows tall by the volcano, so the kobolds bake what wood they find into charcoal that burns all night.',
    does: '15 wood a worker (the mushroom field gives 22).',
    makes: 'wood',
    kind: 'grove',
    rate: 15,
    slot: true,
    site: 'volcano',
    seat: true,
    sprite: 'kobold-woodcutter',
    motion: { kind: 'haul', lane: 1, speed: 13 },
    firstText: 'The first charcoal burner came back black from head to tail and very pleased with themselves.',
  },
  {
    id: 'obsidian-quarry',
    name: 'Obsidian quarry',
    worker: 'quarrier',
    description: 'Black glass where the lava cooled. It cuts into blocks, and now and then a quartz falls out of it.',
    does: '22 stone a worker, and a quartz now and then.',
    makes: 'stone',
    kind: 'quarry',
    slot: true,
    site: 'volcano',
    seat: true,
    sprite: 'kobold-miner',
    motion: { kind: 'haul', lane: 2, speed: 11 },
    firstText: 'The first quarrier cut a block of obsidian and saw their own face in it. They have been very careful since.',
  },
  {
    id: 'cliff-gardens',
    name: 'Cliff gardens',
    worker: 'field kobold',
    description: 'Moss on the sunny ledges of the peak. More sun, more moss.',
    does: '26 greens a worker.',
    makes: 'greens',
    kind: 'fields',
    rate: 26,
    slot: true,
    site: 'sky-peak',
    seat: true,
    sprite: 'kobold-herder',
    motion: { kind: 'station', x: 0, y: 0, spacing: 6 },
    firstText:
      'The first field kobold tied a rope round their middle and went over the edge to tend the moss. They came back. The rope is a big part of the plan.',
  },
  {
    id: 'eyrie',
    name: 'Eyrie',
    worker: 'lookout',
    description: 'A ledge at the top of the peak where lookouts watch the weather and the roads, and tell the dragon the quick way home.',
    does: 'Raids come home 1.5% sooner per lookout, up to 15%.',
    makes: 'effect',
    slot: true,
    site: 'sky-peak',
    seat: false,
    sprite: 'kobold-scout',
    motion: { kind: 'station', x: 0, y: 0, spacing: 8 },
    firstText: 'The first lookout climbed to the eyrie and shouted that they could see everything. Then they asked how to get down.',
  },
];

const ROOM_BY_ID = new Map(ROOMS.map((r) => [r.id, r]));

export function roomDef(id: string): RoomDef | undefined {
  return ROOM_BY_ID.get(id);
}

/** The starting room a room stands in for: itself, or for a site room the one it replaces. */
export function kindOf(id: string): string {
  return roomDef(id)?.kind ?? id;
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
  /** A supply cache (balance list, 9 Dec): the explorers bring `gives` home at once, enough for `cachePaces` of digging the lair. No place to work. */
  cache?: boolean;
}

export const DISCOVERY_KINDS: DiscoveryKind[] = [
  {
    id: 'mushroom-wood',
    name: 'Cache of mushroom wood',
    gives: 'wood',
    cache: true,
    rate: 25,
    amount: [1_500, 5_000],
    danger: [0.002, 0.01],
    weight: 3,
    fears: ['falling mushrooms', 'spore clouds', 'a mushroom that was a toad'],
  },
  {
    id: 'stone-shelf',
    name: 'Pile of cut stone',
    gives: 'stone',
    cache: true,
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
  /** Loot, by metal. Gems come as a worth, turned into gems. Deep places also give stores, lantern oil, kobold eggs and giant-forged arms. */
  loot: Partial<Record<MetalId | 'iron' | 'greens' | 'wood' | 'oil' | 'eggs' | 'arms', number>> & { gems?: number };
  hours: number;
  /** Ways kobolds die here, for the fear wall. */
  fears: string[];
  /** Deep places: the band they're in, which depth of the band (0 to 2), and whether it's the big one. */
  deep?: { band: number; slot: number; big: boolean };
  /** A guarded place the explorers found (snoop.ts). */
  guarded?: Guarded;
  /** A rival dragon's lair in the Age of Dragons: the season it's from. */
  rival?: number;
}

export const TARGETS: TargetDef[] = [
  {
    id: 'farmstead',
    name: 'Lonely farmstead',
    power: 30,
    loot: { copper: 2_000 },
    hours: 1,
    fears: ['angry farmers', 'pitchforks', 'a goose'],
  },
  { id: 'hamlet', name: 'Hamlet', power: 80, loot: { copper: 5_000, silver: 300 }, hours: 2, fears: ['the hamlet dog', 'a rolling cart'] },
  {
    id: 'village',
    name: 'Village',
    power: 200,
    loot: { copper: 15_000, silver: 2_000 },
    hours: 3,
    fears: ['the village militia', 'church bells'],
  },
  {
    id: 'market-town',
    name: 'Market town',
    power: 500,
    loot: { silver: 10_000, gold: 500 },
    hours: 4,
    fears: ['town guards', 'merchants with crossbows'],
  },
  {
    id: 'dwarf-hold',
    name: 'Dwarf hold',
    power: 1_200,
    loot: { gold: 4_000, iron: 2_000, gems: 20_000 },
    hours: 6,
    fears: ['dwarf crossbows', 'dwarf axes', 'dwarf grudges'],
  },
  {
    id: 'wizard-tower',
    name: "Wizard's tower",
    power: 3_000,
    loot: { gold: 10_000, platinum: 200, gems: 100_000 },
    hours: 6,
    fears: ['fireballs', 'being turned into a newt'],
  },
  {
    id: 'walled-city',
    name: 'Walled city',
    power: 8_000,
    loot: { gold: 60_000, platinum: 3_000 },
    hours: 8,
    fears: ['siege engines', 'boiling oil', 'heroes'],
  },
  {
    id: 'ancient-keep',
    name: 'The ancient keep',
    power: 12_000,
    loot: { gold: 80_000, platinum: 8_000, gems: 400_000 },
    hours: 10,
    fears: ["the keep's old guardians", 'stairs that go the wrong way', 'yesterday'],
  },
  {
    id: 'kings-castle',
    name: "The king's castle",
    power: 20_000,
    loot: { platinum: 40_000, gems: 2_000_000 },
    hours: 12,
    fears: ['knights', 'the king himself', 'dragonslayers'],
  },
];

/**
 * The Depths' places to raid: two a depth, a quick one and a big one, six to
 * a band, different in each band. Strength and loot here are at the
 * band's first lap; deep-raids.ts scales them by the depth they sit at.
 */
const DEEP_BANDS: { names: [string, string][]; loot: TargetDef['loot']; fears: string[] }[] = [
  {
    names: [
      ["Spore-gatherers' camp", 'The puffball hall'],
      ["A hermit's hollow", 'The fungus court'],
      ["The rot-farmers' terraces", 'The mushroom kingdom'],
    ],
    loot: { greens: 1_500, wood: 1_200, oil: 150 },
    fears: ['spore clouds', "the fungus court's spearmen", 'a mushroom that was not a mushroom'],
  },
  {
    names: [
      ["A blind fishers' raft", 'The drowned chapel'],
      ["A pearl-diver's grotto", 'The black lighthouse'],
      ['The eel-folk weirs', 'The sunless harbour'],
    ],
    loot: { gems: 15_000, silver: 1_000, oil: 300 },
    fears: ['the black water', 'eel-folk harpoons', 'something under the boat'],
  },
  {
    names: [
      ["A scavengers' den", 'The sunken market'],
      ['The collapsed library', 'The old mint'],
      ["A ghoul-warden's post", 'The buried palace'],
    ],
    loot: { platinum: 150, eggs: 3 },
    fears: ['falling masonry', 'ghouls', 'a street that ended'],
  },
  {
    names: [
      ['A salamander nest', 'The cinder foundry'],
      ['The obsidian quarry', "The fire-giants' gate"],
      ["An ash-wyrm's wallow", "The giants' forge"],
    ],
    loot: { iron: 800, arms: 1 },
    fears: ['the heat', 'fire-giants', 'the floor being lava'],
  },
];

const slug = (n: string) =>
  n
    .toLowerCase()
    .replace(/'/g, '')
    .replace(/^the |^an? /, '')
    .replace(/[^a-z]+/g, '-')
    .replace(/-$/, '');

export const DEEP_TARGETS: TargetDef[] = DEEP_BANDS.flatMap((b, band) =>
  b.names.flatMap(([quick, big], slot) =>
    (
      [
        [quick, false],
        [big, true],
      ] as const
    ).map(([name, isBig]) => ({
      id: `deep-${slug(name)}`,
      name,
      power: isBig ? TUNING.depths.bigPower : TUNING.depths.quickPower,
      loot: Object.fromEntries(Object.entries(b.loot).map(([k, n]) => [k, Math.round((n ?? 0) * (isBig ? TUNING.depths.bigLoot : 1))])),
      hours: isBig ? TUNING.depths.bigHours : TUNING.depths.quickHours,
      fears: b.fears,
      deep: { band, slot, big: isBig },
    })),
  ),
);

/** A place's name after "the": "the village", "the ancient keep", "the puffball hall", "the spore-gatherers' camp". */
export function placeName(target: TargetDef): string {
  const n = target.name.replace(/^(The|An?) /, '');
  return n.charAt(0).toLowerCase() + n.slice(1);
}

export function targetDef(id: string): TargetDef | undefined {
  return TARGETS.find((t) => t.id === id) ?? DEEP_TARGETS.find((t) => t.id === id) ?? rivalLair(id);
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
