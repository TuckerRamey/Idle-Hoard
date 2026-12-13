// The Kobolds tab (below the Chief's card): the elder seats and named
// kobolds, and the fear wall.

import { gameNow } from '../game/clock';
import { roomName } from '../game/economy';
import { isSiteSeat } from '../game/colony-sites';
import { thePlace } from '../game/fears';
import { CRAFTER, appoint, appointedSeat, demote, elderBonus, emptySeats, fullName, seatName, seats } from '../game/named';
import { addChronicle } from '../game/state';
import type { GameState, NamedKobold } from '../game/state';
import { TUNING } from '../game/tuning';
import { timeAgo } from './chronicle';
import { $, confirmTap, html, setHidden, setText, syncList } from './dom';
import { choosePerk, perkDef, perksEarned } from '../game/perks';
import { perkCap } from '../game/forms';
import { formatHours } from '../game/format-time';

export class KoboldsView {
  private line = $('#named-line');
  private list = $('#named');
  private cands = $('#candidates');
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
    const empty = emptySeats(s);
    setText(
      this.line,
      `${s.named.length} of ${all.length} seats filled. Each room has one elder's seat. While it's empty, the next work story there names the kobold it happened to, so busy rooms fill theirs sooner. After ${TUNING.elderHours} hours of work they become its elder. The crafting bench and wardens are filled by crowd kobolds who ask for the job.${empty.length ? ` Empty seats: ${empty.map((x) => (x === CRAFTER ? 'crafting bench' : isSiteSeat(x) ? seatName(x, s).toLowerCase() : roomName(x).toLowerCase())).join(', ')}.` : ''}`,
    );
    const asking = empty.filter((x) => appointedSeat(x));
    syncList(
      this.cands,
      asking,
      (x) => x,
      () => html('<div class="candidate-seat"><p class="desc"></p><div class="perk-buttons"></div></div>'),
      (el, seat) => this.fillCandidates(el, seat),
    );
    const named = [...s.named].sort((a, b) => (b.elderSince !== null ? 1 : 0) - (a.elderSince !== null ? 1 : 0) || b.hours - a.hours);
    syncList(
      this.list,
      named,
      (k) => String(k.id),
      (k) => this.row(k),
      (el, k) => this.fill(el, k, now),
    );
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
        setText(
          el.querySelector('.desc')!,
          `First carved ${timeAgo(now - r.firstAt)}${r.where ? `, after ${thePlace(r.where)}` : ''}. ${r.count} since.`,
        );
      },
    );
  }

  private fillCandidates(el: HTMLElement, seat: string) {
    const s = this.getState();
    const list = s.candidates[seat] ?? [];
    const title = seatName(seat, s).toLowerCase();
    setText(
      el.querySelector('p')!,
      list.length ? `Asking to be ${title} (pick one, the others go back to the crowd):` : `Nobody has asked to be ${title} yet.`,
    );
    const btns = el.querySelector('.perk-buttons') as HTMLElement;
    const key = list.map((c) => `${c.name}:${c.perk}`).join();
    if (btns.dataset.key === key) return;
    btns.dataset.key = key;
    btns.replaceChildren(
      ...list.map((c, i) => {
        const def = perkDef(c.perk);
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'perk';
        b.innerHTML = '<b></b><span class="desc"></span>';
        b.querySelector('b')!.textContent = c.name;
        b.querySelector('.desc')!.textContent = def ? `${def.name}: ${def.text}` : '';
        b.addEventListener('click', () => {
          const st = this.getState();
          const k = appoint(st, seat, i, gameNow(st));
          if (k) {
            addChronicle(st, gameNow(st), `${k.name} is the new ${title}. The others who asked went back to work.`);
            this.onChange();
          }
        });
        return b;
      }),
    );
  }

  private row(k: NamedKobold): HTMLElement {
    const li = html(
      `<li class="named"><details><summary><b></b> <span class="desc where"></span></summary><div class="named-body"><div class="desc traits"></div><div class="named-controls"><button type="button" class="demote" hidden>Send back to the crowd</button></div><div class="perks desc"></div><div class="perk-offer" hidden><p class="desc">Pick a new trick:</p><div class="perk-buttons"></div></div><ul class="history"></ul></div></details></li>`,
    );
    const btn = li.querySelector('.demote') as HTMLButtonElement;
    btn.addEventListener('click', () => {
      if (!confirmTap(btn, 'Tap again: they lose their name and tricks')) return;
      const s = this.getState();
      const line = demote(s, k.id);
      if (line) {
        addChronicle(s, gameNow(s), line);
        this.onChange();
      }
    });
    return li;
  }

  private fill(li: HTMLElement, k: NamedKobold, now: number) {
    const s = this.getState();
    setText(li.querySelector('b')!, fullName(k));
    const pct = Math.round((elderBonus(s, k.room, now) - 1) * 100);
    const bonus = k.room === CRAFTER || isSiteSeat(k.room) ? '' : k.room === 'den' ? `, +${pct}% appeal` : `, +${pct}%`;
    const where =
      k.elderSince !== null
        ? `${seatName(k.room, s)}${bonus}${k.offer.length ? ' · new trick to pick' : ''}`
        : `${roomName(k.room)}, elder in ${formatHours(Math.max(0, TUNING.elderHours - k.hours) * 3600)}`;
    setText(li.querySelector('.where')!, where);
    setText(li.querySelector('.traits')!, k.traits.join(' · '));
    li.classList.toggle('news', k.offer.length > 0);
    const perks = li.querySelector('.perks') as HTMLElement;
    const counts = new Map<string, number>();
    for (const p of k.perks) counts.set(p, (counts.get(p) ?? 0) + 1);
    const cap = perkCap(s);
    const earned = perksEarned(k, now, cap);
    const next =
      k.elderSince !== null && earned < cap
        ? ` Next trick in ${formatHours((k.elderSince + earned * TUNING.elderPerkDays * 86_400_000 - now) / 1000)}.`
        : '';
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
    setHidden(li.querySelector('.demote') as HTMLElement, k.elderSince === null);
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
