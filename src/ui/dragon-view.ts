// The Dragon tab: what it needs, and raids. Before a raid goes, every place
// shows the odds and the likely losses for the kobolds you'd send.

import { gameNow } from '../game/clock';
import { TARGETS, type TargetDef } from '../game/data';
import { growRate, hoardNeed, look, meatNeed } from '../game/dragon';
import { pilePaces } from '../game/kogoat';
import { food, hoardPaces, hoardValue, lairFree, lairUsable, roomOutput } from '../game/economy';
import { formatHours } from '../game/format-time';
import { dragonPower, raidBlocked, raidOdds, raidPower, raidsOpen, rebuildHours, sendRaid, targetLoot, targetPower, tripHours, winsAt } from '../game/raids';
import type { GameState } from '../game/state';
import { TUNING } from '../game/tuning';
import { $, html, setDisabled, setHidden, setText, syncList } from './dom';
import { formatNumber } from './format';

export class DragonView {
  private facts = $('#dragon-facts');
  private line = $('#raid-line');
  private send = $('#raid-send');
  private count = $('#raid-n');
  private list = $('#targets');
  private last = $('#last-raid');
  private n = 0;

  constructor(
    private getState: () => GameState,
    private onChange: () => void,
  ) {
    for (const b of document.querySelectorAll<HTMLButtonElement>('[data-raid]'))
      b.addEventListener('click', () => {
        this.n = Math.max(0, Math.min(this.getState().idle, this.n + Number(b.dataset.raid)));
        this.update(gameNow(this.getState()));
      });
  }

  update(now: number) {
    const s = this.getState();
    const d = s.dragon;
    const facts: string[] = [];
    if (!d.hatched) facts.push(`Still an egg. It hatches once the hoard is worth ${formatNumber(TUNING.hatchWorth)} (${formatNumber(hoardValue(s))} now).`);
    else {
      facts.push(`${look(d.size).name}, ${formatNumber(d.size)} cubic paces. It grows ${formatNumber(growRate(s))} paces an hour while it's happy.`);
      facts.push(`Meat: it eats ${formatNumber(meatNeed(s))} an hour. The pens make ${formatNumber(roomOutput(s, 'pens') * food(s).factor)}, and ${formatNumber(s.res.meat)} is in store.`);
      facts.push(`Hoard: it wants ${formatNumber(hoardNeed(d.size))} worth to keep growing, and the hoard is worth ${formatNumber(hoardValue(s))}.`);
      facts.push(`Lair: ${formatNumber(lairUsable(s))} paces to share${pilePaces(s) >= 0.01 ? ` (after the ${formatNumber(pilePaces(s))} paces of the Kogoat's pile, which is its own)` : ''}. The hoard takes ${formatNumber(hoardPaces(s))}, the dragon ${formatNumber(d.size)}, and ${formatNumber(lairFree(s))} are free. New metal can't go on the hoard once it's full; refining copper into silver frees nine tenths of its room.`);
      facts.push(`Power on a raid: ${formatNumber(dragonPower(s))} on its own.`);
    }
    syncList(this.facts, facts, (_f) => String(facts.indexOf(_f)), () => document.createElement('li'), (el, f) => setText(el, f));
    const open = raidsOpen(s);
    setHidden(this.send, !open);
    this.n = Math.min(this.n, s.idle);
    setText(this.count, String(this.n));
    if (!open) setText(this.line, d.hatched ? `Once the dragon reaches ${TUNING.raidSize} paces it can raid the settlements above (${formatNumber(d.size)} now).` : 'The egg has to hatch first.');
    else if (d.raid) setText(this.line, `Away raiding, back in ${formatHours((d.raid.until - now) / 1000)} with ${d.raid.sent} kobold${d.raid.sent === 1 ? '' : 's'}.`);
    else if (now < d.restUntil) setText(this.line, `Resting for another ${formatHours((d.restUntil - now) / 1000)}.`);
    else setText(this.line, `Kobolds who go along come from Idle (${formatNumber(s.idle)} idle) and add power, more with raid gear (${formatNumber(s.gear)} sets). Some may not come back.`);
    this.lastRaid(now);
    syncList(this.list, open ? TARGETS : [], (t) => t.id, (t) => this.row(t), (el, t) => this.fill(el, t, now));
  }

  private lastRaid(now: number) {
    const r = this.getState().dragon.lastRaid;
    setHidden(this.last, !r);
    if (!r) return;
    const place = TARGETS.find((x) => x.id === r.target)?.name ?? 'somewhere';
    const ago = Math.max(0, now - r.at) / 1000;
    const lines = [`<b>Last raid: ${r.won ? 'won' : 'lost'}</b> <span class="desc">${place}, ${ago < 60 ? 'just now' : `${formatHours(ago)} ago`}</span>`];
    lines.push(r.won ? `Brought home ${r.loot}.` : 'Brought home nothing.');
    if (r.hurt) lines.push('The dragon was hurt.');
    if (r.lost) lines.push(`${r.lost} of ${r.sent} kobold${r.sent === 1 ? '' : 's'} died.`);
    const text = lines.map((l) => `<div>${l}</div>`).join('');
    if (this.last.dataset.text !== text) {
      this.last.dataset.text = text;
      this.last.innerHTML = text;
    }
  }

  private row(t: TargetDef): HTMLElement {
    const li = html(`<li><div class="row-main"><div><b></b></div><div class="desc loot"></div><div class="sub odds"></div></div><button type="button" class="small go">Raid</button></li>`);
    li.querySelector('b')!.textContent = t.name;
    li.querySelector('.go')!.addEventListener('click', () => {
      if (sendRaid(this.getState(), t.id, this.n, gameNow(this.getState()))) {
        this.n = 0;
        this.onChange();
      }
    });
    return li;
  }

  private fill(li: HTMLElement, t: TargetDef, now: number) {
    const s = this.getState();
    const o = raidOdds(s, t, this.n);
    const blocked = raidBlocked(s, t, now);
    const w = winsAt(s, t.id);
    const loot = Object.entries(targetLoot(s, t))
      .map(([k, n]) => `${formatNumber(n ?? 0)} ${k === 'gems' ? 'worth of gems' : k}`)
      .join(', ');
    setText(li.querySelector('.loot')!, `${loot}. ${formatHours(tripHours(s, t) * 3600)} there and back; ${formatHours(rebuildHours(s, t) * 3600)} to rebuild after.${w ? ` Beaten ${w} time${w === 1 ? '' : 's'} this run: richer and better guarded each time.` : ''}`);
    const def = targetPower(s, t);
    const losses = this.n ? (o.lossHigh === 0 ? ' Likely nobody lost.' : ` Likely ${o.lossLow === o.lossHigh ? o.lossLow : `${o.lossLow} to ${o.lossHigh}`} of ${this.n} lost.`) : '';
    const hurt = o.odds > 0.8 && o.chance < 0.9 ? ' If it fails the dragon will be hurt.' : '';
    const dragonPart = raidPower(s, 0);
    const split = `Defenses: ${formatNumber(def)} vs ${formatNumber(o.power)} (dragon: ${formatNumber(dragonPart)}, kobolds: ${formatNumber(Math.max(0, o.power - dragonPart))}).`;
    setText(li.querySelector('.odds')!, blocked && !blocked.startsWith('The dragon') ? `Defenses: ${formatNumber(def)}. ${blocked}` : `${split} ${winText(o.chance)}${losses}${hurt}`);
    setDisabled(li.querySelector('.go')!, !!blocked);
  }
}

/** "62% to win", never rounding a slim chance to 0% or a near-sure one to 100%. */
function winText(chance: number): string {
  if (chance <= 0) return 'No chance to win.';
  if (chance >= 1) return 'A sure win.';
  const pct = Math.min(99, Math.max(1, Math.round(chance * 100)));
  return `${pct}% to win.`;
}
