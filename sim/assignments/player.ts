// The sim's player. At every check-in it makes the same choices for every
// split (research, raids, elders, crafting), so the only thing that differs
// between splits is where the kobolds work. Everything it does goes through
// the game's own functions, so it plays by whatever the rules are today.

import { setCraft } from '../../src/game/craft';
import { TARGETS } from '../../src/game/data';
import { meatGrowing } from '../../src/game/dragon';
import { assign, assignDig, autoRoom, beds, digBlocked, food, perWorker } from '../../src/game/economy';
import { assignDiscovery, danger } from '../../src/game/expeditions';
import { appoint, elderOf, roomOpen, seats } from '../../src/game/named';
import { choosePerk, chooseChiefPerk } from '../../src/game/perks';
import { raidBlocked, raidOdds, raidsOpen, sendRaid } from '../../src/game/raids';
import { available, projectCost, RESEARCH, shortOf, startResearch, unlocked } from '../../src/game/research';
import { digKey, fits, inRoom, population, refitting, roomFor } from '../../src/game/rooms';
import type { GameState } from '../../src/game/state';
import { isRoomJob, JOBS, type Job, type RoomJob, type Settings, type Split } from './config';

/** What one check-in did. */
export interface CheckIn {
  /** Kobolds that had nowhere their split wanted them and were put to digging instead. */
  overflow: number;
  /** A raid went out this check-in. */
  raided: boolean;
}

/** The room a room job works in (a site room stands in for its starting room). */
export function jobRoom(state: GameState, job: RoomJob): string {
  return job === 'lab' || job === 'shrine' ? job : roomFor(state, job);
}

/** One check-in: the shared choices, then this split's assignments, then a raid if one is worth sending. */
export function checkIn(state: GameState, split: Split, settings: Settings, now: number): CheckIn {
  housekeeping(state, now);
  pullBack(state);
  if (split.essentials) essentials(state, settings);
  if (split.mode === 'game') return gameDefault(state, split, settings, now);
  const usable = usableJobs(state, settings, now);
  let overflow = shareOut(state, split, settings, usable);
  let raided = false;
  if (state.idle > 0 && usable.has('raiding')) {
    raided = raid(state, settings, now);
    // nothing worth raiding: the party goes back to work rather than wait half an hour
    if (!raided) {
      usable.delete('raiding');
      overflow += shareOut(state, split, settings, usable);
    }
  }
  return { overflow, raided };
}

/** The game's own "where needed" (newcomers on Auto) places each idle kobold in turn, all but the raiding share. */
function gameDefault(state: GameState, split: Split, settings: Settings, now: number): CheckIn {
  const share = Math.min(1, Math.max(0, split.weights.raiding ?? 0));
  const keepHome = raidsOpen(state) && !state.dragon.raid ? Math.round(share * population(state)) : 0;
  while (state.idle > keepHome) {
    const to = autoRoom(state);
    if (to === 'idle' || assign(state, to, 1) !== 1) break;
  }
  const raided = state.idle > 0 && raid(state, settings, now);
  return { overflow: 0, raided };
}

/** Choices that are the same for every split: research, elders, perks and crafting. */
function housekeeping(state: GameState, now: number) {
  // the crafting bench and colony wardens: the first kobold who asks
  for (const seat of seats(state)) if (!elderOf(state, seat) && state.candidates[seat]?.length) appoint(state, seat, 0, now);
  for (const k of state.named) if (k.offer.length) choosePerk(state, k.id, k.offer[0]!);
  const chief = state.chief;
  if (chief?.offer?.length) chooseChiefPerk(state, chief.offer[0]!);
  // research: the cheapest project it can pay for
  if (!state.research.current) {
    const next = RESEARCH.filter((p) => available(state, p) && !shortOf(state, p).length).sort(
      (a, b) => projectCost(state, a).points - projectCost(state, b).points,
    )[0];
    if (next) startResearch(state, next.id);
  }
  if (unlocked(state, 'gear') && state.kits > 5) setCraft(state, 'gear');
  else if (state.kits < 2) setCraft(state, 'kits');
}

/** Everyone in the crowd back to idle: rooms, dig crews and discoveries. Named kobolds stay where they are. */
function pullBack(state: GameState) {
  for (const key of Object.keys(state.crews)) {
    if (key.startsWith('dig:')) assignDig(state, key.slice(4), -(state.crews[key] ?? 0));
    else assign(state, key, -(state.crews[key] ?? 0));
  }
  for (const d of state.discoveries) assignDiscovery(state, d.id, -d.n);
}

/**
 * Diggers on the den while it's nearly out of beds, enough herders for the
 * dragon's meat, then enough field kobolds for everyone's greens (the pens
 * eat greens too).
 */
function essentials(state: GameState, settings: Settings) {
  if (bedsTight(state)) assign(state, 'den', Math.max(0, settings.denDiggers - inRoom(state, 'den')));
  const fill = (job: RoomJob, need: number) => {
    const room = jobRoom(state, job);
    if (!roomOpen(state, room) || need <= 0) return;
    const want = Math.min(Math.ceil(need), roomRoom(state, room, settings));
    assign(state, room, Math.max(0, want - inRoom(state, room)));
  };
  const pens = jobRoom(state, 'pens');
  if (state.dragon.hatched) {
    const per = perWorker(state, pens);
    if (per > 0) fill('pens', (meatGrowing(state) * 1.1) / per);
  }
  const fields = jobRoom(state, 'fields');
  const per = perWorker(state, fields);
  if (per > 0) fill('fields', (food(state).wanted * 1.1) / per);
}

/** How many a room can usefully take: its working spots, plus a few diggers while wood and stone last. */
function roomRoom(state: GameState, room: string, settings: Settings): number {
  if (!roomOpen(state, room) || refitting(state, room)) return 0;
  return fits(state, room) + (digBlocked(state, room) ? 0 : settings.diggersPerFullRoom);
}

/** Discoveries safe enough to send miners to. */
function safeFinds(state: GameState, settings: Settings) {
  return state.discoveries.filter((d) => danger(state, d) <= settings.maxDanger);
}

/** Jobs that can take anyone right now. */
function usableJobs(state: GameState, settings: Settings, now: number): Set<Job> {
  const out = new Set<Job>();
  for (const job of JOBS) {
    if (isRoomJob(job)) {
      if (roomOpen(state, jobRoom(state, job))) out.add(job);
    } else if (job === 'mining') {
      if (safeFinds(state, settings).length) out.add(job);
    } else if (job === 'raiding') {
      if (raidsOpen(state) && !state.dragon.raid && TARGETS.some((t) => !raidBlocked(state, t, now))) out.add(job);
    } else out.add(job);
  }
  return out;
}

/**
 * Share the idle kobolds between the usable jobs by the split's weights. A
 * room takes no more than it can use; what's left over goes round again.
 * Returns how many were left with nowhere to go (they dig).
 */
function shareOut(state: GameState, split: Split, settings: Settings, usable: Set<Job>): number {
  const items = JOBS.filter((j) => usable.has(j) && (split.weights[j] ?? 0) > 0).map((job) => {
    let cap = Infinity;
    if (isRoomJob(job)) {
      const room = jobRoom(state, job);
      cap = Math.max(0, roomRoom(state, room, settings) - inRoom(state, room));
    }
    return { job, weight: split.weights[job] ?? 0, cap, got: 0 };
  });
  const left = apportion(state.idle, items);
  for (const it of items) place(state, it.job, it.got, settings);
  // nowhere left that this split wants them: they dig the den and lair
  if (left > 0) place(state, 'digging', left, settings);
  return left;
}

/**
 * Split `total` between items by weight, each up to its cap, in whole
 * kobolds (largest remainders first). Fills in `got`; returns what didn't fit.
 */
export function apportion(total: number, items: { weight: number; cap: number; got: number }[]): number {
  let left = Math.max(0, Math.floor(total));
  while (left > 0) {
    const open = items.filter((i) => i.weight > 0 && i.got < i.cap);
    if (!open.length) break;
    const w = open.reduce((n, i) => n + i.weight, 0);
    const shares = open.map((i) => ({ i, exact: Math.min(i.cap - i.got, (left * i.weight) / w) }));
    let given = 0;
    for (const s of shares) {
      const n = Math.floor(s.exact);
      s.i.got += n;
      given += n;
    }
    // the kobolds lost to rounding go one each to the biggest remainders (ties: the bigger weight, then list order)
    const byRemainder = shares
      .map((s, order) => ({ ...s, order }))
      .filter((s) => s.i.got < s.i.cap)
      .sort((a, b) => (b.exact % 1) - (a.exact % 1) || b.i.weight - a.i.weight || a.order - b.order);
    for (const s of byRemainder) {
      if (given >= left || !(s.exact % 1 > 0)) break;
      s.i.got += 1;
      given += 1;
    }
    if (given === 0) break;
    left -= given;
  }
  return left;
}

/** Put `n` idle kobolds on a job. */
function place(state: GameState, job: Job, n: number, settings: Settings) {
  if (n <= 0) return;
  if (isRoomJob(job)) {
    assign(state, jobRoom(state, job), n);
  } else if (job === 'mining') {
    const finds = safeFinds(state, settings);
    finds.forEach((d, i) => assignDiscovery(state, d.id, Math.floor(n / finds.length) + (i < n % finds.length ? 1 : 0)));
  } else if (job === 'digging') {
    // the den first while beds are nearly full, the lair first while it's what holds the dragon back
    const den = bedsTight(state) ? 3 : 1;
    const lair = state.dragon.why === 'lair' ? 3 : 1;
    const toDen = Math.round((n * den) / (den + lair));
    assign(state, 'den', toDen);
    assign(state, 'lair', n - toDen);
  }
  // raiding: they stay idle, ready to go
}

/** Is the den nearly out of beds: fewer than 4 free, or under a tenth? */
function bedsTight(state: GameState): boolean {
  const b = beds(state);
  return b - population(state) < Math.max(4, b * 0.1);
}

/** Send everyone idle at the strongest place they'd probably beat. */
function raid(state: GameState, settings: Settings, now: number): boolean {
  const n = state.idle;
  if (n < settings.minRaiders || !raidsOpen(state) || state.dragon.raid) return false;
  const target = [...TARGETS].reverse().find((t) => !raidBlocked(state, t, now) && raidOdds(state, t, n).chance >= settings.minRaidOdds);
  return !!target && sendRaid(state, target.id, n, now);
}

/** Where the warren's kobolds are right now, by job, plus those idle at home. */
export function jobCounts(state: GameState): Record<Job | 'idle', number> {
  const out = { idle: state.idle } as Record<Job | 'idle', number>;
  for (const job of JOBS) {
    if (isRoomJob(job)) {
      const room = jobRoom(state, job);
      out[job] = inRoom(state, room) + (state.crews[digKey(room)] ?? 0);
    } else if (job === 'mining') out[job] = state.discoveries.reduce((n, d) => n + d.n, 0);
    else if (job === 'digging') out[job] = inRoom(state, 'den') + inRoom(state, 'lair');
    else out[job] = state.dragon.raid?.sent ?? 0;
  }
  return out;
}
