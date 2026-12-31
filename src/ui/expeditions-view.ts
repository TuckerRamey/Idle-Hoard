// The Expeditions tab: how exploring is going, and the
// discoveries kobolds can be sent to work.

import { roomFor } from '../game/rooms';
import { discoveryKind, GEMS, type ResourceId, type TargetDef } from '../game/data';
import { ODDITIES } from '../game/oddities';
import { roomOutput, food, lairFree } from '../game/economy';
import { TUNING } from '../game/tuning';
import { assignDiscovery, danger, dangerLabel, mineRate, pointsForNext } from '../game/expeditions';
import { guardedHolds } from '../game/guarded';
import { raidPower, raidsOpen } from '../game/raids';
import { guardedTargets } from '../game/snoop';
import { terrorNow } from '../game/terrors';
import { formatHours } from '../game/format-time';
import type { Discovery, GameState } from '../game/state';
import { $, confirmTap, html, setBar, setDisabled, setHidden, setText, syncList } from './dom';
import { depthDone, goalSize, stairCost } from '../game/depths';
import { addChronicle, depthOf } from '../game/state';
import { carryPlan, moveDown, stairLosses } from '../game/descend';
import { gameNow } from '../game/clock';
import { formatNumber } from './format';
import { stepPicker, stepSize } from './step';

export class ExpeditionsView {
  private terrorTitle = $('#terror-title');
  private terrorBar = $('#terror-bar');
  private terrorLine = $('#terror-line');
  private line = $('#explore-line');
  private secretsBox = $('#secrets-box');
  private secretsLine = $('#secrets-line');
  private secrets = $('#secrets');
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
    private toRaids: () => void,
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
    this.showTerror(s);
    this.showSecrets(s);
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

  /** How far out the explorers are, and how much of that ring is found. */
  private showTerror(s: GameState) {
    const t = terrorNow(s);
    setText(this.terrorTitle, `Terror ${t.n}: ${t.name}`);
    setBar(this.terrorBar, t.found / t.size);
    const full = s.discoveries.length >= TUNING.maxDiscoveries;
    setText(
      this.terrorLine,
      `${t.found} of ${t.size} found. Each find here takes ${pointsForNext(s).toFixed(1)} exploring points. Further from home there is more to find, and each find takes longer and is richer, with less copper among them.${full ? ` The warren is keeping track of ${TUNING.maxDiscoveries} places, which is all it can, so new ones are left be until one is worked out.` : ''}`,
    );
  }

  /** Guarded places waiting to be raided, each with what it holds and how strong its guards are. */
  private showSecrets(s: GameState) {
    const list = guardedTargets(s);
    const here = s.explore.secrets;
    const n = here && here.terror === terrorNow(s).n ? here.found : 0;
    setHidden(this.secretsBox, !list.length);
    setText(
      this.secretsLine,
      `${n ? `${n} snooped out in this terror so far. ` : ''}Each is guarded, and the dragon has to take it in a raid${raidsOpen(s) ? '' : `, once it reaches ${TUNING.raidSize} paces`}.`,
    );
    syncList(
      this.secrets,
      list,
      (t) => t.id,
      (t) => this.secretRow(t),
      (el, t) => {
        setText(el.querySelector('.desc')!, `${guardedHolds(t.guarded!)}.`);
        setText(
          el.querySelector('.sub')!,
          `Guards: ${formatNumber(t.power)}. ${s.dragon.raid?.target === t.id ? 'The dragon is there now.' : `The dragon and every idle kobold: ${formatNumber(raidPower(s, s.idle))}.`}`,
        );
        setHidden(el.querySelector('.go')!, !raidsOpen(s));
      },
    );
  }

  private secretRow(t: TargetDef): HTMLElement {
    const li = html(
      `<li><div class="row-main"><div><b></b></div><div class="desc"></div><div class="sub"></div></div><button type="button" class="small go">Plan raid</button></li>`,
    );
    li.querySelector('b')!.textContent = t.name;
    li.querySelector('.go')!.addEventListener('click', () => this.toRaids());
    return li;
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
      `<li><div class="row-main"><div><b></b></div><div class="count num"></div><div class="desc left"></div><div class="bar"><div></div></div><div class="hint info danger"></div></div><div class="job-buttons"><button type="button" class="small minus" aria-label="Bring kobolds home">−</button><button type="button" class="small plus" aria-label="Send kobolds">+</button></div></li>`,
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
    if (s.artifacts.length) lines.push(`Artifacts: ${s.artifacts.map((a) => `${a.name} (${formatNumber(a.worth)})`).join('; ')}.`);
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
