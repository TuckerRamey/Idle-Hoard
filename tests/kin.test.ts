import { describe, expect, it } from 'vitest';
import { kinName, mostStoried } from '../src/game/kin';
import { newRun } from '../src/game/legacy';
import { emptySeats, newKobold } from '../src/game/named';
import { normalize } from '../src/game/save';
import { game, T0 } from './helpers';

const DAY = 86_400_000;

/** A game with a named kobold holding the first room seat, with `n` stories. */
function withNamed(name: string, n: number) {
  const s = game();
  const seat = emptySeats(s)[0];
  const k = newKobold(s, name, 'the Singed', seat!, 3);
  for (let i = 0; i < n; i++) k.history.push({ t: T0, text: `Story ${i}.` });
  return { s, k, seat };
}

describe('the ancestor named kobold', () => {
  it('names go down a line', () => {
    expect(kinName('Vix', 1)).toBe('Vix the Younger');
    expect(kinName('Vix', 2)).toBe('Vix the Third');
    expect(kinName('Vix', 12)).toBe('Vix the 13th');
  });

  it('the most storied kobold is kept, and its descendant founds the next warren in the same seat', () => {
    const { s, seat } = withNamed('Vix', 4);
    newKobold(s, 'Grub', '', emptySeats(s)[0]!, 0).history.push({ t: T0, text: 'One.' });
    expect(mostStoried(s)?.name).toBe('Vix');
    const n = newRun(s, T0 + DAY);
    expect(n.legacy.line.at(-1)?.storied).toMatchObject({ name: 'Vix', title: 'the Singed', line: 'Vix', depth: 0 });
    expect(n.named).toHaveLength(1);
    const kin = n.named[0];
    expect([kin!.name, kin!.title, kin!.room, kin!.look, kin!.hours, kin!.elderSince]).toEqual([
      'Vix the Younger',
      "of Vix's line",
      seat,
      3,
      0,
      null,
    ]);
    expect(kin!.history[0]!.text).toContain('Descended from Vix the Singed');
    // and the next generation down
    kin!.history.push({ t: T0, text: 'More.' });
    const n2 = newRun(n, T0 + 2 * DAY);
    expect(n2.named[0]!.name).toBe('Vix the Third');
    expect(n2.named[0]!.kin).toEqual({ line: 'Vix', depth: 2 });
  });

  it('no named kobolds, no kin; a fresh line has none', () => {
    expect(newRun(game(), T0 + DAY).named).toHaveLength(0);
    const { s } = withNamed('Vix', 2);
    s.legacy.hourglass = true;
    s.legacy.ancestor = -1;
    expect(newRun(s, T0 + DAY).named).toHaveLength(0);
  });

  it('joining two lines brings one kobold from each', () => {
    const { s } = withNamed('Vix', 2);
    s.legacy.hourglass = true;
    s.legacy.era = 2;
    s.legacy.gen = 1;
    s.legacy.line = [
      {
        run: 1,
        chief: 'X',
        size: 1,
        days: 1,
        milestones: [],
        points: 1,
        era: 1,
        gen: 3,
        parent: 0,
        storied: { name: 'Grek', title: '', look: 1, room: 'mines', line: 'Grek', depth: 0 },
      },
    ];
    s.legacy.run = 2;
    s.legacy.join = 1;
    const n = newRun(s, T0 + DAY);
    expect(n.named.map((k) => k.name).sort()).toEqual(['Grek the Younger', 'Vix the Younger']);
  });

  it('an Archive keeps the stories; the Line keeps 200 warrens; both survive a save', () => {
    const { s } = withNamed('Vix', 5);
    s.rooms.archive = s.rooms.archive ?? { size: 1 };
    const n = newRun(s, T0 + DAY);
    expect(n.legacy.line.at(-1)?.stories).toEqual([{ name: 'Vix the Singed', lines: ['Story 2.', 'Story 3.', 'Story 4.'] }]);
    n.legacy.line = Array.from({ length: 250 }, (_, i) => ({ ...n.legacy.line[0]!, run: i + 1 }));
    const back = normalize(JSON.parse(JSON.stringify(n)), T0);
    expect(back.legacy.line).toHaveLength(200);
    expect(back.legacy.line.at(-1)?.storied?.name).toBe('Vix');
    expect(back.legacy.line.at(-1)?.stories?.[0]!.lines).toHaveLength(3);
    expect(back.named[0]!.kin).toEqual({ line: 'Vix', depth: 1 });
  });
});
