// What the dragon and its kobolds bring home from a guarded place (snoop.ts):
// ruins hold pages and research, vaults an artifact for the hoard, and rich
// veins a seam to send kobolds to.

import { discoveryKind } from './data';
import { pick } from './dice';
import { expeditionOddity, plantVein } from './expeditions';
import { loreFromRuin } from './lore';
import { addPoints } from './research';
import type { GameState, Guarded } from './state';
import { TUNING } from './tuning';

const G = TUNING.guarded;

/** One of a kind each: a run never finds the same one twice. */
export const ARTIFACTS = [
  'a crown for a head the size of a cart',
  'a mirror that shows the room a moment late',
  'the left half of a golden door',
  'a sword that hums when it is ignored',
  'a goblet that is always slightly full',
  'the good chair of a king nobody remembers',
  'a bell with no clapper that rings anyway',
  'a silver mask of somebody laughing',
  'an egg made of glass, with a smaller egg in it',
  'a crystal foot',
  'the last chess piece, and it is angry',
  "a harp strung with somebody's beard",
  'a map of a place that is not there yet',
  'a jewelled spoon two kobolds long',
  'a clock that counts down',
  'a necklace for something with three necks',
  'a painting of this exact warren, very old',
  'a golden fish that is only pretending',
  'a dragon scale from no dragon anyone knows',
  "the button off a giant's best coat",
  'a lamp with a note in it that says "occupied"',
  'a throne for sitting on sideways',
  'a small brass sun, still warm',
  'the key to the sea',
] as const;

/** Worth of an artifact from terror `n`: about what a find there holds. */
export function artifactWorth(n: number): number {
  return Math.round(G.artifactWorth * TUNING.terrorGrowth ** (n - 1));
}

/** Research points in a ruin in terror `n`. */
export function ruinPoints(n: number): number {
  return Math.round(G.ruinResearch * G.powerRise ** (n - 1));
}

/** What a guarded place holds, for the raid list. */
export function guardedHolds(g: Guarded): string {
  if (g.kind === 'ruin')
    return `A ruin: ${ruinPoints(g.terror).toLocaleString('en-US')} research points, a page if there is one left to find, and maybe an oddity`;
  if (g.kind === 'vault')
    return `A vault: an artifact worth ${artifactWorth(g.terror).toLocaleString('en-US')}, which takes almost no room`;
  return `A rich ${seamName(g)}, ×${G.veinRich} what they hold out there`;
}

const seamName = (g: Guarded) => (discoveryKind(g.seam ?? '')?.name ?? 'Copper seam').toLowerCase();

/** The place is taken: it leaves the list and gives up what it held. Returns the loot in words, and more chronicle lines. */
export function takeGuarded(state: GameState, g: Guarded, t: number, rand: () => number): { loot: string; lines: string[] } {
  state.explore.guarded = state.explore.guarded.filter((x) => x.id !== g.id);
  if (g.kind === 'ruin') {
    const points = ruinPoints(g.terror);
    const lines = addPoints(state, points).map((d) => d.doneText);
    lines.push(...loreFromRuin(state, t));
    if (rand() < G.ruinOddity) {
      const odd = expeditionOddity(state, t, rand);
      if (odd) lines.push(odd);
    }
    return { loot: `${points.toLocaleString('en-US')} research points, scratched on the walls`, lines };
  }
  const left = ARTIFACTS.filter((a) => !state.artifacts.some((x) => x.name === a));
  if (g.kind === 'vault' && left.length) {
    const name = pick(left, rand);
    const worth = artifactWorth(g.terror);
    state.artifacts.push({ name, worth, foundAt: t });
    state.totalEarned += worth;
    return {
      loot: `an artifact: ${name}`,
      lines: [`The kobolds put it on the very top of the hoard. It is worth ${worth.toLocaleString('en-US')}.`],
    };
  }
  // a vault with nothing new in it was built on a seam
  const seam = plantVein(state, g.seam ?? 'copper-seam', g.terror, t, rand);
  return {
    loot: `the way in to a rich ${seamName(g)}`,
    lines: seam
      ? [
          `The ${seam.name.charAt(0).toLowerCase() + seam.name.slice(1)} holds about ${seam.amount.toLocaleString('en-US')}. Kobolds can be sent to it now.`,
        ]
      : [],
  };
}
