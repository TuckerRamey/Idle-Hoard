import { bareRoom } from './game/words';
import { gameNow } from './game/clock';
import './style.css';
import type { Chief } from './game/chief';
import { ROOMS } from './game/data';
import { findNextLore } from './game/lore';
import { beds, foundWarren, roomName } from './game/economy';
import { inRoom, population } from './game/rooms';
import { type AdvanceResult, advanceTo, emptyAdvance, mergeResult, offlineCap } from './game/tick';
import { awayHappenings, happen, happeningChance } from './game/happenings';
import { runInSlices } from './game/slices';
import { idleMoment, idleMomentChance } from './game/idle-moments';
import { exportSave, importSave, load, SAVE_KEY } from './game/save';
import { SaveSlot, type HoldReason } from './game/save-slot';
import { platform } from './platform';
import { addChronicle, newGame, type GameState } from './game/state';
import { TUNING } from './game/tuning';
import { Renderer } from './render/renderer';
import { ChiefPanel } from './ui/chief-panel';
import { ColoniesView } from './ui/colonies-view';
import { ChronicleView } from './ui/chronicle';
import { asyncHandler, confirmTap, errorText } from './ui/dom';
import { formatDuration, formatNumber } from './ui/format';
import { Hud } from './ui/hud';
import { OdditiesView } from './ui/oddities-view';
import { DragonView } from './ui/dragon-view';
import { ResearchView } from './ui/research-view';
import { ExpeditionsView } from './ui/expeditions-view';
import { RoomsView } from './ui/rooms-view';
import { KoboldsView } from './ui/kobolds-view';
import { TabsView } from './ui/tabs';
import { LineageView } from './ui/lineage-view';
import { newRun, newRunInDepths, newRunsOpen } from './game/legacy';
import { researchDef } from './game/research';

const TICK_MS = 1000;
const AUTOSAVE_MS = 60_000;

const store = platform.store;
const loaded = load(store, Date.now());
const slot = new SaveSlot(store, loaded);
let state: GameState = loaded.state;
const getState = () => state;

const chiefName = () => state.chief?.name ?? 'The Chief';
function tell(text: string) {
  addChronicle(state, now(), text.replaceAll('{chief}', chiefName()));
}
/** "First woodcutter" style lines, once per room per run (remembered in the save, not looked up in the chronicle, which only keeps the last lines). */
function firstInRooms() {
  for (const def of ROOMS)
    if (!state.told.includes(def.id) && inRoom(state, def.id) > 0) {
      state.told.push(def.id);
      tell(def.firstText);
    }
}

const changed = () => {
  firstInRooms();
  refresh();
  save();
};
const hud = new Hud(getState);
const roomsView = new RoomsView(getState, changed);
const expeditionsView = new ExpeditionsView(getState, changed);
const coloniesView = new ColoniesView(getState, changed);
const dragonView = new DragonView(getState, changed);
const researchView = new ResearchView(getState, changed);
const koboldsView = new KoboldsView(getState, changed);
const lineageView = new LineageView(getState, changed, (challenge) => startNewRun(challenge));
const chiefPanel = new ChiefPanel(getState, (chief) => foundChief(chief), changed);
const awayEl = document.querySelector('#away') as HTMLElement;
const awayTitle = document.querySelector('#away-title') as HTMLElement;
const awayList = document.querySelector('#away-list') as HTMLElement;
document.querySelector('#away-close')!.addEventListener('click', () => (awayEl.hidden = true));
const evolveEl = document.querySelector('#evolve') as HTMLElement;
const evolveTitle = document.querySelector('#evolve-title') as HTMLElement;
const evolveList = document.querySelector('#evolve-list') as HTMLElement;
document.querySelector('#evolve-close')!.addEventListener('click', () => {
  state.evolved.shift();
  showEvolution();
  save();
});

/** The dragon's evolutions, one window at a time, below the away card if that's open. Not while catching up. */
function showEvolution() {
  const e = catching ? undefined : state.evolved[0];
  evolveEl.hidden = !e;
  if (!e || (evolveTitle.textContent === e.title && evolveList.childElementCount === e.gains.length)) return;
  evolveTitle.textContent = e.title;
  evolveList.replaceChildren(
    ...e.gains.map((t) => {
      const li = document.createElement('li');
      li.textContent = t;
      return li;
    }),
  );
}
const chronicle = new ChronicleView(getState);
const oddities = new OdditiesView(getState);
const tabs = new TabsView(getState);
document.querySelector('#settings-open')!.addEventListener('click', () => tabs.toggleSettings());
const renderer = new Renderer(
  document.querySelector('#scene') as HTMLCanvasElement,
  getState,
  document.querySelector<HTMLElement>('#scene-view'),
);

function updatePanels() {
  showEvolution();
  const now = gameNow(state);
  hud.update(now);
  roomsView.update();
  expeditionsView.update();
  coloniesView.update();
  dragonView.update(now);
  researchView.update(now);
  koboldsView.update(now);
  lineageView.update();
}

function refresh() {
  updatePanels();
  chiefPanel.update();
  chronicle.update(now());
  oddities.update(now());
  tabs.update();
  renderer.invalidate();
}

/** Whether the last save failed, shown in settings until one works again. */
let saveFailed = false;
function save() {
  const r = slot.write(state, Date.now());
  if (r === 'saved' || r === 'failed') saveHealth(r === 'saved');
  else showHold(r);
}
function saveHealth(ok: boolean, why = '') {
  if (ok === !saveFailed && !why) return;
  saveFailed = !ok;
  const el = document.querySelector<HTMLElement>('#save-warning');
  if (!el) return;
  el.hidden = ok;
  el.textContent = ok
    ? ''
    : `The game couldn't save${why ? ` (${why})` : ''}. Progress since the last good save could be lost: download a copy of your save to keep it safe.`;
}
platform.onSaveError((why) => saveHealth(false, why));

// ---------- saving held back: an unreadable or newer save, or another tab ----------
const holdEl = document.querySelector<HTMLElement>('#save-hold')!;
const holdTitle = document.querySelector<HTMLElement>('#save-hold-title')!;
const holdText = document.querySelector<HTMLElement>('#save-hold-text')!;
const holdKeep = document.querySelector<HTMLButtonElement>('#save-hold-keep')!;
const holdGo = document.querySelector<HTMLButtonElement>('#save-hold-go')!;
const HOLD_TEXT: Record<HoldReason, { title: string; text: string; keep: string; go: string }> = {
  unreadable: {
    title: "Your save couldn't be read",
    text: `${loaded.kind === 'error' ? `${loaded.error.replace(/\.$/, '')}. ` : ''}It hasn't been touched, and this new game won't save over it until you choose. Download it to keep a copy.`,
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
function showHold(why: HoldReason) {
  if (!holdEl.hidden && holdEl.dataset.why === why) return;
  const t = HOLD_TEXT[why];
  holdEl.dataset.why = why;
  holdTitle.textContent = t.title;
  holdText.textContent = t.text;
  holdKeep.textContent = t.keep;
  holdGo.textContent = t.go;
  delete holdGo.dataset.armed;
  holdEl.hidden = false;
}
/** Saving goes ahead again: the player chose to save over what's stored. */
function releaseHold() {
  slot.release();
  holdEl.hidden = true;
  delete holdEl.dataset.why;
}
holdKeep.addEventListener(
  'click',
  asyncHandler(async () => {
    if (slot.holding === 'other-tab') {
      location.reload();
      return;
    }
    if (loaded.kind === 'error') await downloadText(loaded.text, `idle-hoard-unread-${new Date().toISOString().slice(0, 10)}.txt`);
  }),
);
holdGo.addEventListener('click', () => {
  const warning = slot.holding === 'other-tab' ? "Tap again: the other tab's progress is lost" : 'Tap again: the old save is replaced';
  if (!confirmTap(holdGo, warning)) return;
  releaseHold();
  save();
});
// another tab saved: stop now, not at this tab's next autosave
window.addEventListener('storage', (e) => {
  if (e.key === SAVE_KEY && slot.noticeWrite(e.newValue)) showHold('other-tab');
});
if (slot.holding) showHold(slot.holding);

function foundChief(chief: Chief) {
  const fresh = state.totalEarned === 0;
  const before = population(state);
  foundWarren(state, chief, now());
  const friends = population(state) - before;
  if (fresh && state.legacy.run > 1) {
    state.lastTick = now();
    tell(
      `{chief} carried the egg a long way from the old warren, found a quiet cave, and began piling copper around it. ${friends} friends came along to help.`,
    );
  } else if (fresh) {
    state.lastTick = now();
    tell(
      `{chief} found a warm egg in the dark and began piling copper around it, hoping to hatch it and raise it. ${friends} friends came along to help.`,
    );
  } else tell('{chief} took charge of the warren.');
  save();
  refresh();
}

// ---------- opening + offline progress ----------
if (loaded.kind === 'loaded' && loaded.migratedFrom && loaded.migratedFrom < 4) {
  tell(
    'The warren has been rebuilt from scratch for a new version of the game, so this is a fresh start. Your old save was kept as a backup.',
  );
} else if (loaded.kind === 'loaded' && loaded.migratedFrom) {
  tell(`Save updated from version ${loaded.migratedFrom}. A backup of the old one was kept.`);
}

/** Credit all time since the last tick. Adds a chronicle line after a long absence. */
function creditTime(isReturn: boolean) {
  const before = population(state);
  report(advanceTo(state, now()), before, isReturn);
}

/** Game time worked through in one go while catching up (seconds). */
const CATCH_UP_SLICE = 1800;
/** How long one go may hold the page (ms) before it lets the browser draw and take taps. */
const CATCH_UP_BUDGET_MS = 25;
let catching: Promise<void> | null = null;

/**
 * Credit time since the last tick like creditTime, but a long absence is
 * worked through half an hour at a time, letting the page draw in between.
 * A day away can take a phone several seconds to work through; this way it
 * never freezes, and closing the game part way keeps what's been worked
 * through so far (the rest is credited next time).
 */
function catchUp(): Promise<void> {
  if (catching) return catching;
  const now = gameNow(state);
  const elapsed = Math.max(0, (now - state.lastTick) / 1000);
  if (elapsed <= CATCH_UP_SLICE) {
    creditTime(true);
    return Promise.resolve();
  }
  const s = state;
  const credited = Math.min(elapsed, offlineCap());
  s.lastTick = now - credited * 1000;
  const before = population(s);
  const total = emptyAdvance(elapsed, credited);
  awayTitle.textContent = `Catching up on ${formatDuration(credited)} away…`;
  awayList.replaceChildren();
  awayEl.hidden = false;
  const work = runInSlices(() => {
    // a save was loaded or the game started over meanwhile: that game has its own time
    if (state !== s) return true;
    const from = s.lastTick;
    mergeResult(total, advanceTo(s, Math.min(now, s.lastTick + CATCH_UP_SLICE * 1000)));
    // done, or (a clock that isn't a number) stuck: either way, stop
    return s.lastTick >= now || !(s.lastTick > from);
  }, CATCH_UP_BUDGET_MS);
  // `catching` is cleared only once the work is done, never before it's set,
  // and even if something goes wrong part way: a stuck flag would stop every tick after.
  catching = work
    .then(() => {
      awayEl.hidden = true;
      if (state !== s) return;
      report(total, before, true);
      refresh();
    })
    .catch((e) => {
      awayEl.hidden = true;
      console.error('Catching up failed', e);
    })
    .finally(() => {
      catching = null;
    });
  return catching;
}

/** Chronicle lines and the away card for a stretch of credited time. */
function report(r: AdvanceResult, before: number, isReturn: boolean) {
  const after = population(state);
  if (after > before) firstInRooms();
  for (let m = Math.floor(before / 10) * 10 + 10; m <= after; m += 10) tell(`The warren has grown to ${m} kobolds.`);
  if (before < beds(state) && after >= beds(state) && after > 0)
    tell('Every bed in the den is taken. Put a few kobolds in the den to dig it bigger.');
  const dug = new Map<string, number>();
  for (const d of r.dug) dug.set(d.room, d.size);
  for (const [room, size] of dug) tell(`The ${bareRoom(roomName(room))} was dug out to ${formatNumber(size)} cubic paces.`);
  for (const line of r.events.slice(-12)) tell(line);
  if (r.arrived > 0 || r.dug.length || r.events.length) renderer.invalidate();
  if (isReturn && r.credited >= TUNING.awayNoticeSeconds) {
    const n = awayHappenings(r.credited);
    let happened = 0;
    for (let i = 0; i < n; i++) if (maybeHappen()) happened++;
    showAway(r, happened);
  }
}

function maybeHappen(): boolean {
  if (!happen(state, now(), Math.random)) return false;
  renderer.invalidate();
  return true;
}

const GOODS = ['copper', 'silver', 'gold', 'platinum', 'wood', 'stone', 'iron', 'greens', 'meat'] as const;

/** The "while you were away" card. */
function showAway(r: AdvanceResult, happened: number) {
  const items: string[] = [];
  const gems = (n: number) => `${formatNumber(n)} gem${n === 1 ? '' : 's'}`;
  const made = GOODS.filter((x) => r.gained[x] >= 1).map((x) => `${formatNumber(r.gained[x])} ${x === 'wood' ? 'mushroom wood' : x}`);
  if (r.gems > 0) made.push(gems(r.gems));
  if (made.length) items.push(`Gathered ${made.join(', ')}.`);
  const lost = GOODS.filter((x) => r.lost[x] >= 1).map((x) => `${formatNumber(r.lost[x])} ${x === 'wood' ? 'mushroom wood' : x}`);
  if (lost.length) items.push(`Lost for want of room: ${lost.join(', ')}. Dig those rooms bigger.`);
  if (r.gemsLost > 0)
    items.push(
      `${gems(r.gemsLost)} from the gem vein ${r.gemsLost === 1 ? 'was' : 'were'} left behind: the hoard had no room. Dig the lair bigger.`,
    );
  if (r.arrived > 0) items.push(`${r.arrived} new kobold${r.arrived === 1 ? '' : 's'} moved in.`);
  if (r.hatched) items.push('The egg hatched!');
  if (r.found.length) items.push(`The explorers made ${r.found.length} discover${r.found.length === 1 ? 'y' : 'ies'}.`);
  if (r.died > 0) items.push(`${r.died} kobold${r.died === 1 ? ' was' : 's were'} lost. The fear wall has the details.`);
  if (r.hungry < 0.99)
    items.push(`Greens ran short, and work slowed to ${Math.round(r.hungry * 100)}% at worst. Put more kobolds in the moss fields.`);
  const learned = r.learned.map((id) => researchDef(id)?.name).filter(Boolean);
  if (learned.length) items.push(`Learned ${learned.join(', ')}.`);
  const other = r.events.length + happened - r.learned.length;
  if (other > 0) items.push(`${other} other thing${other === 1 ? '' : 's'} happened. The chronicle has the stories.`);
  if (r.elapsed > r.credited + 60) items.push(`Only the first ${formatDuration(offlineCap())} counted.`);
  if (!items.length) return;
  awayTitle.textContent = `While you were away (${formatDuration(r.elapsed)})`;
  awayList.replaceChildren(
    ...items.map((t) => {
      const li = document.createElement('li');
      li.textContent = t;
      return li;
    }),
  );
  awayEl.hidden = false;
}

/** The game's clock: real time plus whatever the debug speed-up and skips have added. */
function now() {
  return gameNow(state);
}

// ---------- loops: run only while visible ----------
let tickTimer: number | undefined;
let saveTimer: number | undefined;

/** Debug speed: each real second credits this many game seconds. Not saved; a reload is back to 1×. */
let speed = 1;

function tickOnce() {
  if (catching) return;
  if (speed > 1) {
    state.settings.skew += (speed - 1) * TICK_MS;
    state.settings.debugTime.sped += ((speed - 1) * TICK_MS) / 1000;
  }
  showDebugTime();
  // a laptop that slept with the game showing skips visibilitychange, so a long gap here is caught up like a return
  if (now() - state.lastTick > CATCH_UP_SLICE * 1000) {
    void catchUp();
    return;
  }
  creditTime(true);
  if (Math.random() < happeningChance(state, TICK_MS / 1000)) maybeHappen();
  // the dragon, home with nothing to do, does a little something now and then
  if (Math.random() < idleMomentChance(state, TICK_MS / 1000)) idleMoment(state, now(), Math.random);
  updatePanels();
  chiefPanel.update();
  chronicle.update(now());
  oddities.update(now());
  tabs.update();
}

function resume() {
  void catchUp();
  refresh();
  renderer.start();
  if (tickTimer === undefined) tickTimer = window.setInterval(tickOnce, TICK_MS);
  if (saveTimer === undefined) saveTimer = window.setInterval(save, AUTOSAVE_MS);
}

function pause() {
  // part way through catching up, the rest is picked up again on return
  if (!catching) creditTime(false);
  save();
  renderer.stop();
  clearInterval(tickTimer);
  clearInterval(saveTimer);
  tickTimer = saveTimer = undefined;
}

document.addEventListener('visibilitychange', () => (document.hidden ? pause() : resume()));
window.addEventListener('pagehide', () => {
  if (!catching) creditTime(false);
  save();
});
if (!document.hidden) resume();
else refresh();

// ---------- settings ----------
const motionBtn = document.querySelector('#motion') as HTMLButtonElement;
function showMotion() {
  motionBtn.textContent = state.settings.motion === 'low' ? 'Animation: low (1 fps)' : 'Animation: normal';
}
if (loaded.kind === 'new' && matchMedia('(prefers-reduced-motion: reduce)').matches) state.settings.motion = 'low';
showMotion();
const goalBtn = document.querySelector('#goal-toggle') as HTMLButtonElement;
function showGoalSetting() {
  goalBtn.textContent = state.settings.goal ? 'Next-goal line: on' : 'Next-goal line: off';
}
showGoalSetting();
goalBtn.addEventListener('click', () => {
  state.settings.goal = !state.settings.goal;
  showGoalSetting();
  updatePanels();
  save();
});
motionBtn.addEventListener('click', () => {
  state.settings.motion = state.settings.motion === 'low' ? 'normal' : 'low';
  showMotion();
  renderer.invalidate();
  save();
});

const saveText = document.querySelector('#save-text') as HTMLTextAreaElement;

const saveStatus = document.querySelector('#save-status') as HTMLElement;

document.querySelector('#export')!.addEventListener(
  'click',
  asyncHandler(async () => {
    creditTime(false);
    const text = exportSave(state, Date.now());
    saveText.value = text;
    saveText.select();
    try {
      await navigator.clipboard.writeText(text);
      saveStatus.textContent = 'Save copied to the clipboard and shown above.';
    } catch {
      saveStatus.textContent = 'Save shown above. Copy it somewhere safe.';
    }
  }),
);

/** Save `text` as a file: the native Save window in the desktop app, a download in a browser. */
async function downloadText(text: string, name: string) {
  if (platform.exportToFile) {
    try {
      saveStatus.textContent = (await platform.exportToFile(text, name)) ? 'Save written to the file.' : 'No file was written.';
    } catch (e) {
      saveStatus.textContent = `Couldn't write the file: ${errorText(e)}`;
    }
    return;
  }
  const blob = new Blob([text], { type: 'text/plain' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  saveStatus.textContent = 'Save downloaded.';
}

document.querySelector('#download')!.addEventListener(
  'click',
  asyncHandler(async () => {
    creditTime(false);
    await downloadText(exportSave(state, Date.now()), `idle-hoard-${new Date().toISOString().slice(0, 10)}.txt`);
  }),
);

function applyImport(text: string) {
  try {
    const imported = importSave(text, Date.now());
    state = imported;
    // loading a save is the player's choice to replace what's stored
    releaseHold();
    save();
    showMotion();
    showGoalSetting();
    refresh();
    saveStatus.textContent = 'Save loaded.';
    // the time since it was saved is worked through in slices, like a return, so a big warren doesn't freeze the page
    void catchUp().then(() => save());
  } catch (e) {
    saveStatus.textContent = `Couldn't load that save: ${(e as Error).message}`;
  }
}

const importBtn = document.querySelector('#import') as HTMLButtonElement;
importBtn.addEventListener('click', () => {
  if (!saveText.value.trim()) {
    saveStatus.textContent = 'Paste a save into the box first.';
    return;
  }
  if (confirmTap(importBtn, 'Tap again to replace your game')) applyImport(saveText.value);
});
/** A save read from a file (or a backup) goes in the box and waits for the same confirming tap as a pasted one. */
function stageFileSave(text: string, from = 'The save from the file') {
  saveText.value = text.trim();
  delete importBtn.dataset.armed;
  confirmTap(importBtn, 'Tap to replace your game with it');
  saveStatus.textContent = `${from} is in the box above. Tap the load button to replace your game with it.`;
}
const importFile = document.querySelector('#import-file') as HTMLInputElement;
importFile.addEventListener(
  'change',
  asyncHandler(async () => {
    const file = importFile.files?.[0];
    // cleared, so picking the same file again still works
    importFile.value = '';
    if (file) stageFileSave(await file.text());
  }),
);

// the browser keeps its own few backups (the desktop app keeps files, with its own folder button)
const backupBtn = document.querySelector<HTMLButtonElement>('#load-backup')!;
backupBtn.hidden = !!store.keepsBackups;
backupBtn.addEventListener('click', () => {
  const text = slot.newestBackup();
  if (text) stageFileSave(text, 'The newest backup');
  else saveStatus.textContent = 'There is no backup yet. The game keeps one about every 10 minutes of play.';
});

// ---------- desktop app only ----------
if (platform.desktop) {
  (document.querySelector('#desktop-settings') as HTMLElement).hidden = false;
  document.querySelector('#download')!.textContent = 'Save to file';
  // the native Open window instead of the page's file picker
  const fileLabel = importFile.closest('label');
  if (platform.importFromFile && fileLabel) {
    const pick = document.createElement('button');
    pick.textContent = 'Load from file';
    pick.addEventListener(
      'click',
      asyncHandler(async () => {
        try {
          const text = await platform.importFromFile!();
          if (text !== null) stageFileSave(text);
        } catch (e) {
          saveStatus.textContent = `Couldn't read the file: ${errorText(e)}`;
        }
      }),
    );
    fileLabel.replaceWith(pick);
  }
  document.querySelector('#open-save-folder')!.addEventListener('click', () => {
    platform.openSaveFolder?.().catch((e) => (saveStatus.textContent = `Couldn't open the save folder: ${errorText(e)}`));
  });
  const onTop = document.querySelector('#on-top') as HTMLButtonElement;
  const showOnTop = () => (onTop.textContent = platform.alwaysOnTop?.get() ? 'Keep on top: on' : 'Keep on top: off');
  showOnTop();
  onTop.addEventListener(
    'click',
    asyncHandler(async () => {
      await platform.alwaysOnTop?.set(!platform.alwaysOnTop.get());
      showOnTop();
    }),
  );
  platform.beforeClose?.(() => {
    if (!catching) creditTime(false);
    save();
  });
}

/** A kobold leaves with the egg: bank the legacy and start the next warren. */
function startNewRun(challenge: string | null) {
  creditTime(false);
  if (!newRunsOpen(state)) return;
  state = newRun(state, now(), challenge);
  tabs.choose('rooms');
  save();
  refresh();
}

function startOver() {
  const motion = state.settings.motion;
  state = newGame(Date.now());
  // starting over is the player's choice to replace what's stored
  releaseHold();
  state.settings.motion = motion;
  // back to normal speed, and the settings buttons show the new game's settings
  speed = 1;
  showSpeed();
  showGoalSetting();
  save();
  refresh();
  showDebugTime();
}
const resetBtn = document.querySelector('#reset') as HTMLButtonElement;
resetBtn.addEventListener('click', () => {
  if (confirmTap(resetBtn, 'Tap again to erase your hoard')) startOver();
});

// ---------- debug tools (folded away in settings; only in dev builds or with ?debug in the address) ----------
const debugOn = import.meta.env.DEV || new URLSearchParams(location.search).has('debug');
(document.querySelector('#debug-tools') as HTMLElement).hidden = !debugOn;
const debugStatus = document.querySelector('#debug-status') as HTMLElement;
const speedBadge = document.querySelector('#speed-badge') as HTMLElement;
const speedBtns = [...document.querySelectorAll<HTMLButtonElement>('#debug-speed button')];
function showSpeed() {
  for (const b of speedBtns) b.setAttribute('aria-pressed', String(Number(b.dataset.speed) === speed));
  speedBadge.hidden = speed === 1;
  speedBadge.textContent = `${speed}×`;
}
showSpeed();
// time tracker: how much game time the speed-up and skips have added (also cleared by starting over)
const debugTools = document.querySelector('#debug-tools') as HTMLDetailsElement;
const debugTimeEl = document.querySelector('#debug-time') as HTMLElement;
const debugTimeTotal = document.querySelector('#debug-time-total') as HTMLElement;
function formatLong(seconds: number): string {
  const d = Math.floor(seconds / 86400);
  return d > 0 ? `${d}d ${formatDuration(seconds % 86400)}` : formatDuration(seconds);
}
function showDebugTime() {
  if (!debugTools.open) return;
  const { sped, skipped, since } = state.settings.debugTime;
  // everything the game's clock has moved since the tracker started; what speed-up and skips didn't add is real time (open or away)
  const total = Math.max(0, (now() - since) / 1000);
  const real = Math.max(0, total - sped - skipped);
  debugTimeTotal.textContent = formatLong(total);
  debugTimeEl.textContent = `real ${formatLong(real)} · sped up ${formatLong(sped)} · skipped ${formatLong(skipped)}`;
}
debugTools.addEventListener('toggle', showDebugTime);
document.querySelector('#debug-time-clear')!.addEventListener('click', () => {
  state.settings.debugTime = { sped: 0, skipped: 0, since: now() };
  save();
  showDebugTime();
});
for (const b of speedBtns)
  b.addEventListener('click', () => {
    speed = Number(b.dataset.speed) || 1;
    showSpeed();
  });
for (const b of document.querySelectorAll<HTMLButtonElement>('[data-skip]'))
  b.addEventListener(
    'click',
    asyncHandler(async () => {
      if (catching || !state.chief) return;
      const secs = Math.min(Number(b.dataset.skip) || 0, offlineCap());
      creditTime(false);
      state.settings.skew += secs * 1000;
      state.settings.debugTime.skipped += secs;
      showDebugTime();
      debugStatus.textContent = `Skipping ${formatDuration(secs)}…`;
      await catchUp();
      refresh();
      save();
      debugStatus.textContent = `Skipped ${formatDuration(secs)}.`;
    }),
  );
document.querySelector('#debug-lore')!.addEventListener('click', () => {
  const lines = findNextLore(state, now());
  for (const l of lines) tell(l);
  debugStatus.textContent = lines.length ? 'Found the next lore page.' : 'Every lore page is found.';
  refresh();
  save();
});
const debugDepths = document.querySelector('#debug-depths') as HTMLButtonElement;
debugDepths.addEventListener('click', () => {
  if (!confirmTap(debugDepths, 'Tap again: this ends the run')) return;
  creditTime(false);
  const depth = Number((document.querySelector('#debug-depth') as HTMLSelectElement).value) || 1;
  state = newRunInDepths(state, now(), depth);
  debugStatus.textContent = `A new warren in the Depths, at depth ${depth}.`;
  refresh();
  save();
});
const debugReset = document.querySelector('#debug-reset') as HTMLButtonElement;
debugReset.addEventListener('click', () => {
  if (!confirmTap(debugReset, 'Tap again to reset everything')) return;
  startOver();
  debugStatus.textContent = 'Progress reset.';
});

// ---------- debug readout: add ?debug to the URL ----------
if (new URLSearchParams(location.search).has('debug')) {
  const el = document.querySelector('#debug') as HTMLElement;
  el.hidden = false;
  let last = renderer.draws;
  setInterval(() => {
    el.textContent = `canvas draws last 5s: ${renderer.draws - last} · noises so far: ${renderer.chatter.spoken} · hidden: ${document.hidden}`;
    last = renderer.draws;
  }, 5000);
  // handy in the console: hoard.state, hoard.save()
  Object.assign(window, {
    hoard: {
      get state() {
        return state;
      },
      save,
      skip: (s: number) => {
        state.lastTick -= s * 1000;
        void catchUp();
        refresh();
      },
    },
  });
}
