// The Age of Dragons isn't in the game yet, so this path is never open and
// plays nothing. When it's built, its rivals, hills, moots and titles go
// here: the types say what the sim needs to know.

import type { Path } from '../types';

export const dragons: Path = {
  id: 'dragons',
  name: 'The Age of Dragons',
  stepName: 'tier',
  open: () => false,
  sendOff: () => undefined,
  visit: () => undefined,
  crews: () => [],
  weight: () => 1,
  metal: () => null,
  unfinished: () => null,
  step: () => 0,
  blocker: () => null,
};
