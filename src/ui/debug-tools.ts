// Debug tools, folded away in settings: shown by the Debug tools switch in
// settings (the only way in the desktop app), in dev builds, or with ?debug in
// the address. Speed-up, time skips and a tracker of the time they added,
// the next lore page, a jump to the Depths, a full reset, and (with ?debug)
// a draw counter and `hoard` in the console.

import type { App } from '../app/app';
import type { Loop } from '../app/loop';
import { newRunInDepths, newRunInDragons } from '../game/legacy';
import { findNextLore } from '../game/lore';
import type { Settings } from '../game/state';
import { offlineCap } from '../game/tick';
import { $, asyncHandler, confirmTap } from './dom';
import { formatDuration } from './format';

/** Whether settings shows the debug tools: the player's switch, a dev build, or ?debug in the address. */
export function debugToolsOn(settings: Settings): boolean {
  return settings.debug || import.meta.env.DEV || new URLSearchParams(location.search).has('debug');
}

/** What the debug readout shows of the renderer. */
export interface DrawCounter {
  readonly draws: number;
  readonly chatter: { readonly spoken: number };
}

function formatLong(seconds: number): string {
  const d = Math.floor(seconds / 86400);
  return d > 0 ? `${d}d ${formatDuration(seconds % 86400)}` : formatDuration(seconds);
}

export class DebugTools {
  private tools = $<HTMLDetailsElement>('#debug-tools');
  private status = $('#debug-status');
  private speedBadge = $('#speed-badge');
  private speedBtns = [...document.querySelectorAll<HTMLButtonElement>('#debug-speed button')];
  private timeEl = $('#debug-time');
  private timeTotal = $('#debug-time-total');

  constructor(
    private readonly app: App,
    private readonly loop: Loop,
    renderer: DrawCounter,
    /** Erase the game and start a new one. */
    startOver: () => void,
  ) {
    const params = new URLSearchParams(location.search);
    this.showSpeed();
    this.tools.addEventListener('toggle', () => this.showTime());
    $('#debug-time-clear').addEventListener('click', () => {
      app.state.settings.debugTime = { sped: 0, skipped: 0, since: app.now() };
      app.save();
      this.showTime();
    });
    for (const b of this.speedBtns)
      b.addEventListener('click', () => {
        loop.speed = Number(b.dataset.speed) || 1;
        this.showSpeed();
      });
    for (const b of document.querySelectorAll<HTMLButtonElement>('[data-skip]'))
      b.addEventListener(
        'click',
        asyncHandler(async () => this.skip(Number(b.dataset.skip) || 0)),
      );
    $('#debug-lore').addEventListener('click', () => {
      const lines = findNextLore(app.state, app.now());
      for (const l of lines) app.tell(l);
      this.status.textContent = lines.length ? 'Found the next lore page.' : 'Every lore page is found.';
      app.refresh();
      app.save();
    });
    const depthsBtn = $<HTMLButtonElement>('#debug-depths');
    depthsBtn.addEventListener('click', () => {
      if (!confirmTap(depthsBtn, 'Tap again: this ends the run')) return;
      loop.creditTime(false);
      const depth = Number($<HTMLSelectElement>('#debug-depth').value) || 1;
      app.state = newRunInDepths(app.state, app.now(), depth);
      this.status.textContent = `A new warren in the Depths, at depth ${depth}.`;
      app.refresh();
      app.save();
    });
    const dragonsBtn = $<HTMLButtonElement>('#debug-dragons');
    dragonsBtn.addEventListener('click', () => {
      if (!confirmTap(dragonsBtn, 'Tap again: this ends the run')) return;
      loop.creditTime(false);
      const season = Number($<HTMLSelectElement>('#debug-season').value) || 1;
      app.state = newRunInDragons(app.state, app.now(), season);
      this.status.textContent = `A new warren in the Age of Dragons, season ${season}.`;
      app.refresh();
      app.save();
    });
    const resetBtn = $<HTMLButtonElement>('#debug-reset');
    resetBtn.addEventListener('click', () => {
      if (!confirmTap(resetBtn, 'Tap again to reset everything')) return;
      startOver();
      this.status.textContent = 'Progress reset.';
    });
    if (params.has('debug')) this.readout(renderer);
  }

  /** Show the debug speed on its buttons and the badge. */
  showSpeed() {
    for (const b of this.speedBtns) b.setAttribute('aria-pressed', String(Number(b.dataset.speed) === this.loop.speed));
    this.speedBadge.hidden = this.loop.speed === 1;
    this.speedBadge.textContent = `${this.loop.speed}×`;
  }

  /** The time tracker: how much game time the speed-up and skips have added. */
  showTime() {
    if (!this.tools.open) return;
    const { sped, skipped, since } = this.app.state.settings.debugTime;
    // everything the game's clock has moved since the tracker started; what speed-up and skips didn't add is real time (open or away)
    const total = Math.max(0, (this.app.now() - since) / 1000);
    const real = Math.max(0, total - sped - skipped);
    this.timeTotal.textContent = formatLong(total);
    this.timeEl.textContent = `real ${formatLong(real)} · sped up ${formatLong(sped)} · skipped ${formatLong(skipped)}`;
  }

  private async skip(seconds: number) {
    const { app, loop } = this;
    if (loop.busy || !app.state.chief) return;
    const secs = Math.min(seconds, offlineCap());
    loop.creditTime(false);
    app.state.settings.skew += secs * 1000;
    app.state.settings.debugTime.skipped += secs;
    this.showTime();
    this.status.textContent = `Skipping ${formatDuration(secs)}…`;
    await loop.catchUp();
    app.refresh();
    app.save();
    this.status.textContent = `Skipped ${formatDuration(secs)}.`;
  }

  /** Draws and noises every 5 seconds, and `hoard` in the console. */
  private readout(renderer: DrawCounter) {
    const { app, loop } = this;
    const el = $('#debug');
    el.hidden = false;
    let last = renderer.draws;
    setInterval(() => {
      el.textContent = `canvas draws last 5s: ${renderer.draws - last} · noises so far: ${renderer.chatter.spoken} · hidden: ${document.hidden}`;
      last = renderer.draws;
    }, 5000);
    // handy in the console: hoard.state, hoard.save()
    Object.assign(window, {
      hoard: {
        get state() {
          return app.state;
        },
        save: () => app.save(),
        skip: (s: number) => {
          app.state.lastTick -= s * 1000;
          void loop.catchUp();
          app.refresh();
        },
      },
    });
  }
}
