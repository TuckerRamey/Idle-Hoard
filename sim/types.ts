// What the parts of the sim share. The sim plays the real game: every rule
// comes from src/game, and nothing here copies a formula.

import type { MetalId } from '../src/game/data';
import type { GameState } from '../src/game/state';

/** When this kind of player looks at the game. */
export interface Style {
  id: string;
  name: string;
  /** Hours of the day it checks in, in order (days start at midnight). */
  hours: number[];
}

/** One thing worth writing down. */
export interface DiaryLine {
  day: number;
  text: string;
}

/** What is holding a warren back. */
export type Wall = 'strength' | 'size' | 'warren';

export interface Blocker {
  wall: Wall;
  text: string;
}

/** The player's habits, as numbers: how the crews are shared out and when a risk is worth taking. */
export interface Knobs {
  lab: number;
  shrine: number;
  explore: number;
  seams: number;
  wood: number;
  stone: number;
  /** The most danger (deaths per kobold-hour) it will work a seam at. */
  seamDanger: number;
  /** Share of a too-small room's extra kobolds that dig it. */
  digShare: number;
  /** Chance to win it wants before a first raid on a place, and before a repeat. */
  firstOdds: number;
  repeatOdds: number;
  /** What one lost kobold is worth, in hours of work. */
  lossHours: number;
}

export interface Ctx {
  s: GameState;
  now: number;
  /** When this warren started. */
  start: number;
  /** Hours until the next check-in. */
  gap: number;
  style: Style;
  path: Path;
  knobs: Knobs;
  diary: DiaryLine[];
  /** True while trying something out on a copy of the warren. */
  trying: boolean;
  /** Play this warren on until a time (it's here so a skill can use it on a copy). */
  playOn(c: Ctx, until: number): void;
}

/** One part of the game the player knows how to play. */
export interface Skill {
  name: string;
  /** Called at every check-in, with the crowd free to be put anywhere. */
  visit(c: Ctx): void;
}

/**
 * One path (an age). Everything the sim asks about a path is here, so a new
 * age is a new file and nothing else has to know which path is being played.
 */
export interface Path {
  id: string;
  name: string;
  /** Can the next warren be sent down this path? */
  open(s: GameState): boolean;
  /** At the send-off: pick the site, the ancestor and what the line keeps. */
  sendOff(s: GameState): void;
  /** What only this path does at a check-in, before anything else. */
  visit(c: Ctx): void;
  /** Rooms this path wants crewed: how many kobolds each, and whether they come before the dragon's meat. */
  crews(c: Ctx): { room: string; n: number; first?: boolean }[];
  /** How much more this path cares about a kind of work right now (1: as usual). */
  weight(c: Ctx, kind: 'lab' | 'shrine' | 'explore' | 'seams' | 'wood' | 'stone'): number;
  /** The metal to season the dragon's meat with, or null for the best there is. */
  metal(c: Ctx): MetalId | null;
  /** Is there still something this warren should finish before it ends? */
  unfinished(s: GameState): string | null;
  /** How far this path has got, ever (the era, the depth, the tier). */
  step(s: GameState): number;
  stepName: string;
  /** What is stopping it now. */
  blocker(s: GameState): Blocker | null;
}
