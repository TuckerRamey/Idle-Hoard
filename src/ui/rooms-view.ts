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
} from '../game/economy';
import { onDiscoveries } from '../game/expeditions';
import { elderOf, fullName, roomOpen } from '../game/named';
import type { GameState } from '../game/state';
import { TUNING } from '../game/tuning';
import { ratio, stepSpeed, tiers } from '../game/shaman';
import { $, html, setDisabled, setHidden, setText, syncList } from './dom';
import { formatNumber } from './format';
import { stepPicker, stepSize } from './step';

const MAKES: Partial<Record<string, ResourceId>> = { fields: 'greens', pens: 'meat', grove: 'wood', quarry: 'stone' };
const UNIT: Record<string, string> = { research: 'research', explore: 'exploring', refine: 'worth refined' };

export class RoomsView {
  private list = $('#rooms');
  private pop = $('#pop-line');
  private newcomer = $<HTMLSelectElement>('#newcomer');
  private optionsKey = '';

  constructor(
    private getState: () => GameState,
    private onChange: () => void,
  ) {
    stepPicker($('.tab-panel[data-tab="rooms"] .step'));
    this.newcomer.addEventListener('change', () => {
      this.getState().newcomer = this.newcomer.value;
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
    syncList(this.list, open, (r) => r.id, (r) => this.row(r), (el, r) => this.fill(el, r));
  }

  private row(r: RoomDef): HTMLElement {
    const li = html(`<li class="room"><div class="row-main"><div><b></b> <span class="count num"></span></div><div class="desc made"></div><div class="desc dig"></div><div class="sub elder"></div></div><div class="job-buttons"><button type="button" class="small minus" aria-label="Take kobolds out">−</button><button type="button" class="small plus" aria-label="Put kobolds in">+</button></div></li>`);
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
    setText(li.querySelector('.count')!, r.makes ? `${formatNumber(working(s, r.id))} / ${formatNumber(f)}` : spare(s, r.id) ? `${formatNumber(spare(s, r.id))} digging` : '');
    let made = '';
    const res = MAKES[r.id];
    if (r.id === 'lair') made = `${formatNumber(size)} cubic paces. The dragon fills ${formatNumber(s.dragon.size)} and the hoard ${formatNumber(hoardPaces(s))}.`;
    else if (r.id === 'den') made = `${formatNumber(size)} cubic paces: ${formatNumber(beds(s))} beds.${nextLine(s, r.id, size, 'bed')}`;
    else if (res) {
      const out = roomOutput(s, r.id) * (r.id === 'fields' ? 1 : food(s).factor);
      made = `${formatNumber(out)} ${res} an hour. Holds ${formatNumber(s.res[res])} of ${formatNumber(capacity(s, res))}.`;
      if (r.id === 'pens' && working(s, 'pens')) made += ` The grubs eat ${formatNumber(working(s, 'pens') * TUNING.pensGreensPerHerder)} greens an hour.`;
    } else if (r.makes) made = `${formatNumber(roomOutput(s, r.id) * food(s).factor)} ${UNIT[r.makes] ?? ''} an hour.`;
    if (r.id === 'shrine') {
      const steps = tiers(s);
      const k = ratio(s);
      const fmt = (x: number) => (Math.round(x * 10) / 10).toLocaleString('en-US');
      const work = roomOutput(s, r.id) * food(s).factor;
      made = steps.length
        ? `They refine ${steps.map(([from]) => `${fmt(work * stepSpeed(from))} ${from}`).join(' or ')} an hour (split across what they know; higher metals go slower). ${steps.map(([from, to]) => `${fmt(k)} ${from} make 1 ${to}`).join('; ')}, so each trade is worth ${Math.round((10 / k - 1) * 100)}% more than it took.`
        : 'Research the kobold shaman to teach them to turn copper into silver.';
    }
    if (r.makes) made = `${formatNumber(size)} cubic paces, room for ${formatNumber(f)}.${nextLine(s, r.id, size, 'worker')} ${made}`;
    setText(li.querySelector('.made')!, made);
    const sp = spare(s, r.id);
    let dig = '';
    if (sp > 0) {
      const blocked = digBlocked(s, r.id);
      const c = digCost(s, size, r.id);
      dig = blocked
        ? `${formatNumber(sp)} digging, but out of ${blocked === 'wood' ? 'mushroom wood' : 'stone'}.`
        : `${formatNumber(sp)} digging: ${formatNumber(digRate(s, r.id))} paces an hour, each ${formatNumber(c.wood)} wood and ${formatNumber(c.stone)} stone.`;
    } else if (r.makes && n >= f) dig = 'Full. Put more in and the extra will dig it bigger.';
    setText(li.querySelector('.dig')!, dig);
    const e = elderOf(s, r.id);
    setText(li.querySelector('.elder')!, e ? `Elder: ${fullName(e)}` : '');
    setDisabled(li.querySelector('.minus')!, (s.crews[r.id] ?? 0) < 1);
    setDisabled(li.querySelector('.plus')!, s.idle < 1);
    setHidden(li.querySelector('.dig')!, !dig);
  }
}

/** " Room for one more at 50 paces (6 to dig)." */
function nextLine(s: GameState, room: string, size: number, what: 'bed' | 'worker'): string {
  const at = nextSpotAt(s, room);
  if (at === null) return '';
  const left = Math.max(0, at - size);
  return ` ${what === 'bed' ? 'Next bed' : 'Room for one more'} at ${formatNumber(Math.ceil(at - 1e-9))} paces (${formatNumber(Math.ceil(left - 1e-9))} to dig).`;
}
