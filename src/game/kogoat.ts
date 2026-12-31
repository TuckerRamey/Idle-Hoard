// The Kogoat. A lost goat that wanders in (from the second run on) and is
// made an honorary kobold. From the run after it's found it comes along to
// every new warren by itself, takes no keepsake slot, and begins behaving
// oddly: it takes a share of the metal and gems that come in for a pile of its
// own in a corner of the lair, wanders from room to room, and after each hidden
// secret buries itself in its pile and comes out changed. After each change it
// leaves that metal alone, and there's one more encounter only it can cause. No encounter ever wins a raid or changes raid
// odds. Nothing here is the player's to control.

import { nth, must } from './dice';
import { GEMS } from './data';
import { lairShare } from './research';
import { addChronicle, type GameState } from './state';
import { TUNING } from './tuning';

export const K = TUNING.kogoat;
export const METALS = ['copper', 'silver', 'gold', 'platinum'] as const;
export type Metal = (typeof METALS)[number];
/** What it buries itself in, burial by burial. */
export const BURIALS = ['copper', 'silver', 'gold', 'platinum', 'gems', 'sand'] as const;

/** What it comes out as after each burial. */
export const FORMS: { name: string; looks: string; now: string }[] = [
  {
    name: 'The copper-flecked Kogoat',
    looks: 'Its coat shines like a new penny.',
    now: 'Its pupils vibrate when it is annoyed, and the dragon will not look at it.',
  },
  {
    name: 'The silver-eyed Kogoat',
    looks: 'Its eyes have gone the colour of old coins.',
    now: 'It has started staring at things until they stop.',
  },
  { name: 'The gold-horned Kogoat', looks: 'Its horns have turned to gold.', now: 'The dragon pays it rent.' },
  { name: 'The platinum Kogoat', looks: 'It rings faintly when it walks.', now: 'The deep stair is afraid of it.' },
  {
    name: 'The Hoard-Goat',
    looks: 'Gems are set in its horns. It is, arguably, a small dragon.',
    now: 'It sleeps on the big hoard now, and the dragon sleeps beside it.',
  },
  {
    name: 'The Kogoat of Ages',
    looks: 'Sand runs out of its fleece in both directions.',
    now: 'It has met your great-grandmother. It did not like her. Once an era it can lead a new warren, with no gifts, into any era a line has reached. Its pile is cesrium now, and it ticks.',
  },
];

const STARE_FALLBACK = 'Something tried to kill a kobold. The Kogoat stared at it until it stopped.';
const STARE: Record<string, string> = {
  'falling mushrooms': "A mushroom the size of a house began to fall, met the Kogoat's eyes, and thought better of it.",
  'spore clouds': 'A spore cloud rolled toward a kobold, saw the Kogoat, and rolled back the way it came.',
  'a mushroom that was a toad': 'The mushroom turned out to be a toad. The toad turned out to be very afraid of goats.',
  rockfalls: 'Rocks began to fall. The Kogoat looked up. The rocks stopped, embarrassed.',
  'the floor': "The floor started to give way under a kobold, felt the Kogoat's stare, and decided to stay a floor.",
  'very heavy stones': 'A very heavy stone tipped toward a kobold. The Kogoat stared at it until it tipped back.',
  'cave-ins': "The cave-in stopped halfway, under the Kogoat's stare. Nobody has dared to finish it.",
  'copper snakes': "A copper snake reared up, met the Kogoat's vibrating pupils, and went to live somewhere else.",
  'the dark bit of the seam':
    'Something in the dark bit of the seam reached for a kobold. The Kogoat stared into the dark. The dark looked away first.',
  'bad air': 'The air went bad. The Kogoat breathed it all in, coughed once, and the air was fine.',
  'silver spiders': 'The silver spiders came down on their threads, saw the Kogoat, and went back up.',
  echoes: 'The echoes started saying things they shouldn\'t. The Kogoat said "baa" once, and they stopped.',
  'the gold-eating worm': 'The gold-eating worm went for a kobold by mistake. The Kogoat ate the worm, also by mistake, probably.',
  greed: 'A kobold reached too far for one more nugget. The Kogoat headbutted them back from the edge, then took the nugget.',
  'a very deep drop':
    'A kobold slipped toward a very deep drop. The Kogoat was somehow already at the bottom, staring up, and the kobold decided not to fall.',
  'rust monsters': "A rust monster crept up. It tried to eat the Kogoat's horns, thought better of it, and left.",
  magnetism: "Magnetism dragged a kobold's pick toward the rock. The Kogoat stared at the pick until it let go.",
  'the iron golem that was asleep': 'The iron golem woke up. The Kogoat looked at it. The golem went back to sleep, very quietly.',
  'the deep things': 'Something deep reached up. The Kogoat reached down. Nobody knows what happened, but the kobold came home.',
  'hot rock': 'The rock got hot enough to cook a kobold. The Kogoat lay on it until it cooled.',
  'something that whispers': "Something whispered a kobold's name. The Kogoat whispered back. The whispering has stopped.",
  'angry farmers': 'An angry farmer raised a pitchfork over a raider, then noticed the Kogoat in the hayloft, staring.',
  pitchforks: 'A pitchfork came flying. It stopped in mid-air and fell, as if it had been told off.',
  'a goose': 'A goose attacked a raider. The Kogoat attacked the goose. The raider came home; the goose did not come out of it well.',
  'the hamlet dog': 'The hamlet dog went for a raider, saw the Kogoat on the roof, and hid under a cart.',
  'a rolling cart': 'A cart rolled at a raider. The Kogoat stood in its way. The cart stopped. The Kogoat did not move.',
  'the village militia': "The village militia charged, met the Kogoat's eyes, and remembered they had somewhere else to be.",
  'church bells': 'The church bell came loose. The Kogoat headbutted the raider out of the way and the bell rang off its horns.',
  'town guards': "A town guard had a raider cornered, until the Kogoat's pupils began to vibrate at him from the alley.",
  'merchants with crossbows': 'The bolt flew true. The Kogoat ate it.',
  'dwarf crossbows': 'A dwarf took aim, then lowered the crossbow and said, "Not with that goat watching."',
  'dwarf axes': 'A dwarf axe came down. The Kogoat caught it in its horns and gave the dwarf a long look.',
  'dwarf grudges': 'A dwarf swore a grudge against a raider. The Kogoat swore one back. The dwarf withdrew the grudge.',
  fireballs: 'A fireball came for a raider. The Kogoat sneezed and blew it out.',
  'being turned into a newt': 'The wizard turned a raider into a newt. The Kogoat stared at the wizard until he turned them back.',
  'siege engines':
    "A boulder from the walls came down on a raider and stopped a hand's width above them, held up by the Kogoat's disapproval.",
  'boiling oil': 'The oil was boiling. The Kogoat looked at it and it went lukewarm.',
  heroes: "A hero raised a sword over a raider, met the Kogoat's eyes, and decided to be a hero somewhere else.",
  knights: 'A knight levelled his lance at a raider. His horse saw the Kogoat and went home.',
  'the king himself': 'The king himself drew his sword, saw the Kogoat, and made an urgent speech about peace.',
  dragonslayers: 'The dragonslayer had trained for dragons. Nobody had trained them for the goat.',
};

// ---------- what it is ----------

/** Found in an earlier run: it's here, and behaving oddly. */
export function kogoatActive(state: GameState): boolean {
  const k = state.legacy.kogoat;
  return k.foundRun > 0 && k.foundRun < state.legacy.run && !!state.oddities.kogoat;
}

export function kogoatBuried(state: GameState, at = state.lastTick): boolean {
  return state.kogoat.buriedUntil > 0 && at < state.kogoat.buriedUntil;
}

/** Its name on the shelf: it changes with each burial. */
export function kogoatName(state: GameState): string {
  const e = state.legacy.kogoat.evolution;
  return e > 0 ? nth(FORMS, Math.min(FORMS.length, e) - 1).name : 'The Kogoat';
}

/** Its shelf text. */
export function kogoatText(state: GameState): string {
  const e = state.legacy.kogoat.evolution;
  const all = Math.round((kogoatAll(state) - 1) * 100);
  const form = e > 0 ? nth(FORMS, Math.min(FORMS.length, e) - 1) : null;
  const base = form ? `${form.looks} ${form.now}` : 'A lost goat, now an honorary kobold. Morale is up.';
  const takes = pileKinds(state);
  const cut = takes.length ? ` It takes ${Math.round(K.takeShare * 100)}% of the ${listed(takes)} that come in for its own pile.` : '';
  return `${base} Everything +${all}%.${kogoatActive(state) ? ` It came along by itself. Nobody packed it.${cut}` : ''}`;
}

/** Everything better while it's on the shelf, more with each burial. */
export function kogoatAll(state: GameState): number {
  return state.oddities.kogoat ? 1 + K.allBase + K.allPer * state.legacy.kogoat.evolution : 1;
}

/** What its pile can be made of: the metals, then gems. */
export const PILE_KINDS = [...METALS, 'gems'] as const;
export type PileKind = (typeof PILE_KINDS)[number];

/** Does it take a share of this as it comes in? Until it has buried itself in it, all of them at once. */
export function collects(state: GameState, kind: PileKind): boolean {
  const done = state.legacy.kogoat.evolution + (state.kogoat.buriedUntil > 0 ? 1 : 0);
  return PILE_KINDS.indexOf(kind) >= done && kogoatActive(state);
}

/** Everything it takes a share of now. */
export function pileKinds(state: GameState): PileKind[] {
  return PILE_KINDS.filter((k) => collects(state, k));
}

/** The share of a metal coming in that reaches the hoard. */
export function hoardShare(state: GameState, metal: Metal): number {
  return collects(state, metal) ? 1 - K.takeShare : 1;
}

/** `n` pieces of a metal come in: its share goes on its pile. Returns what's left for the hoard. */
export function skimMetal(state: GameState, metal: Metal, n: number): number {
  const left = n * hoardShare(state, metal);
  state.legacy.kogoat.pile[metal] += n - left;
  return left;
}

/**
 * A gem comes in. Its share of gems is counted by worth, and it takes a whole
 * gem once it's owed that much, so it never gets ahead of its share. True if
 * it took this one.
 */
export function skimGem(state: GameState, id: string): boolean {
  if (!collects(state, 'gems')) return false;
  const leg = state.legacy.kogoat;
  const value = GEMS.find((g) => g.id === id)?.value ?? 0;
  leg.gemsOwed += value * K.takeShare;
  if (leg.gemsOwed < value - 1e-6) return false;
  leg.gemsOwed = Math.max(0, leg.gemsOwed - value);
  leg.pile.gems[id] = (leg.pile.gems[id] ?? 0) + 1;
  return true;
}

/** "copper, silver and gems". */
export function listed(kinds: readonly string[]): string {
  return kinds.length < 2 ? kinds.join('') : `${kinds.slice(0, -1).join(', ')} and ${kinds[kinds.length - 1]}`;
}

export function pileGems(state: GameState): number {
  let n = 0;
  for (const g of Object.values(state.legacy.kogoat.pile.gems)) n += g;
  return n;
}

/** Cubic paces its pile takes in the lair. */
export function pilePaces(state: GameState): number {
  const p = state.legacy.kogoat.pile;
  return (p.copper + p.silver + p.gold + p.platinum) / TUNING.hoardSpace.piecesPerPace + pileGems(state) / TUNING.hoardSpace.gemsPerPace;
}

/** The worth of the gems in its pile. */
export function pileGemWorth(state: GameState): number {
  const { gems } = state.legacy.kogoat.pile;
  let g = 0;
  for (const x of GEMS) g += (gems[x.id] ?? 0) * x.value;
  return g;
}

/** Its pile's worth in copper (not hoard worth). */
export function pileWorth(state: GameState): number {
  const p = state.legacy.kogoat.pile;
  return p.copper + p.silver * 10 + p.gold * 100 + p.platinum * 1_000 + pileGemWorth(state);
}

/** Kobolds come to look at the pile too. */
export function pileAppeal(state: GameState): number {
  const w = pileWorth(state);
  return w > 0 ? K.pileAppealPerWorthDecade * Math.log10(1 + w) : 0;
}

/** How much better the room it's in works (0 elsewhere, or while it's buried). */
export function kogoatRoomBonus(state: GameState, room: string): number {
  if (!kogoatActive(state) || kogoatBuried(state) || state.kogoat.room !== room) return 0;
  return K.roomBonus + K.roomBonusPer * state.legacy.kogoat.evolution;
}

// ---------- the silver stare ----------

/** A kobold is about to die of `cause`. The silver-eyed Kogoat can stop it, once per charge. Returns the line, or null. */
export function kogoatStare(state: GameState, cause: string, _t: number): string | null {
  if (!kogoatActive(state) || state.legacy.kogoat.evolution < 2 || state.kogoat.stare < 1) return null;
  state.kogoat.stare = 0;
  return STARE[cause] ?? STARE_FALLBACK;
}

// ---------- shared with its steps (kogoat-step.ts) ----------

/** It comes out of its pile changed. */
export function emerge(state: GameState): string[] {
  const leg = state.legacy.kogoat;
  if (leg.evolution >= FORMS.length) return [];
  leg.evolution += 1;
  const f = nth(FORMS, leg.evolution - 1);
  if (leg.evolution >= 2) state.kogoat.stare = 1;
  const had = PILE_KINDS[leg.evolution - 1];
  const next = had ? ` It has had enough ${had}, and leaves what comes in alone now.` : '';
  return [`The Kogoat came out of its pile changed: ${f.name.charAt(0).toLowerCase() + f.name.slice(1)}. ${f.looks} ${f.now}${next}`];
}

// ---------- the Kogoat of Ages ----------

/** It has come out of the hourglass's sand. */
export function kogoatOfAges(state: GameState): boolean {
  return state.legacy.kogoat.evolution >= BURIALS.length && !!state.legacy.kogoat.foundRun;
}

/** Eras it can still lead a fresh line into: any a line has reached, once each. */
export function agesEras(state: GameState, furthest: number): number[] {
  if (!kogoatOfAges(state)) return [];
  const used = state.legacy.kogoat.agesUsed;
  const out: number[] = [];
  for (let e = 1; e <= furthest; e++) if (!used.includes(e)) out.push(e);
  return out;
}

// ---------- a new warren ----------

/**
 * It follows the egg to the new warren by itself, with its pile. If the pile
 * doesn't fit in the new lair, the lair is dug out to fit it, plus a little.
 */
export function kogoatComesAlong(old: GameState, next: GameState, now: number) {
  const leg = next.legacy.kogoat;
  if (!leg.foundRun) return;
  // buried when the egg left: it comes out in the new warren
  if (old.kogoat.buriedUntil > 0) for (const l of emerge(next)) addChronicle(next, now, l);
  next.oddities.kogoat = { count: 1, firstAt: old.oddities.kogoat?.firstAt ?? now };
  addChronicle(next, now, 'Nobody packed the Kogoat. It was waiting in the new warren when the egg arrived, sitting on its pile.');
  const pile = pilePaces(next);
  if (pile > 0) {
    // lairUsable already leaves the pile out; dig until there's room for it and a little more
    const share = Math.max(1e-9, lairShare(next));
    const need = (pile + K.digExtra) / share;
    const lair = must(next.rooms.lair, 'the lair');
    if (lair.size < need) {
      lair.size = need;
      addChronicle(next, now, "The Kogoat didn't like the new lair. By morning it was bigger. Nobody saw it dig.");
    }
  }
}
