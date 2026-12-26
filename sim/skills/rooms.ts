// Building: subrooms as soon as their parent can take one, and new work rooms
// when trying one out on a copy of the warren says it pays.

import { roomDef } from '../../src/game/data';
import { assign } from '../../src/game/economy';
import { roomOpen } from '../../src/game/named';
import { buildRoom, changeBlocked } from '../../src/game/room-actions';
import {
  buildSubroom,
  population,
  refitCost,
  roomChoices,
  roomFor,
  setTrade,
  slotRooms,
  subBlocked,
  subChoices,
  subroomIn,
} from '../../src/game/rooms';
import type { Ctx, Skill } from '../types';
import { tryOut } from '../tryout';
import { note } from '../util';

const PARENTS = ['den', 'lab', 'shrine', 'fields', 'pens', 'quarry', 'grove'];

function subrooms(c: Ctx) {
  const { s } = c;
  if (population(s) < 60) return;
  for (const kind of PARENTS) {
    const parent = roomFor(s, kind);
    if (!roomOpen(s, parent) || subroomIn(s, parent)) continue;
    const pick = subChoices(s, parent).find((r) => !subBlocked(s, r.id));
    if (pick && buildSubroom(s, pick.id, c.now)) note(c, `Built: ${pick.name.toLowerCase()}`);
  }
}

/** When new rooms were last tried this warren, so they aren't tried at every check-in. */
const tried = new WeakMap<object, number>();

function workRooms(c: Ctx) {
  const { s } = c;
  if (c.trying || population(s) < 80 || c.now - (tried.get(s.legacy) ?? -Infinity) < 3 * 86_400_000) return;
  const cost = refitCost(s);
  if (s.res.wood < cost.wood * 2 || s.res.stone < cost.stone * 2) return;
  // a second kind of a job the warren already has isn't a new room
  const choices = roomChoices(s).filter((r) => !(r.kind && s.rooms[roomFor(s, r.kind)]) && !changeBlocked(s, r.id));
  if (!choices.length) return;
  tried.set(s.legacy, c.now);
  const best = tryOut(c, 36, [
    { name: 'not yet', act: () => undefined },
    ...choices.map((r) => ({ name: r.id, act: (x: Ctx) => void buildRoom(x.s, r.id, x.now) })),
  ]);
  const pick = choices.find((r) => r.id === best);
  if (pick && buildRoom(s, pick.id, c.now)) note(c, `Built: ${pick.name.toLowerCase()} (${slotRooms(s).length} work rooms)`);
}

/** The trading post turns whatever there's most of into what's shortest. */
function trade({ s }: Ctx) {
  if (!s.rooms['trading-post']) return;
  const goods = ['wood', 'stone'] as const;
  const [a, b] = goods;
  setTrade(s, s.res[a] > s.res[b] ? a : b, s.res[a] > s.res[b] ? b : a);
  if (Math.abs(s.res[a] - s.res[b]) > 500 && roomDef('trading-post')) assign(s, 'trading-post', 3);
}

export const rooms: Skill = {
  name: 'Rooms and subrooms',
  visit(c) {
    subrooms(c);
    workRooms(c);
    trade(c);
  },
};
