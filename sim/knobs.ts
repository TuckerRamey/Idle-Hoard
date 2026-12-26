// The player's habits. These are sensible picks by hand. A search over the
// first 13 days of five warrens tried a dozen other settings, and none did
// better than these by more than luck.

import type { Knobs } from './types';

export const KNOBS: Knobs = {
  lab: 2,
  shrine: 1.5,
  explore: 1.5,
  seams: 3,
  wood: 1,
  stone: 1,
  seamDanger: 0.02,
  digShare: 0.5,
  firstOdds: 0.7,
  repeatOdds: 0.9,
  lossHours: 20,
};
