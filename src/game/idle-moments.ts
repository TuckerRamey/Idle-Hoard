// Idle moments: little things the dragon does between raids. Not mechanics:
// each is a line in the chronicle, now and then with a tiny one-off gift,
// a few copper found while counting or a little research from a story.

import { chiefRate, roomOutput, shinyRate, store } from './economy';
import { kogoatActive, kogoatBuried } from './kogoat';
import { roomOpen } from './named';
import { addPoints, researchOpen } from './research';
import { addChronicle, type GameState } from './state';

export type MomentKind = 'count' | 'kogoat' | 'train' | 'teach';

export interface IdleMomentDef {
  id: string;
  kind: MomentKind;
  /** {chief} is filled in. */
  text: string;
  /** Copper found, as this many seconds of current income. */
  copperSeconds?: number;
  /** Research from a story, as this many seconds of the lab's current output. */
  researchSeconds?: number;
  /** Only while the Kogoat is about (and not buried in its pile). */
  needsKogoat?: boolean;
}

export const IDLE_MOMENTS: IdleMomentDef[] = [
  // counting the hoard
  {
    id: 'count-higher',
    kind: 'count',
    text: 'The dragon counted the hoard twice. The second count came out higher. It is not asking questions.',
    copperSeconds: 30,
  },
  {
    id: 'count-short',
    kind: 'count',
    text: 'The dragon counted the hoard and came up three copper short. It stared at {chief} until {chief} found three copper.',
  },
  {
    id: 'count-restart',
    kind: 'count',
    text: 'The dragon lost count at four hundred and started over. It started over six times. It seems happy.',
  },
  {
    id: 'count-pocket',
    kind: 'count',
    text: 'The dragon found a coin stuck between its own scales while counting. It counted that one twice.',
    copperSeconds: 15,
  },
  {
    id: 'count-kogoat',
    kind: 'count',
    text: 'The dragon counted the hoard and came up one copper short. It glared at the Kogoat for an hour. The Kogoat ate a coin while it watched.',
    needsKogoat: true,
  },
  // the feud with the Kogoat, which the Kogoat always wins
  {
    id: 'feud-stare',
    kind: 'kogoat',
    text: 'The dragon and the Kogoat had a staring contest. The dragon blinked first. The dragon always blinks first.',
    needsKogoat: true,
  },
  {
    id: 'feud-spot',
    kind: 'kogoat',
    text: 'The dragon tried to take back its favourite spot on the hoard. The Kogoat is still sitting in it.',
    needsKogoat: true,
  },
  {
    id: 'feud-roar',
    kind: 'kogoat',
    text: 'The dragon roared at the Kogoat. The Kogoat bleated back. The kobolds voted, and the Kogoat won.',
    needsKogoat: true,
  },
  {
    id: 'feud-tail',
    kind: 'kogoat',
    text: 'The dragon hid a gold coin under its tail. The Kogoat was found chewing it ten minutes later. Nobody saw how.',
    needsKogoat: true,
  },
  {
    id: 'feud-truce',
    kind: 'kogoat',
    text: 'The dragon offered the Kogoat a truce. The Kogoat ate the truce. It was written on a mushroom.',
    needsKogoat: true,
  },
  // training
  {
    id: 'train-claws',
    kind: 'train',
    text: 'The dragon sharpened its claws on the cave wall for an hour. The wall lost. {chief} wrote it down as digging.',
  },
  {
    id: 'train-fire',
    kind: 'train',
    text: "The dragon practised breathing fire. It singed a mushroom, then {chief}'s eyebrows, then the same mushroom again.",
  },
  {
    id: 'train-roar',
    kind: 'train',
    text: 'The dragon practised a fearsome roar. It came out as a hiccup. It practised the hiccup instead.',
  },
  {
    id: 'train-swoop',
    kind: 'train',
    text: 'The dragon practised swooping off the hoard. It landed back on the hoard. It counts this as a win.',
  },
  // teaching the kobolds (once there is a lab to take notes)
  {
    id: 'teach-naps',
    kind: 'teach',
    text: 'The dragon spoke of its ancestors for six hours. The researchers took notes. Most of it was about naps.',
    researchSeconds: 120,
  },
  {
    id: 'teach-fire',
    kind: 'teach',
    text: 'The dragon told the researchers how fire works. It was mostly a demonstration. The notes are a little crispy.',
    researchSeconds: 60,
  },
  {
    id: 'teach-hoarding',
    kind: 'teach',
    text: 'The dragon explained hoarding to the kobolds: shiny on top, copper underneath, and never let anyone count it but you.',
  },
  {
    id: 'teach-castle',
    kind: 'teach',
    text: 'The dragon told a story about a great-great-grandmother who ate a castle. The researchers filed it under engineering.',
    researchSeconds: 90,
  },
];

/** Average seconds between idle moments while the game is open and the dragon is home. */
export const IDLE_MOMENT_EVERY_SECONDS = 40 * 60;

/** Home, hatched, with nothing else to do. */
export function dragonIdle(state: GameState): boolean {
  return state.dragon.hatched && !state.dragon.raid;
}

export function eligibleMoments(state: GameState, at = state.lastTick): IdleMomentDef[] {
  if (!dragonIdle(state)) return [];
  const kogoat = kogoatActive(state) && !kogoatBuried(state, at);
  const lab = researchOpen(state) && roomOpen(state, 'lab');
  return IDLE_MOMENTS.filter(
    (m) => (!m.needsKogoat || kogoat) && (m.kind !== 'teach' || lab) && (!m.text.includes('{chief}') || !!state.chief),
  );
}

/** Chance of an idle moment on one tick of `seconds`. */
export function idleMomentChance(state: GameState, seconds: number): number {
  return dragonIdle(state) ? 1 - Math.exp(-seconds / IDLE_MOMENT_EVERY_SECONDS) : 0;
}

let lastId = '';

/**
 * The dragon does one idle thing: its line goes in the chronicle, with any
 * copper or research it brings. Returns it, or null if the dragon is busy.
 * Lines for research projects it happens to finish are added too.
 */
export function idleMoment(state: GameState, at: number, rand: () => number): IdleMomentDef | null {
  const pool = eligibleMoments(state, at);
  if (!pool.length) return null;
  // pick a kind first, so the feud doesn't crowd out the rest just by having more lines
  const kinds = [...new Set(pool.map((m) => m.kind))];
  const kind = kinds[Math.floor(rand() * kinds.length) % kinds.length];
  const of = pool.filter((m) => m.kind === kind);
  let m = of[Math.floor(rand() * of.length) % of.length];
  if (of.length > 1 && m.id === lastId) m = of[(of.indexOf(m) + 1) % of.length];
  lastId = m.id;
  let text = m.text.replaceAll('{chief}', state.chief?.name ?? 'the Chief');
  const finished: string[] = [];
  if (m.copperSeconds) {
    const gain = store(state, 'copper', (m.copperSeconds * (chiefRate(state) + shinyRate(state, at))) / 3600);
    if (gain >= 1) text += ` (+${Math.floor(gain).toLocaleString('en-US')} copper)`;
  }
  if (m.researchSeconds) {
    const points = (m.researchSeconds * roomOutput(state, 'lab', at)) / 3600;
    if (points > 0) {
      for (const done of addPoints(state, points)) finished.push(done.doneText);
      if (points >= 1) text += ` (+${Math.floor(points).toLocaleString('en-US')} research)`;
    }
  }
  addChronicle(state, at, text);
  for (const l of finished) addChronicle(state, at, l);
  return m;
}
