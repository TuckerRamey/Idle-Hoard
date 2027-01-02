// Snooping: every terror hides one or two secrets besides its finds, places
// with something in them worth fighting for and something living there that
// agrees. They turn up while the terror is explored, cost no exploring and
// don't count toward it. The dragon doesn't fit down there, so the kobolds take
// them in raids of their own (terror-raids.ts), once each; what winning gives is in guarded.ts.

import { pick } from './dice';
import type { DiscoveryKind, TargetDef } from './data';
import type { GameState, Guarded, GuardedKind } from './state';
import { terrorName, terrorWeight } from './terrors';
import { TUNING } from './tuning';

const G = TUNING.guarded;

type Den = { name: string; fears: string[] };

/** What's guarded in each terror, and what kobolds die of there. */
const DENS: Record<GuardedKind, Den>[] = [
  {
    ruin: { name: 'The den with the light on', fears: ['the old kobold who never left', 'very old soup'] },
    vault: { name: "The mimic's den", fears: ['a chest with teeth', 'the second chest'] },
    vein: { name: 'The spider larder', fears: ["being somebody's lunch", 'sticky floors'] },
  },
  {
    ruin: { name: "The foreman's office", fears: ["the foreman's ghost", 'unpaid overtime'] },
    vault: { name: 'The locked dwarf vault', fears: ['the clockwork guard', 'a very good lock'] },
    vein: { name: "The rust monsters' pantry", fears: ['rust monsters at dinner time', 'losing a good spear'] },
  },
  {
    ruin: { name: 'The ghoul-haunted crypt', fears: ['ghouls', 'the smell of ghouls'] },
    vault: { name: 'The sealed tomb', fears: ['the one the seal was for', 'a curse with small print'] },
    vein: { name: "The basilisk's garden", fears: ['eye contact', 'a suspicious number of statues'] },
  },
  {
    ruin: { name: 'The drowned library', fears: ['the librarian', 'an overdue book'] },
    vault: { name: "The toll keeper's strongroom", fears: ['exact change', 'the gate coming down'] },
    vein: { name: 'The troll quarry', fears: ['trolls', 'the same troll again'] },
  },
  {
    ruin: { name: 'The barrow of the quiet king', fears: ['the quiet king', 'his loud wife'] },
    vault: { name: "The fairy market's back room", fears: ['a fair price', 'giving somebody their name'] },
    vein: { name: 'The ogre mine', fears: ['ogres with pickaxes', 'an ogre sitting down'] },
  },
  {
    ruin: { name: 'The sunken temple', fears: ['whatever they were praying to', 'wet stairs'] },
    vault: { name: "The hydra's nest", fears: ['the hydra', 'the rest of the hydra'] },
    vein: { name: 'The wyrm gallery', fears: ['a wyrm in a small tunnel', 'being in the way'] },
  },
];

/** Past the named terrors. */
const BEYOND: Record<GuardedKind, Den> = {
  ruin: { name: 'The city with no doors', fears: ['the people with no doors', 'being let in'] },
  vault: { name: "The giant's jewel box", fears: ['the lid', 'a giant looking for an earring'] },
  vein: { name: "The sleeping thing's bed", fears: ['waking it', 'it rolling over'] },
};

const KINDS: GuardedKind[] = ['ruin', 'vault', 'vein'];

/** The guards' strength in terror `n`. */
export function guardPower(n: number): number {
  return Math.round(G.power * G.powerRise ** (n - 1));
}

/** Hours there and back at the base speed. */
export function guardHours(n: number): number {
  return G.hours + G.hoursRise * (n - 1);
}

/** The place as something to raid. */
export function guardedTarget(g: Guarded): TargetDef {
  const named = DENS[g.terror - 1];
  const den = (named ?? BEYOND)[g.kind];
  return {
    id: `guarded:${g.id}`,
    name: named ? den.name : `${den.name} in ${terrorName(g.terror)}`,
    power: guardPower(g.terror),
    loot: {},
    hours: guardHours(g.terror),
    fears: den.fears,
    guarded: g,
  };
}

/** The guarded places found and not yet taken, nearest home first. */
export function guardedTargets(state: GameState): TargetDef[] {
  return state.explore.guarded.map(guardedTarget);
}

/** How many secrets of the terror being explored are still hidden (not said until it's known there are any). */
function hidden(state: GameState, n: number, rand: () => number): NonNullable<GameState['explore']['secrets']> {
  const now = state.explore.secrets;
  if (now?.terror === n) return now;
  return (state.explore.secrets = { terror: n, left: rand() < G.second ? 2 : 1, found: 0 });
}

/**
 * A find was just made in terror `n`: one of the last `toGo` there, this one
 * counted. A secret may be snooped out with it; all of them have been by the
 * terror's last find. `kinds` are the finds that can turn up now, for a rich
 * vein to be one of. Returns a chronicle line.
 */
export function snoop(state: GameState, n: number, toGo: number, kinds: DiscoveryKind[], rand: () => number): string | null {
  const s = hidden(state, n, rand);
  if (s.left <= 0 || rand() * Math.max(1, toGo) >= s.left) return null;
  // two secrets in one terror are never the same place
  const seams = kinds.filter((k) => !k.cache);
  const had = s.kind;
  const kind = pick(
    KINDS.filter((k) => k !== had && (k !== 'vein' || seams.length > 0)),
    rand,
  );
  s.left -= 1;
  s.found += 1;
  s.kind = kind;
  const g: Guarded = { id: state.nextDiscoveryId++, kind, terror: n };
  if (kind === 'vein') g.seam = pickSeam(seams, n, rand).id;
  state.explore.guarded.push(g);
  const t = guardedTarget(g);
  return `The explorers were snooping in ${terrorName(n)} and found a secret: ${t.name.charAt(0).toLowerCase() + t.name.slice(1)}. Something is guarding it, so they snooped back out again. The dragon won't fit down there, so the kobolds will have to take it themselves.`;
}

function pickSeam(seams: DiscoveryKind[], n: number, rand: () => number): DiscoveryKind {
  let w = rand() * seams.reduce((a, k) => a + terrorWeight(k, n), 0);
  return seams.find((k) => (w -= terrorWeight(k, n)) <= 0) ?? pick(seams, rand);
}
