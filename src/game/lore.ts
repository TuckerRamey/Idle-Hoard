// Lore: pages that tell the world's story. They sit on their own subtab of
// the oddities shelf and are kept for good, like the bestiary. They have no
// perk and add no appeal (they're kept apart from the shelf). Each chapter's
// pages turn up in order, so the story reads straight through.

import { DEEP_TARGETS, placeName } from './data';
import { kogoatActive } from './kogoat';
import { snailsActive } from './snails';
import type { GameState } from './state';
import { TUNING } from './tuning';

export type ChapterId = 'wizard' | 'before' | 'keep' | 'scourge' | 'below';

export interface Chapter {
  id: ChapterId;
  name: string;
}

export interface LorePage {
  id: string;
  chapter: ChapterId;
  name: string;
  /** What it says. {dragons} becomes how many dragons the kobolds had raised when it was found. */
  text: string;
}

/** Oldest story first. */
export const CHAPTERS: Chapter[] = [
  { id: 'keep', name: 'The ancient keep' },
  { id: 'before', name: 'Before anyone' },
  { id: 'wizard', name: "The wizard's notes" },
  { id: 'scourge', name: 'The dragon scourge' },
  { id: 'below', name: 'From below' },
];

export const LORE: LorePage[] = [
  // the wizard's tower: one page a win, in order
  {
    id: 'wizard-1',
    chapter: 'wizard',
    name: 'A torn title page',
    text: '"On Room, Time and Growing Things. Volume four. Volumes one to three were eaten (see Subject G)."',
  },
  {
    id: 'wizard-2',
    chapter: 'wizard',
    name: 'Subject G',
    text: '"One goat, ordinary. Fed it a spoonful of sand from the old hourglass at the keep. Day one: it was in two places. Day two: it was in the cupboard before I opened the cupboard. Day three: it ate volumes one to three. Day four: gone. The door was locked from the inside. If found, do not stare back."',
  },
  {
    id: 'wizard-3',
    chapter: 'wizard',
    name: 'Subject S',
    text: '"Common garden snails, soaked in growing-draught. Put one in a cupboard to keep it safe. The cupboard is now a hall. Put the rest in a jar. Labelled the jar."',
  },
  {
    id: 'wizard-4',
    chapter: 'wizard',
    name: 'Subject M',
    text: '"Taught a mushroom to talk. It has not stopped. Moved it to the cellar. I can hear it through the floor. It is talking about me."',
  },
  {
    id: 'wizard-5',
    chapter: 'wizard',
    name: 'Subject W',
    text: '"Charmed the well to grant wishes. Wished for gold. The well is now a very slightly gold colour. Wished for it to be a proper well again. It is now a proper well, again, and again, and again."',
  },
  {
    id: 'wizard-6',
    chapter: 'wizard',
    name: 'The empty cage',
    text: '"Subject D. Cage empty. Bars bent outward." The notes on Subject D go no further than: "it went down."',
  },
  {
    id: 'wizard-7',
    chapter: 'wizard',
    name: 'A note pinned to the door',
    text: '"The dragons are coming back. The keep\'s old records say so. Gone to the keep to ask for more sand. If a dragon comes, it is too late anyway. Leave the jar."',
  },
  // the ancient keep: one page a win, in order
  {
    id: 'keep-1',
    chapter: 'keep',
    name: "A guardian's roll",
    text: '"The keep was raised in the year the sky went quiet. Its guardians are sworn to watch for the second coming."',
  },
  {
    id: 'keep-2',
    chapter: 'keep',
    name: 'A carving over the gate',
    text: '"Dragons once covered the sky. Every kingdom burned. Then one day the dragons stopped coming, and nobody knew why."',
  },
  {
    id: 'keep-3',
    chapter: 'keep',
    name: "The keeper's notes on the hourglass",
    text: '"We cannot fight them, so we will wait them out. The glass holds back the years. Turn it only when the sky goes dark."',
  },
  {
    id: 'keep-4',
    chapter: 'keep',
    name: 'The last entry',
    text: '"The glass has cracked. The sand runs both ways now. A wizard came asking for a spoonful. We gave him one to make him go away."',
  },
  {
    id: 'keep-5',
    chapter: 'keep',
    name: 'A tapestry',
    text: 'Dragons over burning towns, from one end to the other. In every corner, small figures with tails are carrying eggs.',
  },
  // before anyone: with things the explorers bring back
  {
    id: 'before-map',
    chapter: 'before',
    name: 'The map, put together',
    text: "Five scraps fit. It's a map of the world, every kingdom crossed out in old ink, with a small dragon drawn in each.",
  },
  {
    id: 'before-statue',
    chapter: 'before',
    name: 'The rest of the statue',
    text: "The explorers went back to look. It's a kobold, very big and very old, holding an egg up to the sky.",
  },
  {
    id: 'before-ledger',
    chapter: 'before',
    name: "A dwarf's ledger",
    text: 'Tucked inside the helmet. "Dug too deep. Found a door. Closed the door. Told nobody."',
  },
  {
    id: 'before-skull',
    chapter: 'before',
    name: 'A note in the biggest skull',
    text: '"Subject D was here." The handwriting is the wizard\'s.',
  },
  // the dragon scourge: one page an era
  {
    id: 'scourge-1',
    chapter: 'scourge',
    name: 'A notice on the village well',
    text: '"A dragon has been seen near the farmstead. Do not feed it."',
  },
  {
    id: 'scourge-2',
    chapter: 'scourge',
    name: 'A market broadsheet',
    text: '"A second dragon has been sighted. The first one has not gone away. The price of sheep is up."',
  },
  {
    id: 'scourge-3',
    chapter: 'scourge',
    name: 'A city decree',
    text: '"The walls are to be built higher. A dragon tax is to be paid by all. There are now {dragons} dragons, and the council would like to know where they are coming from."',
  },
  {
    id: 'scourge-4',
    chapter: 'scourge',
    name: "A letter with the king's seal",
    text: '"Find out who is raising the dragons. Reports say small, scaly, with tails, and very organised."',
  },
  {
    id: 'scourge-5',
    chapter: 'scourge',
    name: 'A crusade proclamation',
    text: '"Every sword in the kingdom is called to march on the dragons. Bring your own sword."',
  },
  {
    id: 'scourge-6',
    chapter: 'scourge',
    name: 'A ballad sheet',
    text: '"Of the seven kingdoms there are four, and of the four there are three, and the dragon\'s at the door."',
  },
  {
    id: 'scourge-7',
    chapter: 'scourge',
    name: 'A letter from a refugee',
    text: '"The sky is full. We have gone underground. The kobolds were here first and are not happy about it."',
  },
  {
    id: 'scourge-8',
    chapter: 'scourge',
    name: "A page in the king's hand",
    text: '"We have moved into the old keep. The guardians say there was an hourglass. Somebody took it."',
  },
  // from below: won in the Depths, raiding deep places or beating off what comes up out of the dark
  {
    id: 'below-1',
    chapter: 'below',
    name: 'The back of a door',
    text: 'Scratched into it, low down, in a hand used to tunnels: "Somebody up there keeps closing this."',
  },
  {
    id: 'below-2',
    chapter: 'below',
    name: 'A tally on a cave wall',
    text: 'Rows and rows of claw marks, counted off in sevens. At the end of the last row, a little drawing of an egg going up a stair.',
  },
  {
    id: 'below-3',
    chapter: 'below',
    name: "A fisher's prayer",
    text: '"Lord of the black water, keep the lights away from us. Lights mean something has come down."',
  },
  {
    id: 'below-4',
    chapter: 'below',
    name: 'A page from a burned book',
    text: '"The city went under in a single night, and by morning nobody above remembered it had been there. That was the idea."',
  },
  {
    id: 'below-5',
    chapter: 'below',
    name: "A giant's tally stick",
    text: 'A notch for every dragon that ever came down the long stair. There are a great many notches. The last one is fresh.',
  },
  {
    id: 'below-6',
    chapter: 'below',
    name: "A note in the wizard's hand",
    text: '"Found Subject D. Subject D is very large now. It sends its regards. I am coming home the long way." There is nothing after it.',
  },
  {
    id: 'below-7',
    chapter: 'below',
    name: 'A carving under the magma roots',
    text: 'Kobolds, hundreds of them, carrying an egg down a stair that goes on past the edge of the stone.',
  },
  {
    id: 'below-8',
    chapter: 'below',
    name: 'The last page',
    text: '"Before the dragons there was the deep, and before the deep there were the kobolds. They were never here first. They are always here last."',
  },
];

export function lorePage(id: string): LorePage | undefined {
  return LORE.find((p) => p.id === id);
}

/** A found page's text, with what was true when it was found filled in. */
export function loreText(state: GameState, page: LorePage): string {
  const rec = state.legacy.lore[page.id];
  return page.text.replaceAll('{dragons}', (rec?.dragons ?? state.legacy.run).toLocaleString('en-US'));
}

/** Places at the village or bigger: where the world's side of the story turns up. */
const TOWNS = ['village', 'market-town', 'walled-city', 'kings-castle'];

/** The next page of a chapter not found yet, in order. */
function nextIn(state: GameState, chapter: ChapterId): LorePage | undefined {
  return LORE.find((p) => p.chapter === chapter && !state.legacy.lore[p.id]);
}

/** Put a page in the lore. Returns its chronicle lines (none if it was already found). */
function find(state: GameState, page: LorePage | undefined, at: number, intro: string): string[] {
  if (!page || state.legacy.lore[page.id]) return [];
  const leg = state.legacy;
  leg.lore[page.id] = { run: leg.run, era: leg.era, dragons: leg.run, at };
  const chief = state.chief?.name ?? 'The Chief';
  const out = [`${intro} ${page.name}. It's in the lore now.`];
  if (page.id === 'wizard-2' && kogoatActive(state))
    out.push(`${chief} read the page about Subject G out loud. The Kogoat left the room. Nobody saw it leave.`);
  if (page.id === 'wizard-3' && snailsActive(state))
    out.push(`${chief} read the page about Subject S to the snails. The snails did not look up.`);
  if (page.id === 'keep-5') out.push('The kobolds looked at the tapestry for a long time. Then they hung it in the den.');
  return out;
}

/** The scourge page for an era. The first warren, before the eras, counts as era 1. */
export function scourgePage(era: number): LorePage | undefined {
  return lorePage(`scourge-${Math.max(1, era)}`);
}

/** A raid was won: the tower and the keep give their next page; a town gives this era's scourge page. */
export function loreFromRaid(state: GameState, target: string, at: number, rand: () => number): string[] {
  // the Depths: the buried city's places always have something to read, the others sometimes
  const deep = DEEP_TARGETS.find((x) => x.id === target);
  if (deep)
    return deep.deep!.band === 2 || rand() < TUNING.depths.loreChance
      ? loreFromBelow(state, at, `Carried home from the ${placeName(deep)}:`)
      : [];
  if (target === 'wizard-tower') return find(state, nextIn(state, 'wizard'), at, "Among the wizard's papers the kobolds carried home:");
  if (target === 'ancient-keep') return find(state, nextIn(state, 'keep'), at, 'From the ancient keep, the kobolds carried home:');
  if (TOWNS.includes(target)) {
    const p = scourgePage(state.legacy.era);
    return find(state, p, at, `Pulled off a wall in the ${target === 'kings-castle' ? "king's castle" : target.replace('-', ' ')}:`);
  }
  return [];
}

/** The next page of From below. */
export function loreFromBelow(state: GameState, at: number, intro: string): string[] {
  return find(state, nextIn(state, 'below'), at, intro);
}

/** The explorers brought back an oddity: some carry a page. */
export function loreFromExplorers(state: GameState, oddity: string, at: number): string[] {
  const n = state.oddities[oddity]?.count ?? 0;
  const L = TUNING.lore;
  const page =
    oddity === 'map-scraps' && n >= L.mapScraps
      ? 'before-map'
      : oddity === 'statue-nose'
        ? 'before-statue'
        : oddity === 'dwarf-helmet'
          ? 'before-ledger'
          : oddity === 'odd-skulls' && n >= L.oddSkulls
            ? 'before-skull'
            : null;
  return page ? find(state, lorePage(page), at, 'The explorers found something to read:') : [];
}

/** A guarded ruin: the next page from before anyone, if there is one left. */
export function loreFromRuin(state: GameState, at: number): string[] {
  return find(state, nextIn(state, 'before'), at, 'There was something to read in the ruin:');
}

/** Debug: find the next missing page, whatever it is. */
export function findNextLore(state: GameState, at: number): string[] {
  return find(
    state,
    LORE.find((p) => !state.legacy.lore[p.id]),
    at,
    'Found (debug):',
  );
}

export function loreCount(state: GameState): number {
  return LORE.filter((p) => state.legacy.lore[p.id]).length;
}
