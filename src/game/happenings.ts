// Happenings: small, unlikely, silly things that happen to the warren now and
// then. Kobolds always come out unscathed. Some bring a little copper.

import { KOBOLD_NAMES } from './chief';
import { ODDITIES } from './oddities';
import { chiefRate, shinyRate, store } from './economy';
import { inRoom, population, roomFor } from './rooms';
import { addHistory, namedIn } from './named';
import { addChronicle, type GameState, type NamedKobold } from './state';

export interface HappeningDef {
  id: string;
  /** {chief} and {kobold} are filled in. */
  text: string;
  /** Copper reward, as this many seconds of current income. 0 for none. */
  rewardSeconds: number;
  /** 1: only once hatched. 2: only once a young dragon (60 paces). */
  minStage?: number;
  /** 0: only while it's still an egg. */
  maxStage?: number;
  /** A room id someone must be working. */
  needsJob?: string;
  /** Oddity left behind for the shelf. One-off oddities make this happening once-only. */
  oddity?: string;
  /** For stacking oddities: how many arrive, [min, max]. */
  oddityCount?: [number, number];
  /** Only in the Depths, where these are all that happens. */
  deep?: boolean;
}

export const HAPPENINGS: HappeningDef[] = [
  {
    id: 'egg-apology',
    text: '{chief} tripped over the egg, apologised to it for an hour, and found three coins underneath.',
    rewardSeconds: 20,
    maxStage: 0,
  },
  {
    id: 'egg-warm',
    text: 'The egg felt warm today. {chief} told everyone it purred. Nobody believes this.',
    rewardSeconds: 0,
    maxStage: 0,
  },
  { id: 'well', text: '{kobold} fell down a well and climbed out holding a bucket of copper.', rewardSeconds: 60, needsJob: 'expedition' },
  {
    id: 'cave-in',
    text: 'A small cave-in buried {kobold}. They dug out the other side, straight into a copper seam.',
    rewardSeconds: 90,
    needsJob: 'quarry',
  },
  {
    id: 'sneeze',
    text: '{kobold} sneezed so hard a loose stone fell out of the wall, along with a forgotten coin purse.',
    rewardSeconds: 45,
    needsJob: 'expedition',
  },
  {
    id: 'goat',
    text: 'A lost goat wandered into the warren. It is now an honorary kobold: the Kogoat.',
    rewardSeconds: 0,
    oddity: 'kogoat',
  },
  {
    id: 'lantern',
    text: '{chief} came back with {n} more broken lanterns and would not explain.',
    rewardSeconds: 0,
    oddity: 'lanterns',
    oddityCount: [2, 25],
  },
  {
    id: 'crab-rock',
    text: '{kobold} found a rock shaped exactly like a crab. It is not a crab. They checked several times.',
    rewardSeconds: 0,
    oddity: 'crab-rock',
  },
  {
    id: 'tiny-sword',
    text: '{kobold} pulled a tiny sword out of a stone. Nobody knows who left it there.',
    rewardSeconds: 0,
    oddity: 'tiny-sword',
  },
  {
    id: 'first-scale',
    text: 'The dragon shed its first scale in its sleep. {chief} polished it for an hour.',
    rewardSeconds: 0,
    minStage: 1,
    oddity: 'first-scale',
  },
  {
    id: 'bat',
    text: 'A bat stole a coin from the hoard. {kobold} stole three back from the bat.',
    rewardSeconds: 30,
    needsJob: 'expedition',
  },
  {
    id: 'singed',
    text: "The dragon sneezed a tiny flame and singed {kobold}'s tail. {kobold} says it was on purpose.",
    rewardSeconds: 0,
    minStage: 1,
  },
  {
    id: 'lunch',
    text: "{kobold} got lost for a whole afternoon and came back with someone else's lunch and a silver spoon.",
    rewardSeconds: 60,
    minStage: 1,
    oddity: 'silver-spoon',
  },
  {
    id: 'mine-cart',
    text: '{kobold} tried riding a mine cart. It went well, then very badly, then well again. They found ore at the bottom.',
    rewardSeconds: 90,
    needsJob: 'quarry',
  },
  {
    id: 'hat',
    text: '{kobold} found a hat. It is far too big. They are wearing it anyway and refuse to discuss it.',
    rewardSeconds: 0,
    oddity: 'big-hat',
  },
  {
    id: 'tip',
    text: 'An adventurer peeked into the cave, saw the dragon snoring, and quietly left a tip.',
    rewardSeconds: 120,
    minStage: 2,
  },
  {
    id: 'toad',
    text: '{kobold} chopped at a giant mushroom. It was a very surprised toad. They apologised and it moved out of the way.',
    rewardSeconds: 0,
    needsJob: 'grove',
  },
  {
    id: 'spores',
    text: '{kobold} sneezed in a cloud of mushroom spores and glowed faintly green for a day. Night shifts were never easier.',
    rewardSeconds: 30,
    needsJob: 'grove',
  },
  {
    id: 'window',
    text: '{kobold} dug into the den from the wrong side. The hole is now called a window, and everyone agrees it was the plan.',
    rewardSeconds: 0,
    needsJob: 'den',
  },
  {
    id: 'old-coins',
    text: "{kobold} dug into a forgotten stash of somebody else's coins. Finders keepers.",
    rewardSeconds: 120,
    needsJob: 'den',
  },
  {
    id: 'wrong-sack',
    text: '{kobold} hauled home the wrong sack. It was full of silver. Nobody is giving it back.',
    rewardSeconds: 120,
    needsJob: 'expedition',
  },
  // the Depths: the same kobolds, in a darker voice (only these happen down there)
  {
    id: 'deep-breathing',
    deep: true,
    text: '{kobold} heard breathing behind the den wall. They knocked the wall down. There was nobody behind it, only a little copper, still warm.',
    rewardSeconds: 60,
  },
  {
    id: 'deep-lamps',
    deep: true,
    text: 'Every lamp in the warren went out at once. When they came back, {kobold} was holding a coin that was not theirs, and would not say where it came from.',
    rewardSeconds: 45,
  },
  {
    id: 'deep-fish',
    deep: true,
    text: '{kobold} caught {n} blind white fish in the dark. They are in jars now. They stare at nothing very hard.',
    rewardSeconds: 0,
    oddity: 'blind-fish',
    oddityCount: [1, 3],
  },
  {
    id: 'deep-black-lantern',
    deep: true,
    text: '{chief} found a lantern that burns black. It gives off dark. The kobolds take turns sleeping under it.',
    rewardSeconds: 0,
    oddity: 'black-lantern',
  },
  {
    id: 'deep-steps',
    deep: true,
    text: '{kobold} counted the steps of the stair again and got a different number. They have stopped counting, and kept {n} of the stones.',
    rewardSeconds: 0,
    oddity: 'stair-stones',
    oddityCount: [1, 3],
  },
  {
    id: 'deep-singing',
    deep: true,
    text: 'Something far below sang all night, and nobody slept. In the morning {kobold} found a puffball the size of a door outside the den.',
    rewardSeconds: 0,
    oddity: 'great-puffballs',
    oddityCount: [1, 1],
  },
  {
    id: 'deep-listening',
    deep: true,
    minStage: 1,
    text: 'The dragon woke, listened to the dark for a long time, and went back to sleep. Nobody asked what it heard.',
    rewardSeconds: 0,
  },
  {
    id: 'deep-bell',
    deep: true,
    text: '{kobold} pulled a bell out of a pool with no bottom. It rings when the water rises. The water is a very long way off.',
    rewardSeconds: 0,
    oddity: 'drowned-bell',
  },
  {
    id: 'deep-thimble',
    deep: true,
    text: "{kobold} found a giant's thimble in the rubble and has moved into it. They say it is cosy. It echoes.",
    rewardSeconds: 0,
    oddity: 'giants-thimble',
  },
  {
    id: 'deep-names',
    deep: true,
    text: '{kobold} wrote their name on the tunnel wall, so the dark would know who they were. In the morning there was a second name under it.',
    rewardSeconds: 0,
  },
  {
    id: 'deep-draught',
    deep: true,
    needsJob: 'expedition',
    text: 'A draught came up from somewhere deeper, smelling of coins. {kobold} followed it a little way down and came back richer, and quieter.',
    rewardSeconds: 90,
  },
];

/** Average seconds between happenings while the game is open, with 10 kobolds. More kobolds, more happens. */
export const HAPPENING_EVERY_SECONDS = 10 * 60;
/** Never more often than this, however big the warren. */
export const HAPPENING_MIN_SECONDS = 3 * 60;
/** After an absence: one happening per this many seconds away, up to `HAPPENING_AWAY_MAX`. */
export const HAPPENING_AWAY_SECONDS = 2 * 3600;
export const HAPPENING_AWAY_MAX = 4;

/** Average seconds between happenings for a warren this size. */
export function happeningEvery(state: GameState): number {
  const scale = Math.sqrt(Math.max(1, population(state) / 10));
  return Math.max(HAPPENING_MIN_SECONDS, HAPPENING_EVERY_SECONDS / scale);
}

/** How many happenings to roll after being away this long. */
export function awayHappenings(seconds: number): number {
  if (seconds < 30 * 60) return 0;
  return Math.min(HAPPENING_AWAY_MAX, Math.max(1, Math.floor(seconds / HAPPENING_AWAY_SECONDS)));
}

/** 0 egg, 1 hatched, 2 young dragon or bigger. */
function stageOf(state: GameState): number {
  return !state.dragon.hatched ? 0 : state.dragon.size >= 60 ? 2 : 1;
}

export function eligible(state: GameState): HappeningDef[] {
  const stage = stageOf(state);
  // the Depths have their own happenings, and only those
  const deep = state.legacy.site === 'depths';
  return HAPPENINGS.filter(
    (h) =>
      !!h.deep === deep &&
      (h.minStage === undefined || stage >= h.minStage) &&
      (h.maxStage === undefined || stage <= h.maxStage) &&
      (!h.needsJob || inRoom(state, roomFor(state, h.needsJob)) > 0) &&
      // a one-off oddity can only be found once
      !(h.oddity && state.oddities[h.oddity] && !ODDITIES.find((o) => o.id === h.oddity)?.stacks) &&
      (h.text.includes('{kobold}') ? population(state) > 0 : true) &&
      // the Kogoat only wanders in from the second run on, and only once ever
      !(h.oddity === 'kogoat' && (state.legacy.run < 2 || state.legacy.kogoat.foundRun > 0)),
  );
}

/**
 * Make one happening occur: add its line to the chronicle and its copper to
 * the hoard. Returns it, or null if nothing fits yet (e.g. no Chief).
 */
export function happen(state: GameState, now: number, rand: () => number): HappeningDef | null {
  if (!state.chief) return null;
  const pool = eligible(state);
  if (pool.length === 0) return null;
  let h = pool[Math.floor(rand() * pool.length) % pool.length];
  // avoid the same happening twice in a row when there's a choice
  if (pool.length > 1 && h.id === state.lastHappening) h = pool[(pool.indexOf(h) + 1) % pool.length];
  state.lastHappening = h.id;
  const names = KOBOLD_NAMES.filter((n) => n !== state.chief!.name);
  let kobold = names[Math.floor(rand() * names.length) % names.length];
  let named: NamedKobold | null = null;
  // happenings never name anyone (rooms' work stories do); a named kobold may get the story
  if (h.text.includes('{kobold}')) {
    const pool = h.needsJob ? namedIn(state, roomFor(state, h.needsJob)) : state.named;
    if (pool.length && rand() < 0.4) named = pool[Math.floor(rand() * pool.length) % pool.length];
    if (named) kobold = named.name;
  }
  const gain = store(state, 'copper', (h.rewardSeconds * (chiefRate(state) + shinyRate(state))) / 3600);
  let found = 0;
  if (h.oddity) {
    const [lo, hi] = h.oddityCount ?? [1, 1];
    found = lo + Math.floor(rand() * (hi - lo + 1));
    const rec = state.oddities[h.oddity];
    if (rec) rec.count += found;
    else state.oddities[h.oddity] = { count: found, firstAt: now };
    if (h.oddity === 'kogoat' && !state.legacy.kogoat.foundRun) state.legacy.kogoat.foundRun = state.legacy.run;
  }
  let text = h.text.replaceAll('{chief}', state.chief.name).replaceAll('{kobold}', kobold).replaceAll('{n}', String(found));
  if (named) addHistory(named, now, text);
  if (gain >= 1) text += ` (+${Math.floor(gain).toLocaleString('en-US')} copper)`;
  addChronicle(state, now, text);
  return h;
}

/** Chance of a happening on one tick of `seconds`. */
export function happeningChance(state: GameState, seconds: number): number {
  return 1 - Math.exp(-seconds / happeningEvery(state));
}
