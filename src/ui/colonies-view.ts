// Colony sites, in the Expeditions tab: each site found, its warden, the
// cost to found a colony there, and each colony's size, focus and output.

import { gameNow } from '../game/clock';
import {
  colonyGrowth,
  colonyOutput,
  colonyRoom,
  FOCUSES,
  foundBlocked,
  foundColony,
  foundingCost,
  setFocus,
  siteChance,
  siteKind,
  siteSeat,
  type Focus,
} from '../game/colonies';
import { elderOf, fullName } from '../game/named';
import { unlocked } from '../game/research';
import { addChronicle, type ColonySite, type GameState } from '../game/state';
import { $, html, setDisabled, setHidden, setText, syncList } from './dom';
import { formatNumber } from './format';

const RES_NAME: Record<string, string> = { greens: 'greens', wood: 'wood', stone: 'stone', copper: 'copper', iron: 'iron' };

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
    syncList(this.list, sites, (x) => String(x.id), (x) => this.row(x), (el, x) => this.fill(el, x));
  }

  private row(site: ColonySite): HTMLElement {
    const li = html(
      `<li><div class="row-main"><div><b></b> <span class="desc state"></span></div><div class="desc what"></div><div class="desc warden"></div><div class="sub out"></div><div class="step-row focus-row" hidden><label class="desc">Focus <select class="focus"></select></label></div></div><button type="button" class="small go">Found</button></li>`,
    );
    li.querySelector('b')!.textContent = siteKind(site.kind).name;
    li.querySelector('.what')!.textContent = siteKind(site.kind).text;
    const sel = li.querySelector('select') as HTMLSelectElement;
    sel.replaceChildren(...FOCUSES.map((f) => Object.assign(document.createElement('option'), { value: f.id, textContent: f.name })));
    sel.addEventListener('change', () => {
      if (setFocus(this.getState(), site.id, sel.value as Focus)) this.onChange();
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
    setText(li.querySelector('.warden')!, w ? `Warden: ${fullName(w)}.` : 'No warden yet. Move a named kobold to this seat in the Kobolds tab.');
    const go = li.querySelector('.go') as HTMLButtonElement;
    setHidden(go, !!col);
    setHidden(li.querySelector('.focus-row') as HTMLElement, !col);
    if (!col) {
      const blocked = foundBlocked(s, site.id);
      setText(li.querySelector('.state')!, 'site');
      setText(li.querySelector('.out')!, blocked ?? 'Ready to found.');
      setDisabled(go, !!blocked);
      return;
    }
    const room = colonyRoom(s, site.id);
    setText(li.querySelector('.state')!, `${formatNumber(Math.floor(col.pop))} of ${formatNumber(room)} kobolds`);
    const sel = li.querySelector('select') as HTMLSelectElement;
    if (sel.value !== col.focus) sel.value = col.focus;
    const out = Object.entries(colonyOutput(s, site.id))
      .filter(([, n]) => (n ?? 0) > 0)
      .map(([r, n]) => `${formatNumber(n ?? 0)} ${RES_NAME[r] ?? r}`)
      .join(' and ');
    const grow = colonyGrowth(s, site.id);
    const growing = grow > 0 ? ` Growing by ${formatNumber(grow)} kobold${grow === 1 ? '' : 's'} an hour.` : ' As big as the site allows.';
    const focus = FOCUSES.find((f) => f.id === col.focus)!;
    setText(li.querySelector('.out')!, `${out ? `Sends home ${out} an hour.` : `The colony ${focus.text}.`}${growing}`);
  }
}
