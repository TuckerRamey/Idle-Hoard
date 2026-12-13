// The Expeditions tab: how exploring is going, the crafting bench, and the
// discoveries kobolds can be sent to work.

import { roomFor } from '../game/rooms';
import { discoveryKind, GEMS, type ResourceId } from '../game/data';
import { ODDITIES } from '../game/oddities';
import { craftBlocked, craftCost, crafter, craftOpen, setCraft } from '../game/craft';
import { roomOutput, food, lairFree } from '../game/economy';
import { TUNING } from '../game/tuning';
import { assignDiscovery, danger, dangerLabel, mineRate, pointsForNext } from '../game/expeditions';
import { formatHours } from '../game/format-time';
import { fullName } from '../game/named';
import { unlocked } from '../game/research';
import type { CraftMode, Discovery, GameState } from '../game/state';
import { $, confirmTap, html, setBar, setDisabled, setHidden, setText, syncList } from './dom';
import { depthDone, goalSize, stairCost } from '../game/depths';
import { addChronicle, depthOf } from '../game/state';
import { carryPlan, moveDown, stairLosses } from '../game/descend';
import { gameNow } from '../game/clock';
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
  private downBox = $('#down-box');
  private downTitle = $('#down-title');
  private downLine = $('#down-line');
  private downBar = $('#down-bar');
  private downCarry = $('#down-carry');
  private downGo = $<HTMLButtonElement>('#down-go');
  private carryBtns = [...document.querySelectorAll<HTMLButtonElement>('#down-stores button')];
  private brought = $('#brought');

  constructor(
    private getState: () => GameState,
    private onChange: () => void,
  ) {
    stepPicker($('#disc-step'));
    for (const b of this.carryBtns)
      b.addEventListener('click', () => {
        this.getState().legacy.carryStores = Number(b.dataset.carry);
        this.onChange();
      });
    this.downGo.addEventListener('click', () => {
      const s = this.getState();
      if (!depthDone(s) || !confirmTap(this.downGo, 'Tap again: the rooms stay behind')) return;
      for (const l of moveDown(s, gameNow(s))) addChronicle(s, gameNow(s), l);
      this.onChange();
    });
    for (const b of this.modes)
      b.addEventListener('click', () => {
        if (setCraft(this.getState(), b.dataset.mode as CraftMode)) this.onChange();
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
      const what = s.craft.mode === 'kits' ? 'expedition kits' : s.craft.mode === 'runed' ? 'runed kit' : 'raid gear';
      const price = `${cost.iron} iron${cost.platinum ? `, ${cost.platinum} platinum` : ''} and ${cost.wood} wood each`;
      setText(
        this.craftLine,
        !c
          ? 'The crafting bench has no elder yet. A named kobold who has worked a room for a while will take the seat.'
          : b
            ? `${fullName(c)} is waiting for ${b === 'wood' ? 'mushroom wood' : b} to make ${what} (${price}).`
            : `${fullName(c)} is making ${what}, about one an hour (${price}). ${formatNumber(s.kits)} kits, ${formatNumber(s.gear)} sets of gear${s.runed ? `, ${formatNumber(s.runed)} of runed kit` : ''}.`,
      );
      for (const btn of this.modes) {
        btn.setAttribute('aria-pressed', String(btn.dataset.mode === s.craft.mode));
        setHidden(btn, !craftOpen(s, btn.dataset.mode as CraftMode));
      }
    }
    this.wayDown(s);
    setHidden(this.empty, s.discoveries.length > 0);
    syncList(
      this.list,
      s.discoveries,
      (d) => String(d.id),
      (d) => this.row(d),
      (el, d) => this.fill(el, d),
    );
  }

  /** In the Depths: the next stair, the depth's goal, and what moving down would carry. */
  private wayDown(s: GameState) {
    const d = depthOf(s);
    setHidden(this.downBox, !d);
    if (!d) return;
    const leg = s.legacy;
    const need = goalSize(d);
    const cost = stairCost(s);
    setText(this.downTitle, `The way down, from depth ${d}`);
    const rate = roomOutput(s, roomFor(s, 'expedition')) * food(s).factor;
    const stair = leg.stairFound
      ? 'The stair down is found.'
      : `The explorers are looking for the stair down: ${formatNumber(leg.stairPts)} of ${formatNumber(cost)} exploring points${rate > 0 ? `, about ${formatHours(((cost - leg.stairPts) / rate) * 3600)} to go` : ''}.`;
    const size =
      s.dragon.size >= need - 1e-9
        ? `The dragon is big enough (${formatNumber(need)} paces).`
        : `The dragon has to reach ${formatNumber(need)} paces first (${formatNumber(s.dragon.size)} now).`;
    const relic = leg.relics.includes(d) ? '' : ' Finishing this depth brings back a relic, the first ever from here.';
    setText(
      this.downLine,
      `${stair} ${size}${relic} Moving down is never forced: the work rooms and discoveries stay behind and are dug fresh below.`,
    );
    setBar(this.downBar, leg.stairFound ? 1 : Math.min(1, leg.stairPts / cost));
    for (const b of this.carryBtns) b.setAttribute('aria-pressed', String(Number(b.dataset.carry) === leg.carryStores));
    const plan = carryPlan(s);
    const share = plan.hoard > 0 ? Math.round((plan.worth / plan.hoard) * 100) : 100;
    const stores = Object.entries(plan.stores)
      .filter(([, n]) => (n ?? 0) > 0)
      .map(([r, n]) => `${formatNumber(n)} ${r}`)
      .join(', ');
    const lost = stairLosses(s);
    setText(
      this.downCarry,
      `Going down now, they could carry ${share}% of the hoard's worth (best worth for its weight first)${stores ? `, and ${stores}` : ', and no stores'}. ${lost ? `About ${formatNumber(lost)} kobold${lost === 1 ? '' : 's'} would be lost on the stair.` : ''}`,
    );
    setDisabled(this.downGo, !depthDone(s));
  }

  private row(d: Discovery): HTMLElement {
    const li = html(
      `<li><div class="row-main"><div><b></b> <span class="count num"></span></div><div class="desc left"></div><div class="bar"><div></div></div><div class="hint info danger"></div></div><div class="job-buttons"><button type="button" class="small minus" aria-label="Bring kobolds home">−</button><button type="button" class="small plus" aria-label="Send kobolds">+</button></div></li>`,
    );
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
    setText(
      li.querySelector('.left')!,
      `${formatNumber(d.left)} ${res} left${rate > 0 ? `, ${formatNumber(rate)} an hour (about ${formatHours((d.left / rate) * 3600)} to go)` : ''}.`,
    );
    setBar(li.querySelector('.bar > div') as HTMLElement, d.left / Math.max(1, d.total));
    setText(li.querySelector('.danger')!, dangerLabel(danger(s, d)));
    setDisabled(li.querySelector('.minus')!, d.n < 1);
    setDisabled(li.querySelector('.plus')!, s.idle < 1);
  }

  /** Everything the explorers have brought home: goods, gems by kind and oddities. */
  private showBrought(s: GameState) {
    const lines: string[] = [];
    const goods = (Object.entries(s.explore.brought) as [ResourceId, number][]).filter(([, n]) => n >= 1);
    if (goods.length)
      lines.push(
        `Goods: ${goods.map(([r, n]) => `${formatNumber(n)} ${r === 'wood' ? 'mushroom wood' : r === 'copper' ? 'copper (with shinies)' : r}`).join(', ')}.`,
      );
    const gems = GEMS.filter((g) => (s.gems[g.id] ?? 0) > 0);
    if (gems.length) lines.push(`Gems: ${gems.map((g) => `${s.gems[g.id]} ${g.name.toLowerCase()}`).join(', ')}.`);
    const odd = ODDITIES.flatMap((o) => {
      const rec = o.expedition ? s.oddities[o.id] : undefined;
      return rec ? [o.stacks ? `${o.name.toLowerCase()} ×${rec.count}` : o.name.charAt(0).toLowerCase() + o.name.slice(1)] : [];
    });
    if (odd.length) lines.push(`Oddities: ${odd.join(', ')}.`);
    if (s.res.iron >= 1) lines.push(`Iron in store: ${formatNumber(s.res.iron)}. Only expeditions bring it back.`);
    setHidden(this.broughtBox, !lines.length);
    syncList(
      this.brought,
      lines,
      (l) => l.split(':', 1)[0] ?? l,
      () => document.createElement('li'),
      (el, l) => setText(el, l),
    );
  }
}
