// Where the game's own save is written, and when it must not be.
//
// Three things can make an autosave do harm, so the slot holds saving back:
// - the stored save couldn't be read, or is from a newer version of the game:
//   saving would replace it with the new game this tab started instead;
// - another tab (or window) has saved since this one last did: saving would
//   undo that tab's progress.
// The player decides what happens next (see main.ts). Where the store keeps
// no backups of its own (a browser's localStorage), the slot also keeps a few
// rolling copies of older saves.

import { nth } from './dice';
import { savedAtOf, serialize, SAVE_KEY, type KeyValueStore, type LoadResult } from './save';
import type { GameState } from './state';

/** The browser's rolling backups, newest first. */
export const BROWSER_BACKUP_KEYS = ['idle-hoard.save.auto.1', 'idle-hoard.save.auto.2', 'idle-hoard.save.auto.3'] as const;
/** At least this long between two browser backups, so they reach back a while. */
export const BROWSER_BACKUP_EVERY_MS = 10 * 60_000;

/** Why saving is held back: the save in the store couldn't be read, is newer, or another tab wrote it. */
export type HoldReason = 'unreadable' | 'newer' | 'other-tab';

export type WriteResult = 'saved' | 'failed' | HoldReason;

export class SaveSlot {
  private held: HoldReason | null;
  /** `savedAt` of the save this tab last loaded or wrote; null when the store had none. */
  private known: number | null;

  constructor(
    private readonly store: KeyValueStore,
    loaded: LoadResult,
  ) {
    this.held = loaded.kind === 'error' ? (loaded.newer ? 'newer' : 'unreadable') : null;
    this.known = loaded.kind === 'loaded' ? loaded.savedAt : null;
  }

  /** Why saving is held back, or null when saves go through. */
  get holding(): HoldReason | null {
    return this.held;
  }

  /** The player chose to save over what's stored (start a new game anyway, load a save, start over). */
  release(): void {
    this.held = null;
    this.known = savedAtOf(this.store.get(SAVE_KEY));
  }

  /**
   * Another tab wrote `text` to the save (the browser's storage event). True
   * if that means this tab must stop saving; false if it was this tab's own
   * save, or saving is already held.
   */
  noticeWrite(text: string | null): boolean {
    if (this.held || text === null || savedAtOf(text) === this.known) return false;
    this.held = 'other-tab';
    return true;
  }

  /** Save the game, unless saving is held back. */
  write(state: GameState, now: number): WriteResult {
    if (this.held) return this.held;
    const old = this.store.get(SAVE_KEY);
    const oldAt = savedAtOf(old);
    // something else saved since this tab last did: stop, rather than undo its progress
    if (old !== null && oldAt !== this.known) {
      this.held = 'other-tab';
      return this.held;
    }
    // a save a few ms after the last one must still look newer to other tabs
    const at = Math.max(now, (this.known ?? 0) + 1);
    if (!this.store.set(SAVE_KEY, serialize(state, at))) return 'failed';
    this.known = at;
    if (old !== null && oldAt !== null) this.backUp(old, oldAt);
    return 'saved';
  }

  /** The newest browser backup's text, or null when there is none (or the store keeps its own). */
  newestBackup(): string | null {
    if (this.store.keepsBackups) return null;
    return this.store.get(BROWSER_BACKUP_KEYS[0]);
  }

  /** Keep `old` (the save just replaced) as the newest backup, if the newest is old enough. */
  private backUp(old: string, oldAt: number) {
    if (this.store.keepsBackups) return;
    const newestAt = savedAtOf(this.store.get(BROWSER_BACKUP_KEYS[0]));
    if (newestAt !== null && oldAt - newestAt < BROWSER_BACKUP_EVERY_MS) return;
    const keys = BROWSER_BACKUP_KEYS;
    // each copy moves one place older: auto.2 to auto.3, then auto.1 to auto.2
    for (let i = keys.length - 1; i > 0; i--) {
      const from = nth(keys, i - 1);
      const to = nth(keys, i);
      const prev = this.store.get(from);
      if (prev !== null && !this.store.set(to, prev)) this.store.remove?.(to);
    }
    // a backup must never crowd out the save itself: if there's no room, drop the oldest copies
    if (!this.store.set(keys[0], old)) for (const k of keys) this.store.remove?.(k);
  }
}
