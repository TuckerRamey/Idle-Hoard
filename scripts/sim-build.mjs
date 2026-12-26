// Builds the sim (sim/) with the game's rules into one folder Node can run.
// The one difference from the game's own build: the sim may use a longer step
// of the rules than 30 seconds (sim/clock.ts says when and why).
import { rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
// its own folder for each sim, so two can run at once
export const OUT = fileURLToPath(new URL(`../node_modules/.cache/idle-hoard-sim/${process.pid}/`, import.meta.url));
process.on('exit', () => rmSync(OUT, { recursive: true, force: true }));

const longSteps = {
  name: 'long-steps',
  transform(code, id) {
    if (!id.replaceAll('\\', '/').endsWith('src/game/tick.ts')) return null;
    const lines = ['const SUBSTEP = 30;', 'const ADVANCE_STEP = 60;'];
    for (const l of lines) if (!code.includes(l)) throw new Error(`src/game/tick.ts no longer has "${l}": fix scripts/sim-build.mjs.`);
    return lines
      .reduce((c, l) => c.replace(l, ''), code)
      .replaceAll('ADVANCE_STEP', 'Math.max(60, globalThis.simStep ?? 30)')
      .replaceAll('SUBSTEP', '(globalThis.simStep ?? 30)');
  },
};

export async function buildSim() {
  await build({
    root,
    configFile: false,
    logLevel: 'error',
    plugins: [longSteps],
    build: {
      ssr: true,
      outDir: OUT,
      emptyOutDir: true,
      minify: false,
      rollupOptions: {
        input: { job: 'sim/job.ts', forGame: 'sim/for-game.ts', facts: 'sim/facts.ts' },
        output: { entryFileNames: '[name].mjs' },
      },
    },
  });
}
