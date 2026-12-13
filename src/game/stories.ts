// Work stories: small, memorable things that happen to kobolds at work. Every
// room with an elder's seat has its own. A story comes once per so many
// worker-hours in its room, so a busy room gets them sooner. While the room's
// seat is empty, the story names the kobold it happened to; it's the only way
// a room gets a named kobold. Each gives a small burst of the room's work.
// Stories never kill.

import { kindOf } from './data';
import { addHistory, fullName, nameKobold, namedIn } from './named';
import type { GameState } from './state';
import { TUNING } from './tuning';
import { pick } from './dice';

export interface Story {
  title: string;
  /** {kobold} is the kobold it happened to. */
  text: string;
  trait: string;
}

/** Who a crowd kobold in each room is, when nobody gets a name. */
export const WORKER: Record<string, string> = {
  den: 'a den digger',
  fields: 'a moss farmer',
  pens: 'a herder',
  grove: 'a mushroom picker',
  quarry: 'a digger in the deep hole',
  expedition: 'an explorer',
  shrine: 'a shaman',
  lab: 'a researcher',
};

export const STORIES: Record<string, Story[]> = {
  den: [
    {
      title: 'Bunkbuilder',
      text: '{kobold} built a bed that sleeps four, stacked. The one on top gets nosebleeds.',
      trait: 'Sleeps upside down',
    },
    { title: 'the Snorer', text: '{kobold} snored so hard a new room fell open behind the wall.', trait: 'Snores like a rockslide' },
    {
      title: 'Pillowhoarder',
      text: '{kobold} was found asleep on forty-one stolen pillows. They had no explanation.',
      trait: 'Collects pillows',
    },
    {
      title: 'Tunnelnose',
      text: '{kobold} followed a smell through the wall and came out in a nicer part of the den.',
      trait: 'Can smell a draught a mile off',
    },
  ],
  fields: [
    {
      title: 'the Mossy',
      text: '{kobold} fell asleep in the moss and woke up with some growing on them. It suits them.',
      trait: 'Has a little moss on one shoulder',
    },
    {
      title: 'Rowcounter',
      text: '{kobold} counted every row of moss. Twice. Then a third time, to be sure.',
      trait: "Can't stop counting things",
    },
    {
      title: 'Greenthumb',
      text: '{kobold} talked to the moss all day. The moss grew faster, possibly to get away.',
      trait: 'Talks to plants',
    },
    {
      title: 'Slugwrangler',
      text: '{kobold} chased a giant slug out of the fields with a spoon. The slug has not been back.',
      trait: 'Never without a spoon',
    },
  ],
  pens: [
    {
      title: 'Goatwhisperer',
      text: "A goat followed {kobold} home from the pens and wouldn't leave. Now it has a bed.",
      trait: 'Followed around by a goat',
    },
    {
      title: 'the Trampled',
      text: '{kobold} got stepped on by everything in the pen, one after another, and got up every time.',
      trait: 'Walks with a limp, proudly',
    },
    {
      title: 'Eggfinder',
      text: "{kobold} found eggs where no egg should be. Nobody knows what laid them. They're delicious.",
      trait: 'Checks every corner for eggs',
    },
    {
      title: 'Ratrider',
      text: '{kobold} rode the biggest cave rat three times around the pen before it noticed.',
      trait: 'Rides anything with legs',
    },
  ],
  grove: [
    { title: 'Capwearer', text: '{kobold} wore a mushroom cap as a hat for a week. It grew a little.', trait: 'Smells of mushrooms' },
    {
      title: 'the Puffed',
      text: '{kobold} stepped on a puffball and walked about in a cloud for an hour, looking pleased.',
      trait: 'Leaves a trail of spores',
    },
    {
      title: 'Stalkclimber',
      text: '{kobold} climbed the tallest mushroom to see the top. The top was more mushroom.',
      trait: 'Climbs anything tall',
    },
    {
      title: 'Rotsniffer',
      text: '{kobold} sniffed out a patch of rot before it spread. Everyone else just smelled mushrooms.',
      trait: 'Sniffs everything twice',
    },
  ],
  quarry: [
    {
      title: 'Echo',
      text: '{kobold} shouted down the deep hole and something shouted back. They shout down every morning now.',
      trait: 'Talks to walls',
    },
    { title: 'Ironjaw', text: '{kobold} bit a rock to see what it was. It was a rock.', trait: 'Missing a tooth' },
    {
      title: 'Ropeless',
      text: '{kobold} forgot the rope and climbed down anyway. And back up. And down again for the rope.',
      trait: 'Never uses a rope',
    },
    { title: 'Stonecounter', text: '{kobold} named every stone they dug up today. There were a lot of stones.', trait: 'Names rocks' },
  ],
  expedition: [
    {
      title: 'the Mapless',
      text: '{kobold} came home by a way nobody else can find. They swear it was a shortcut.',
      trait: 'Draws maps nobody can read',
    },
    {
      title: 'Boothole',
      text: '{kobold} wore a hole through both boots in one trip. They walked home on their hands.',
      trait: 'Always needs new boots',
    },
    {
      title: 'the Long-gone',
      text: '{kobold} was gone three days and came back with nothing but a very good story.',
      trait: 'Tells the same story every night',
    },
    {
      title: 'Snackpacker',
      text: '{kobold} packed nothing but snacks for the trip. It was the best trip anyone had.',
      trait: 'Always has a snack',
    },
  ],
  shrine: [
    {
      title: 'Hummer',
      text: '{kobold} chanted so long they kept humming in their sleep. The copper hummed along.',
      trait: 'Hums all the time',
    },
    {
      title: 'the Shiny',
      text: '{kobold} rubbed the silver so hard they polished their own claws. Everybody wants to see them.',
      trait: 'Has silver claws',
    },
    {
      title: 'Dreamreader',
      text: '{kobold} dreamed of gold and woke up holding some. They are not telling how.',
      trait: 'Talks in their sleep',
    },
    {
      title: 'the Off-key',
      text: "{kobold} sang the chant wrong and it worked better. They've been asked never to learn it properly.",
      trait: 'Sings off-key',
    },
  ],
  lab: [
    {
      title: 'Inkclaw',
      text: '{kobold} copied out every note in the lab by hand. Some of them were shopping lists.',
      trait: 'Ink on every claw',
    },
    {
      title: 'the Sleepless',
      text: '{kobold} stayed up three nights watching a jar. On the fourth night the jar did something.',
      trait: 'Never seems to sleep',
    },
    {
      title: 'Twicetester',
      text: '{kobold} ran every test twice to be sure. Then once more, because the second time felt lucky.',
      trait: 'Checks everything again',
    },
    {
      title: 'Jarlabeler',
      text: '{kobold} labelled every jar in the lab. One of the labels says "do not". Nobody knows what\'s in it.',
      trait: 'Labels everything',
    },
  ],
};

export const STORY_ROOMS = Object.keys(STORIES);

/**
 * Stories for `hours` of work in `room` (worker-hours, already scaled by how
 * well fed they are). `burst` gives a burst of the room's work and returns a
 * note for the line, e.g. "+120 greens".
 */
export function storyStep(state: GameState, room: string, hours: number, t: number, rand: () => number, burst: () => string): string[] {
  const list = STORIES[room] ?? STORIES[kindOf(room)];
  if (!list || !(hours > 0)) return [];
  const acc = (state.stories[room] ?? 0) + hours / TUNING.stories.hours;
  const n = Math.floor(acc);
  state.stories[room] = acc - n;
  const out: string[] = [];
  // a site room (its own id) has its starting room's worker
  const worker = WORKER[room] ?? WORKER[kindOf(room)] ?? 'a kobold';
  for (let i = 0; i < n; i++) {
    const st = pick(list, rand);
    const here = namedIn(state, room);
    let text: string;
    const fresh = nameKobold(state, room, st.title, '', t, rand);
    if (fresh) {
      addHistory(fresh, t, st.text.replaceAll('{kobold}', 'They'));
      fresh.traits.push(st.trait);
      text = `${cap(st.text.replaceAll('{kobold}', worker))} From now on they are ${fullName(fresh)}.`;
    } else if (here.length && rand() < 0.5) {
      const k = pick(here, rand);
      addHistory(k, t, st.text.replaceAll('{kobold}', k.name));
      if (!k.traits.includes(st.trait)) k.traits.push(st.trait);
      text = st.text.replaceAll('{kobold}', fullName(k));
    } else {
      text = cap(st.text.replaceAll('{kobold}', worker));
    }
    const note = burst();
    out.push(note ? `${text} (${note})` : text);
  }
  return out;
}

function cap(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
