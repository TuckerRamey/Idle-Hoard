// The cards above the panels: "while you were away" (and "catching up…"),
// and the dragon's evolutions, one at a time.

import { offlineCap, type AdvanceResult } from '../game/tick';
import { researchDef } from '../game/research';
import type { App } from '../app/app';
import { $ } from './dom';
import { formatDuration, formatNumber } from './format';

const GOODS = ['copper', 'silver', 'gold', 'platinum', 'wood', 'stone', 'iron', 'greens', 'meat'] as const;

function listItems(lines: readonly string[]): HTMLLIElement[] {
  return lines.map((t) => {
    const li = document.createElement('li');
    li.textContent = t;
    return li;
  });
}

/** The "while you were away" card. */
export class AwayCard {
  private el = $('#away');
  private title = $('#away-title');
  private list = $('#away-list');

  constructor() {
    $('#away-close').addEventListener('click', () => this.hide());
  }

  hide() {
    this.el.hidden = true;
  }

  /** Shown while a long absence is worked through. */
  catchingUp(seconds: number) {
    this.title.textContent = `Catching up on ${formatDuration(seconds)} away…`;
    this.list.replaceChildren();
    this.el.hidden = false;
  }

  /** What happened over a stretch of credited time; `happened` counts the silly happenings rolled for it. */
  show(r: AdvanceResult, happened: number) {
    const items: string[] = [];
    const gems = (n: number) => `${formatNumber(n)} gem${n === 1 ? '' : 's'}`;
    const made = GOODS.filter((x) => r.gained[x] >= 1).map((x) => `${formatNumber(r.gained[x])} ${x === 'wood' ? 'mushroom wood' : x}`);
    if (r.gems > 0) made.push(gems(r.gems));
    if (made.length) items.push(`Gathered ${made.join(', ')}.`);
    const lost = GOODS.filter((x) => r.lost[x] >= 1).map((x) => `${formatNumber(r.lost[x])} ${x === 'wood' ? 'mushroom wood' : x}`);
    if (lost.length) items.push(`Lost for want of room: ${lost.join(', ')}. Dig those rooms bigger.`);
    if (r.gemsLost > 0)
      items.push(
        `${gems(r.gemsLost)} from the gem vein ${r.gemsLost === 1 ? 'was' : 'were'} left behind: the hoard had no room. Dig the lair bigger.`,
      );
    if (r.pieces > 0)
      items.push(`The makers had time to spare, and made ${formatNumber(r.pieces)} hoard piece${r.pieces === 1 ? '' : 's'}.`);
    if (r.arrived > 0) items.push(`${r.arrived} new kobold${r.arrived === 1 ? '' : 's'} moved in.`);
    if (r.hatched) items.push('The egg hatched!');
    if (r.found.length) items.push(`The explorers made ${r.found.length} discover${r.found.length === 1 ? 'y' : 'ies'}.`);
    if (r.died > 0) items.push(`${r.died} kobold${r.died === 1 ? ' was' : 's were'} lost. The fear wall has the details.`);
    if (r.hungry < 0.99)
      items.push(`Greens ran short, and work slowed to ${Math.round(r.hungry * 100)}% at worst. Put more kobolds in the moss fields.`);
    const learned = r.learned.map((id) => researchDef(id)?.name).filter(Boolean);
    if (learned.length) items.push(`Learned ${learned.join(', ')}.`);
    const other = r.events.length + happened - r.learned.length;
    if (other > 0) items.push(`${other} other thing${other === 1 ? '' : 's'} happened. The chronicle has the stories.`);
    if (r.elapsed > r.credited + 60) items.push(`Only the first ${formatDuration(offlineCap())} counted.`);
    if (!items.length) return;
    this.title.textContent = `While you were away (${formatDuration(r.elapsed)})`;
    this.list.replaceChildren(...listItems(items));
    this.el.hidden = false;
  }
}

/** The dragon's evolutions, one card at a time, below the away card if that's open. */
export class EvolveCard {
  private el = $('#evolve');
  private title = $('#evolve-title');
  private list = $('#evolve-list');

  constructor(
    private readonly app: App,
    /** True while catching up: the cards wait until it's done. */
    private readonly busy: () => boolean,
  ) {
    $('#evolve-close').addEventListener('click', () => {
      app.state.evolved.shift();
      this.update();
      app.save();
    });
  }

  update() {
    const e = this.busy() ? undefined : this.app.state.evolved[0];
    this.el.hidden = !e;
    if (!e || (this.title.textContent === e.title && this.list.childElementCount === e.gains.length)) return;
    this.title.textContent = e.title;
    this.list.replaceChildren(...listItems(e.gains));
  }
}
