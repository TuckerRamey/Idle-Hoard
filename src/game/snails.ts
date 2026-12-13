// The snails: the wizard's experiment. Beating the wizard's tower brings home
// a jar of them. From the next warren on, a couple are waiting in every new
// warren; they multiply slowly up to a cap (raised by the Snail burrow), and
// every few hours they shuffle into the smallest rooms. A room with snails in
// it grows by itself, at its normal dig cost, but only out of the wood and
// stone above the reserve the player sets. They never work a room, eat, take
// a bed or count as kobolds, and the Kogoat stares them out of whatever room
// it's in.

import { ROOMS } from './data';
import { capacity, digCost, roomName } from './economy';
import { roomSize } from './rooms';
import { rank } from './heirlooms';
import { kogoatActive, kogoatBuried } from './kogoat';
import { roomOpen } from './named';
import { addChronicle, newSnailRun, type GameState } from './state';
import { HOUR, TUNING } from './tuning';

const S = TUNING.snails;

export const JAR_ID = 'snail-jar';

/** Lines about a snail in a particular room. */
const ROOM_LINES: Record<string, string> = {
  lair: 'The dragon has decided the snail in the lair is a pebble. The lair has decided otherwise.',
  den: 'A snail left a shiny trail across the den. The den goes further than it used to.',
  fields: 'A snail has been on the moss field wall for six hours. It has moved about a thumb. The fields are a pace wider.',
  pens: 'The grubs have started following a snail around the pens. The pens are bigger than the grubs remember.',
  grove: "A snail has sat on the same mushroom all day. The mushroom field now goes round a corner it didn't used to.",
  quarry: 'The quarriers swear the deep hole was never this deep. A snail sits at the bottom, looking as if it has always been there.',
  expedition: 'The explorers came back to find the expedition room had a second door. A snail was sitting next to it.',
  lab: 'The researchers timed a snail. It did nothing for four hours. The lab is bigger. The researchers have stopped timing it.',
  shrine: 'The shamans have started chanting at a snail. It has not turned into a better snail. The circle is wider, though.',
};

const ANY_LINES = [
  'A kobold tried to pick up a snail. It was heavier than a snail should be. They put it down and said sorry.',
  'Somebody counted the snails twice and got two different numbers. Both were right.',
  'A snail was found on the ceiling. Nobody has seen a snail climb. Nobody has seen a snail do anything.',
];

const DRAGON_LINE = 'The dragon tried to eat a snail. The snail is still there. The dragon is not discussing it.';

/** When the Kogoat stares them out of a room. */
const KOGOAT_LINES = [
  'The Kogoat walked into the {room}, saw the snails, and stared at them until they left. It took about four hours. Both sides consider it a win.',
  'The Kogoat headbutted a snail. The snail did not move. The Kogoat has gone to lie down.',
  'The Kogoat and a snail have been staring at each other across the {room} since breakfast. Neither blinked. The snail left eventually, on its own terms.',
  "The Kogoat ate a snail's trail. Nobody knows why. The Kogoat doesn't either.",
];

// ---------- what they are ----------

/** The jar was found in an earlier run: the snails are here. */
export function snailsActive(state: GameState): boolean {
  const j = state.legacy.snails.jarRun;
  return j > 0 && j < state.legacy.run;
}

/** The most snails there can be this run. */
export function snailCap(state: GameState): number {
  return S.cap + TUNING.boosts.snails.each * rank(state, 'snails');
}

/** Snails in a room. */
export function snailsIn(state: GameState, room: string): number {
  return snailsActive(state) ? (state.snails.rooms[room] ?? 0) : 0;
}

/** What the snails leave alone, of each. */
export function snailFloor(state: GameState): { wood: number; stone: number } {
  const r = state.legacy.snails.reserve;
  return { wood: r * capacity(state, 'wood'), stone: r * capacity(state, 'stone') };
}

/** The reserve is at its top step: the snails never dig. */
export function snailsOff(state: GameState): boolean {
  return state.legacy.snails.reserve >= 1 - 1e-9;
}

/** Are they held back by the reserve right now? (Not when they're switched off: that's a choice, not a shortage.) */
export function snailsHeld(state: GameState): boolean {
  if (snailsOff(state)) return false;
  const f = snailFloor(state);
  return state.res.wood <= f.wood || state.res.stone <= f.stone;
}

/** Set the reserve, in steps, within its limits. */
export function setSnailReserve(state: GameState, share: number) {
  const steps = Math.round(share / S.reserveStep);
  state.legacy.snails.reserve = Math.max(0, Math.min(S.reserveMax, steps * S.reserveStep));
}

/** Paces per hour the snails would grow a room, if the reserve allows. */
export function snailRate(state: GameState, room: string): number {
  return snailsIn(state, room) * S.pacesPerHour;
}

// ---------- where they sit ----------

/** Rooms they can sit in: every open room but the one the Kogoat is in (unless it's buried in its pile). */
function seats(state: GameState): string[] {
  const goat = kogoatActive(state) && !kogoatBuried(state) ? state.kogoat.room : null;
  return ROOMS.filter((r) => roomOpen(state, r.id) && r.id !== goat)
    .map((r) => r.id)
    .sort((a, b) => roomSize(state, a) - roomSize(state, b));
}

/** Each snail into the next smallest room, wrapping round when there are more snails than rooms. */
export function shuffleSnails(state: GameState) {
  const rooms = seats(state);
  const out: Record<string, number> = {};
  if (rooms.length) for (let i = 0; i < state.snails.n; i++) out[rooms[i % rooms.length]] = (out[rooms[i % rooms.length]] ?? 0) + 1;
  state.snails.rooms = out;
}

// ---------- each step ----------

function later(at: number, hours: number): number {
  return at + hours * HOUR * 1000;
}

function pick<T>(xs: readonly T[], rand: () => number): T {
  return xs[Math.floor(rand() * xs.length) % xs.length];
}

/** Their own business, every step: multiply, shuffle, and grow the rooms they're in. Returns chronicle lines and rooms grown. */
export function snailStep(
  state: GameState,
  h: number,
  at: number,
  rand: () => number,
): { lines: string[]; grown: { room: string; before: number }[] } {
  const out = { lines: [] as string[], grown: [] as { room: string; before: number }[] };
  if (!snailsActive(state)) return out;
  const sn = state.snails;
  const cap = snailCap(state);
  // multiplying
  if (!sn.breedAt) sn.breedAt = later(at, S.breedHours);
  else if (at >= sn.breedAt) {
    sn.breedAt = later(at, S.breedHours);
    if (sn.n < cap) {
      sn.n = Math.min(cap, sn.n + Math.max(1, Math.ceil(sn.n / S.breedPer)));
      shuffleSnails(state);
      out.lines.push(`There are ${sn.n} snails now. Nobody saw it happen. The snails aren't saying.`);
      if (sn.n >= cap && !sn.full) {
        sn.full = true;
        out.lines.push('The snails have stopped multiplying. They seem satisfied, or possibly just finished.');
      }
    }
  }
  // the Kogoat won't share a room with them
  if (kogoatActive(state) && !kogoatBuried(state, at) && (sn.rooms[state.kogoat.room] ?? 0) > 0) {
    const room = state.kogoat.room;
    shuffleSnails(state);
    if (rand() < S.kogoatLineChance) out.lines.push(pick(KOGOAT_LINES, rand).replace('{room}', roomName(room).toLowerCase()));
  }
  // shuffling into the smallest rooms
  if (!sn.shuffleAt) {
    sn.shuffleAt = later(at, S.shuffleHours);
    shuffleSnails(state);
  } else if (at >= sn.shuffleAt) {
    sn.shuffleAt = later(at, S.shuffleHours);
    shuffleSnails(state);
  }
  // growing the rooms they sit in, out of what's above the reserve (unless they're switched off)
  if (snailsOff(state)) return lineStep(state, at, rand, out);
  const floor = snailFloor(state);
  let wanted = false;
  let held = false;
  for (const [room, n] of Object.entries(sn.rooms)) {
    const r = state.rooms[room];
    if (!r || n <= 0 || !roomOpen(state, room)) continue;
    wanted = true;
    const c = digCost(state, r.size, room);
    const can = Math.min(n * S.pacesPerHour * h, (state.res.wood - floor.wood) / c.wood, (state.res.stone - floor.stone) / c.stone);
    if (!(can > 0)) {
      held = true;
      continue;
    }
    out.grown.push({ room, before: r.size });
    state.res.wood -= can * c.wood;
    state.res.stone -= can * c.stone;
    r.size += can;
  }
  if (wanted && held && at >= sn.heldAt + S.heldLineHours * HOUR * 1000) {
    sn.heldAt = at;
    const low = state.res.wood - floor.wood <= state.res.stone - floor.stone ? 'wood pile' : 'stone pile';
    out.lines.push(`The snails have stopped. The ${low} is low, and the snails have noticed, somehow.`);
  }
  return lineStep(state, at, rand, out);
}

/** Now and then, a line. */
function lineStep(state: GameState, at: number, rand: () => number, out: { lines: string[]; grown: { room: string; before: number }[] }) {
  const sn = state.snails;
  if (!sn.lineAt) sn.lineAt = later(at, S.lineHours[0] + (S.lineHours[1] - S.lineHours[0]) * rand());
  else if (at >= sn.lineAt) {
    sn.lineAt = later(at, S.lineHours[0] + (S.lineHours[1] - S.lineHours[0]) * rand());
    const here = Object.keys(sn.rooms).filter((r) => (sn.rooms[r] ?? 0) > 0 && ROOM_LINES[r]);
    const any = state.dragon.hatched ? [...ANY_LINES, DRAGON_LINE] : ANY_LINES;
    out.lines.push(here.length && rand() < 0.6 ? ROOM_LINES[pick(here, rand)] : pick(any, rand));
  }
  return out;
}

// ---------- the jar, and a new warren ----------

/** The first win at the wizard's tower brings home the jar. Returns the line, or null. */
export function findJar(state: GameState, at: number): string | null {
  const leg = state.legacy.snails;
  if (leg.jarRun) return null;
  leg.jarRun = state.legacy.run;
  state.oddities[JAR_ID] = { count: 1, firstAt: at };
  return "Among the wizard's things was a jar of snails labelled DO NOT. The kobolds took the jar. The jar was mostly what they took.";
}

/** They're waiting in every new warren after the jar was found. Nobody packs them. */
export function snailsComeAlong(old: GameState, next: GameState, now: number) {
  next.snails = newSnailRun();
  if (!next.legacy.snails.jarRun) return;
  next.oddities[JAR_ID] = { count: 1, firstAt: old.oddities[JAR_ID]?.firstAt ?? now };
  next.snails.n = Math.min(S.start, snailCap(next));
  shuffleSnails(next);
  addChronicle(
    next,
    now,
    `${next.snails.n === 2 ? 'Two snails were' : `${next.snails.n} snails were`} already in the new warren when the egg arrived. Nobody packed them.`,
  );
  if ((next.legacy.ranks.snails ?? 0) > (old.legacy.ranks.snails ?? 0))
    addChronicle(
      next,
      now,
      'The snails were given a damp corner of their own. They did not say thank you. There will be more of them this time.',
    );
}
