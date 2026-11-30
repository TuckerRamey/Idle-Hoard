// The oddities shelf. Only oddities you've found are listed.

import { keepsakeDef, keepsakeLevel, keepsakeLevelEver } from '../game/keepsakes';
import { kogoatActive, kogoatName, kogoatText } from '../game/kogoat';
import { ODDITIES, oddityText } from '../game/oddities';
import type { GameState } from '../game/state';
import { timeAgo } from './chronicle';
import { $ } from './dom';

export class OdditiesView {
  private section = $('#oddities-section');
  private list = $('#oddities');
  private count = $('#oddities-count');
  private key = '';

  constructor(private getState: () => GameState) {}

  update(now: number) {
    const s = this.getState();
    const found = ODDITIES.filter((o) => s.oddities[o.id]).sort((a, b) => s.oddities[b.id].firstAt - s.oddities[a.id].firstAt);
    const key = found.map((o) => `${o.id}:${s.oddities[o.id].count}`).join() + `|${s.legacy.kogoat.evolution}|${s.legacy.keepsakes.came.join()}|` + Math.floor(now / 60000);
    if (key === this.key) return;
    this.key = key;
    this.section.hidden = found.length === 0;
    this.count.textContent = String(found.length);
    this.list.replaceChildren(
      ...found.map((o) => {
        const rec = s.oddities[o.id];
        const li = document.createElement('li');
        li.innerHTML = '<div class="row-main"><b></b><div class="desc"></div><div class="sub"></div></div>';
        const kogoat = o.id === 'kogoat';
        const name = kogoat ? kogoatName(s) : o.name;
        li.querySelector('b')!.textContent = o.stacks ? `${name} ×${rec.count.toLocaleString('en-US')}` : name;
        li.querySelector('.desc')!.textContent = kogoat ? kogoatText(s) : `${oddityText(o, rec.count)}${keepsakeLine(s, o.id)}`;
        const came = s.legacy.keepsakes.came.includes(o.id) || (kogoat && kogoatActive(s));
        li.querySelector('.sub')!.textContent = came ? `Came along to this warren · ${timeAgo(now - rec.firstAt)}` : `First found ${timeAgo(now - rec.firstAt)}`;
        return li;
      }),
    );
  }
}

const pc = (x: number) => `${Math.round(Math.abs(x) * 100)}%`;

/** A keepsake's perk at its level this run, and its level ever. */
function keepsakeLine(s: GameState, id: string): string {
  const k = keepsakeDef(id);
  if (!k) return '';
  const lv = keepsakeLevel(s, id);
  const parts: string[] = [];
  const all = k.all + k.allPer * lv;
  if (all) parts.push(`everything +${pc(all)}`);
  if (k.hook && k.per) {
    const n = Math.max(0, lv - (k.from ?? 0));
    if (n) parts.push(`${k.says} ${k.per < 0 ? '−' : '+'}${pc(k.per * n)}`);
    if (k.from && lv >= k.from) parts.push('hums when greens run low');
  }
  const ever = keepsakeLevelEver(s, id);
  return ` ${parts.length ? `${parts.join(', ').replace(/^./, (c) => c.toUpperCase())}.` : 'No perk yet: it gets one by coming along.'} Keepsake level ${lv}${ever > lv ? ` (it keeps level ${ever} for when it comes along)` : ''}.`;
}
