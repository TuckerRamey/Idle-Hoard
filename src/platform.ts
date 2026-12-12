// Where the game runs: a browser tab (GitHub Pages, itch.io's page, a file),
// or the desktop app (Tauri). The game code asks this module for its save
// store and the few things only the desktop app can do; the browser build
// never loads the desktop code.

import { browserStore, type KeyValueStore } from './game/save';

export interface Platform {
  /** True in the desktop app. */
  desktop: boolean;
  /** Where saves are kept: localStorage in a browser, files in the desktop app. */
  store: KeyValueStore;
  /** Called when a save that was queued fails later (the desktop app writes in the background). */
  onSaveError(cb: (why: string) => void): void;
  /** Desktop only: write a save through a native "Save as" window. True if it was written. */
  exportToFile?(text: string, name: string): Promise<boolean>;
  /** Desktop only: pick a save file through a native "Open" window. Null if none was picked. */
  importFromFile?(): Promise<string | null>;
  /** Desktop only: open the folder the saves and backups live in. */
  openSaveFolder?(): Promise<void>;
  /** Desktop only: keep the window above other windows. */
  alwaysOnTop?: { get(): boolean; set(on: boolean): Promise<boolean> };
  /** Desktop only: run `save` (and wait for it to reach the disk) before the window closes. */
  beforeClose?(save: () => void): void;
}

const web: Platform = {
  desktop: false,
  store: browserStore,
  onSaveError() {},
};

export let platform: Platform = web;

/** Pick the platform. The desktop code is only loaded inside the desktop app. */
export async function initPlatform(): Promise<void> {
  if (!('__TAURI_INTERNALS__' in globalThis)) return;
  try {
    const { desktopPlatform } = await import('./desktop');
    platform = await desktopPlatform();
  } catch (e) {
    // the app's file store couldn't start: play on with the webview's own storage rather than not at all
    console.error('Desktop saves unavailable, using browser storage', e);
  }
}
