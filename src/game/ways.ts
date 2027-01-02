// Elders' ways (plans/elders.md). Every elder has their own way of running
// their room: something they do, usually with a catch, rather than a bonus.
// Ways that happen over time keep their clocks on the elder (`clock`), so they
// go when the elder does. What each does to a rate is asked for where that
// rate is worked out; what happens over time is in ways-step.ts.

import type { ResourceId } from './data';
import { kindOf } from './data';
import { hasForm } from './forms';
import { elderOf } from './named';
import { roomFor } from './rooms';
import type { GameState, NamedKobold } from './state';
import { TUNING } from './tuning';

const W = TUNING.ways;
const pct = (x: number) => `${Math.round(x * 100)}%`;

export type WayId =
  | 'feast-thrower'
  | 'bed-stacker'
  | 'composter'
  | 'snack-giver'
  | 'fattener'
  | 'scrap-feeder'
  | 'giant-grower'
  | 'lender'
  | 'listener'
  | 'tracker'
  | 'wanderer'
  | 'mad-one'
  | 'juggler'
  | 'gambler'
  | 'great-chanter'
  | 'show-off'
  | 'mender'
  | 'trader'
  | 'empire-builder';

export interface WayDef {
  id: WayId;
  name: string;
  text: string;
  /** Seats it suits (the kind of room; 'site' is a colony's warden). */
  seats: string[];
}

export const WAYS: WayDef[] = [
  {
    id: 'feast-thrower',
    name: 'Feast-thrower',
    text: `A feast every day eats ${pct(W.feastGreens)} of the greens in store. Then kobolds arrive ×${W.feastArrivals} as fast for ${W.feastHours} hours.`,
    seats: ['den'],
  },
  {
    id: 'bed-stacker',
    name: 'Bed-stacker',
    text: `Stacks the beds, so the den sleeps ${pct(W.stackBeds)} more. Nobody sleeps well: all work goes ${pct(W.stackWork)} slower.`,
    seats: ['den'],
  },
  {
    id: 'composter',
    name: 'Composter',
    text: "Greens that don't fit in the store are dug in, and the fields grow bigger by themselves.",
    seats: ['fields'],
  },
  {
    id: 'snack-giver',
    name: 'Snack-giver',
    text: `While the greens store is over half full, everyone works ${pct(W.snackWork)} faster and eats ${pct(W.snackEat)} more.`,
    seats: ['fields'],
  },
  {
    id: 'fattener',
    name: 'Fattener',
    text: `The dragon eats ×${W.fatMeat} the meat and grows ${pct(W.fatGrow)} faster.`,
    seats: ['pens'],
  },
  {
    id: 'scrap-feeder',
    name: 'Scrap-feeder',
    text: `The animals live on scraps and need no greens, but give ${pct(W.scrapMeat)} less meat.`,
    seats: ['pens'],
  },
  {
    id: 'giant-grower',
    name: 'Giant-grower',
    text: `Tends one giant mushroom on the side. Fell it whenever you like: the longer you wait, up to ${W.giantDays} days, the faster the wood adds up.`,
    seats: ['grove'],
  },
  {
    id: 'lender',
    name: 'Lender',
    text: "When the store is full, this room's workers go and dig the smallest room instead of wasting their work.",
    seats: ['grove', 'quarry'],
  },
  {
    id: 'listener',
    name: 'Listener',
    text: `Follows the tapping in the rock to gems. The crew digs out ${pct(W.listenStone)} less stone.`,
    seats: ['quarry'],
  },
  {
    id: 'tracker',
    name: 'Tracker',
    text: `Tell them what to look for, and the explorers find it ×${W.trackWeight} as often.`,
    seats: ['expedition'],
  },
  {
    id: 'wanderer',
    name: 'Wanderer',
    text: `Every ${W.wanderEvery / 24} days they go off alone for a day, and come back with an oddity, gems or a story. The room goes without their bonus while they're away.`,
    seats: ['expedition'],
  },
  {
    id: 'mad-one',
    name: 'Mad one',
    text: `×${W.madMishaps} the lab mishaps, but nobody dies of them, and every one pushes the research along.`,
    seats: ['lab'],
  },
  {
    id: 'juggler',
    name: 'Juggler',
    text: `Keeps a second project going on the side, at ${pct(W.juggleSpeed)} of the lab's speed.`,
    seats: ['lab'],
  },
  {
    id: 'gambler',
    name: 'Gambler',
    text: `Every batch is a bet. 1 in ${Math.round(1 / W.gambleJump)} jumps two metals up and is worth ×${W.gambleWorth}. 1 in ${Math.round(1 / W.gambleSoup)} turns to soup.`,
    seats: ['shrine'],
  },
  {
    id: 'great-chanter',
    name: 'Great chanter',
    text: `The shamans save themselves up for one great chant a day, which does ${pct(W.chantMore)} more. It needs all its metal there at once.`,
    seats: ['shrine'],
  },
  {
    id: 'show-off',
    name: 'Show-off',
    text: `Every ${W.showEvery / 24} days they finish a treasure for the hoard, and sign it.`,
    seats: ['crafter'],
  },
  {
    id: 'mender',
    name: 'Mender',
    text: `Goes through what's left after a raid, and saves ${pct(W.mendIron)} of the iron in the gear that was lost.`,
    seats: ['crafter'],
  },
  {
    id: 'trader',
    name: 'Trader',
    text: `Sends a caravan home every ${W.caravanEvery / 24} days, on top of the colony's usual work. You choose what it carries.`,
    seats: ['site'],
  },
  {
    id: 'empire-builder',
    name: 'Empire-builder',
    text: `The colony keeps growing past its limit, slowly, up to ×${W.empireMax}. It sends home ${pct(W.empireSend)} less.`,
    seats: ['site'],
  },
];

export function wayDef(id: string): WayDef | undefined {
  return WAYS.find((w) => w.id === id);
}

/** Every way that suits a seat. */
export function waysForSeat(seat: string): WayDef[] {
  // a site room's elder learns the ways of the starting room it stands in for
  const kind = seat.startsWith('site:') ? 'site' : kindOf(seat);
  return WAYS.filter((w) => w.seats.includes(kind));
}

/** How many ways an elder can have: one, or two with a Platinum dragon. */
export function wayCap(state: GameState): number {
  return hasForm(state, 'platinum') ? 2 : 1;
}

/** The ways an elder can still pick from (none while they have all they can). */
export function wayChoices(state: GameState, k: NamedKobold): WayDef[] {
  if (k.elderSince === null || k.ways.length >= wayCap(state)) return [];
  return waysForSeat(k.room).filter((w) => !k.ways.includes(w.id));
}

/** The player picks an elder's way. */
export function chooseWay(state: GameState, id: number, way: string): boolean {
  const k = state.named.find((x) => x.id === id);
  const def = k && wayChoices(state, k).find((w) => w.id === way);
  if (!k || !def) return false;
  k.ways.push(def.id);
  return true;
}

/** The elder of `seat`, if they have this way. */
export function wayElder(state: GameState, seat: string, way: WayId): NamedKobold | undefined {
  const k = elderOf(state, seat);
  return k?.ways.includes(way) ? k : undefined;
}

export function hasWay(state: GameState, seat: string, way: WayId): boolean {
  return wayElder(state, seat, way) !== undefined;
}

/** The same, for the room a starting room's work happens in now. */
function roomWay(state: GameState, kind: string, way: WayId): boolean {
  return hasWay(state, roomFor(state, kind), way);
}

// ---------- what ways do to rates ----------

/** Beds: a Bed-stacker's den. */
export function stackedBeds(state: GameState): number {
  return hasWay(state, 'den', 'bed-stacker') ? 1 + W.stackBeds : 1;
}

/** All work: bad sleep, and snacks. */
export function wayWork(state: GameState): number {
  return (hasWay(state, 'den', 'bed-stacker') ? 1 - W.stackWork : 1) * (state.snacks ? 1 + W.snackWork : 1);
}

/** What everyone eats, while there are snacks. */
export function snackEat(state: GameState): number {
  return state.snacks ? 1 + W.snackEat : 1;
}

/** Arrivals, for a while after a feast. */
export function feastArrivals(state: GameState): number {
  return (wayElder(state, 'den', 'feast-thrower')?.clock.feasting ?? 0) > 0 ? W.feastArrivals : 1;
}

/** Is a Fattener feeding the dragon? */
export function fattened(state: GameState): boolean {
  return roomWay(state, 'pens', 'fattener');
}

/** A room's own output, by its elder's way. */
export function wayOutput(state: GameState, room: string): number {
  const kind = kindOf(room);
  if (kind === 'pens' && hasWay(state, room, 'scrap-feeder')) return 1 - W.scrapMeat;
  if (kind === 'quarry' && hasWay(state, room, 'listener')) return 1 - W.listenStone;
  return 1;
}

/** Is this elder out wandering? Their room goes without them. */
export function wandering(k: NamedKobold): boolean {
  return (k.clock.away ?? 0) > 0;
}

/** What a Tracker can be told to look for, and the finds that count. */
export const TRACKS: { id: string; name: string; kinds: string[] }[] = [
  { id: 'hoard', name: 'Metal for the hoard', kinds: ['copper-seam', 'silver-seam', 'gold-seam', 'platinum-seam'] },
  { id: 'iron', name: 'Iron', kinds: ['iron-seam'] },
  { id: 'gems', name: 'Gems', kinds: ['gem-vein'] },
  { id: 'supplies', name: 'Wood and stone', kinds: ['mushroom-wood', 'stone-shelf'] },
];

/** How much more often a kind of find turns up because a Tracker is after it. */
export function trackWeight(state: GameState, kind: string): number {
  const k = wayElder(state, roomFor(state, 'expedition'), 'tracker');
  return k && TRACKS.find((t) => t.id === k.pick)?.kinds.includes(kind) ? W.trackWeight : 1;
}

/** What a Trader's caravan can carry. */
export const CARGO: ResourceId[] = ['greens', 'meat', 'wood', 'stone', 'copper', 'iron'];

/** The choices an elder's ways leave open to the player, or none. */
export function wayPicks(k: NamedKobold): { id: string; name: string }[] {
  if (k.ways.includes('tracker')) return TRACKS;
  if (k.ways.includes('trader')) return CARGO.map((id) => ({ id, name: id === 'wood' ? 'Mushroom wood' : id[0]!.toUpperCase() + id.slice(1) }));
  return [];
}

/** Change what a Tracker looks for, or a Trader sends. */
export function setWayPick(state: GameState, id: number, pick: string): boolean {
  const k = state.named.find((x) => x.id === id);
  if (!k || !wayPicks(k).some((p) => p.id === pick)) return false;
  k.pick = pick;
  return true;
}

// ---------- the giant mushroom ----------

/** Wood the giant mushroom would give now: the days it has grown × a share of the grove's work in that time. */
export function giantWood(k: NamedKobold): number {
  return Math.floor((k.clock.giant ?? 0) * W.giantShare * ((k.clock.giantHours ?? 0) / 24));
}

/** Is it as big as it gets? */
export function giantGrown(k: NamedKobold): boolean {
  return (k.clock.giantHours ?? 0) >= W.giantDays * 24 - 1e-9;
}

/** Fell it. The wood all comes in, even past what the store holds. Returns how much. */
export function fellGiant(state: GameState, id: number): number {
  const k = state.named.find((x) => x.id === id);
  if (!k || k.elderSince === null || !k.ways.includes('giant-grower')) return 0;
  const wood = giantWood(k);
  if (wood < 1) return 0;
  state.res.wood += wood;
  k.clock.giant = 0;
  k.clock.giantHours = 0;
  return wood;
}
