// The kogoat each tick: wandering, burying, secrets, encounters and what it
// brings back. Split from kogoat.ts, which holds its bonuses and its pile.

import { GEMS, placeName, type TargetDef, TARGETS } from './data';
import { assign, autoRoom, beds, roomName } from './economy';
import { plantDiscovery } from './expeditions';
import { pick } from './dice';
import { BURIALS, emerge, K, kogoatActive, kogoatBuried, METALS, pileGems } from './kogoat';
import { noteRaidWin } from './challenges';
import { roomOpen } from './named';
import { rebuildHours, takeLoot, winsAt } from './raids';
import { population } from './rooms';
import { addChronicle, type GameState } from './state';
import { HOUR } from './tuning';
import { bareRoom } from './words';

type Metal = (typeof METALS)[number];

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

/** Metals its pile collects: copper first, and each burial unlocks the next. */
export function pileMetals(state: GameState): Metal[] {
  return METALS.slice(0, Math.min(METALS.length, state.legacy.kogoat.evolution + 1));
}

/** The secret it's working toward: which burial, how much its pile needs, and how much it has. */
export function nextSecret(state: GameState): { burial: (typeof BURIALS)[number]; need: number; have: number } | null {
  const e = state.legacy.kogoat.evolution;
  const burial = BURIALS[e];
  if (burial === undefined) return null;
  if (burial === 'gems') return { burial, need: K.buryGems, have: pileGems(state) };
  // the hourglass's sand: it needs the hourglass on the hoard
  if (burial === 'sand') return { burial, need: 1, have: state.legacy.hourglass ? 1 : 0 };
  return { burial, need: K.buryPieces, have: state.legacy.kogoat.pile[burial] };
}

// ---------- each step ----------

function later(at: number, [lo, hi]: [number, number], rand: () => number): number {
  return at + (lo + (hi - lo) * rand()) * HOUR * 1000;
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
    const due = k.encounterAt[i];
    if (!due) k.encounterAt[i] = later(at, K.encounterHours, rand);
    else if (at >= due) {
      k.encounterAt[i] = later(at, K.encounterHours, rand);
      const l = encounter(state, i, at, rand);
      if (l) out.push(l);
    }
  }
  return out;
}
