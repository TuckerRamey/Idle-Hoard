// The desktop app (Tauri). Saves are real files in the app's data folder,
// written by the app's own Rust commands (src-tauri/src/lib.rs), which also
// keep rolling backups. Page code never names a path: it can only ask for
// one of the game's own save slots, or open the native Save / Open windows.
//
// The game's save store is synchronous, so every slot is read once before
// the game starts and kept in memory; writes go to disk in the background,
// one at a time, newest value wins.

import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { KeyValueStore } from './game/save';
import type { Platform } from './platform';

interface DesktopSettings {
  alwaysOnTop: boolean;
}

export async function desktopPlatform(): Promise<Platform> {
  const slots = await invoke<Record<string, string>>('load_slots');
  const settings = await invoke<DesktopSettings>('get_settings');
  const mem = new Map<string, string>(Object.entries(slots));
  const pending = new Map<string, string>();
  let writing: Promise<void> | null = null;
  let onError: (why: string) => void = () => {};

  /** Write everything pending, one slot at a time. */
  function drain(): Promise<void> {
    if (writing) return writing;
    writing = (async () => {
      while (pending.size) {
        const [key, value] = pending.entries().next().value as [string, string];
        pending.delete(key);
        try {
          await invoke('write_slot', { key, value });
        } catch (e) {
          onError(String(e));
        }
      }
    })().finally(() => {
      writing = null;
      // a save that came in just as the last write finished
      if (pending.size) void drain();
    });
    return writing;
  }

  const store: KeyValueStore = {
    // the app's Rust side keeps rolling and daily backups of every save
    keepsBackups: true,
    get: (key) => mem.get(key) ?? null,
    set(key, value) {
      mem.set(key, value);
      pending.set(key, value);
      void drain();
      return true;
    },
  };

  return {
    desktop: true,
    store,
    onSaveError(cb) {
      onError = cb;
    },
    exportToFile: (text, name) => invoke<boolean>('export_save', { text, name }),
    importFromFile: () => invoke<string | null>('import_save'),
    openSaveFolder: () => invoke('open_save_folder'),
    alwaysOnTop: {
      get: () => settings.alwaysOnTop,
      async set(on) {
        try {
          await invoke('set_always_on_top', { on });
          settings.alwaysOnTop = on;
          return true;
        } catch (e) {
          console.error(e);
          return false;
        }
      },
    },
    beforeClose(save) {
      // the app holds the window open until the game has saved and the writes have reached the disk
      const close = async () => {
        try {
          save();
          await drain();
        } finally {
          await invoke('close_now');
        }
      };
      void listen('close-requested', () => {
        close().catch((e: unknown) => console.error('Closing failed', e));
      });
    },
  };
}
