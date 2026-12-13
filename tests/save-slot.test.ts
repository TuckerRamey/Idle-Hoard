import { describe, expect, it } from 'vitest';
import { load, SAVE_KEY, savedAtOf, serialize, UNREADABLE_KEY, type KeyValueStore } from '../src/game/save';
import { BROWSER_BACKUP_EVERY_MS, BROWSER_BACKUP_KEYS, SaveSlot } from '../src/game/save-slot';
import { game, T0 } from './helpers';

const MIN = 60_000;

/** A store like localStorage, shared by every "tab" made from it. */
function memStore(opts: { keepsBackups?: boolean; limit?: number } = {}): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  const size = () => [...data.values()].reduce((n, v) => n + v.length, 0);
  return {
    data,
    keepsBackups: opts.keepsBackups,
    get: (k) => data.get(k) ?? null,
    set(k, v) {
      const before = data.get(k);
      data.set(k, v);
      if (opts.limit !== undefined && size() > opts.limit) {
        if (before === undefined) data.delete(k);
        else data.set(k, before);
        return false;
      }
      return true;
    },
    remove: (k) => void data.delete(k),
  };
}

/** Open the game in a new tab: load, then make that tab's save slot. */
function openTab(store: KeyValueStore, now = T0) {
  const loaded = load(store, now);
  return { loaded, slot: new SaveSlot(store, loaded) };
}

describe('save slot', () => {
  it('reads when a save was written without parsing it', () => {
    expect(savedAtOf(serialize(game(), T0))).toBe(T0);
    expect(savedAtOf('{nope')).toBe(null);
    expect(savedAtOf(null)).toBe(null);
  });

  it('saves a new game and keeps saving it', () => {
    const store = memStore();
    const { slot } = openTab(store);
    expect(slot.write(game(), T0)).toBe('saved');
    expect(slot.write(game(), T0 + MIN)).toBe('saved');
    expect(savedAtOf(store.get(SAVE_KEY))).toBe(T0 + MIN);
  });

  it('never saves over an unreadable save until the player says so', () => {
    const store = memStore();
    store.set(SAVE_KEY, '{nope');
    const { loaded, slot } = openTab(store);
    expect(loaded.kind).toBe('error');
    expect(slot.holding).toBe('unreadable');
    expect(slot.write(loaded.state, T0)).toBe('unreadable');
    expect(store.get(SAVE_KEY)).toBe('{nope');
    expect(store.get(UNREADABLE_KEY)).toBe('{nope');
    slot.release();
    expect(slot.write(loaded.state, T0)).toBe('saved');
    expect(savedAtOf(store.get(SAVE_KEY))).toBe(T0);
  });

  it('never saves over a save from a newer version', () => {
    const store = memStore();
    const newer = JSON.stringify({ version: 99, savedAt: T0, state: {} });
    store.set(SAVE_KEY, newer);
    const { loaded, slot } = openTab(store);
    expect(loaded.kind === 'error' && loaded.newer).toBe(true);
    expect(slot.write(loaded.state, T0 + MIN)).toBe('newer');
    expect(store.get(SAVE_KEY)).toBe(newer);
  });

  it("stops saving in a tab once another tab has saved, so it can't undo that tab's progress", () => {
    const store = memStore();
    openTab(store).slot.write(game(), T0);
    const a = openTab(store, T0 + MIN);
    const b = openTab(store, T0 + MIN);
    expect(a.slot.write(a.loaded.state, T0 + 2 * MIN)).toBe('saved');
    const bWrote = b.slot.write(b.loaded.state, T0 + 3 * MIN);
    expect(bWrote).toBe('other-tab');
    expect(savedAtOf(store.get(SAVE_KEY))).toBe(T0 + 2 * MIN);
    // the player chose this tab's game: it saves again
    b.slot.release();
    expect(b.slot.write(b.loaded.state, T0 + 3 * MIN)).toBe('saved');
    // and now the first tab is the one that stops
    expect(a.slot.write(a.loaded.state, T0 + 4 * MIN)).toBe('other-tab');
  });

  it("notices another tab's save as it happens, but not its own", () => {
    const store = memStore();
    const a = openTab(store);
    const b = openTab(store);
    a.slot.write(a.loaded.state, T0);
    expect(a.slot.noticeWrite(store.get(SAVE_KEY))).toBe(false);
    expect(b.slot.noticeWrite(store.get(SAVE_KEY))).toBe(true);
    expect(b.slot.holding).toBe('other-tab');
  });

  it('two saves in the same millisecond still look newer to other tabs', () => {
    const store = memStore();
    const a = openTab(store);
    a.slot.write(a.loaded.state, T0);
    a.slot.write(a.loaded.state, T0);
    expect(savedAtOf(store.get(SAVE_KEY))).toBe(T0 + 1);
  });

  it('keeps 3 rolling browser backups, at least 10 minutes apart', () => {
    const store = memStore();
    const { slot } = openTab(store);
    const s = game();
    // a save every minute for an hour
    for (let m = 0; m <= 60; m++) slot.write(s, T0 + m * MIN);
    const ats = BROWSER_BACKUP_KEYS.map((k) => savedAtOf(store.get(k)));
    expect(ats.every((at) => at !== null)).toBe(true);
    const [b1, b2, b3] = ats as number[];
    expect(b1).toBeGreaterThan(b2!);
    expect(b2).toBeGreaterThan(b3!);
    expect(b1! - b2!).toBeGreaterThanOrEqual(BROWSER_BACKUP_EVERY_MS);
    expect(b2! - b3!).toBeGreaterThanOrEqual(BROWSER_BACKUP_EVERY_MS);
    expect(slot.newestBackup()).toBe(store.get(BROWSER_BACKUP_KEYS[0]));
  });

  it('keeps no backups of its own where the store keeps them (the desktop app)', () => {
    const store = memStore({ keepsBackups: true });
    const { slot } = openTab(store);
    for (let m = 0; m <= 30; m++) slot.write(game(), T0 + m * MIN);
    expect(BROWSER_BACKUP_KEYS.some((k) => store.data.has(k))).toBe(false);
    expect(slot.newestBackup()).toBe(null);
  });

  it('drops backups rather than let them crowd out the save itself', () => {
    const one = serialize(game(), T0).length;
    // room for the save and a little more, not for a backup too
    const store = memStore({ limit: one * 1.5 });
    const { slot } = openTab(store);
    expect(slot.write(game(), T0)).toBe('saved');
    expect(slot.write(game(), T0 + 20 * MIN)).toBe('saved');
    expect(BROWSER_BACKUP_KEYS.some((k) => store.data.has(k))).toBe(false);
    expect(slot.write(game(), T0 + 40 * MIN)).toBe('saved');
  });

  it('a newest backup loads like any save', () => {
    const store = memStore();
    const { slot } = openTab(store);
    const s = game();
    s.idle = 7;
    slot.write(s, T0);
    slot.write(game(), T0 + 20 * MIN);
    const text = slot.newestBackup();
    expect(text).not.toBe(null);
    store.set(SAVE_KEY, text!);
    const back = load(store, T0 + 20 * MIN);
    expect(back.kind === 'loaded' && back.state.idle).toBe(7);
  });
});
