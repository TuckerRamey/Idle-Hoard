// Catching up after the computer sleeps is done in slices. The game skips its
// ticks while a catch-up is running, so it must always be seen to finish:
// a catch-up that never "finished" froze the game until a reload.
import { describe, expect, it } from 'vitest';
import { runInSlices } from '../src/game/slices';

/** A fake clock that moves 10 ms every time it's read, and a queue of deferred slices. */
function rig() {
  let t = 0;
  const queue: (() => void)[] = [];
  return { clock: () => (t += 10), defer: (f: () => void) => queue.push(f), queue };
}

describe('catching up in slices', () => {
  it('a catch-up short enough for one slice still clears its busy flag (the freeze after a 45 minute sleep)', async () => {
    let busy: Promise<void> | null = null;
    let steps = 0;
    busy = runInSlices(() => ++steps >= 2, 1000).finally(() => {
      busy = null;
    });
    expect(busy).not.toBeNull();
    await busy;
    expect(busy).toBeNull();
    expect(steps).toBe(2);
  });

  it('a long catch-up gives the page back between slices, and finishes', async () => {
    const r = rig();
    let steps = 0;
    let done = false;
    const p = runInSlices(() => ++steps >= 20, 25, r.clock, r.defer).then(() => (done = true));
    expect(r.queue.length).toBe(1); // handed back after the first slice
    while (r.queue.length) r.queue.shift()!();
    await p;
    expect(done).toBe(true);
    expect(steps).toBe(20);
  });

  it('every slice does at least one step, however small the budget', async () => {
    const r = rig();
    let steps = 0;
    const p = runInSlices(() => ++steps >= 3, 0, r.clock, r.defer);
    while (r.queue.length) r.queue.shift()!();
    await p;
    expect(steps).toBe(3);
  });

  it('a step that throws ends the catch-up instead of leaving it running', async () => {
    let busy: Promise<void> | null = runInSlices(() => {
      throw new Error('boom');
    }, 25)
      .catch(() => undefined)
      .finally(() => {
        busy = null;
      });
    await busy;
    expect(busy).toBeNull();
  });
});
