// The running game as the rest of the page sees it. main.ts makes the one App
// and hands it to the loop, the cards and the settings and debug tools, so
// none of them keep their own copy of the game (it is replaced when a save is
// loaded, a new run starts or the player starts over).

import type { GameState } from '../game/state';

export interface App {
  /** The game being played. */
  state: GameState;
  /** The game's clock: real time plus whatever the debug speed-up and skips have added. */
  now(): number;
  /** Save now, unless saving is held back (see SaveSlot). */
  save(): void;
  /** Update the tab panels, the top bar and the dragon's evolution card. */
  updatePanels(): void;
  /** Update everything on the page (panels, Chief, chronicle, oddities, tabs), without redrawing the scene. */
  update(): void;
  /** Update everything and redraw the scene. */
  refresh(): void;
  /** Add a chronicle line; `{chief}` becomes the Chief's name. */
  tell(text: string): void;
  /** "First woodcutter" lines for rooms that just got their first worker. */
  firstInRooms(): void;
  /** Redraw the scene on its next frame. */
  invalidateScene(): void;
}
