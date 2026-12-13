import { describe, expect, it } from 'vitest';
import { assign } from '../src/game/economy';
import { advanceTo } from '../src/game/tick';
import { BACKUP_KEY, deserialize, exportSave, importSave, load, SAVE_KEY, serialize, type KeyValueStore } from '../src/game/save';
import { TUNING } from '../src/game/tuning';
import { game, H, T0 } from './helpers';

function memStore(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, get: (k) => data.get(k) ?? null, set: (k, v) => (data.set(k, v), true) };
}

describe('saves', () => {
  it('round-trip a played game exactly', () => {
    const s = game();
    s.newcomer = 'auto';
    s.rooms.den!.size = 200;
    advanceTo(s, T0 + 30 * H);
    const back = deserialize(serialize(s, T0), T0);
    expect(back).toEqual(s);
  });

  it('export and import', () => {
    const s = game();
    s.idle = 3;
    assign(s, 'grove', 2);
    expect(importSave(exportSave(s, T0), T0)).toEqual(s);
  });

  it('an old game starts over, keeping its settings, with a backup', () => {
    const store = memStore();
    const old = JSON.stringify({
      version: 3,
      savedAt: T0,
      state: { chief: { name: 'Old' }, stage: 3, settings: { motion: 'low', goal: false }, res: { copper: 1e6 } },
    });
    store.set(SAVE_KEY, old);
    const r = load(store, T0);
    expect(r.kind).toBe('loaded');
    expect(r.state.chief).toBe(null);
    expect(r.state.res.copper).toBe(0);
    expect(r.state.settings).toEqual({ motion: 'low', goal: false, skew: 0, debugTime: { sped: 0, skipped: 0, since: T0 }, debug: false });
    expect(store.data.get(BACKUP_KEY)).toBe(old);
  });

  it('a version 4 game gets the bigger starting rooms, keeping rooms already bigger', () => {
    const store = memStore();
    const s = game();
    s.rooms.fields!.size = 20;
    s.rooms.grove!.size = 45;
    s.rooms.den!.size = 25;
    const file = JSON.parse(serialize(s, T0));
    file.version = 4;
    store.set(SAVE_KEY, JSON.stringify(file));
    const r = load(store, T0);
    expect(r.kind).toBe('loaded');
    expect(r.state.rooms.fields!.size).toBe(TUNING.roomStart);
    expect(r.state.rooms.grove!.size).toBe(45);
    expect(r.state.rooms.den!.size).toBe(25);
  });

  it('a broken save is kept aside and a new game starts', () => {
    const store = memStore();
    store.set(SAVE_KEY, '{nope');
    expect(load(store, T0).kind).toBe('error');
  });

  it('a save from a newer version is refused, not damaged', () => {
    const store = memStore();
    store.set(SAVE_KEY, JSON.stringify({ version: 99, savedAt: T0, state: {} }));
    expect(load(store, T0).kind).toBe('error');
  });
});
