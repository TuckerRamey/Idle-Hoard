// The whole page started in happy-dom: the first visit, founding a warren,
// tabs that only update while open, and a save that can't be read.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newRunInDepths } from '../../src/game/legacy';
import { serialize } from '../../src/game/save';
import { game } from '../helpers';
import { freshPage } from './page';

// happy-dom has no canvas drawing, and the scene isn't under test here
vi.mock('../../src/render/renderer', () => ({
  Renderer: class {
    draws = 0;
    chatter = { spoken: 0 };
    invalidate() {}
    start() {}
    stop() {}
    fit() {}
  },
}));

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => {
  const el = document.querySelector<T>(sel);
  if (!el) throw new Error(`No ${sel} on the page`);
  return el;
};

async function boot() {
  await import('../../src/main');
}

function found(name = 'Snik') {
  $<HTMLInputElement>('#chief-name').value = name;
  $<HTMLFormElement>('#chief-form').requestSubmit();
}

function tab(name: string) {
  const b = [...document.querySelectorAll<HTMLButtonElement>('#tabs button.tab')].find((x) => x.textContent === name);
  if (!b) throw new Error(`No ${name} tab`);
  return b;
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-12T12:00:00Z') });
  vi.resetModules();
  freshPage();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('starting the game', () => {
  it('a first visit asks who found the egg, with no tabs yet', async () => {
    await boot();
    expect($('#chief-create').hidden).toBe(false);
    expect($('#tabs').hidden).toBe(true);
  });

  it('naming the Chief starts the warren on the Rooms tab, and saves it', async () => {
    await boot();
    found('Grek');
    expect($('#chief-create').hidden).toBe(true);
    expect($('#tabs').hidden).toBe(false);
    expect(tab('Rooms').getAttribute('aria-selected')).toBe('true');
    expect($('#rooms').children.length).toBeGreaterThan(0);
    expect(localStorage.getItem('idle-hoard.save')).toContain('"name":"Grek"');
  });

  it('a hidden tab is only filled in once it is opened', async () => {
    await boot();
    found();
    vi.advanceTimersByTime(5_000);
    expect($('#named-line').textContent).toBe('');
    tab('Kobolds').click();
    expect($('#named-line').textContent).not.toBe('');
  });

  it('a save from a newer version is held, not overwritten', async () => {
    const newer = JSON.stringify({ version: 999, savedAt: Date.now(), state: {} });
    localStorage.setItem('idle-hoard.save', newer);
    await boot();
    expect($('#save-hold').hidden).toBe(false);
    found();
    vi.advanceTimersByTime(120_000);
    expect(localStorage.getItem('idle-hoard.save')).toBe(newer);
  });
});

describe('the Kogoat takes us home', () => {
  it('opens the send-off with home picked, and ends nothing by itself', async () => {
    const s = newRunInDepths(game(), Date.now(), 2);
    s.chief = { name: 'Snik' };
    s.legacy.nextSite = 'depths';
    s.legacy.kogoat.evolution = 6;
    s.legacy.kogoat.foundRun = 1;
    localStorage.setItem('idle-hoard.save', serialize(s, Date.now()));
    // happy-dom has no Option constructor
    vi.stubGlobal('Option', function (text: string, value: string) {
      return Object.assign(document.createElement('option'), { textContent: text, value });
    });
    await boot();
    tab('Expeditions').click();
    expect($('#down-box').hidden).toBe(false);
    $('#take-home').click();
    expect(tab('Lineage').getAttribute('aria-selected')).toBe('true');
    expect($('#site-box').hidden).toBe(false);
    expect($<HTMLSelectElement>('#site-pick').value).toBe('old-cave');
    const saved = JSON.parse(localStorage.getItem('idle-hoard.save')!).state.legacy;
    expect([saved.site, saved.nextSite]).toEqual(['depths', 'old-cave']);
  });
});

describe('the debug tools switch', () => {
  it('hides the debug tools in a player build until the switch turns them on, and remembers it', async () => {
    vi.stubEnv('DEV', false);
    try {
      await boot();
      found();
      expect($('#debug-tools').hidden).toBe(true);
      expect($('#debug-toggle').textContent).toBe('Debug tools: hidden');
      $('#debug-toggle').click();
      expect($('#debug-tools').hidden).toBe(false);
      expect($('#debug-toggle').textContent).toBe('Debug tools: shown');
      expect(localStorage.getItem('idle-hoard.save')).toContain('"debug":true');
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
