import { describe, expect, it } from 'vitest';
import { HoldHeight } from '../src/ui/dom';

/** A stand-in box: its height is its content's, or its min-height if that's taller. */
function box(content: number) {
  const el = {
    content,
    style: { minHeight: '' },
    get offsetHeight() {
      return Math.max(this.content, parseFloat(this.style.minHeight) || 0);
    },
  };
  return el;
}

describe('the boxes above the rooms list', () => {
  it('grow with their content but never shrink back, so the buttons below stay put', () => {
    const el = box(60);
    const h = new HoldHeight(el as unknown as HTMLElement);
    h.hold();
    expect(el.offsetHeight).toBe(60);
    el.content = 80; // a line wraps, or the greens warning shows
    h.hold();
    expect(el.offsetHeight).toBe(80);
    el.content = 60; // and goes away again
    h.hold();
    expect(el.offsetHeight).toBe(80);
  });

  it('shrink back to fit on a reset (a resize, or closing How?)', () => {
    const el = box(90);
    const h = new HoldHeight(el as unknown as HTMLElement);
    h.hold();
    el.content = 50;
    h.reset();
    expect(el.offsetHeight).toBe(50);
    el.content = 70;
    h.hold();
    expect(el.offsetHeight).toBe(70);
  });
});
