// The Chief's part of the side panel: naming the Chief, and their card.

import { randomName, type Chief } from '../game/chief';
import { chiefRate } from '../game/economy';
import type { GameState } from '../game/state';
import { $, setText } from './dom';
import { formatNumber } from './format';

export class ChiefPanel {
  private create = $('#chief-create');
  private card = $('#chief-card');
  private nameInput = $<HTMLInputElement>('#chief-name');
  private title = $('#chief-title');
  private line = $('#chief-line');

  constructor(
    private getState: () => GameState,
    private onFound: (chief: Chief) => void,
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
  }
}
