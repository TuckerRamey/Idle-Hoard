// The job splits the assignment sim compares, and the settings it runs them
// with. A split is a set of weights: after the essentials (enough greens for
// everyone, enough meat for the dragon and diggers on the den when it's nearly
// out of beds, unless `essentials` is off), the rest of the warren is shared
// out between the jobs in proportion to the weights.

/** Every job a kobold can be given in the sim, in the order the report lists them. */
export const JOBS = ['fields', 'pens', 'grove', 'quarry', 'expedition', 'lab', 'shrine', 'mining', 'digging', 'raiding'] as const;
export type Job = (typeof JOBS)[number];

/** The jobs that are a room in the warren, and the room each one is. */
export const ROOM_JOBS = ['fields', 'pens', 'grove', 'quarry', 'expedition', 'lab', 'shrine'] as const satisfies readonly Job[];
export type RoomJob = (typeof ROOM_JOBS)[number];

export function isRoomJob(job: Job): job is RoomJob {
  return (ROOM_JOBS as readonly Job[]).includes(job);
}

export type Weights = Partial<Record<Job, number>>;

export interface Split {
  id: string;
  name: string;
  description: string;
  /**
   * 'split': everyone is pulled back and shared out by the weights at every check-in.
   * 'game': everyone is pulled back and placed one by one by the game's own "where needed"
   * (what newcomers set to Auto do); the raiding weight (a share of the warren, 0 to 1) is
   * kept home for raids, and the other weights are ignored.
   */
  mode: 'split' | 'game';
  weights: Weights;
  /**
   * Before sharing out the rest: enough field kobolds for everyone's greens, enough herders
   * for the dragon's meat, and diggers on the den while it's nearly out of beds.
   */
  essentials: boolean;
}

export interface Settings {
  /** Game days each split plays. */
  days: number;
  /** Seed for the game's dice. Every split starts from the same one. */
  seed: number;
  /** Minutes between the player's check-ins. */
  everyMinutes: number;
  /** Diggers a full room keeps beyond its working spots, while wood and stone last. */
  diggersPerFullRoom: number;
  /** Diggers the essentials put on the den while it's nearly out of beds. */
  denDiggers: number;
  /** Discoveries more dangerous than this (deaths per kobold-hour) get no miners. */
  maxDanger: number;
  /** Smallest raiding party sent, and the win chance a raid needs. */
  minRaiders: number;
  minRaidOdds: number;
}

export interface SimConfig {
  settings: Settings;
  splits: Split[];
}

export const DEFAULT_SETTINGS: Settings = {
  days: 7,
  seed: 7,
  everyMinutes: 30,
  diggersPerFullRoom: 2,
  denDiggers: 2,
  maxDanger: 0.02,
  minRaiders: 5,
  minRaidOdds: 0.8,
};

/** The report has one color per split, so this many at most. */
export const MAX_SPLITS = 8;

export const PRESETS: Split[] = [
  {
    id: 'game-default',
    name: 'Game default',
    description: 'The game\'s own "where needed" (Auto) places everyone; 10% kept home for raids.',
    mode: 'game',
    weights: { raiding: 0.1 },
    essentials: true,
  },
  {
    id: 'balanced',
    name: 'Balanced',
    description: 'Every job gets an even share after food and meat.',
    mode: 'split',
    weights: { grove: 1, quarry: 1, expedition: 1, lab: 1, shrine: 1, mining: 1, digging: 1, raiding: 1 },
    essentials: true,
  },
  {
    id: 'gathering',
    name: 'Mostly gathering',
    description: 'Most go to wood and stone, a few to everything else.',
    mode: 'split',
    weights: { grove: 4, quarry: 4, expedition: 1, lab: 1, shrine: 1, mining: 1, digging: 1, raiding: 1 },
    essentials: true,
  },
  {
    id: 'research',
    name: 'Mostly research',
    description: 'Most go to the laboratory, a few to everything else.',
    mode: 'split',
    weights: { grove: 1, quarry: 1, expedition: 1, lab: 6, shrine: 1, mining: 1, digging: 1, raiding: 1 },
    essentials: true,
  },
  {
    id: 'exploring',
    name: 'Mostly exploring and mining',
    description: 'Most go out exploring and onto discoveries.',
    mode: 'split',
    weights: { grove: 1, quarry: 1, expedition: 4, lab: 1, shrine: 1, mining: 4, digging: 1, raiding: 1 },
    essentials: true,
  },
  {
    id: 'raiding',
    name: 'Mostly raiding',
    description: 'Most wait at home to go raiding with the dragon.',
    mode: 'split',
    weights: { grove: 1, quarry: 1, expedition: 1, lab: 1, shrine: 1, mining: 1, digging: 1, raiding: 6 },
    essentials: true,
  },
  {
    id: 'digging',
    name: 'Mostly digging',
    description: 'Most dig the den and lair bigger, for more beds and a bigger dragon.',
    mode: 'split',
    weights: { grove: 2, quarry: 2, expedition: 1, lab: 1, shrine: 1, mining: 1, digging: 6, raiding: 1 },
    essentials: true,
  },
];

/**
 * Read the config file's text. Anything left out takes the default: no
 * `splits` means the presets, and a split can name a preset by id to use it
 * as is. Throws an Error that says what's wrong.
 */
export function parseConfig(text: string | null): SimConfig {
  const raw: unknown = text === null || text.trim() === '' ? {} : JSON.parse(text);
  if (!isObject(raw)) throw new Error('The config file must hold a JSON object.');
  const settings = parseSettings(raw.settings ?? {});
  const list = raw.splits ?? PRESETS.map((p) => p.id);
  if (!Array.isArray(list) || list.length === 0) throw new Error('"splits" must be a list of preset ids or split objects.');
  const splits = list.map((x, i) => parseSplit(x, i));
  if (splits.length > MAX_SPLITS) throw new Error(`At most ${MAX_SPLITS} splits can be compared at once (there are ${splits.length}).`);
  const ids = new Set<string>();
  for (const s of splits) {
    if (ids.has(s.id)) throw new Error(`Two splits share the id "${s.id}".`);
    ids.add(s.id);
  }
  return { settings, splits };
}

/** Settings from the command line or the config file, checked. */
export function parseSettings(raw: unknown, base: Settings = DEFAULT_SETTINGS): Settings {
  if (!isObject(raw)) throw new Error('"settings" must be an object.');
  const out: Settings = { ...base };
  for (const [key, value] of Object.entries(raw)) {
    if (!(key in base)) throw new Error(`Unknown setting "${key}". Known settings: ${Object.keys(base).join(', ')}.`);
    const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
    if (typeof n !== 'number' || !Number.isFinite(n)) throw new Error(`Setting "${key}" must be a number.`);
    out[key as keyof Settings] = n;
  }
  if (!(out.days > 0) || out.days > 365) throw new Error('"days" must be more than 0 and at most 365.');
  if (!Number.isInteger(out.seed)) throw new Error('"seed" must be a whole number.');
  if (!(out.everyMinutes >= 1) || out.everyMinutes > 24 * 60) throw new Error('"everyMinutes" must be from 1 to 1440.');
  for (const key of ['diggersPerFullRoom', 'denDiggers'] as const)
    if (out[key] < 0 || !Number.isInteger(out[key])) throw new Error(`"${key}" must be a whole number, 0 or more.`);
  if (out.maxDanger < 0) throw new Error('"maxDanger" must be 0 or more.');
  if (out.minRaiders < 1 || !Number.isInteger(out.minRaiders)) throw new Error('"minRaiders" must be a whole number, 1 or more.');
  if (out.minRaidOdds < 0 || out.minRaidOdds > 1) throw new Error('"minRaidOdds" must be from 0 to 1.');
  return out;
}

function parseSplit(raw: unknown, i: number): Split {
  if (typeof raw === 'string') {
    const preset = PRESETS.find((p) => p.id === raw);
    if (!preset) throw new Error(`No preset split called "${raw}". Presets: ${PRESETS.map((p) => p.id).join(', ')}.`);
    return structuredClone(preset);
  }
  const where = `Split ${i + 1}`;
  if (!isObject(raw)) throw new Error(`${where} must be a preset id or an object.`);
  const name = raw.name;
  if (typeof name !== 'string' || !name.trim()) throw new Error(`${where} needs a "name".`);
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : slug(name);
  const mode = raw.mode ?? 'split';
  if (mode !== 'split' && mode !== 'game') throw new Error(`${where} ("${name}"): "mode" must be "split" or "game".`);
  const weights: Weights = {};
  const w = raw.weights ?? {};
  if (!isObject(w)) throw new Error(`${where} ("${name}"): "weights" must be an object.`);
  for (const [job, value] of Object.entries(w)) {
    if (!(JOBS as readonly string[]).includes(job))
      throw new Error(`${where} ("${name}"): unknown job "${job}". Jobs: ${JOBS.join(', ')}.`);
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0)
      throw new Error(`${where} ("${name}"): the weight for "${job}" must be a number, 0 or more.`);
    weights[job as Job] = value;
  }
  if (mode === 'game' && (weights.raiding ?? 0) > 1)
    throw new Error(`${where} ("${name}"): in game mode "raiding" is a share of the warren, from 0 to 1.`);
  if (mode === 'split' && !Object.values(weights).some((v) => v > 0))
    throw new Error(`${where} ("${name}"): give at least one job a weight above 0.`);
  const essentials = raw.essentials ?? true;
  if (typeof essentials !== 'boolean') throw new Error(`${where} ("${name}"): "essentials" must be true or false.`);
  const description = typeof raw.description === 'string' ? raw.description : 'Your own split.';
  return { id, name: name.trim(), description, mode, weights, essentials };
}

function slug(s: string): string {
  return (
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'split'
  );
}

function isObject(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}
