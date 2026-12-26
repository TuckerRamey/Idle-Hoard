// Grand works: kobolds are committed at the very end of a run, when they've
// nothing left to do in the warren they leave.

import { assign, perWorker } from '../src/game/economy';
import { commitCap, commitCost, commitToWork } from '../src/game/legacy';
import { fits, inRoom, roomFor } from '../src/game/rooms';
import type { GameState } from '../src/game/state';
import { eraWork, progressOf, workDef, workDone, workNeeds, worksOffered } from '../src/game/works';
import { callBack } from './skills/crews';
import type { Ctx } from './types';
import { note } from './util';

/** The work this warren should help: its era's, or the best one still to pick. */
export function workToHelp(s: GameState): string | null {
  const own = eraWork(s);
  if (own) return workDone(s, own.id) ? null : own.id;
  const offered = worksOffered(s).map((w) => w.id as string);
  // the Deep gate needs more warrens than an era has generations, so it waits for the hourglass
  if (offered.includes('gate') && s.legacy.hourglass) return 'gate';
  return offered.find((w) => w !== 'gate') ?? null;
}

/** How many kobolds this warren should send to its work. */
function share(s: GameState, id: string): number {
  const def = workDef(id)!;
  const need = workNeeds(def.id);
  const have = progressOf(s.legacy.works[id], def.id);
  return Math.max(need.each, Math.ceil((need.total - have.total) / Math.max(1, need.warrens - have.atMin)));
}

/** The stone this warren has to have in store at the end for the kobolds it sends (the Deep gate's take some down with them). */
export function workStone(s: GameState): number {
  const id = workToHelp(s);
  return id ? share(s, id) * (workDef(id)?.provisions?.stone ?? 0) : 0;
}

export function helpWork(c: Ctx) {
  const { s } = c;
  const id = workToHelp(s);
  const def = id ? workDef(id) : undefined;
  if (!def) return;
  callBack(s);
  const want = Math.min(s.idle, share(s, def.id));
  // everyone it takes to feed them goes to the fields first
  const fields = roomFor(s, 'fields');
  const greens = want * commitCost(s) * 1.05;
  const eats = (s.idle + s.named.length) * commitCost(s) * 2;
  const workers = Math.min(fits(s, fields) - inRoom(s, fields), Math.ceil((greens + eats) / Math.max(1, perWorker(s, fields))) + 2);
  assign(s, fields, Math.min(workers, s.idle - want));
  const n = Math.min(want, commitCap(s, def.id));
  if (n <= 0) return;
  commitToWork(s, def.id, n);
  note(c, `${n} kobolds left to help with ${def.name.toLowerCase()}${workDone(s, def.id) ? ', and finished it' : ''}`);
}
