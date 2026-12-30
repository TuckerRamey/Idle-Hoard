// Who works where. At a check-in everyone in the crowd is called back, and
// put out again: meat and greens first, then the diggers that are needed,
// then whatever this path wants crewed, then the rest shared out by weight.

import { meatGrowing } from '../../src/game/dragon';
import { growRate } from '../../src/game/dragon-step';
import {
  arrivalSeconds,
  assign,
  assignDig,
  beds,
  capacity,
  chiefRate,
  digBlocked,
  digRate,
  eatPerKobold,
  food,
  hoardPaces,
  lairUsable,
  perWorker,
  shinyRate,
  storeRoom,
} from '../../src/game/economy';
import { discoveryKind, type ResourceId } from '../../src/game/data';
import { assignDiscovery, danger, mineRate } from '../../src/game/expeditions';
import { roomOpen } from '../../src/game/named';
import { lairShare } from '../../src/game/research';
import { stepSpeed, tiers } from '../../src/game/shaman';
import { digKey, fits, inRoom, population, refitting, roomFor } from '../../src/game/rooms';
import type { GameState } from '../../src/game/state';
import type { Ctx, Skill } from '../types';
import { workStone } from '../works';
import { savingFor } from './research';
import { gearWanted, ironWanted, makersWanted } from './workshop';

/** Call the whole crowd back to idle. */
export function callBack(s: GameState) {
  for (const room of Object.keys(s.crews)) {
    if (room.startsWith('dig:')) assignDig(s, room.slice(4), -(s.crews[room] ?? 0));
    else assign(s, room, -(s.crews[room] ?? 0));
  }
  for (const d of s.discoveries) assignDiscovery(s, d.id, -d.n);
}

/** Fill a room up to `n` kobolds, named ones counted. Returns how many it's still short. */
function fill(s: GameState, room: string, n: number): number {
  const more = Math.ceil(n) - inRoom(s, room);
  if (more > 0) assign(s, room, more);
  return Math.max(0, Math.ceil(n) - inRoom(s, room));
}

/** Put kobolds to digging a room bigger, whatever is working in it. */
function digWith(s: GameState, room: string, n: number) {
  if (n <= 0 || digBlocked(s, room)) return;
  if (room === 'den' || room === 'lair') assign(s, room, n);
  else if (roomOpen(s, room)) assignDig(s, room, n);
}

/** Paces one more digger in a room digs an hour. */
function perDigger(s: GameState, room: string): number {
  const was = digRate(s, room);
  const key = room === 'den' || room === 'lair' ? room : digKey(room);
  s.crews[key] = (s.crews[key] ?? 0) + 1;
  const now = digRate(s, room);
  s.crews[key] -= 1;
  if (!s.crews[key]) delete s.crews[key];
  return Math.max(0.01, now - was);
}

/** Paces the lair should be dug by before the next check-in. */
function lairShort(c: Ctx): number {
  const { s } = c;
  if (!s.dragon.hatched) return 0;
  const grown = s.dragon.size + growRate(s) * Math.max(c.gap, 6) * 1.5;
  const need = grown + hoardPaces(s) * 1.15 + 5;
  const short = need - lairUsable(s);
  return short > 0 ? short / Math.max(0.1, lairShare(s)) : 0;
}

/** Paces the den should be dug by before the next check-in. */
function denShort(c: Ctx): number {
  const { s } = c;
  const every = arrivalSeconds(s);
  const coming = Number.isFinite(every) ? (Math.max(c.gap, 4) * 3600) / every : 2;
  const free = beds(s) - population(s);
  const perBed = (s.rooms.den?.size ?? 100) / Math.max(1, beds(s));
  return Math.max(0, (coming * 1.3 + 3 - free) * perBed);
}

/** 0 to 1: how much of the lair the hoard takes, next to the dragon. Coins in the way stop it growing. */
export function cramped(s: GameState): number {
  return Math.max(0, Math.min(1, (hoardPaces(s) / Math.max(60, s.dragon.size) - 0.1) * 4));
}

interface Job {
  weight: number;
  cap: number;
  /** The room to dig when it's full. */
  room?: string;
  put(n: number): void;
}

/** Share `n` kobolds out by weight, each job up to its cap. Returns what each gets. */
export function shareOut(n: number, jobs: { weight: number; cap: number }[]): number[] {
  const out = jobs.map(() => 0);
  let left = n;
  let live = jobs.map((_, i) => i).filter((i) => jobs[i]!.weight > 0 && jobs[i]!.cap > 0);
  while (left > 0.5 && live.length) {
    const total = live.reduce((a, i) => a + jobs[i]!.weight, 0);
    const full = live.filter((i) => out[i]! + (left * jobs[i]!.weight) / total >= jobs[i]!.cap);
    if (!full.length) {
      for (const i of live) out[i]! += (left * jobs[i]!.weight) / total;
      left = 0;
      break;
    }
    for (const i of full) {
      left -= jobs[i]!.cap - out[i]!;
      out[i] = jobs[i]!.cap;
    }
    live = live.filter((i) => !full.includes(i));
  }
  return out.map((x) => Math.floor(x + 1e-6));
}

/** Dig the store of anything a project needs more of than it can hold. */
function digStores(c: Ctx, saving: { res: ResourceId; need: number }[]) {
  const { s } = c;
  for (const { res, need } of saving) {
    const room = storeRoom(s, res);
    if (room === 'lair' || capacity(s, res) >= need * 1.05 || digBlocked(s, room)) continue;
    digWith(s, room, Math.min(8, Math.ceil(s.idle * 0.15)));
  }
}

/** Meat and greens for everyone until the next check-in, digging those rooms if they're too small. */
function feed(c: Ctx, saving: { res: ResourceId; need: number }[]) {
  const { s } = c;
  const ahead = Math.max(c.gap, 4);
  const save = (res: ResourceId) => Math.max(0, (saving.find((x) => x.res === res)?.need ?? 0) - s.res[res]) / Math.max(12, ahead);
  const fields = roomFor(s, 'fields');
  const pens = roomFor(s, 'pens');
  const perField = Math.max(0.1, perWorker(s, fields));
  // a little over what's eaten, or nobody new comes, and more when the store is low
  const want = () => {
    const f = food(s);
    const low = s.res.greens < f.wanted * 6 ? 1.2 : 1.08;
    const stock = Math.max(0, s.res.greens - f.wanted * 12 - save('greens') * 12) / Math.max(24, ahead);
    const colonies = stock + f.made - Math.min(inRoom(s, fields), fits(s, fields)) * perField;
    return Math.ceil((f.wanted * low + eatPerKobold(s) * 4 + save('greens') - Math.max(0, colonies)) / perField);
  };
  fill(s, fields, Math.min(want(), fits(s, fields)));
  // a small warren's own needs come before a growing dragon's meat
  for (const { room, n, first } of c.path.crews(c)) if (first && roomOpen(s, room)) fill(s, room, n);
  if (s.dragon.hatched) {
    const later = s.dragon.size + growRate(s) * ahead;
    const need = meatGrowing(s, later);
    // a few hours of meat in store, so nothing it does leaves the dragon hungry
    const meat = need * 1.08 + (need * 3 - s.res.meat) / 12 + save('meat');
    const herders = Math.ceil(Math.max(0, meat) / Math.max(0.1, perWorker(s, pens)));
    fill(s, pens, Math.min(herders, fits(s, pens)));
    if (herders > fits(s, pens)) digWith(s, pens, Math.min(6, 2 + herders - fits(s, pens)));
  }
  const n = want();
  fill(s, fields, Math.min(n, fits(s, fields)));
  if (n > fits(s, fields)) digWith(s, fields, Math.min(8, 2 + n - fits(s, fields)));
}

/** Keep a little wood and stone coming in, or nothing can be dug at all. */
function materials(c: Ctx) {
  const { s } = c;
  for (const [res, kind] of [
    ['stone', 'quarry'],
    ['wood', 'grove'],
  ] as const) {
    const low = s.res[res] < Math.min(400, capacity(s, res) * 0.5);
    const room = roomFor(s, kind);
    if (low) fill(s, room, Math.min(fits(s, room), Math.max(1, Math.round(population(s) * 0.08))));
  }
}

/** Dig the den and the lair as much as the next hours need. */
function digNeeds(c: Ctx) {
  const { s } = c;
  const most = Math.max(2, Math.floor(s.idle * 0.4));
  let used = 0;
  for (const [room, short] of [
    ['den', denShort(c)],
    ['lair', lairShort(c)],
  ] as const) {
    if (short <= 0) continue;
    const n = Math.min(most - used, Math.ceil(short / perDigger(s, room) / Math.max(4, Math.min(c.gap, 12))));
    if (n > 0) digWith(s, room, n);
    used += Math.max(0, n);
  }
}

/** The bonus rooms inside other rooms, each at the crew its bonus counts, once the warren can spare them. */
function helpers(c: Ctx) {
  const { s } = c;
  const pop = population(s);
  const want: [string, number][] = [
    ['kitchen', pop > 60 ? 15 : 0],
    ['nursery', pop > 80 ? 20 : 0],
    ['archive', inRoom(s, 'lab') || pop > 100 ? 10 : 0],
    ['crafter', makersWanted(s)],
    ['dwarf-forge', gearWanted(s) > 0 ? 10 : 0],
    ['scrying-pool', pop > 120 ? 10 : 0],
    ['training-pit', pop > 80 && s.trained < pop * 0.6 ? Math.floor(pop * 0.12) : 0],
    ['war-camp', pop > 150 ? 10 : 0],
    ['eyrie', pop > 80 ? 10 : 0],
  ];
  for (const [room, n] of want) if (n > 0 && s.rooms[room] && !refitting(s, room)) fill(s, room, Math.min(n, Math.floor(s.idle * 0.3)));
}

function share(c: Ctx, saving: { res: ResourceId; need: number }[]) {
  const { s, knobs: k } = c;
  const jobs: Job[] = [];
  const room = (id: string, weight: number, most = Infinity) => {
    if (!roomOpen(s, id) || refitting(s, id) || weight <= 0) return;
    jobs.push({
      weight,
      cap: Math.max(0, Math.min(fits(s, id) - inRoom(s, id), most)),
      ...(most > fits(s, id) ? { room: id } : {}),
      put: (n) => assign(s, id, n),
    });
  };
  const hours = Math.max(4, c.gap);
  room('lab', k.lab * c.path.weight(c, 'lab'));
  // shamans only as long as there's metal for them to work
  let work = chiefRate(s) + shinyRate(s);
  for (const [from] of tiers(s)) work += s.res[from] / stepSpeed(from) / hours;
  const full = cramped(s);
  // copper being saved for a project is copper the shamans mustn't have
  if (!saving.some((x) => x.res === 'copper'))
    room('shrine', k.shrine * c.path.weight(c, 'shrine') * (1 + 2 * full), Math.ceil(work / Math.max(1, perWorker(s, 'shrine'))));
  room(roomFor(s, 'expedition'), k.explore * c.path.weight(c, 'explore'));
  for (const [res, kind] of [
    ['wood', 'grove'],
    ['stone', 'quarry'],
  ] as const) {
    const free = 1 - s.res[res] / Math.max(1, capacity(s, res));
    const saved = saving.some((x) => x.res === res) ? 2 : 1;
    room(roomFor(s, kind), k[res] * saved * c.path.weight(c, res) * Math.max(0, Math.min(1, free * 1.5)));
  }
  // the seams, richest for their danger first
  const iron = ironWanted(s);
  const seams = s.discoveries
    .map((d) => {
      const kind = discoveryKind(d.kind)!;
      // in a lair packed with coins, the coins that take the most room are worth the least
      const bulky = kind.gives === 'copper' && !kind.gems ? 1 - 0.7 * full : kind.gives === 'silver' ? 1 - 0.6 * full : 1;
      const worth = kind.gives === 'iron' ? (iron > 0 ? 3 : 0.05) : kind.gems ? 1.5 : bulky;
      return { d, worth, risk: danger(s, d) };
    })
    .filter((x) => x.risk <= k.seamDanger);
  const total = seams.reduce((a, x) => a + x.worth, 0);
  for (const x of seams)
    jobs.push({
      weight: (k.seams * c.path.weight(c, 'seams') * x.worth) / Math.max(1, total),
      cap: Math.ceil(x.d.left / Math.max(0.01, mineRate(s, x.d) * hours)),
      put: (n) => assignDiscovery(s, x.d.id, n),
    });
  const before = s.idle;
  // what each job would get with no limit on its space says which rooms are too small
  const wish = shareOut(
    before,
    jobs.map((j) => ({ weight: j.weight, cap: j.room ? Infinity : j.cap })),
  );
  jobs.forEach((j, i) => {
    const over = wish[i]! - j.cap;
    if (!j.room || over <= 0 || digBlocked(s, j.room)) return;
    digWith(s, j.room, Math.min(Math.ceil(over * k.digShare), Math.ceil(before * 0.15)));
  });
  const got = shareOut(s.idle, jobs);
  jobs.forEach((j, i) => got[i]! > 0 && j.put(got[i]!));
  // anyone left digs: the den, where there's always room to sleep more, unless there's nothing to dig with
  if (s.idle > 4) {
    const big = jobs.filter((j) => j.room && !digBlocked(s, j.room)).sort((a, b) => b.weight - a.weight)[0];
    if (big?.room) digWith(s, big.room, Math.floor(s.idle / 2));
  }
}

export const crews: Skill = {
  name: 'Crews, food and digging',
  visit(c) {
    const saving = savingFor(c.s);
    // stone the grand work's kobolds will take has to fit in the store
    if (workStone(c.s) > c.s.res.stone && c.now - c.start > 3 * 86_400_000) saving.push({ res: 'stone', need: workStone(c.s) });
    feed(c, saving);
    materials(c);
    digStores(c, saving);
    digNeeds(c);
    for (const { room, n } of c.path.crews(c)) if (roomOpen(c.s, room)) fill(c.s, room, n);
    helpers(c);
    share(c, saving);
  },
};
