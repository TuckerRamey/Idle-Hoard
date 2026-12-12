// The page's entry point: pick the platform (browser or desktop app) first,
// since the desktop app reads its save files before the game starts, then
// start the game.
import { initPlatform } from './platform';

initPlatform()
  .then(() => import('./main'))
  .catch((e: unknown) => console.error('The game failed to start', e));
