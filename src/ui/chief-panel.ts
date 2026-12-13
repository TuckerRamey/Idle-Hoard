// The Chief's part of the side panel: naming the Chief, and their card.

import { randomName, type Chief } from '../game/chief';
import { chiefRate } from '../game/economy';
import { chiefPerkDef, chiefPerksEarned, chooseChiefPerk } from '../game/perks';
import { perkCap } from '../game/forms';
import type { GameState } from '../game/state';
import { TUNING } from '../game/tuning';
import { $, setHidden, setText } from './dom';
import { formatHours } from '../game/format-time';
import { formatNumber } from './format';

export class ChiefPanel {
  private create = $('#chief-create');
  private card = $('#chief-card');
  private nameInput = $<HTMLInputElement>('#chief-name');
  private title = $('#chief-title');
  private line = $('#chief-line');
  private perks = $('#chief-perks');
  private offer = $('#chief-offer');

  constructor(
    private getState: () => GameState,
    private onFound: (chief: Chief) => void,
    private onChange: () => void,
  ) {
    this.nameInput.value = randomName(Math.random);
    $('#random-name').addEventListener('click', () => {
      this.nameInput.value = randomName(Math.random);
    });
    $('#chief-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const name = this.nameInput.value.trim().slice(0, 24);
      if (!name) {
        this.nameInput.focus();
        return;
      }
      this.onFound({ name });
    });
  }

  update() {
    const s = this.getState();
    this.create.hidden = s.chief !== null;
    setText($('#chief-ask'), s.legacy.run > 1 ? 'Who carries the egg?' : 'Who found the egg?');
    this.card.hidden = s.chief === null;
    if (!s.chief) return;
    setText(this.title, `Chief ${s.chief.name}`);
    setText(
      this.line,
      `${s.legacy.run > 1 ? 'Carried the egg here from the old warren' : 'Found the egg'}, and still scavenges ${formatNumber(chiefRate(s))} copper an hour for the hoard by hand.`,
    );
    this.showPerks(s);
  }

  private showPerks(s: GameState) {
    const c = s.chief!;
    const taken = c.perks ?? [];
    const offer = c.offer ?? [];
    const now = s.lastTick;
    const earned = chiefPerksEarned(s, now);
    const next =
      !offer.length && c.since !== undefined && earned < perkCap(s)
        ? ` Next habit in ${formatHours((c.since + earned * TUNING.elderPerkDays * 86_400_000 - now) / 1000)}.`
        : '';
    const list = taken.map((p) => {
      const d = chiefPerkDef(p);
      return d ? `${d.name} (${d.text.charAt(0).toLowerCase()}${d.text.slice(1).replace(/\.$/, '')})` : p;
    });
    const text = `${list.length ? `Habits: ${list.join('; ')}.` : offer.length ? '' : 'No habits yet.'}${next}`;
    setText(this.perks, text);
    setHidden(this.perks, !text);
    setHidden(this.offer, !offer.length);
    const btns = this.offer.querySelector('.perk-buttons') as HTMLElement;
    const key = offer.join();
    if (btns.dataset.key === key) return;
    btns.dataset.key = key;
    btns.replaceChildren(
      ...offer.map((id) => {
        const def = chiefPerkDef(id)!;
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'perk';
        b.innerHTML = '<b></b><span class="desc"></span>';
        b.querySelector('b')!.textContent = def.name;
        b.querySelector('.desc')!.textContent = def.text;
        b.addEventListener('click', () => {
          if (chooseChiefPerk(this.getState(), id)) this.onChange();
        });
        return b;
      }),
    );
  }
}
