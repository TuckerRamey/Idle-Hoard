// Start-up: load the save, build the page's views and cards, and start time
// passing. Each part lives in its own module; this file only wires them
// together around the one App (see app/app.ts).

import './style.css';
import type { App } from './app/app';
import { Loop } from './app/loop';
import type { Chief } from './game/chief';
import { gameNow } from './game/clock';
import { ROOMS } from './game/data';
import { foundWarren } from './game/economy';
import { headHome, newRun, newRunsOpen } from './game/legacy';
import { inRoom, population } from './game/rooms';
import { load } from './game/save';
import { SaveSlot } from './game/save-slot';
import { addChronicle, newGame } from './game/state';
import { platform } from './platform';
import { Renderer } from './render/renderer';
import { AwayCard, EvolveCard } from './ui/away-card';
import { ChiefPanel } from './ui/chief-panel';
import { ChronicleView } from './ui/chronicle';
import { ColoniesView } from './ui/colonies-view';
import { DebugTools } from './ui/debug-tools';
import { $, confirmTap } from './ui/dom';
import { DragonView } from './ui/dragon-view';
import { ExpeditionsView } from './ui/expeditions-view';
import { Hud } from './ui/hud';
import { KoboldsView } from './ui/kobolds-view';
import { LineageView } from './ui/lineage-view';
import { OdditiesView } from './ui/oddities-view';
import { ResearchView } from './ui/research-view';
import { RivalsView } from './ui/rivals-view';
import { RoomsView } from './ui/rooms-view';
import { SaveHoldCard } from './ui/save-hold';
import { SettingsView } from './ui/settings-view';
import { type TabId, TabsView } from './ui/tabs';

const store = platform.store;
const loaded = load(store, Date.now());
const slot = new SaveSlot(store, loaded);

const app: App = {
  state: loaded.state,
  now: () => gameNow(app.state),
  save() {
    const r = slot.write(app.state, Date.now());
    if (r === 'saved' || r === 'failed') settings.saveHealth(r === 'saved');
    else hold.show(r);
  },
  /** The top of the page and the open tab: a hidden tab is filled in when it's opened. */
  updatePanels() {
    evolveCard.update();
    const now = app.now();
    hud.update(now);
    tabPanels[tabs.open](now);
  },
  update() {
    app.updatePanels();
    chiefPanel.update();
    chronicle.update(app.now());
    tabs.update();
  },
  refresh() {
    app.update();
    renderer.invalidate();
  },
  tell(text) {
    addChronicle(app.state, app.now(), text.replaceAll('{chief}', app.state.chief?.name ?? 'The Chief'));
  },
  /** Once per room per run (remembered in the save, not looked up in the chronicle, which only keeps the last lines). */
  firstInRooms() {
    for (const def of ROOMS)
      if (!app.state.told.includes(def.id) && inRoom(app.state, def.id) > 0) {
        app.state.told.push(def.id);
        app.tell(def.firstText);
      }
  },
  invalidateScene: () => renderer.invalidate(),
};
const getState = () => app.state;

// ---------- the page ----------
const changed = () => {
  app.firstInRooms();
  app.refresh();
  app.save();
};
const hud = new Hud(getState);
const roomsView = new RoomsView(getState, changed);
const expeditionsView = new ExpeditionsView(getState, changed, () => takeHome());
const coloniesView = new ColoniesView(getState, changed);
const dragonView = new DragonView(getState, changed);
const rivalsView = new RivalsView(getState, changed, () => takeHome());
const researchView = new ResearchView(getState, changed);
const koboldsView = new KoboldsView(getState, changed);
const lineageView = new LineageView(getState, changed, (challenge) => startNewRun(challenge));
const chiefPanel = new ChiefPanel(getState, (chief) => foundChief(chief));
const chronicle = new ChronicleView(getState);
const oddities = new OdditiesView(getState);
const tabs = new TabsView(getState);
tabs.onOpen = () => app.update();
const tabPanels: Record<TabId, (now: number) => void> = {
  rooms: () => roomsView.update(),
  expeditions: () => {
    expeditionsView.update();
    coloniesView.update();
  },
  dragon: (now) => {
    dragonView.update(now);
    rivalsView.update(now);
  },
  research: (now) => researchView.update(now),
  kobolds: (now) => {
    koboldsView.update(now);
    oddities.update(now);
  },
  lineage: () => lineageView.update(),
  settings: () => {},
};
$('#settings-open').addEventListener('click', () => tabs.toggleSettings());
const renderer = new Renderer($<HTMLCanvasElement>('#scene'), getState, $('#scene-view'));

const loop = new Loop(app, new AwayCard(), renderer);
const evolveCard = new EvolveCard(app, () => loop.busy);
const hold: SaveHoldCard = new SaveHoldCard(slot, loaded, {
  save: () => app.save(),
  download: (text: string, name: string): Promise<void> => settings.download(text, name),
});
const settings: SettingsView = new SettingsView(app, loop, slot, hold);
const debug = new DebugTools(app, loop, renderer, () => startOver());
loop.onTick = () => debug.showTime();

function foundChief(chief: Chief) {
  const state = app.state;
  const fresh = state.totalEarned === 0;
  const before = population(state);
  foundWarren(state, chief);
  const friends = population(state) - before;
  if (fresh && state.legacy.run > 1) {
    state.lastTick = app.now();
    app.tell(
      `{chief} carried the egg a long way from the old warren, found a quiet cave, and began piling copper around it. ${friends} friends came along to help.`,
    );
  } else if (fresh) {
    state.lastTick = app.now();
    app.tell(
      `{chief} found a warm egg in the dark and began piling copper around it, hoping to hatch it and raise it. ${friends} friends came along to help.`,
    );
  } else app.tell('{chief} took charge of the warren.');
  app.save();
  app.refresh();
}

/** The Kogoat takes us home: open the send-off with home picked. The run ends only when the egg leaves. */
function takeHome() {
  headHome(app.state);
  changed();
  tabs.choose('lineage');
  $('#new-warren').scrollIntoView({ block: 'start' });
}

/** A kobold leaves with the egg: bank the legacy and start the next warren. */
function startNewRun(challenge: string | null) {
  loop.creditTime(false);
  if (!newRunsOpen(app.state)) return;
  app.state = newRun(app.state, app.now(), challenge);
  tabs.choose('rooms');
  app.save();
  app.refresh();
}

function startOver() {
  const { motion, debug: debugShown } = app.state.settings;
  app.state = newGame(Date.now());
  // starting over is the player's choice to replace what's stored
  hold.release();
  app.state.settings.motion = motion;
  app.state.settings.debug = debugShown;
  // back to normal speed, and the settings buttons show the new game's settings
  loop.speed = 1;
  debug.showSpeed();
  settings.show();
  app.save();
  app.refresh();
  debug.showTime();
}
const resetBtn = $<HTMLButtonElement>('#reset');
resetBtn.addEventListener('click', () => {
  if (confirmTap(resetBtn, 'Tap again to erase your hoard')) startOver();
});

// ---------- opening ----------
if (loaded.kind === 'new' && matchMedia('(prefers-reduced-motion: reduce)').matches) {
  app.state.settings.motion = 'low';
  settings.show();
}
if (loaded.kind === 'loaded' && loaded.migratedFrom && loaded.migratedFrom < 4) {
  app.tell(
    'The warren has been rebuilt from scratch for a new version of the game, so this is a fresh start. Your old save was kept as a backup.',
  );
} else if (loaded.kind === 'loaded' && loaded.migratedFrom) {
  app.tell(`Save updated from version ${loaded.migratedFrom}. A backup of the old one was kept.`);
}

// ---------- time passes only while the page is showing ----------
document.addEventListener('visibilitychange', () => (document.hidden ? loop.pause() : loop.resume()));
window.addEventListener('pagehide', () => {
  loop.creditIfIdle();
  app.save();
});
platform.beforeClose?.(() => {
  loop.creditIfIdle();
  app.save();
});
if (!document.hidden) loop.resume();
else app.refresh();
