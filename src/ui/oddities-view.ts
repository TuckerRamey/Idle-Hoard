// The oddities: the shelf (this run's oddities, only those found) and the
// lore (pages that tell the world's story, kept for good).

import { keepsakeDef, keepsakeLevel, keepsakeLevelEver } from '../game/keepsakes';
import { kogoatActive, kogoatName, kogoatText } from '../game/kogoat';
import { CHAPTERS, LORE, loreText } from '../game/lore';
import { targetDef } from '../game/data';
import { ODDITIES, oddityText } from '../game/oddities';
import type { GameState } from '../game/state';
import { timeAgo } from './chronicle';
import { $, setText, syncList } from './dom';

type View = 'shelf' | 'lore';

/** An oddity on this run's shelf, with its record. */
interface Shelved {
  o: (typeof ODDITIES)[number];
  rec: NonNullable<GameState['oddities'][string]>;
}

/** This run's oddities, newest find first. */
function shelf(s: GameState): Shelved[] {
  return ODDITIES.flatMap((o) => {
    const rec = s.oddities[o.id];
    return rec ? [{ o, rec }] : [];
  }).sort((a, b) => b.rec.firstAt - a.rec.firstAt);
}

export class OdditiesView {
  private section = $('#oddities-section');
  private list = $('#oddities');
  private lore = $('#lore');
  private count = $('#oddities-count');
  private switcher = $('#oddities-switch');
  private shelfCount = $('#shelf-count');
  private loreCount = $('#lore-count');
  private view: View = 'shelf';
  private key = '';
  private loreKey = '';

  constructor(private getState: () => GameState) {
    for (const b of this.switcher.querySelectorAll<HTMLButtonElement>('button'))
      b.addEventListener('click', () => {
        this.view = b.dataset.view === 'lore' ? 'lore' : 'shelf';
        this.key = '';
        this.update(Date.now());
      });
  }

  update(now: number) {
    const s = this.getState();
    const found = shelf(s);
    const pages = LORE.filter((p) => s.legacy.lore[p.id]).length;
    // until there's lore, the shelf is all there is
    const view: View = pages === 0 ? 'shelf' : this.view;
    const key =
      `${view}|${pages}|` +
      found.map(({ o, rec }) => `${o.id}:${rec.count}`).join() +
      `|${s.legacy.kogoat.evolution}|${s.kogoat.buriedUntil > 0}|${s.legacy.keepsakes.came.join()}|` +
      Math.floor(now / 60000);
    if (key === this.key) return;
    this.key = key;
    this.section.hidden = found.length === 0 && pages === 0;
    this.count.textContent = String(found.length + pages);
    this.switcher.hidden = pages === 0;
    this.shelfCount.textContent = String(found.length);
    this.loreCount.textContent = `${pages} of ${LORE.length}`;
    for (const b of this.switcher.querySelectorAll<HTMLButtonElement>('button'))
      b.setAttribute('aria-pressed', String(b.dataset.view === view));
    this.list.hidden = view !== 'shelf';
    this.lore.hidden = view !== 'lore';
    if (view === 'lore') this.drawLore(s, pages);
    else this.drawShelf(s, found, now);
  }

  private drawShelf(s: GameState, found: Shelved[], now: number) {
    syncList(
      this.list,
      found,
      ({ o }) => o.id,
      () => row(),
      (li, { o, rec }) => {
        const kogoat = o.id === 'kogoat';
        const name = kogoat ? kogoatName(s) : o.name;
        const came = s.legacy.keepsakes.came.includes(o.id) || (kogoat && kogoatActive(s));
        setRow(
          li,
          o.stacks ? `${name} ×${rec.count.toLocaleString('en-US')}` : name,
          kogoat ? kogoatText(s) : `${oddityText(o, rec.count)}${keepsakeLine(s, o.id)}`,
          came ? `Came along to this warren · ${timeAgo(now - rec.firstAt)}` : `First found ${timeAgo(now - rec.firstAt)}`,
        );
      },
    );
  }

  /** Chapters with a page found, oldest story first; each page in order. Missing pages are only counted. */
  private drawLore(s: GameState, pages: number) {
    const key = `${pages}|${s.chief?.name ?? ''}`;
    if (key === this.loreKey) return;
    this.loreKey = key;
    const out: HTMLElement[] = [];
    for (const c of CHAPTERS) {
      const all = LORE.filter((p) => p.chapter === c.id);
      const have = all.filter((p) => s.legacy.lore[p.id]);
      if (!have.length) continue;
      const h = document.createElement('h3');
      h.textContent = `${c.name} `;
      const n = document.createElement('span');
      n.className = 'desc';
      n.textContent = `${have.length} of ${all.length} pages`;
      h.append(n);
      const ul = document.createElement('ul');
      ul.className = 'list';
      for (const p of have) {
        const rec = s.legacy.lore[p.id];
        if (!rec) continue;
        const li = row();
        setRow(li, p.name, loreText(s, p), `Found in run ${rec.run}, ${rec.era ? `era ${rec.era}` : 'before the eras'}${where(p.id)}`);
        ul.append(li);
      }
      out.push(h, ul);
    }
    this.lore.replaceChildren(...out);
  }
}

/** A shelf or lore row: a name, its text and when it was found. */
function row(): HTMLLIElement {
  const li = document.createElement('li');
  const main = document.createElement('div');
  main.className = 'row-main';
  const desc = document.createElement('div');
  desc.className = 'desc';
  const sub = document.createElement('div');
  sub.className = 'sub';
  main.append(document.createElement('b'), desc, sub);
  li.append(main);
  return li;
}

function setRow(li: HTMLElement, name: string, text: string, found: string) {
  setText(li.querySelector('b')!, name);
  setText(li.querySelector('.desc')!, text);
  setText(li.querySelector('.sub')!, found);
}

/** Where a chapter's pages come from, for the found line. */
function where(id: string): string {
  if (id.startsWith('wizard')) return `, at the ${targetDef('wizard-tower')!.name.toLowerCase()}`;
  if (id.startsWith('keep')) return `, at ${targetDef('ancient-keep')!.name.toLowerCase()}`;
  if (id.startsWith('before')) return ', by the explorers';
  if (id.startsWith('below')) return ', in the Depths';
  return '';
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
