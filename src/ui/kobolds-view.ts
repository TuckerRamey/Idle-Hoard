// The Kobolds tab (below the Chief's card): the elder seats and named
// kobolds, and the fear wall.

import { gameNow } from '../game/clock';
import { roomName } from '../game/economy';
import { isSiteSeat, siteSeat } from '../game/colonies';
import { CRAFTER, elderOf, elderBonus, fullName, moveNamed, seatName, seats } from '../game/named';
import { ROOMS } from '../game/data';
import { roomOpen } from '../game/named';
import type { GameState, NamedKobold } from '../game/state';
import { TUNING } from '../game/tuning';
import { unlocked } from '../game/research';
import { timeAgo } from './chronicle';
import { $, html, setHidden, setText, syncList } from './dom';
import { choosePerk, perkDef, perksEarned } from '../game/perks';
import { formatHours } from '../game/format-time';

export class KoboldsView {
  private line = $('#named-line');
  private list = $('#named');
  private fearsBox = $('#fears-section');
  private fearsCount = $('#fears-count');
  private fears = $('#fears');

  constructor(
    private getState: () => GameState,
    private onChange: () => void,
  ) {}

  update(now: number) {
    const s = this.getState();
    const all = seats(s);
    const empty = all.filter((x) => !s.named.some((k) => k.elderSince !== null && k.room === x));
    setText(
      this.line,
      `${s.named.length} of ${all.length} names: there are only as many named kobolds as elder seats. A named kobold who works a room for ${TUNING.elderHours} hours becomes its elder if the seat is free.${empty.length ? ` Empty seats: ${empty.map((x) => (x === CRAFTER ? 'crafting bench' : isSiteSeat(x) ? seatName(x, s).toLowerCase() : roomName(x).toLowerCase())).join(', ')}.` : ''}`,
    );
    const named = [...s.named].sort((a, b) => (b.elderSince !== null ? 1 : 0) - (a.elderSince !== null ? 1 : 0) || b.hours - a.hours);
    syncList(this.list, named, (k) => String(k.id), (k) => this.row(k), (el, k) => this.fill(el, k, now));
    const fears = Object.entries(s.fears).sort((a, b) => b[1].firstAt - a[1].firstAt);
    this.fearsBox.hidden = !fears.length;
    setText(this.fearsCount, String(fears.length));
    syncList(
      this.fears,
      fears,
      ([cause]) => cause,
      () => html('<li><div class="row-main"><b></b><div class="desc"></div></div></li>'),
      (el, [cause, r]) => {
        setText(el.querySelector('b')!, `Fear of ${cause}`);
        setText(el.querySelector('.desc')!, `First carved ${timeAgo(now - r.firstAt)}${r.where ? `, after ${r.where.toLowerCase().startsWith('the ') ? r.where.toLowerCase() : `the ${r.where.toLowerCase()}`}` : ''}. ${r.count} since.`);
      },
    );
  }

  private row(k: NamedKobold): HTMLElement {
    const li = html(`<li class="named"><details><summary><b></b> <span class="desc where"></span></summary><div class="named-body"><div class="desc traits"></div><div class="named-controls"><label class="desc">Works in <select class="room"></select></label></div><div class="perks desc"></div><div class="perk-offer" hidden><p class="desc">Pick a new trick:</p><div class="perk-buttons"></div></div><ul class="history"></ul></div></details></li>`);
    const sel = li.querySelector('select') as HTMLSelectElement;
    sel.addEventListener('change', () => {
      if (moveNamed(this.getState(), k.id, sel.value, gameNow(this.getState()))) this.onChange();
    });
    return li;
  }

  private fill(li: HTMLElement, k: NamedKobold, now: number) {
    const s = this.getState();
    setText(li.querySelector('b')!, fullName(k));
    const pct = Math.round((elderBonus(s, k.room, now) - 1) * 100);
    const bonus = k.room === CRAFTER || isSiteSeat(k.room) ? '' : k.room === 'den' ? `, +${pct}% appeal` : `, +${pct}%`;
    const where = k.elderSince !== null ? `${seatName(k.room, s)}${bonus}${k.offer.length ? ' · new trick to pick' : ''}` : `${roomName(k.room)}, ${Math.floor(k.hours)}h worked`;
    setText(li.querySelector('.where')!, where);
    setText(li.querySelector('.traits')!, k.traits.join(' · '));
    li.classList.toggle('news', k.offer.length > 0);
    const perks = li.querySelector('.perks') as HTMLElement;
    const counts = new Map<string, number>();
    for (const p of k.perks) counts.set(p, (counts.get(p) ?? 0) + 1);
    const earned = perksEarned(k, now);
    const next = k.elderSince !== null && earned < TUNING.elderPerks ? ` Next trick in ${formatHours((k.elderSince + earned * TUNING.elderPerkDays * 86_400_000 - now) / 1000)}.` : '';
    setText(
      perks,
      k.elderSince === null
        ? ''
        : `${k.perks.length ? `Tricks: ${[...counts].map(([p, n]) => `${perkDef(p)?.name ?? p}${n > 1 ? ` ×${n}` : ''}`).join(', ')}.` : 'No tricks yet.'}${next}`,
    );
    setHidden(perks, k.elderSince === null);
    const box = li.querySelector('.perk-offer') as HTMLElement;
    setHidden(box, !k.offer.length);
    const btns = box.querySelector('.perk-buttons') as HTMLElement;
    const okey = k.offer.join();
    if (btns.dataset.key !== okey) {
      btns.dataset.key = okey;
      btns.replaceChildren(
        ...k.offer.map((id) => {
          const def = perkDef(id)!;
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'perk';
          b.innerHTML = '<b></b><span class="desc"></span>';
          b.querySelector('b')!.textContent = def.name;
          b.querySelector('.desc')!.textContent = def.text;
          b.addEventListener('click', () => {
            if (choosePerk(this.getState(), k.id, id)) this.onChange();
          });
          return b;
        }),
      );
    }
    const sel = li.querySelector('select') as HTMLSelectElement;
    const sites = s.colonies.sites.map((x) => siteSeat(x.id)).filter((seat) => seat === k.room || !elderOf(s, seat));
    const opts = ['idle', ...ROOMS.filter((r) => roomOpen(s, r.id) && (r.seat || r.id === k.room)).map((r) => r.id), ...(k.room === CRAFTER || (unlocked(s, 'crafter') && !elderOf(s, CRAFTER)) ? [CRAFTER] : []), ...sites];
    const key = opts.join();
    if (sel.dataset.key !== key) {
      sel.dataset.key = key;
      sel.replaceChildren(...opts.map((o) => Object.assign(document.createElement('option'), { value: o, textContent: isSiteSeat(o) ? seatName(o, s) : roomName(o) })));
    }
    if (sel.value !== k.room) sel.value = k.room;
    const hist = li.querySelector('.history')!;
    const hk = `${k.history.length}|${k.history[k.history.length - 1]?.t}|${Math.floor(now / 60000)}`;
    if ((hist as HTMLElement).dataset.key !== hk) {
      (hist as HTMLElement).dataset.key = hk;
      hist.replaceChildren(
        ...[...k.history].reverse().map((h) => {
          const x = document.createElement('li');
          const w = document.createElement('span');
          w.className = 'when';
          w.textContent = ` ${timeAgo(now - h.t)}`;
          x.append(h.text, w);
          return x;
        }),
      );
    }
  }
}
