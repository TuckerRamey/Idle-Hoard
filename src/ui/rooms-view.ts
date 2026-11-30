// The Rooms tab: every room in one list. Kobolds put in a room work it up to
// what it fits; the rest dig it bigger.

import { ROOMS, type ResourceId, type RoomDef } from '../game/data';
import {
  assign,
  beds,
  capacity,
  digBlocked,
  digCost,
  digRate,
  fits,
  nextSpotAt,
  food,
  inRoom,
  population,
  roomOutput,
  roomSize,
  spare,
  working,
  hoardPaces,
  lairFree,
} from '../game/economy';
import { onDiscoveries } from '../game/expeditions';
import { elderOf, fullName, roomOpen } from '../game/named';
import type { GameState } from '../game/state';
import { TUNING } from '../game/tuning';
import { ratio, stepSpeed, tiers } from '../game/shaman';
import { $, html, setDisabled, setText, syncList } from './dom';
import { formatNumber } from './format';
import { stepPicker, stepSize } from './step';
import { KOGOAT_ICON, SNAIL_ICON, STONE_ICON, WOOD_ICON } from './icons';
import { kogoatActive, kogoatBuried, kogoatRoomBonus, pilePaces } from '../game/kogoat';
import { setSnailReserve, snailCap, snailFloor, snailsActive, snailsHeld, snailsIn } from '../game/snails';

const MAKES: Partial<Record<string, ResourceId>> = { fields: 'greens', pens: 'meat', grove: 'wood', quarry: 'stone' };
const UNIT: Record<string, string> = { research: 'research', explore: 'exploring', refine: 'worth refined' };

export class RoomsView {
  private list = $('#rooms');
  private pop = $('#pop-line');
  private newcomer = $<HTMLSelectElement>('#newcomer');
  private optionsKey = '';
  private snailBox = $('#snail-box');
  private snailLine = $('#snail-line');
  private snailHeld = $('#snail-held');
  private snailReserve = $<HTMLSelectElement>('#snail-reserve');

  constructor(
    private getState: () => GameState,
    private onChange: () => void,
  ) {
    stepPicker($('.tab-panel[data-tab="rooms"] .step'));
    this.newcomer.addEventListener('change', () => {
      this.getState().newcomer = this.newcomer.value;
      this.onChange();
    });
    const S = TUNING.snails;
    for (let i = 0; i * S.reserveStep <= S.reserveMax + 1e-9; i++) {
      const v = Math.round(i * S.reserveStep * 100);
      this.snailReserve.appendChild(Object.assign(document.createElement('option'), { value: String(v), textContent: `${v}%` }));
    }
    this.snailReserve.addEventListener('change', () => {
      setSnailReserve(this.getState(), Number(this.snailReserve.value) / 100);
      this.onChange();
    });
  }

  update() {
    const s = this.getState();
    const open = ROOMS.filter((r) => roomOpen(s, r.id));
    const away = onDiscoveries(s) + (s.dragon.raid?.sent ?? 0);
    setText(
      this.pop,
      `${formatNumber(population(s))} kobolds, ${formatNumber(beds(s))} beds. ${s.idle ? `${formatNumber(s.idle)} idle. ` : ''}${away ? `${formatNumber(away)} out at discoveries or raiding. ` : ''}`,
    );
    const key = open.map((r) => r.id).join();
    if (key !== this.optionsKey) {
      this.optionsKey = key;
      const opts: [string, string][] = [['auto', 'Where needed'], ['idle', 'Idle'], ...open.map((r): [string, string] => [r.id, r.name])];
      this.newcomer.replaceChildren(...opts.map(([v, t]) => Object.assign(document.createElement('option'), { value: v, textContent: t })));
    }
    if (this.newcomer.value !== s.newcomer) this.newcomer.value = s.newcomer;
    this.snails(s, open);
    syncList(this.list, open, (r) => r.id, (r) => this.row(r), (el, r) => this.fill(el, r));
  }

  /** The snail box: how many, where, and the reserve, the one thing about them the player controls. */
  private snails(s: GameState, open: RoomDef[]) {
    const on = snailsActive(s);
    this.snailBox.hidden = !on;
    if (!on) return;
    const n = s.snails.n;
    const where = open.filter((r) => snailsIn(s, r.id) > 0).map((r) => `${r.name.toLowerCase()} (${snailsIn(s, r.id)})`);
    setText(
      this.snailLine,
      `${formatNumber(n)} of ${formatNumber(snailCap(s))} snails${where.length ? `, in the ${where.join(', ')}` : ''}. They do not appear to be doing anything. Each one grows the room it sits in by ${formatNumber(TUNING.snails.pacesPerHour)} pace${TUNING.snails.pacesPerHour === 1 ? '' : 's'} an hour, at the room's dig cost, and every few hours they move to the smallest rooms.`,
    );
    const v = String(Math.round(s.legacy.snails.reserve * 100));
    if (this.snailReserve.value !== v) this.snailReserve.value = v;
    const f = snailFloor(s);
    setText(
      this.snailHeld,
      `They will not touch the last ${formatNumber(f.wood)} wood or ${formatNumber(f.stone)} stone. Nobody told them. They just know.${snailsHeld(s) ? ' Right now they have stopped: the warren is under the line.' : ''}`,
    );
  }

  private row(r: RoomDef): HTMLElement {
    const li = html(
      `<li class="room"><div class="row-main"><div class="room-head"><b></b><span class="goat"></span><span class="snail"></span><span class="count num"></span></div><div class="stats"></div><div class="desc note"></div><div class="dig"></div><div class="snails note"></div><div class="sub elder"></div></div><div class="job-buttons"><button type="button" class="small minus" aria-label="Take kobolds out">−</button><button type="button" class="small plus" aria-label="Put kobolds in">+</button></div></li>`,
    );
    li.querySelector('b')!.textContent = r.name;
    li.querySelector('.row-main')!.setAttribute('title', r.description);
    li.querySelector('.minus')!.addEventListener('click', () => {
      if (assign(this.getState(), r.id, -stepSize())) this.onChange();
    });
    li.querySelector('.plus')!.addEventListener('click', () => {
      if (assign(this.getState(), r.id, stepSize())) this.onChange();
    });
    return li;
  }

  private fill(li: HTMLElement, r: RoomDef) {
    const s = this.getState();
    const n = inRoom(s, r.id);
    const f = fits(s, r.id);
    const size = roomSize(s, r.id);
    const sp = spare(s, r.id);
    setText(li.querySelector('.count')!, `${r.makes ? `${formatNumber(working(s, r.id))} / ${formatNumber(f)} working` : `${formatNumber(size)} paces`}${sp ? ` · ${formatNumber(sp)} digging` : ''}`);
    const stats: [string, string][] = [];
    let note = '';
    const res = MAKES[r.id];
    const fed = r.id === 'fields' ? 1 : food(s).factor;
    const goat = li.querySelector('.goat') as HTMLElement;
    const bonus = kogoatRoomBonus(s, r.id);
    const goatHere = bonus > 0 || (r.id === 'lair' && kogoatActive(s) && kogoatBuried(s));
    if (goat.dataset.on !== String(goatHere)) {
      goat.dataset.on = String(goatHere);
      goat.innerHTML = goatHere ? KOGOAT_ICON : '';
    }
    goat.title = bonus > 0 ? `The Kogoat is here: this room works ${Math.round(bonus * 100)}% better.` : goatHere ? 'The Kogoat is buried in its pile.' : '';
    const sn = snailsIn(s, r.id);
    const snail = li.querySelector('.snail') as HTMLElement;
    if (snail.dataset.n !== String(sn)) {
      snail.dataset.n = String(sn);
      snail.innerHTML = sn ? `${SNAIL_ICON}<span class="num">${sn}</span>` : '';
    }
    snail.title = sn ? `${sn} snail${sn === 1 ? '' : 's'} here.` : '';
    setText(li.querySelector('.snails')!, sn ? `${sn} snail${sn === 1 ? '' : 's'}. ${sn === 1 ? 'It does' : 'They do'} not appear to be doing anything.${snailsHeld(s) ? '' : ` The room grows ${formatNumber(sn * TUNING.snails.pacesPerHour)} pace${sn * TUNING.snails.pacesPerHour === 1 ? '' : 's'} an hour anyway.`}` : '');
    if (r.id === 'lair') {
      stats.push([formatNumber(s.dragon.size), 'dragon'], [formatNumber(hoardPaces(s)), 'hoard'], [formatNumber(lairFree(s)), 'free']);
      const pile = pilePaces(s);
      if (pile >= 0.01) note = `The Kogoat's pile takes ${formatNumber(pile)} paces in a corner. It is not part of the hoard.`;
    } else if (r.id === 'den') {
      stats.push([formatNumber(beds(s)), 'beds']);
      const next = toNext(s, r.id, size);
      if (next !== null) stats.push([formatNumber(next), 'paces to next bed']);
    } else {
      if (res) {
        stats.push([formatNumber(roomOutput(s, r.id) * fed), `${res} / h`], [`${formatNumber(s.res[res])}/${formatNumber(capacity(s, res))}`, 'stored']);
        if (r.id === 'pens' && working(s, 'pens')) note = `The grubs eat ${formatNumber(working(s, 'pens') * TUNING.pensGreensPerHerder)} greens an hour.`;
      } else if (r.id === 'shrine') {
        const steps = tiers(s);
        const work = roomOutput(s, r.id) * fed;
        const k = ratio(s);
        const fmt = (x: number) => (Math.round(x * 10) / 10).toLocaleString('en-US');
        for (const [from] of steps) stats.push([fmt(work * stepSpeed(from)), `${from} / h`]);
        note = steps.length
          ? `${fmt(k)} of a metal make 1 of the next (+${Math.round((10 / k - 1) * 100)}% worth). Time is split across the steps; higher metals go slower.`
          : 'Research the kobold shaman to teach them to turn copper into silver.';
      } else if (r.makes) stats.push([formatNumber(roomOutput(s, r.id) * fed), `${UNIT[r.makes] ?? ''} / h`]);
      const next = toNext(s, r.id, size);
      stats.push([formatNumber(size), next === null ? 'paces' : `paces, +1 at ${formatNumber(size + next)}`]);
    }
    setStats(li.querySelector('.stats')!, stats);
    setText(li.querySelector('.note')!, note);
    let dig = '';
    if (sp > 0) {
      const blocked = digBlocked(s, r.id);
      const c = digCost(s, size, r.id);
      dig = blocked
        ? `Digging stopped: out of ${blocked === 'wood' ? WOOD_ICON : STONE_ICON} ${blocked === 'wood' ? 'mushroom wood' : 'stone'}.`
        : `<span class="num">${formatNumber(digRate(s, r.id))}</span> paces / h · each pace <span class="num">${WOOD_ICON} ${formatNumber(c.wood)}</span> <span class="num">${STONE_ICON} ${formatNumber(c.stone)}</span>`;
    } else if (r.makes && n >= f) dig = 'Full. Put more in and the extra will dig it bigger.';
    const digEl = li.querySelector<HTMLElement>('.dig')!;
    if (digEl.dataset.html !== dig) {
      digEl.dataset.html = dig;
      digEl.innerHTML = dig;
    }
    const e = elderOf(s, r.id);
    setText(li.querySelector('.elder')!, e ? `Elder: ${fullName(e)}` : '');
    setDisabled(li.querySelector('.minus')!, (s.crews[r.id] ?? 0) < 1);
    setDisabled(li.querySelector('.plus')!, s.idle < 1);
  }
}

/** Value-and-label pairs in fixed cells, reusing the spans so nothing jumps. */
function setStats(el: Element, stats: [string, string][]) {
  while (el.children.length > stats.length) el.lastElementChild!.remove();
  while (el.children.length < stats.length) el.appendChild(html('<span class="stat"><span class="v num"></span><span class="k"></span></span>'));
  stats.forEach(([v, k], i) => {
    const cell = el.children[i];
    setText(cell.querySelector('.v')!, v);
    setText(cell.querySelector('.k')!, k);
  });
}

/** Paces left to dig before the next bed or worker fits, or null. */
function toNext(s: GameState, room: string, size: number): number | null {
  const at = nextSpotAt(s, room);
  return at === null ? null : Math.ceil(Math.max(0, at - size) - 1e-9);
}
