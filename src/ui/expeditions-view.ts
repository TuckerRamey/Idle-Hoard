// The Expeditions tab: how exploring is going, and the
// discoveries kobolds can be sent to work.

import { roomFor } from '../game/rooms';
import { discoveryKind, GEMS, type ResourceId, type TargetDef } from '../game/data';
import { ODDITIES } from '../game/oddities';
import { roomOutput, food, lairFree } from '../game/economy';
import { TUNING } from '../game/tuning';
import { assignDiscovery, danger, dangerLabel, mineRate, pointsForNext } from '../game/expeditions';
import { guardedHolds } from '../game/guarded';
import { bandPower, raidOdds } from '../game/raids';
import { sendTerrorRaid, terrorRaidBlocked, terrorTripHours } from '../game/terror-raids';
import { gameNow } from '../game/clock';
import { bandWords, gearWords, goingWords, lastRaidBox } from './raid-words';
import { guardedTargets } from '../game/snoop';
import { terrorNow } from '../game/terrors';
import { formatHours } from '../game/format-time';
import type { Discovery, GameState } from '../game/state';
import { $, html, setBar, setDisabled, setHidden, setText, syncList } from './dom';
import { depthDone, foundersNeeded, layerSource, setFounders, sourceBeaten, stairCost } from '../game/depths';
import { depthOf } from '../game/state';
import { formatNumber } from './format';
import { stepPicker, stepSize } from './step';

const lowerFirst = (x: string) => x.charAt(0).toLowerCase() + x.slice(1);

export class ExpeditionsView {
  private terrorTitle = $('#terror-title');
  private terrorBar = $('#terror-bar');
  private terrorLine = $('#terror-line');
  private line = $('#explore-line');
  private secretsBox = $('#secrets-box');
  private secretsLine = $('#secrets-line');
  private secrets = $('#secrets');
  private bandRow = $('#band-row');
  private bandN = $('#band-n');
  private bandOut = $('#band-out');
  private bandStrength = $('#band-strength');
  private bandLast = $('#band-last');
  /** Kobolds picked to go to the next secret. */
  private band = 0;
  private list = $('#discoveries');
  private empty = $('#disc-empty');
  private broughtBox = $('#brought-box');
  private downBox = $('#down-box');
  private downTitle = $('#down-title');
  private downLine = $('#down-line');
  private downBar = $('#down-bar');
  private foundersN = $('#founders-n');
  private brought = $('#brought');

  constructor(
    private getState: () => GameState,
    private onChange: () => void,
    onHome: () => void,
  ) {
    $('#take-home').addEventListener('click', onHome);
    stepPicker($('#disc-step'));
    for (const b of document.querySelectorAll<HTMLButtonElement>('[data-band]'))
      b.addEventListener('click', () => {
        this.band = Math.max(0, Math.min(this.getState().idle, this.band + Number(b.dataset.band)));
        this.update();
      });
    for (const b of document.querySelectorAll<HTMLButtonElement>('[data-founders]'))
      b.addEventListener('click', () => {
        if (setFounders(this.getState(), Number(b.dataset.founders))) this.onChange();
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

  /** Guarded places for the kobolds to raid on their own: who goes, the band that's out, how the last one went, and what each place would take. */
  private showSecrets(s: GameState) {
    const list = guardedTargets(s);
    const ex = s.explore;
    const now = gameNow(s);
    const here = ex.secrets;
    const found = here && here.terror === terrorNow(s).n ? here.found : 0;
    setHidden(this.secretsBox, !list.length && !ex.lastRaid);
    setHidden(this.bandRow, !list.length);
    this.band = Math.min(this.band, s.idle);
    setText(this.bandN, String(this.band));
    const out = ex.raid && list.find((t) => t.id === ex.raid!.target);
    setText(
      this.secretsLine,
      !list.length
        ? 'None waiting right now. The explorers are still snooping.'
        : `${found ? `${found} snooped out in this terror so far. ` : ''}Each is guarded, and can be won once. The dragon doesn't fit down the tunnels, so the kobolds have to handle these themselves. They go from Idle (${formatNumber(s.idle)} idle, ${gearWords(s)}), whatever the dragon is doing.`,
    );
    setHidden(this.bandOut, !ex.raid);
    if (ex.raid)
      setText(
        this.bandOut,
        `${formatNumber(ex.raid.sent)} kobold${ex.raid.sent === 1 ? ' is' : 's are'} out at ${out ? lowerFirst(out.name) : 'a secret'}, back in ${formatHours((ex.raid.until - now) / 1000)}.`,
      );
    setHidden(this.bandStrength, !list.length || !this.band);
    if (list.length && this.band) setText(this.bandStrength, goingWords(s, this.band));
    lastRaidBox(this.bandLast, ex.lastRaid, now);
    const blocked = terrorRaidBlocked(s);
    syncList(
      this.secrets,
      list,
      (t) => t.id,
      (t) => this.secretRow(t),
      (el, t) => {
        setText(
          el.querySelector('.desc')!,
          `Terror ${t.guarded!.terror}. ${guardedHolds(t.guarded!)}. ${formatHours(terrorTripHours(s, t) * 3600)} there and back.`,
        );
        const o = raidOdds(s, t, this.band);
        setText(
          el.querySelector('.sub')!,
          ex.raid?.target === t.id
            ? `Guards: ${formatNumber(t.power)}. The band is there now.`
            : blocked
              ? `Guards: ${formatNumber(t.power)}. ${blocked}`
              : this.band
                ? `Guards: ${formatNumber(t.power)} vs ${formatNumber(o.power)}. ${bandWords(o, this.band)}`
                : `Guards: ${formatNumber(t.power)}. Every idle kobold together: ${formatNumber(bandPower(s, s.idle))}.`,
        );
        setDisabled(el.querySelector('.go')!, !!blocked || !this.band || o.tooWeak);
      },
    );
  }

  private secretRow(t: TargetDef): HTMLElement {
    const li = html(
      `<li><div class="row-main"><div><b></b></div><div class="desc"></div><div class="sub"></div></div><button type="button" class="small go">Raid</button></li>`,
    );
    li.querySelector('b')!.textContent = t.name;
    li.querySelector('.go')!.addEventListener('click', () => {
      const s = this.getState();
      if (sendTerrorRaid(s, t.id, this.band, gameNow(s))) {
        this.band = 0;
        this.onChange();
      }
    });
    return li;
  }

  /** In the Depths: the next stair, the depth's goal, and what moving down would carry. */
  private wayDown(s: GameState) {
    const d = depthOf(s);
    setHidden(this.downBox, !d);
    if (!d) return;
    const leg = s.legacy;
    const cost = stairCost(s);
    setText(this.downTitle, `Layer ${d}`);
    const rate = roomOutput(s, roomFor(s, 'expedition')) * food(s).factor;
    const stair = leg.stairFound
      ? 'The stair down is found.'
      : `The explorers are looking for the stair down: ${formatNumber(leg.stairPts)} of ${formatNumber(cost)} exploring points${rate > 0 ? `, about ${formatHours(((cost - leg.stairPts) / rate) * 3600)} to go` : ''}.`;
    const src = layerSource(s);
    const source = src
      ? sourceBeaten(s)
        ? `${src.name} is beaten: the deep raids came from there.`
        : `The deep raids come from ${src.name.replace(/^The /, 'the ')}: beat it with a raid.`
      : '';
    const need = foundersNeeded(s);
    const band =
      leg.founders >= need
        ? `The founding band is ready (${formatNumber(leg.founders)} kobolds).`
        : `Set aside ${formatNumber(need)} kobolds as the founding band for the layer below (${formatNumber(leg.founders)} so far). They stay in the den and eat, but don't work.`;
    setText(this.foundersN, String(leg.founders));
    const relic = leg.relics.includes(d) ? '' : ' Finishing this layer brings back a relic, the first ever from here.';
    const done = depthDone(s) ? ' This layer is finished: the next warren can start a layer below.' : '';
    setText(
      this.downLine,
      `${stair} ${source} ${band}${relic} A warren lives on one layer; finishing it lets its children start on the layer below.${done}`,
    );
    setBar(this.downBar, leg.stairFound ? 1 : Math.min(1, leg.stairPts / cost));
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
