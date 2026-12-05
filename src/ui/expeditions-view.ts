// The Expeditions tab: how exploring is going, the crafting bench, and the
// discoveries kobolds can be sent to work.

import { roomFor } from '../game/rooms';
import { discoveryKind, GEMS, type ResourceId } from '../game/data';
import { ODDITIES } from '../game/oddities';
import { craftBlocked, craftCost, crafter, setCraft } from '../game/craft';
import { roomOutput, food, lairFree } from '../game/economy';
import { TUNING } from '../game/tuning';
import { assignDiscovery, danger, dangerLabel, mineRate, pointsForNext } from '../game/expeditions';
import { formatHours } from '../game/format-time';
import { fullName } from '../game/named';
import { unlocked } from '../game/research';
import type { Discovery, GameState } from '../game/state';
import { $, html, setBar, setDisabled, setHidden, setText, syncList } from './dom';
import { formatNumber } from './format';
import { stepPicker, stepSize } from './step';

export class ExpeditionsView {
  private line = $('#explore-line');
  private craftBox = $('#craft-box');
  private craftLine = $('#craft-line');
  private modes = [...document.querySelectorAll<HTMLButtonElement>('#craft-mode button')];
  private list = $('#discoveries');
  private empty = $('#disc-empty');
  private broughtBox = $('#brought-box');
  private brought = $('#brought');

  constructor(
    private getState: () => GameState,
    private onChange: () => void,
  ) {
    stepPicker($('#disc-step'));
    for (const b of this.modes)
      b.addEventListener('click', () => {
        if (setCraft(this.getState(), b.dataset.mode as 'kits' | 'gear')) this.onChange();
      });
  }

  update() {
    const s = this.getState();
    this.showBrought(s);
    const rate = roomOutput(s, roomFor(s, 'expedition')) * food(s).factor;
    const left = pointsForNext(s) - s.explore.points;
    setText(
      this.line,
      rate > 0
        ? `The explorers should turn up the next discovery in about ${formatHours((left / rate) * 3600)}. ${formatNumber(s.kits)} kit${s.kits === 1 ? '' : 's'} ready: each makes one discovery safer.${lairFree(s) * TUNING.hoardSpace.piecesPerPace < 1 ? " The lair is full, so the copper and gems they bring back don't fit on the hoard and are left behind. Dig the lair bigger, or have the shamans refine copper." : ''}`
        : 'Nobody is exploring. Put kobolds in the expedition room.',
    );
    const c = crafter(s);
    setHidden(this.craftBox, !unlocked(s, 'crafter'));
    if (unlocked(s, 'crafter')) {
      const cost = craftCost(s.craft.mode, s);
      const b = craftBlocked(s);
      const what = s.craft.mode === 'kits' ? 'expedition kits' : 'raid gear';
      setText(
        this.craftLine,
        !c
          ? 'The crafting bench has no elder yet. A named kobold who has worked a room for a while will take the seat.'
          : b
            ? `${fullName(c)} is waiting for ${b === 'iron' ? 'iron' : 'mushroom wood'} to make ${what} (${cost.iron} iron and ${cost.wood} wood each).`
            : `${fullName(c)} is making ${what}, about one an hour (${cost.iron} iron and ${cost.wood} wood each). ${formatNumber(s.kits)} kits, ${formatNumber(s.gear)} sets of gear.`,
      );
      for (const btn of this.modes) {
        btn.setAttribute('aria-pressed', String(btn.dataset.mode === s.craft.mode));
        setHidden(btn, btn.dataset.mode === 'gear' && !unlocked(s, 'gear'));
      }
    }
    setHidden(this.empty, s.discoveries.length > 0);
    syncList(this.list, s.discoveries, (d) => String(d.id), (d) => this.row(d), (el, d) => this.fill(el, d));
  }

  private row(d: Discovery): HTMLElement {
    const li = html(`<li><div class="row-main"><div><b></b> <span class="count num"></span></div><div class="desc left"></div><div class="bar"><div></div></div><div class="hint info danger"></div></div><div class="job-buttons"><button type="button" class="small minus" aria-label="Bring kobolds home">−</button><button type="button" class="small plus" aria-label="Send kobolds">+</button></div></li>`);
    li.querySelector('b')!.textContent = d.name;
    li.querySelector('.minus')!.addEventListener('click', () => {
      if (assignDiscovery(this.getState(), d.id, -stepSize())) this.onChange();
    });
    li.querySelector('.plus')!.addEventListener('click', () => {
      if (assignDiscovery(this.getState(), d.id, stepSize())) this.onChange();
    });
    return li;
  }

  private fill(li: HTMLElement, d: Discovery) {
    const s = this.getState();
    const kind = discoveryKind(d.kind);
    const res = kind?.gems ? 'gems' : kind?.gives === 'wood' ? 'mushroom wood' : (kind?.gives ?? '');
    setText(li.querySelector('.count')!, d.n ? `${formatNumber(d.n)} working` : '');
    const rate = d.n * mineRate(s, d) * food(s).factor;
    setText(li.querySelector('.left')!, `${formatNumber(d.left)} ${res} left${rate > 0 ? `, ${formatNumber(rate)} an hour (about ${formatHours((d.left / rate) * 3600)} to go)` : ''}.`);
    setBar(li.querySelector('.bar > div') as HTMLElement, d.left / Math.max(1, d.total));
    setText(li.querySelector('.danger')!, dangerLabel(danger(s, d)));
    setDisabled(li.querySelector('.minus')!, d.n < 1);
    setDisabled(li.querySelector('.plus')!, s.idle < 1);
  }

  /** Everything the explorers have brought home: goods, gems by kind and oddities. */
  private showBrought(s: GameState) {
    const lines: string[] = [];
    const goods = (Object.entries(s.explore.brought) as [ResourceId, number][]).filter(([, n]) => n >= 1);
    if (goods.length) lines.push(`Goods: ${goods.map(([r, n]) => `${formatNumber(n)} ${r === 'wood' ? 'mushroom wood' : r === 'copper' ? 'copper (with shinies)' : r}`).join(', ')}.`);
    const gems = GEMS.filter((g) => (s.gems[g.id] ?? 0) > 0);
    if (gems.length) lines.push(`Gems: ${gems.map((g) => `${s.gems[g.id]} ${g.name.toLowerCase()}`).join(', ')}.`);
    const odd = ODDITIES.filter((o) => o.expedition && s.oddities[o.id]);
    if (odd.length) lines.push(`Oddities: ${odd.map((o) => (o.stacks ? `${o.name.toLowerCase()} ×${s.oddities[o.id].count}` : o.name.charAt(0).toLowerCase() + o.name.slice(1))).join(', ')}.`);
    if (s.res.iron >= 1) lines.push(`Iron in store: ${formatNumber(s.res.iron)}. Only expeditions bring it back.`);
    setHidden(this.broughtBox, !lines.length);
    syncList(this.brought, lines, (l) => l.split(':')[0], () => document.createElement('li'), (el, l) => setText(el, l));
  }
}
