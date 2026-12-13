// The page's lines built as data and elements: icons, numbers, the dig line,
// the chronicle's row keys and the Lineage status line.

import { describe, expect, it } from 'vitest';
import { digKey, roomSize, spare } from '../../src/game/rooms';
import { keyed } from '../../src/ui/chronicle';
import { icon } from '../../src/ui/icons';
import { heirloomRows, lineageLine } from '../../src/ui/lineage-view';
import { partsText, setParts } from '../../src/ui/rich';
import { digLine } from '../../src/ui/room-lines';
import { game } from '../helpers';

describe('icons and lines with numbers in them', () => {
  it('an icon is an SVG element with a readable label', () => {
    const svg = icon('wood');
    expect(svg.namespaceURI).toBe('http://www.w3.org/2000/svg');
    expect(svg.getAttribute('aria-label')).toBe('wood');
    expect(svg.querySelectorAll('rect').length).toBeGreaterThan(10);
  });

  it('setParts builds text, numbers and icons as elements, and leaves them alone when nothing changed', () => {
    const el = document.createElement('div');
    setParts(el, [{ num: '3', icon: 'wood' }, ' per pace']);
    expect(el.querySelector('.num')?.textContent).toContain('3');
    expect(el.querySelector('svg')).not.toBeNull();
    const first = el.firstChild;
    setParts(el, [{ num: '3', icon: 'wood' }, ' per pace']);
    expect(el.firstChild).toBe(first);
    setParts(el, []);
    expect(el.childNodes.length).toBe(0);
  });

  it('text that looks like markup stays text', () => {
    const el = document.createElement('div');
    setParts(el, ['<img src=x onerror=alert(1)>']);
    expect(el.querySelector('img')).toBeNull();
    expect(el.textContent).toBe('<img src=x onerror=alert(1)>');
  });
});

describe('the dig line', () => {
  const room = 'fields';

  it('is empty for a room with no room to grow', () => {
    expect(digLine(game(), room, roomSize(game(), room), 0)).toEqual([]);
  });

  it('says digging stopped, and on what, when the wood runs out', () => {
    const s = game();
    s.res.wood = 0;
    s.res.stone = 1e9;
    expect(partsText(digLine(s, room, roomSize(s, room), 1))).toBe('Digging stopped: out of wood mushroom wood.');
  });

  it('gives the speed and cost, and the dig crew when there is one', () => {
    const s = game();
    s.res.wood = 1e9;
    s.res.stone = 1e9;
    s.crews[digKey(room)] = 2;
    const text = partsText(digLine(s, room, roomSize(s, room), Math.max(1, spare(s, room))));
    expect(text).toMatch(/paces\/h · \S+ wood \S+ stone per pace/);
    expect(text).toMatch(/· ⛏ 2 in the dig crew$/);
  });
});

describe('the chronicle', () => {
  it('gives each line its own key, even when the same line comes twice at once', () => {
    const rows = keyed([
      { t: 1, text: 'A' },
      { t: 1, text: 'A' },
      { t: 2, text: 'B' },
    ]);
    expect(new Set(rows.map((r) => r.key)).size).toBe(3);
    expect(keyed([{ t: 1, text: 'A' }])[0]?.key).toBe(rows[0]?.key);
  });
});

describe('Lineage', () => {
  it('a first warren says run 1 and shows where the first heirloom comes from', () => {
    const s = game();
    expect(lineageLine(s)).toMatch(/^Run 1, /);
    expect(lineageLine(s)).not.toContain('undefined');
    expect(heirloomRows(s).map((r) => r.id)).toEqual(['none']);
  });
});
