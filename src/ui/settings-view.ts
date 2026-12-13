// The settings panel: animation and next-goal switches, the save box
// (export, download, load from text, a file or a backup), the warning when
// saving fails, and the desktop app's own buttons.

import type { App } from '../app/app';
import type { Loop } from '../app/loop';
import { exportSave, importSave } from '../game/save';
import type { SaveSlot } from '../game/save-slot';
import { platform } from '../platform';
import { debugToolsOn } from './debug-tools';
import { $, asyncHandler, confirmTap, errorText } from './dom';
import type { SaveHoldCard } from './save-hold';

/** A date for file names, like 2026-12-12. */
const today = () => new Date().toISOString().slice(0, 10);

export class SettingsView {
  private motionBtn = $<HTMLButtonElement>('#motion');
  private goalBtn = $<HTMLButtonElement>('#goal-toggle');
  private debugBtn = $<HTMLButtonElement>('#debug-toggle');
  private debugTools = $('#debug-tools');
  private saveText = $<HTMLTextAreaElement>('#save-text');
  private saveStatus = $('#save-status');
  private importBtn = $<HTMLButtonElement>('#import');
  private saveWarning = $('#save-warning');
  /** Whether the last save failed, shown until one works again. */
  private saveFailed = false;

  constructor(
    private readonly app: App,
    private readonly loop: Loop,
    private readonly slot: SaveSlot,
    private readonly hold: SaveHoldCard,
  ) {
    this.goalBtn.addEventListener('click', () => {
      app.state.settings.goal = !app.state.settings.goal;
      this.show();
      app.updatePanels();
      app.save();
    });
    this.debugBtn.addEventListener('click', () => {
      app.state.settings.debug = !app.state.settings.debug;
      this.show();
      app.save();
    });
    this.motionBtn.addEventListener('click', () => {
      app.state.settings.motion = app.state.settings.motion === 'low' ? 'normal' : 'low';
      this.show();
      app.invalidateScene();
      app.save();
    });
    this.wireSaveBox();
    if (platform.desktop) this.wireDesktop();
    platform.onSaveError((why) => this.saveHealth(false, why));
    this.show();
  }

  /** Show the current game's settings on their buttons. */
  show() {
    const { motion, goal, debug } = this.app.state.settings;
    this.motionBtn.textContent = motion === 'low' ? 'Animation: low (1 fps)' : 'Animation: normal';
    this.goalBtn.textContent = goal ? 'Next-goal line: on' : 'Next-goal line: off';
    this.debugBtn.textContent = debug ? 'Debug tools: shown' : 'Debug tools: hidden';
    this.debugTools.hidden = !debugToolsOn(this.app.state.settings);
  }

  /** Show or clear the warning that the game couldn't save. */
  saveHealth(ok: boolean, why = '') {
    if (ok === !this.saveFailed && !why) return;
    this.saveFailed = !ok;
    this.saveWarning.hidden = ok;
    this.saveWarning.textContent = ok
      ? ''
      : `The game couldn't save${why ? ` (${why})` : ''}. Progress since the last good save could be lost: download a copy of your save to keep it safe.`;
  }

  /** Save `text` as a file: the native Save window in the desktop app, a download in a browser. */
  async download(text: string, name: string) {
    if (platform.exportToFile) {
      try {
        this.saveStatus.textContent = (await platform.exportToFile(text, name)) ? 'Save written to the file.' : 'No file was written.';
      } catch (e) {
        this.saveStatus.textContent = `Couldn't write the file: ${errorText(e)}`;
      }
      return;
    }
    const blob = new Blob([text], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    this.saveStatus.textContent = 'Save downloaded.';
  }

  private wireSaveBox() {
    const { app, loop } = this;
    $('#export').addEventListener(
      'click',
      asyncHandler(async () => {
        loop.creditTime(false);
        const text = exportSave(app.state, Date.now());
        this.saveText.value = text;
        this.saveText.select();
        try {
          await navigator.clipboard.writeText(text);
          this.saveStatus.textContent = 'Save copied to the clipboard and shown above.';
        } catch {
          this.saveStatus.textContent = 'Save shown above. Copy it somewhere safe.';
        }
      }),
    );
    $('#download').addEventListener(
      'click',
      asyncHandler(async () => {
        loop.creditTime(false);
        await this.download(exportSave(app.state, Date.now()), `idle-hoard-${today()}.txt`);
      }),
    );
    this.importBtn.addEventListener('click', () => {
      if (!this.saveText.value.trim()) {
        this.saveStatus.textContent = 'Paste a save into the box first.';
        return;
      }
      if (confirmTap(this.importBtn, 'Tap again to replace your game')) this.applyImport(this.saveText.value);
    });
    const importFile = $<HTMLInputElement>('#import-file');
    importFile.addEventListener(
      'change',
      asyncHandler(async () => {
        const file = importFile.files?.[0];
        // cleared, so picking the same file again still works
        importFile.value = '';
        if (file) this.stageFileSave(await file.text());
      }),
    );
    // the browser keeps its own few backups (the desktop app keeps files, with its own folder button)
    const backupBtn = $<HTMLButtonElement>('#load-backup');
    backupBtn.hidden = !!platform.store.keepsBackups;
    backupBtn.addEventListener('click', () => {
      const text = this.slot.newestBackup();
      if (text) this.stageFileSave(text, 'The newest backup');
      else this.saveStatus.textContent = 'There is no backup yet. The game keeps one about every 10 minutes of play.';
    });
  }

  private applyImport(text: string) {
    const { app } = this;
    try {
      app.state = importSave(text, Date.now());
      // loading a save is the player's choice to replace what's stored
      this.hold.release();
      app.save();
      this.show();
      app.refresh();
      this.saveStatus.textContent = 'Save loaded.';
      // the time since it was saved is worked through in slices, like a return, so a big warren doesn't freeze the page
      void this.loop.catchUp().then(() => app.save());
    } catch (e) {
      this.saveStatus.textContent = `Couldn't load that save: ${errorText(e)}`;
    }
  }

  /** A save read from a file (or a backup) goes in the box and waits for the same confirming tap as a pasted one. */
  private stageFileSave(text: string, from = 'The save from the file') {
    this.saveText.value = text.trim();
    delete this.importBtn.dataset.armed;
    confirmTap(this.importBtn, 'Tap to replace your game with it');
    this.saveStatus.textContent = `${from} is in the box above. Tap the load button to replace your game with it.`;
  }

  private wireDesktop() {
    $('#desktop-settings').hidden = false;
    $('#download').textContent = 'Save to file';
    // the native Open window instead of the page's file picker
    const importFromFile = platform.importFromFile?.bind(platform);
    const fileLabel = $('#import-file').closest('label');
    if (importFromFile && fileLabel) {
      const pick = document.createElement('button');
      pick.textContent = 'Load from file';
      pick.addEventListener(
        'click',
        asyncHandler(async () => {
          try {
            const text = await importFromFile();
            if (text !== null) this.stageFileSave(text);
          } catch (e) {
            this.saveStatus.textContent = `Couldn't read the file: ${errorText(e)}`;
          }
        }),
      );
      fileLabel.replaceWith(pick);
    }
    $('#open-save-folder').addEventListener('click', () => {
      platform.openSaveFolder?.().catch((e) => (this.saveStatus.textContent = `Couldn't open the save folder: ${errorText(e)}`));
    });
    const onTop = $<HTMLButtonElement>('#on-top');
    const alwaysOnTop = platform.alwaysOnTop;
    const showOnTop = () => (onTop.textContent = alwaysOnTop?.get() ? 'Keep on top: on' : 'Keep on top: off');
    showOnTop();
    onTop.addEventListener(
      'click',
      asyncHandler(async () => {
        if (alwaysOnTop) await alwaysOnTop.set(!alwaysOnTop.get());
        showOnTop();
      }),
    );
  }
}
