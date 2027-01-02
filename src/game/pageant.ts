// The pageant (plans/age-of-dragons.md): one contest is about the dragon's
// best-dressed kobold. A named kobold is entered, and keeps their job. Their
// dazzle comes from layers of sparkle the makers sew on (craft.ts), from
// finery borrowed off the hoard, and from weird things that happen to them.

import { contestWon, inDragons } from './ages';
import { ART_IDS } from './art';
import { pick } from './dice';
import { addHistory, fullName } from './named';
import { rivalScore } from './rivals';
import type { GameState, NamedKobold } from './state';
import { HOUR, TUNING } from './tuning';

const P = TUNING.dragons.pageant;

/** Weird things, each once for an entrant. {kobold} is filled in. */
export const WEIRD: { id: string; text: string; dazzle: number }[] = [
  { id: 'snail-hat', text: "A snail has moved onto {kobold}'s head and won't leave. The judges may like it.", dazzle: 7 },
  { id: 'lightning', text: '{kobold} was struck by very small lightning. They glow now. They say it was on purpose.', dazzle: 12 },
  { id: 'cape', text: '{kobold} insists on a cape. It is a tablecloth. Nobody has said so.', dazzle: 6 },
  { id: 'goat-ear', text: "The Kogoat stared at {kobold} for an hour. {kobold}'s left ear is now slightly in the future.", dazzle: 11 },
  { id: 'glitter', text: '{kobold} sneezed into the gem dust. It is in everything. It is in the soup.', dazzle: 9 },
  { id: 'echo', text: "{kobold}'s echo has started answering before they speak. It has a nicer voice.", dazzle: 8 },
  { id: 'two-shadows', text: '{kobold} has two shadows today. The second one is a better dancer.', dazzle: 10 },
  { id: 'moth', text: 'Every moth in the warren has decided {kobold} is the moon. {kobold} is trying to live up to it.', dazzle: 8 },
  { id: 'floats', text: '{kobold} floats about an inch off the floor when nobody is looking. Everybody is now looking.', dazzle: 10 },
  { id: 'eyebrows', text: '{kobold} has grown eyebrows. Kobolds do not have eyebrows. They are magnificent.', dazzle: 5 },
  { id: 'sash', text: '{kobold} woke up wearing a sash that says "WINNER". Nobody knows what they won, or when.', dazzle: 6 },
  {
    id: 'dragon-nap',
    text: 'The dragon fell asleep on {kobold}. There is a scale pattern on their face now. They will not wash it.',
    dazzle: 4,
  },
];

/** The kobold entered in the pageant, if they're still around. */
export function entrant(state: GameState): NamedKobold | undefined {
  return state.named.find((k) => k.id === state.moot.entrant);
}

/** Enter a named kobold (or nobody). The outfit is passed on; the weird things happened to someone else. */
export function enter(state: GameState, id: number | null) {
  const m = state.moot;
  if (m.entrant === id) return;
  m.entrant = id;
  m.weird = [];
  m.weirdAt = 0;
}

export interface Dazzle {
  layers: number;
  finery: number;
  weird: number;
  total: number;
}

/** How dazzling the entrant is, in its parts. An outfit with nobody in it counts for nothing. */
export function dazzle(state: GameState): Dazzle {
  if (!entrant(state)) return { layers: 0, finery: 0, weird: 0, total: 0 };
  const layers = P.layer * state.moot.layers;
  const finery = P.finery * ART_IDS.filter((id) => state.craft.art.made[id] > 0).length;
  const weird = WEIRD.reduce((n, w) => n + (state.moot.weird.includes(w.id) ? w.dazzle : 0), 0);
  return { layers, finery, weird, total: layers + finery + weird };
}

/** Is the pageant still to be won, this run? */
function pageantOpen(state: GameState): boolean {
  return inDragons(state) && !contestWon(state, state.legacy.season, 'pageant');
}

/** Do the makers have sewing to do? Only until the entrant would win. */
export function bedazzling(state: GameState): boolean {
  return pageantOpen(state) && !!entrant(state) && dazzle(state).total < rivalScore(state.legacy.season, 'pageant');
}

/** Maker-hours the next layer takes: each is fiddlier than the last. */
export function layerHours(state: GameState): number {
  return P.layerHours * P.layerRise ** state.moot.layers;
}

/** Each step: an entrant who has gone is struck off, and now and then something weird happens to the one there is. */
export function pageantStep(state: GameState, t: number, rand: () => number): string[] {
  const m = state.moot;
  if (!pageantOpen(state) || m.entrant === null) return [];
  const k = entrant(state);
  if (!k) {
    enter(state, null);
    return ['The pageant entrant has gone back to the crowd. The outfit is hanging on a nail, waiting for someone else.'];
  }
  const left = WEIRD.filter((w) => !m.weird.includes(w.id));
  if (!left.length) return [];
  if (!m.weirdAt) m.weirdAt = nextWeird(t, rand);
  if (t < m.weirdAt) return [];
  m.weirdAt = nextWeird(t, rand);
  const w = pick(left, rand);
  m.weird.push(w.id);
  const text = w.text.replaceAll('{kobold}', k.name);
  addHistory(k, t, text);
  return [`${text} (+${w.dazzle} dazzle)`];
}

/** About one every weirdHours, never on the dot. */
function nextWeird(t: number, rand: () => number): number {
  return t + P.weirdHours * (0.5 + rand()) * HOUR * 1000;
}

/** The entrant's name and title, or null. */
export function entrantName(state: GameState): string | null {
  const k = entrant(state);
  return k ? fullName(k) : null;
}
