// The oddities shelf: things happenings leave behind. Only found ones are shown.

export interface OddityDef {
  /** Only expeditions bring it back. */
  expedition?: boolean;
  id: string;
  name: string;
  /** Shown on the shelf. {n} becomes how many you have. */
  description: string;
  /** Stacking oddities keep counting up; others are found once. */
  stacks: boolean;
}

export const ODDITIES: OddityDef[] = [
  { id: 'kogoat', name: 'The Kogoat', description: 'A lost goat, now an honorary kobold. Morale is up.', stacks: false },
  {
    id: 'lanterns',
    name: 'Broken lanterns',
    description: '{n} of them. None of them light. The Chief says that is not the point.',
    stacks: true,
  },
  { id: 'big-hat', name: 'A hat far too big', description: 'Worn proudly, mostly over the eyes.', stacks: false },
  { id: 'silver-spoon', name: "Someone else's silver spoon", description: 'Its owner has not come looking. Yet.', stacks: false },
  { id: 'crab-rock', name: 'Crab-shaped rock', description: 'It is not a crab. Everyone has checked.', stacks: false },
  { id: 'tiny-sword', name: 'A sword one kobold tall', description: 'Pulled from a stone. Nobody knows who left it there.', stacks: false },
  { id: 'first-scale', name: "The dragon's first scale", description: 'Shed in its sleep and polished daily.', stacks: false },
  {
    id: 'mystery-coin',
    name: 'A coin nobody has seen before',
    description: 'It came out of a research explosion. One side shows a dragon, the other a kobold. The kobold is winking.',
    stacks: false,
  },
  {
    id: 'shed-scales',
    name: 'Shed dragon scales',
    description: '{n} of them, each the size of a shield. The dragon leaves them for kobolds it likes. Nobody knows what they are for yet.',
    stacks: true,
  },
  {
    id: 'old-bones',
    name: 'Very old bones',
    description: '{n} of them, dug out of the walls. They belonged to something enormous. It is definitely gone.',
    stacks: true,
  },
  {
    id: 'fossil',
    name: 'Fossils',
    description: '{n} stone shells and bones, from things that lived down here before anyone. One of them looks a bit like the Chief.',
    stacks: true,
  },
  {
    id: 'first-gems',
    name: 'First gems',
    description: 'The first of each kind of gem found, kept apart from the hoard: {n} so far. The dragon checks on them.',
    stacks: true,
  },
  {
    id: 'dwarf-tools',
    name: 'Dwarf-made tools',
    description: '{n} found in the walls, still sharp. Too good to wear out, so they hang on the wall.',
    stacks: true,
  },
  {
    id: 'raid-banners',
    name: 'Raid banners',
    description: '{n} banners torn down by the dragon and carried home. The kobolds sleep under them.',
    stacks: true,
  },
  {
    id: 'town-bell',
    name: 'A town bell',
    description: 'The dragon carried it home from a raid. Somebody rings it whenever it wakes up.',
    stacks: false,
  },
  {
    id: 'wizard-hat',
    name: "A wizard's hat",
    description: 'Still a little bit magic. It changes colour when the Chief lies.',
    stacks: false,
  },
  {
    id: 'snail-jar',
    name: 'A jar of snails',
    description: "From the wizard's tower, labelled DO NOT. Nobody opened it. There are snails on the outside of it anyway.",
    stacks: false,
  },
  {
    id: 'shed-skins',
    name: 'Shed dragon skins',
    description: '{n} of them, each bigger than the last. Kept rolled up beside the hoard like rugs.',
    stacks: true,
  },
  // brought back by explorers
  {
    id: 'map-scraps',
    name: 'Map scraps',
    description: "{n} scraps of maps from somebody else's expeditions. None of them agree with each other.",
    stacks: true,
    expedition: true,
  },
  {
    id: 'glow-worm-jar',
    name: 'A jar of glow-worms',
    description: 'The explorers keep it by the door. It is the only light that never goes out.',
    stacks: false,
    expedition: true,
  },
  {
    id: 'dwarf-helmet',
    name: 'A dwarf helmet',
    description: 'Far too big. Three kobolds can fit in it at once, and often do.',
    stacks: false,
    expedition: true,
  },
  {
    id: 'singing-stone',
    name: 'A singing stone',
    description: 'It hums when it is happy. Nobody knows what makes it happy.',
    stacks: false,
    expedition: true,
  },
  {
    id: 'odd-skulls',
    name: 'Odd skulls',
    description: '{n} skulls of things nobody can name. One of them has too many eyes.',
    stacks: true,
    expedition: true,
  },
  {
    id: 'lost-boots',
    name: 'Lost boots',
    description: '{n} boots, none of them in pairs. Somebody down there is walking around with one foot cold.',
    stacks: true,
    expedition: true,
  },
  {
    id: 'statue-nose',
    name: "A statue's nose",
    description: 'From a very big statue, very far down. The rest of the statue is still there, looking annoyed.',
    stacks: false,
    expedition: true,
  },
  // the Depths: left by happenings down there (happenings.ts)
  {
    id: 'blind-fish',
    name: 'Blind fish in jars',
    description: '{n} white fish from the black water, each in its own jar. They stare at nothing, very hard.',
    stacks: true,
  },
  {
    id: 'black-lantern',
    name: 'A lantern that burns black',
    description: 'It gives off dark instead of light. Sitting under it feels like night, so the kobolds take turns napping there.',
    stacks: false,
  },
  {
    id: 'stair-stones',
    name: 'Stair-stones',
    description: "{n} stones from the stairs down, worn into dips by feet much older than the warren's.",
    stacks: true,
  },
  {
    id: 'great-puffballs',
    name: 'Great puffballs',
    description: '{n} puffballs the size of doors, dried and stood in the corners. Nobody touches them. Nobody says why.',
    stacks: true,
  },
  {
    id: 'drowned-bell',
    name: 'A drowned bell',
    description: 'Pulled from a pool with no bottom. It rings by itself when the water rises, far away.',
    stacks: false,
  },
  { id: 'giants-thimble', name: "A giant's thimble", description: 'Big enough to sleep in. Somebody does.', stacks: false },
  {
    id: 'cave-pearl',
    name: 'Cave pearls',
    description: '{n} round white stones from a deep pool. The dragon likes to roll them about.',
    stacks: true,
    expedition: true,
  },
];

export function oddityText(def: OddityDef, count: number): string {
  return def.description.replaceAll('{n}', count.toLocaleString('en-US'));
}
