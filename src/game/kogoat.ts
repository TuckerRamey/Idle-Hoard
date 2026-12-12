// The Kogoat. A lost goat that wanders in (from the second run on) and is
// made an honorary kobold. From the run after it's found it comes along to
// every new warren by itself, takes no keepsake slot, and begins behaving
// oddly: it keeps a pile of its own in a corner of the lair, wanders from room
// to room, and after each hidden secret buries itself in its pile and comes
// out changed. Each change unlocks the next metal for its pile and one more
// encounter only it can cause. No encounter ever wins a raid or changes raid
// odds. Nothing here is the player's to control.

import { bareRoom } from './words';
import { GEMS, placeName, TARGETS, type TargetDef } from './data';
import { assign, autoRoom, beds, population, roomName } from './economy';
import { plantDiscovery } from './expeditions';
import { noteRaidWin } from './legacy';
import { roomOpen } from './named';
import { rebuildHours, takeLoot, winsAt } from './raids';
import { lairShare } from './research';
import { addChronicle, type GameState } from './state';
import { HOUR, TUNING } from './tuning';

const K = TUNING.kogoat;
const METALS = ['copper', 'silver', 'gold', 'platinum'] as const;
type Metal = (typeof METALS)[number];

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
    now: 'It has met your great-grandmother. It did not like her. Once an era it can lead a new warren, with no gifts, into any era a line has reached.',
  },
];

/** The rooms it wanders into, and what it does there. */
export const WANDER: Record<string, string> = {
  pens: 'The herders work faster under the draconic stare of the Kogoat.',
  fields: 'The Kogoat is eating the weeds. Also some of the moss, but mostly the weeds.',
  grove: 'The Kogoat headbutts the mushroom stalks. They fall over in neat rows.',
  quarry: 'The Kogoat stands at the top of the hole and stares down. The diggers dig faster to get away from it.',
  lab: 'The Kogoat ate a notebook. The researchers had to work it all out again, but better.',
  shrine: 'The Kogoat screams at the shaman circle. The shamans have decided it counts as chanting.',
  expedition: 'The Kogoat followed the explorers out. They came back faster, mostly to get away from it.',
  den: 'Word has spread that the den has a goat. Kobolds keep turning up to see it, and most of them stay.',
  lair: 'The Kogoat is on the hoard. The dragon is pretending not to mind.',
};

const STRANGE = [
  'The Kogoat was found inside a room nobody had dug yet.',
  "The Kogoat ate a page of the lab's notes. The researchers say it was the important page.",
  'Three kobolds swear the Kogoat was on the raid. It was not on the raid. It was asleep on its pile the whole time.',
  "The Kogoat's pile is warm. Copper is not supposed to be warm.",
  'The Kogoat has stopped blinking.',
];

const DRAGON_LINES = [
  "The dragon tried to take its copper back, but the goat just stared at it. The dragon backed off when the goat's pupils began to vibrate menacingly.",
  'The dragon has decided the corner of the lair with the goat in it is not part of the lair.',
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
  return e > 0 ? FORMS[Math.min(FORMS.length, e) - 1].name : 'The Kogoat';
}

/** Its shelf text. */
export function kogoatText(state: GameState): string {
  const e = state.legacy.kogoat.evolution;
  const all = Math.round((kogoatAll(state) - 1) * 100);
  const base = e > 0 ? `${FORMS[e - 1].looks} ${FORMS[e - 1].now}` : 'A lost goat, now an honorary kobold. Morale is up.';
  return `${base} Everything +${all}%.${kogoatActive(state) ? ' It came along by itself. Nobody packed it.' : ''}`;
}

/** Everything better while it's on the shelf, more with each burial. */
export function kogoatAll(state: GameState): number {
  return state.oddities.kogoat ? 1 + K.allBase + K.allPer * state.legacy.kogoat.evolution : 1;
}

/** Metals its pile collects: copper first, and each burial unlocks the next. */
export function pileMetals(state: GameState): Metal[] {
  return METALS.slice(0, Math.min(METALS.length, state.legacy.kogoat.evolution + 1));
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

/** Its pile's worth in copper (not hoard worth). */
export function pileWorth(state: GameState): number {
  const p = state.legacy.kogoat.pile;
  let g = 0;
  for (const x of GEMS) g += (p.gems[x.id] ?? 0) * x.value;
  return p.copper + p.silver * 10 + p.gold * 100 + p.platinum * 1_000 + g;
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

/** The secret it's working toward: which burial, how much its pile needs, and how much it has. */
export function nextSecret(state: GameState): { burial: (typeof BURIALS)[number]; need: number; have: number } | null {
  const e = state.legacy.kogoat.evolution;
  if (e >= BURIALS.length) return null;
  const burial = BURIALS[e];
  if (burial === 'gems') return { burial, need: K.buryGems, have: pileGems(state) };
  // the hourglass's sand: it needs the hourglass on the hoard
  if (burial === 'sand') return { burial, need: 1, have: state.legacy.hourglass ? 1 : 0 };
  return { burial, need: K.buryPieces, have: state.legacy.kogoat.pile[burial] };
}

// ---------- the silver stare ----------

/** A kobold is about to die of `cause`. The silver-eyed Kogoat can stop it, once per charge. Returns the line, or null. */
export function kogoatStare(state: GameState, cause: string, _t: number): string | null {
  if (!kogoatActive(state) || state.legacy.kogoat.evolution < 2 || state.kogoat.stare < 1) return null;
  state.kogoat.stare = 0;
  return STARE[cause] ?? STARE_FALLBACK;
}

// ---------- each step ----------

function later(at: number, [lo, hi]: [number, number], rand: () => number): number {
  return at + (lo + (hi - lo) * rand()) * HOUR * 1000;
}

function pick<T>(xs: readonly T[], rand: () => number): T {
  return xs[Math.floor(rand() * xs.length) % xs.length];
}

/** A trip to the hoard: a mouthful of each metal it collects, while its pile is under its cap. */
function takeFromHoard(state: GameState, rand: () => number): string | null {
  const pile = state.legacy.kogoat.pile;
  const took: string[] = [];
  for (const m of pileMetals(state)) {
    const room = K.pileCap * state.res[m] - pile[m];
    const n = Math.floor(Math.min(K.takeShare * state.res[m], room));
    if (n >= 1) {
      state.res[m] -= n;
      pile[m] += n;
      took.push(m);
    }
  }
  if (state.legacy.kogoat.evolution >= 4) {
    let any = false;
    for (const g of GEMS) {
      const have = state.gems[g.id] ?? 0;
      const n = Math.floor(Math.min(K.takeShare * have, K.pileCap * have - (pile.gems[g.id] ?? 0)));
      if (n >= 1) {
        state.gems[g.id] = have - n;
        pile.gems[g.id] = (pile.gems[g.id] ?? 0) + n;
        any = true;
      }
    }
    if (any) took.push('gems');
  }
  if (!took.length) return null;
  const what = took.length === 1 ? took[0] : `${took.slice(0, -1).join(', ')} and ${took[took.length - 1]}`;
  const line = `The Kogoat walked up to the hoard and left with a mouthful of ${what} for its pile.`;
  return state.dragon.hatched ? `${line} ${pick(DRAGON_LINES, rand)}` : line;
}

/** The encounters, one per burial so far, each on its own timer. */
function encounter(state: GameState, i: number, at: number, rand: () => number): string | null {
  switch (i) {
    case 0: {
      const f = plantDiscovery(state, 'copper-seam', at, rand);
      return f
        ? `The Kogoat headbutted an explorer through a wall. The other side happened to hold a copper seam nobody had noticed: the ${lc(f.name)}, about ${f.amount.toLocaleString('en-US')} copper to take.`
        : null;
    }
    case 1:
      state.kogoat.stare = 1;
      return null;
    case 2: {
      const free = beds(state) - population(state);
      const n = Math.min(free, K.lostKobolds[0] + Math.floor(rand() * (K.lostKobolds[1] - K.lostKobolds[0] + 1)));
      if (n <= 0) return null;
      for (let k = 0; k < n; k++) {
        state.idle += 1;
        const to = state.newcomer === 'auto' ? autoRoom(state) : state.newcomer;
        if (to !== 'idle') assign(state, to, 1);
      }
      return `The Kogoat wandered off in the night. In the morning it came back with ${n} lost kobolds following it, looking nervous. They have joined the warren.`;
    }
    case 3:
      return collect(state, at, rand);
    case 4: {
      const f = plantDiscovery(state, 'gem-vein', at, rand);
      return f
        ? `The Kogoat licked a wall until it sparkled. Behind it was the ${lc(f.name)}: about ${f.amount.toLocaleString('en-US')} gems to take.`
        : null;
    }
  }
  return null;
}

/** The platinum Kogoat collects from a place the dragon already beat this run, once it's rebuilt. Full loot, and it counts as a win there. */
function collect(state: GameState, at: number, rand: () => number): string | null {
  const ready = TARGETS.filter(
    (x: TargetDef) => state.legacy.beaten.includes(x.id) && at >= (state.dragon.cooldowns[x.id] ?? 0) && state.dragon.raid?.target !== x.id,
  );
  if (!ready.length) return null;
  const target = pick(ready, rand);
  const loot = takeLoot(state, target, rand);
  state.dragon.wins[target.id] = winsAt(state, target.id) + 1;
  state.dragon.cooldowns[target.id] = at + rebuildHours(state, target) * HOUR * 1000;
  for (const l of noteRaidWin(state, target.id, at)) addChronicle(state, at, l);
  return `The kobolds noticed the ${placeName(target)} was on fire. Then the Kogoat walked in with a ridiculously large sack: ${loot}.`;
}

function lc(s: string) {
  return s.charAt(0).toLowerCase() + s.slice(1);
}

/** Its own business, every step. Returns chronicle lines. */
export function kogoatStep(state: GameState, at: number, rand: () => number): string[] {
  if (!kogoatActive(state)) return [];
  const k = state.kogoat;
  const leg = state.legacy.kogoat;
  const out: string[] = [];
  // coming out changed
  if (k.buriedUntil > 0 && at >= k.buriedUntil) {
    k.buriedUntil = 0;
    out.push(...emerge(state));
  }
  if (kogoatBuried(state, at)) return out;
  // a secret: at most one a run, once its pile has enough to bury itself in
  const sec = nextSecret(state);
  if (sec && leg.secretRun !== state.legacy.run && sec.have >= sec.need) {
    leg.secretRun = state.legacy.run;
    k.buriedUntil = at + K.buryHours * HOUR * 1000;
    k.room = 'lair';
    out.push(
      sec.burial === 'sand'
        ? 'The Kogoat tipped the cracked hourglass over itself and lay in the sand. The sand ran up, then down, then sideways. Then the Kogoat was gone, and the sand kept running.'
        : `The Kogoat climbed onto its pile of ${sec.burial} and dug in until only its horns showed. Then not even those. Nobody is sure what to do.`,
    );
    return out;
  }
  if (!k.takeAt) k.takeAt = later(at, K.takeHours, rand);
  else if (at >= k.takeAt) {
    k.takeAt = later(at, K.takeHours, rand);
    const l = takeFromHoard(state, rand);
    if (l) out.push(l);
  }
  if (!k.moveAt) k.moveAt = later(at, K.wanderHours, rand);
  else if (at >= k.moveAt) {
    k.moveAt = later(at, K.wanderHours, rand);
    const rooms = Object.keys(WANDER).filter((r) => r !== k.room && roomOpen(state, r));
    if (rooms.length) {
      k.room = pick(rooms, rand);
      out.push(`${WANDER[k.room]} (The Kogoat is in the ${bareRoom(roomName(k.room))}.)`);
    }
  }
  if (!k.lineAt) k.lineAt = later(at, K.lineHours, rand);
  else if (at >= k.lineAt) {
    k.lineAt = later(at, K.lineHours, rand);
    out.push(pick(STRANGE, rand));
  }
  for (let i = 0; i < Math.min(leg.evolution, k.encounterAt.length); i++) {
    if (!k.encounterAt[i]) k.encounterAt[i] = later(at, K.encounterHours, rand);
    else if (at >= k.encounterAt[i]) {
      k.encounterAt[i] = later(at, K.encounterHours, rand);
      const l = encounter(state, i, at, rand);
      if (l) out.push(l);
    }
  }
  return out;
}

/** It comes out of its pile changed. */
function emerge(state: GameState): string[] {
  const leg = state.legacy.kogoat;
  if (leg.evolution >= FORMS.length) return [];
  leg.evolution += 1;
  const f = FORMS[leg.evolution - 1];
  if (leg.evolution >= 2) state.kogoat.stare = 1;
  const next =
    leg.evolution < METALS.length + 1
      ? leg.evolution < METALS.length
        ? ` Its pile collects ${METALS[leg.evolution]} now.`
        : ' Its pile collects gems now.'
      : '';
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
    if (next.rooms.lair.size < need) {
      next.rooms.lair.size = need;
      addChronicle(next, now, "The Kogoat didn't like the new lair. By morning it was bigger. Nobody saw it dig.");
    }
  }
}
