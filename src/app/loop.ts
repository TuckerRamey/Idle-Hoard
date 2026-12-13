// Time passing on the page: a tick a second while the game is showing, an
// autosave a minute, and catching up on time away in slices so a long absence
// never freezes the page. Stops while the page is hidden.

import { beds, roomName } from '../game/economy';
import { awayHappenings, happen, happeningChance } from '../game/happenings';
import { idleMoment, idleMomentChance } from '../game/idle-moments';
import { population } from '../game/rooms';
import { runInSlices } from '../game/slices';
import { rng } from '../game/state';
import { advanceTo, emptyAdvance, mergeResult, offlineCap, type AdvanceResult } from '../game/tick';
import { TUNING } from '../game/tuning';
import { bareRoom } from '../game/words';
import type { AwayCard } from '../ui/away-card';
import { formatNumber } from '../ui/format';
import type { App } from './app';

export const TICK_MS = 1000;
const AUTOSAVE_MS = 60_000;
/** Game time worked through in one go while catching up (seconds). */
const CATCH_UP_SLICE = 1800;
/** How long one go may hold the page (ms) before it lets the browser draw and take taps. */
const CATCH_UP_BUDGET_MS = 25;

/** What the loop needs of the scene. */
export interface Scene {
  start(): void;
  stop(): void;
  invalidate(): void;
}

export class Loop {
  /** Debug speed: each real second credits this many game seconds. Not saved; a reload is back to 1×. */
  speed = 1;
  /** Called at the start of every tick (the debug time tracker). */
  onTick: () => void = () => {};
  private catching: Promise<void> | null = null;
  private tickTimer: number | undefined;
  private saveTimer: number | undefined;

  constructor(
    private readonly app: App,
    private readonly away: AwayCard,
    private readonly scene: Scene,
  ) {}

  /** True while a long absence is being worked through. */
  get busy(): boolean {
    return this.catching !== null;
  }

  /** Credit all time since the last tick. Adds a chronicle line after a long absence. */
  creditTime(isReturn: boolean) {
    const before = population(this.app.state);
    this.report(advanceTo(this.app.state, this.app.now()), before, isReturn);
  }

  /** Credit time unless a catch-up is part way through (it picks the rest up itself). */
  creditIfIdle() {
    if (!this.catching) this.creditTime(false);
  }

  /**
   * Credit time since the last tick like creditTime, but a long absence is
   * worked through half an hour at a time, letting the page draw in between.
   * A day away can take a phone several seconds to work through; this way it
   * never freezes, and closing the game part way keeps what's been worked
   * through so far (the rest is credited next time).
   */
  catchUp(): Promise<void> {
    if (this.catching) return this.catching;
    const s = this.app.state;
    const now = this.app.now();
    const elapsed = Math.max(0, (now - s.lastTick) / 1000);
    if (elapsed <= CATCH_UP_SLICE) {
      this.creditTime(true);
      return Promise.resolve();
    }
    const credited = Math.min(elapsed, offlineCap());
    s.lastTick = now - credited * 1000;
    const before = population(s);
    const total = emptyAdvance(elapsed, credited);
    this.away.catchingUp(credited);
    const work = runInSlices(() => {
      // a save was loaded or the game started over meanwhile: that game has its own time
      if (this.app.state !== s) return true;
      const from = s.lastTick;
      mergeResult(total, advanceTo(s, Math.min(now, s.lastTick + CATCH_UP_SLICE * 1000)));
      // done, or (a clock that isn't a number) stuck: either way, stop
      return s.lastTick >= now || !(s.lastTick > from);
    }, CATCH_UP_BUDGET_MS);
    // `catching` is cleared only once the work is done, never before it's set,
    // and even if something goes wrong part way: a stuck flag would stop every tick after.
    this.catching = work
      .then(() => {
        this.away.hide();
        if (this.app.state !== s) return;
        this.report(total, before, true);
        this.app.refresh();
      })
      .catch((e) => {
        this.away.hide();
        console.error('Catching up failed', e);
      })
      .finally(() => {
        this.catching = null;
      });
    return this.catching;
  }

  /** Chronicle lines and the away card for a stretch of credited time. */
  private report(r: AdvanceResult, before: number, isReturn: boolean) {
    const { app } = this;
    const state = app.state;
    const after = population(state);
    if (after > before) app.firstInRooms();
    for (let m = Math.floor(before / 10) * 10 + 10; m <= after; m += 10) app.tell(`The warren has grown to ${m} kobolds.`);
    if (before < beds(state) && after >= beds(state) && after > 0)
      app.tell('Every bed in the den is taken. Put a few kobolds in the den to dig it bigger.');
    const dug = new Map<string, number>();
    for (const d of r.dug) dug.set(d.room, d.size);
    for (const [room, size] of dug) app.tell(`The ${bareRoom(roomName(room))} was dug out to ${formatNumber(size)} cubic paces.`);
    for (const line of r.events.slice(-12)) app.tell(line);
    if (r.arrived > 0 || r.dug.length || r.events.length) this.scene.invalidate();
    if (isReturn && r.credited >= TUNING.awayNoticeSeconds) {
      const n = awayHappenings(r.credited);
      let happened = 0;
      for (let i = 0; i < n; i++) if (this.maybeHappen()) happened++;
      this.away.show(r, happened);
    }
  }

  private maybeHappen(): boolean {
    if (!happen(this.app.state, this.app.now(), rng(this.app.state))) return false;
    this.scene.invalidate();
    return true;
  }

  private tickOnce() {
    if (this.catching) return;
    const { app } = this;
    if (this.speed > 1) {
      app.state.settings.skew += (this.speed - 1) * TICK_MS;
      app.state.settings.debugTime.sped += ((this.speed - 1) * TICK_MS) / 1000;
    }
    this.onTick();
    // a laptop that slept with the game showing skips visibilitychange, so a long gap here is caught up like a return
    if (app.now() - app.state.lastTick > CATCH_UP_SLICE * 1000) {
      void this.catchUp();
      return;
    }
    this.creditTime(true);
    // the save's own dice, so a run plays out the same from the same save
    const rand = rng(app.state);
    if (rand() < happeningChance(app.state, TICK_MS / 1000)) this.maybeHappen();
    // the dragon, home with nothing to do, does a little something now and then
    if (rand() < idleMomentChance(app.state, TICK_MS / 1000)) idleMoment(app.state, app.now(), rand);
    app.update();
  }

  /** The page is showing: catch up, then tick and autosave. */
  resume() {
    void this.catchUp();
    this.app.refresh();
    this.scene.start();
    this.tickTimer ??= window.setInterval(() => this.tickOnce(), TICK_MS);
    this.saveTimer ??= window.setInterval(() => this.app.save(), AUTOSAVE_MS);
  }

  /** The page is hidden: credit the time so far, save, and stop. */
  pause() {
    // part way through catching up, the rest is picked up again on return
    this.creditIfIdle();
    this.app.save();
    this.scene.stop();
    clearInterval(this.tickTimer);
    clearInterval(this.saveTimer);
    this.tickTimer = this.saveTimer = undefined;
  }
}
