// Colony sites, in the Expeditions tab: each site found, its warden, the
// cost to found a colony there, and each colony's size, focus and output.

import { nth } from '../game/dice';
import { gameNow } from '../game/clock';
import {
  bestFocuses,
  colonyGrowth,
  colonyOutput,
  colonyRoom,
  focusName,
  foundBlocked,
  foundColony,
  foundingCost,
  hoursToFill,
  setFocus,
  siteChance,
} from '../game/colonies';
import { type Focus, FOCUSES, siteKind, siteSeat } from '../game/colony-sites';
import { elderOf, fullName } from '../game/named';
import { unlocked } from '../game/research';
import { addChronicle, type ColonySite, type GameState } from '../game/state';
import { $, html, setDisabled, setHidden, setText, syncList } from './dom';
import { formatNumber } from './format';
import { TUNING } from '../game/tuning';

const RES_NAME: Record<string, string> = {
  greens: 'greens',
  meat: 'meat',
  wood: 'mushroom wood',
  stone: 'stone',
  copper: 'copper',
  iron: 'iron',
  research: 'research',
};

/** "1.6 kobolds", "120 greens". */
function goodText(r: string, n: number): string {
  if (r === 'kobolds') return `${(Math.round(n * 100) / 100).toLocaleString('en-US')} kobold${n === 1 ? '' : 's'}`;
  if (r === 'research') return `${(Math.round(n * 10) / 10).toLocaleString('en-US')} research`;
  return `${formatNumber(n)} ${RES_NAME[r] ?? r}`;
}

export class ColoniesView {
  private box = $('#colonies-box');
  private line = $('#colonies-line');
  private list = $('#colonies');

  constructor(
    private getState: () => GameState,
    private onChange: () => void,
  ) {}

  update() {
    const s = this.getState();
    const open = unlocked(s, 'colonies');
    setHidden(this.box, !open);
    if (!open) return;
    const sites = s.colonies.sites;
    const c = foundingCost(s);
    setText(
      this.line,
      `Now and then a discovery turns up a place where a new warren could live (${Math.round(siteChance(s) * 100)}% on the next discovery, rising every time one doesn't). A site needs a warden: move a named kobold to its seat in the Kobolds tab. The next colony costs ${c.kobolds} idle kobolds, ${formatNumber(c.wood)} wood, ${formatNumber(c.stone)} stone and ${formatNumber(c.greens)} greens.`,
    );
    syncList(
      this.list,
      sites,
      (x) => String(x.id),
      (x) => this.row(x),
      (el, x) => this.fill(el, x),
    );
  }

  private row(site: ColonySite): HTMLElement {
    const li = html(
      `<li><div class="row-main"><div><b></b> <span class="desc state"></span></div><div class="desc what"></div><div class="desc warden"></div><div class="sub out"></div><div class="step-row focus-row" hidden><label class="desc">Mostly <select class="focus" aria-label="Primary focus"></select></label> <label class="desc">and some <select class="second" aria-label="Secondary focus"></select></label></div><div class="desc focus-note" hidden></div></div><button type="button" class="small go">Found</button></li>`,
    );
    li.querySelector('b')!.textContent = siteKind(site.kind).name;
    li.querySelector('.what')!.textContent = siteKind(site.kind).text;
    const kind = siteKind(site.kind);
    const sel = li.querySelector('.focus') as HTMLSelectElement;
    const sec = li.querySelector('.second') as HTMLSelectElement;
    const opts = () =>
      FOCUSES.map((f) => Object.assign(document.createElement('option'), { value: f.id, textContent: `${f.name} (×${kind.focus[f.id]})` }));
    sel.replaceChildren(...opts());
    sec.replaceChildren(...opts());
    sel.addEventListener('change', () => {
      if (setFocus(this.getState(), site.id, sel.value as Focus)) this.onChange();
    });
    sec.addEventListener('change', () => {
      const c = this.getState().colonies.sites.find((x) => x.id === site.id)?.colony;
      if (c && setFocus(this.getState(), site.id, c.focus, sec.value as Focus)) this.onChange();
    });
    li.querySelector('.go')!.addEventListener('click', () => {
      const st = this.getState();
      const line = foundColony(st, site.id, gameNow(this.getState()));
      if (line) {
        addChronicle(st, gameNow(this.getState()), line);
        this.onChange();
      }
    });
    return li;
  }

  private fill(li: HTMLElement, site: ColonySite) {
    const s = this.getState();
    const w = elderOf(s, siteSeat(site.id));
    const col = site.colony;
    setText(
      li.querySelector('.warden')!,
      w ? `Warden: ${fullName(w)}.` : 'No warden yet. Move a named kobold to this seat in the Kobolds tab.',
    );
    const go = li.querySelector('.go') as HTMLButtonElement;
    setHidden(go, !!col);
    setHidden(li.querySelector('.focus-row') as HTMLElement, !col);
    setHidden(li.querySelector('.focus-note') as HTMLElement, !col || (col.focus !== 'research' && col.second !== 'research'));
    if (!col) {
      const blocked = foundBlocked(s, site.id);
      const kind = siteKind(site.kind);
      const best = bestFocuses(kind);
      const a = nth(best, 0);
      const b = nth(best, 1);
      const fill = Math.ceil(hoursToFill(s, kind));
      setText(li.querySelector('.state')!, 'site');
      setText(
        li.querySelector('.out')!,
        `Holds ${formatNumber(colonyRoom(s, site.id))} kobolds, full ${fill ? `about ${formatNumber(fill)} hours after founding` : 'from the start'}. Best for ${focusName(a).toLowerCase()} (×${kind.focus[a]}) and ${focusName(b).toLowerCase()} (×${kind.focus[b]}). ${blocked ?? 'Ready to found.'}`,
      );
      setDisabled(go, !!blocked);
      return;
    }
    const room = colonyRoom(s, site.id);
    setText(li.querySelector('.state')!, `${formatNumber(Math.floor(col.pop))} of ${formatNumber(room)} kobolds`);
    const sel = li.querySelector('.focus') as HTMLSelectElement;
    const sec = li.querySelector('.second') as HTMLSelectElement;
    if (sel.value !== col.focus) sel.value = col.focus;
    if (sec.value !== col.second) sec.value = col.second;
    const out = Object.entries(colonyOutput(s, site.id)).filter(([, n]) => (n ?? 0) > 0);
    const list = out.map(([r, n]) => goodText(r, n ?? 0));
    const text = list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}` : (list[0] ?? '');
    const grow = colonyGrowth(s, site.id);
    const growing = grow > 0 ? ` Growing by ${formatNumber(grow)} kobold${grow === 1 ? '' : 's'} an hour.` : ' As big as the site allows.';
    const home =
      col.focus === 'kobolds' || col.second === 'kobolds' ? ' Kobolds sent home only come while a bed is free; the colony grows back.' : '';
    setText(
      li.querySelector('.out')!,
      `${text ? `Sends home ${text} an hour (${Math.round(TUNING.colony.primaryShare * 100)}% of the colony on the first, the rest on the second).` : ''}${growing}${home}`,
    );
    setText(li.querySelector('.focus-note')!, FOCUSES.find((f) => f.id === 'research')!.text);
  }
}
