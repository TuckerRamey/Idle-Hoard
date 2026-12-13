// The card shown when saving is held back (see SaveSlot): the stored save
// couldn't be read or is from a newer version, or another tab saved after
// this one. The player chooses what happens to it.

import { SAVE_KEY, type LoadResult } from '../game/save';
import type { HoldReason, SaveSlot } from '../game/save-slot';
import { $, asyncHandler, confirmTap } from './dom';

interface HoldText {
  title: string;
  text: string;
  keep: string;
  go: string;
}

export class SaveHoldCard {
  private el = $('#save-hold');
  private title = $('#save-hold-title');
  private text = $('#save-hold-text');
  private keep = $<HTMLButtonElement>('#save-hold-keep');
  private go = $<HTMLButtonElement>('#save-hold-go');
  private readonly texts: Record<HoldReason, HoldText>;

  constructor(
    private readonly slot: SaveSlot,
    loaded: LoadResult,
    actions: {
      /** Save the game (once the player has chosen to save over what's stored). */
      save(): void;
      /** Offer `text` as a file. */
      download(text: string, name: string): Promise<void>;
    },
  ) {
    const error = loaded.kind === 'error' ? `${loaded.error.replace(/\.$/, '')}. ` : '';
    this.texts = {
      unreadable: {
        title: "Your save couldn't be read",
        text: `${error}It hasn't been touched, and this new game won't save over it until you choose. Download it to keep a copy.`,
        keep: 'Download it',
        go: 'Start a new game anyway',
      },
      newer: {
        title: 'This save is from a newer version of the game',
        text: "Reload the page or get the newest app to keep playing it. This older version won't save over it.",
        keep: 'Download it',
        go: 'Start a new game anyway',
      },
      'other-tab': {
        title: 'The game is open somewhere else',
        text: 'Another tab or window saved the game after this one, so this one stopped saving to keep that progress.',
        keep: 'Reload this tab',
        go: "Use this tab's game",
      },
    };
    this.keep.addEventListener(
      'click',
      asyncHandler(async () => {
        if (slot.holding === 'other-tab') location.reload();
        else if (loaded.kind === 'error')
          await actions.download(loaded.text, `idle-hoard-unread-${new Date().toISOString().slice(0, 10)}.txt`);
      }),
    );
    this.go.addEventListener('click', () => {
      const warning = slot.holding === 'other-tab' ? "Tap again: the other tab's progress is lost" : 'Tap again: the old save is replaced';
      if (!confirmTap(this.go, warning)) return;
      this.release();
      actions.save();
    });
    // another tab saved: stop now, not at this tab's next autosave
    window.addEventListener('storage', (e) => {
      if (e.key === SAVE_KEY && slot.noticeWrite(e.newValue)) this.show('other-tab');
    });
    if (slot.holding) this.show(slot.holding);
  }

  show(why: HoldReason) {
    if (!this.el.hidden && this.el.dataset.why === why) return;
    const t = this.texts[why];
    this.el.dataset.why = why;
    this.title.textContent = t.title;
    this.text.textContent = t.text;
    this.keep.textContent = t.keep;
    // a tap armed for the last reason doesn't carry over
    delete this.go.dataset.armed;
    delete this.go.dataset.label;
    this.go.textContent = t.go;
    this.el.hidden = false;
  }

  /** Saving goes ahead again: the player chose to save over what's stored (here, or by loading a save or starting over). */
  release() {
    this.slot.release();
    this.el.hidden = true;
    delete this.el.dataset.why;
  }
}
