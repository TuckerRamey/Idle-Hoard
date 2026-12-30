// How finely the game's clock runs. The game steps its rules every 30 seconds
// of game time. The rules all take the length of a step, so the sim can use
// longer steps to go faster (scripts/sim.mjs lets it, in the sim's own build
// only). `--exact` keeps the game's own steps, to check the short cut against.

const g = globalThis as { simStep?: number };

/** Seconds of game time in one step of the rules (undefined: the game's own). */
export function setStep(seconds: number | undefined) {
  g.simStep = seconds;
}

/** Do something with a coarser clock (for trying things out on a copy). */
export function coarsely<T>(what: () => T): T {
  const before = g.simStep;
  if (before) g.simStep = 300;
  try {
    return what();
  } finally {
    g.simStep = before;
  }
}
