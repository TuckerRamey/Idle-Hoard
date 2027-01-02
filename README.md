# Idle Hoard

A quiet idle game about kobolds raising a dragon, made to sit open on a side screen.

Kobolds like dragons, kobolds like shiny things, kobolds like their caves, and kobolds are afraid of most things. Your Chief found a dragon egg and wants to hatch it and raise it. They pile copper around the egg, dig out the cave to make room for more kobolds, and gather food to stay alive. The design is in `plans/kobold-plan-v2.md` in the project files (the `plans/` files mentioned below aren't in this repo); every number that sets the pace is in `src/game/tuning.ts`.

## Play it

- **Online:** once GitHub Pages is switched on (see [Deploying](#deploying)), every push to `main` publishes to `https://tuckerramey.github.io/Idle-Hoard/`.
- **Locally:** `npm install`, then `npm run dev`.
- **Desktop app (Windows):** built by GitHub Actions on every push (see [RELEASING.md](RELEASING.md)). To run it on your own computer, install [Rust](https://rustup.rs) and Tauri's [prerequisites](https://v2.tauri.app/start/prerequisites/), then `npm run desktop` (or `npm run desktop:build` for an installer).

Add `?debug` to the URL to see how often the canvas is redrawn, and to get a `hoard` object in the browser console (`hoard.state`, `hoard.skip(3600)`, `hoard.save()`). Settings (the gear) has debug tools to skip ahead or run at 10× or 100×. They're hidden until **Debug tools: shown** is switched on in Settings (the way to reach them in the desktop app); `?debug` and `npm run dev` show them anyway.

## Testing

```sh
npm test           # rules, pacing targets, saves, performance
npm run sim        # a scripted player plays 30 warrens in a row and writes a report (see below)
npm run typecheck
npm run charts     # build balance/charts.html: the scaling curves worked out from tuning.ts (see below)
npm run build
```

**The balance charts** are built from `tests/balance-charts.test.ts` (the numbers) and `balance/template.html` (the page). Change those two when a mechanic changes. The built page, `balance/charts.html`, isn't in the repo, so pull requests can't clash over it: GitHub rebuilds it after every merge to `main`. To see the latest, open the newest finished **CI** run for `main` under the repo's **Actions** tab and pick `charts.html` under **Artifacts** (kept for 90 days). Once GitHub Pages is on, it's also at `https://tuckerramey.github.io/Idle-Hoard/charts.html`.

**The long-run sim** (`sim/`) is paused: it doesn't play the new workshop yet, so `npm run sim` doesn't work, and the build and checks leave it out. It plays the game's own rules, with no copied formulas, through one warren after another: raids, rooms, research, the dragon's meat, the send-off, sites, bloodlines and grand works. It plays three ways (looking in every 30 minutes, four times a day and once a day, always sleeping at night), several times each with different dice, and shows the middle, lowest and highest. `npm run sim -- --help` lists the options. The useful ones:

```sh
npm run sim -- --runs 5 --style steady        # shorter: five warrens, one way of playing
npm run sim -- --only-check --check save.txt  # play the past warrens in an exported save again, side by side
npm run sim -- --set raids.defenseGrowth=1.2 --compare old/results.json   # what a tuning change does
npm run sim -- --from sim-results/saves/steady-1-run-08.txt               # carry on from any warren it played
npm run sim -- --from save.txt --depth 7 --runs 3                         # start in the Depths, seven down
npm run sim -- --plan stuck,turns,depths,cataclysm                        # ways of picking the path, side by side
npm run sim -- --game-save sim-results/saves/steady-1-run-08.txt          # make that warren loadable in the game
```

The report (`sim-results/long-sim.html`) lists what the sim doesn't play yet, read from the code, so a new button shows up there by itself. To go faster it steps the rules every 2 minutes of game time, not every 30 seconds; `--exact` uses the game's own steps. It never runs in the automatic checks. Each part of the game has one small file in `sim/skills/`, and each path (age) one in `sim/paths/`: to add one, write its file and list it in `sim/paths/index.ts`. A path that isn't built yet (the Age of Dragons) has an empty file that nothing can pick.

`tests/sim-player.ts` (`npm run sim:old`) is the earlier scripted player, who checks in every 30 minutes and makes sensible choices. `tests/sim.test.ts` holds the game to the plan's time targets: the egg hatches in the first hour, research opens around hour 4, and the first raid goes at the start of day two.

## How it plays

**The panel.** The hoard's worth, the dragon in one line and the next goal stay pinned at the top. Below are six tabs: Rooms, Expeditions, Dragon, Research, Kobolds and Lineage (from run 2). Settings and saves are behind the gear.

**Rooms** (`src/game/economy.ts`, `ROOMS` in `src/game/data.ts`). The warren is the dragon lair, the kobold den, the moss fields, the animal pens, the mushroom field, the deep hole and the expedition room, plus the laboratory and the shaman circle once research opens them. Kobolds put in a room work it up to what its size fits (10 paces each), and any extra kobolds dig it bigger. The lair and den have no work, so everyone put there digs. Digging costs wood and stone, more for every pace a room already has. Each room's store holds 24 hours of its work at full capacity, so a day away loses nothing. Metals and gems go on the hoard, which shares the lair with the dragon: every metal packs 10,000 pieces to a cubic pace (so silver takes a tenth the room of the same worth in copper) and gems 2,000. When the lair is full, the dragon stops growing and no new metal fits on the hoard.

**Food.** Each field kobold grows enough greens for 3 kobolds, and the grubs in the pens eat greens too. Kobolds never eat the meat; it's all for the dragon. When the greens run out, everyone but the field kobolds slows down to match what the fields make. Nobody starves.

**Kobolds arriving.** Appeal (the hoard's worth, the dragon's size and the oddities found) draws them in. A crowded warren and short food slow them down, and with just enough food nobody new comes. The den's beds are the hard limit. Newcomers go where they're needed (food first, then meat, then rooms with space) unless you pick a room.

**The dragon** (`src/game/dragon.ts`). The egg hatches once the hoard is worth 500. After that there are no stages: it grows 2 paces an hour while it's fed, has a hoard big enough for its size, and has room in the lair. It eats about 1 meat a pace each hour, and the hoard it needs grows exponentially. Its look changes with size (wyrmling, young, adult, elder, ancient), and each new look lets the Chief grow a stat.

**Research** (`src/game/research.ts`). Three hours after hatching, the dragon teaches the scientific method. From there it's a tech tree of nine branches: food, digging and building, exploring, mining, learning and elders, shamanry, crafting and war, hoard and dragon, and dragon-taught. A project needs the projects before it, its points from the lab, and a real amount of the resources it's about, paid up front. Cost goes by tier: each step further from the root multiplies a project's points ×2.5 and its resources ×1.3 (`tierCostRise`, `tierResourceRise`), whatever else is done. Points made with nothing picked are saved for the next project. Multiplying bonuses multiply together, so nothing reaches zero. Lab mishaps name kobolds and now and then kill one.

**Shamans** (`src/game/shaman.ts`). Research opens the shaman circle. Shamans turn copper into silver, and after much harder research silver into gold and gold into platinum, each piece taking a little less than its worth, so the hoard's worth goes up. Their speed is counted in pieces going in (`refinePieces`): a shaman refines 1,000 copper, 50 silver or 2.5 gold an hour, so better metals come slower and more of the hoard stays bulky.

**Expeditions and discoveries** (`src/game/expeditions.ts`). Explorers bring back copper, gems, oddities and now and then a discovery: a place with a set amount of wood, stone, copper, silver, gold, iron or platinum, and a danger rated when it's found. Kobolds sent there take from it until it runs out, then come home. They die at the place's danger. Every find is its own place (finds no longer merge), up to 12 open at once. Wood and stone finds are supply caches instead: the explorers bring them home at once (`cachePaces`). Iron only comes from iron seams. The land around the warren is explored in rings called terrors (`src/game/terrors.ts`): the first hides 4 finds and each one out hides more, by its area (12, 20, 28...). Finds cost ×1.5 the exploring a terror further out and are ×1.5 richer (`terrorRise`, `terrorGrowth`), so exploring points are worth the same all run. Copper seams get rarer further out, and platinum seams and gem veins commoner (`terrorOdds`). Each terror also hides one or two secrets (`src/game/snoop.ts`, `src/game/guarded.ts`): guarded ruins, artifact vaults and rich veins, which the kobolds raid on their own, once each, from the Expeditions tab (`src/game/terror-raids.ts`): the dragon doesn't fit down the tunnels, so only the band's strength counts, and one band can be out whatever the dragon is doing. Their guards start at 40 strength and are ×1.8 stronger a terror out. Artifacts sit on the hoard for the run, worth about a find each and taking a gem's room. Every run, and every depth, starts again at the first terror. The plan is `plans/exploration.md`. Miners get the expedition elder's bonus, and that elder can take Foreman (mining +20%, stacks) or Prospector (finds +25%). Mine carts and Deep shafts each speed mining ×1.3, and Charting repeats for exploring ×1.15 a round. The plan is `plans/mining.md`.

**Named kobolds and elders** (`src/game/named.ts`). Each elder seat holds at most one named kobold: one per room, plus colony wardens. Every room with a seat has its own work stories (`src/game/stories.ts`), one per 50 worker-hours there, each giving an hour of the room's work at once. While a room's seat is empty, its next story names the kobold it happened to, so busy rooms fill their seats sooner. That's the only way a room gets a named kobold: finds, lab mishaps, raids and happenings only add to the history of kobolds already named. After 12 hours of work a named kobold becomes the room's elder, and the room works better, more the longer they hold it. Named kobolds never move rooms. The workshop's elder and the wardens are chosen instead: while one of those seats is empty a crowd kobold asks for it about every 4 hours (up to 3 at once), each bringing a trick; the player appoints one and the rest go back to work. Any elder can be sent back to the crowd, losing their name and tricks, to make way for someone new. Named kobolds stay home, so they never die. The crafting elder leads the workshop. The den's elder doesn't dig; instead the warren's appeal is multiplied by their bonus.

**The workshop** (`src/game/craft.ts`). A room with a crew of makers, always there once researched and taking no slot. They turn iron and wood into two lines: expedition kits (safer discoveries) and war gear (iron, then mithril and adamantite, which swap the lesser sets one by one). Each piece takes maker-hours, so more makers, an elder and the dwarf forge all make it faster. Each line stops at a number to keep, picked by Auto (10 kits; a set for each guard and each of the biggest band sent raiding this run) or by the player, and the starred line is made first. Gear damaged in a fight is mended before either line, for a quarter of the work and no iron. The makers leave a share of the iron store alone, 30% to start with. When nothing needs making or mending they make pieces for the hoard instead (`src/game/art.ts`): portraits, idols, chalices and, from a tenth of the hoard's worth at most, pieces in hoard metal. Each adds about 100 worth a maker-hour and takes a gem's room. They leave the same share of wood and stone alone, and never use what a line is waiting for.

**The special metals** (`src/game/alloys.ts`, with the pile in `craft.ts`). Beating the dwarf hold teaches mithril, and the relic of depth 2 or deeper teaches adamantite, both for good. A set takes iron, wood, dust and heat. Dust comes home from won raids, and now and then from explorers, only while war gear wants it, so it never needs a store. The makers stack a pile in the lair, the dragon breathes on it for an hour when it's home, fed and rested, and the makers beat the metal into sets. How hot the dragon gets is worked out from its size, its stage and the kiln (`dragonHeat`).

**Raids** (`src/game/raids.ts`). From 50 paces the dragon can raid the settlements above, with kobolds from Idle along. There's no luck in it: the list shows exactly what a raid brings home and how many kobolds it loses before you send. At equal strength or more the place is beaten, which is what opens everything a raid can open. Weaker than that they grab some loot and run (15% at half strength, 50% at equal, all of it at 1.5), and under half a raid can't be sent. The kobolds' own raids in the terrors need equal strength, and so does holding off a deep raid at home, where the Rooms tab shows the defence needed against the defence there is. War gear makes kobolds stronger and harder to kill. The panel shows what one kobold is worth in its parts: gear × training × the line. After a fight some of the gear that came through is damaged (30% ÷ margin², never over half) and sits out until the makers mend it. The Watch keeps a set of gear and a trained kobold for each guard, best first, so a raid only takes what's left. A raid under 0.8 of a place's strength brings the dragon home hurt, and it has to rest. Beating a place makes it richer (loot ×1.25, up to ×20), better guarded (×1.12) and slower to rebuild (the wait before the next raid is its trip time ×2, ×1.12 a win); all of that resets with a new run. A bigger dragon flies faster: trips take (50 ÷ size)^0.5 of their base time, never under a quarter. The numbers are under `raids` in `tuning.ts`; the plans are `plans/raids-grow.md` and `plans/raids-no-luck.md`.

**The fear wall** (`src/game/fears.ts`). Every new way a kobold dies is carved on the wall the first time it happens, with a tally after.

**New runs and the Lineage tab** (`src/game/legacy.ts`, `src/game/heirlooms.ts`). The first win against the village brings back an egg the villagers stole, and a kobold can leave with it to start a new warren. Each run after that is opened by the next place up (market town, dwarf hold, wizard's tower), beaten in that run with the dragon also Adult (200 paces) in the same run; after the wizard's tower (the platinum egg) new runs stay open (`runGates`, `runGateSize`). Milestones count once, ever: raids raise the strange egg (it makes the hoard _shine_, so it counts for more), research goals raise the singed notebook, dragon sizes raise the old dragon's scale, and challenge runs raise the first Chief's hat. Each climbs copper, silver, gold and platinum, and a tier won in a run takes effect from the next warren. The Chieftain's legacy gives points for how far a run got, for worth poured into the Chief's tomb and for kobolds sent down the deep stair, and spends them on small boosts, which take effect from the next warren. Lineage research appears from run 2. The plan is `plans/new-runs.md` in the project files; every number is under `legacy` and `boosts` in `tuning.ts`. `SIM_RUNS=5 npm run sim` plays several runs back to back.

**The Chief, the chronicle, happenings and oddities** work as before: the Chief is just a name now (no stats or quirks, so they can't skew the balance), silly happenings turn up now and then, and the oddities shelf collects what they leave behind, now with things only explorers bring back.

## How it stays light

- The economy ticks once a second and credits elapsed wall-clock time, so a hidden tab, a sleeping laptop and a closed game all count the same (up to 24 hours).
- The scene is a 256×144 canvas that wakes at most 8 times a second (once on Animation: low) and only redraws when a sprite changed. Everything stops while the tab is hidden.
- Ordinary kobolds are counts per room; only named kobolds are objects. Discoveries are capped at 12. A day away takes about a second or less to work through on an ordinary computer.
- The side panel keeps its rows and only rewrites text that changed.

## Saves

In a browser, saves live in `localStorage` under `idle-hoard.save`. In the desktop app they're plain files in the app's data folder, with rolling backups (`src-tauri/src/lib.rs`; the folder is described in [RELEASING.md](RELEASING.md#saves)). The game reaches either through `src/platform.ts`. A save carries a version number. Adding a field needs nothing (`normalize` in `src/game/save.ts` fills defaults); renaming or changing one needs `SAVE_VERSION` bumped and a migration. Version 4 is the rebuild: older games start over (only the settings are kept), with the old save copied to `idle-hoard.save.backup`.

## Swapping in your own art

The art is in `src/assets/art/`, one folder per kind: `kobold`, `looks` (hats), `creatures`, `kogoat`, `hoard`, `props`, `tiles` and `noises` (speech bubbles). `src/render/manifest.ts` reads it. The "mlem" bubble isn't from the art pack: it's the "kzzt" bubble with its letters redrawn, until a proper one is made.

The scene is a cutaway: the dragon's lair on top and every other room stacked beneath it, each with a dig face on its right where the room's spare kobolds dig. It's drawn at the kobold art's own resolution: a 64×64 kobold frame is 64×64 scene pixels, and the canvas is only scaled up in whole steps. The scene is 480 pixels wide. The lair is 232 tall, the mushroom field 136 (for its tree) and every other room 88 (see `src/render/layout.ts`).

### Animated strips

Each animation is one strip with a JSON file next to it:

- Frames run left to right in one row, facing **right**, with a transparent background.
- The JSON gives `frames`, `durations_ms` per frame, `loop`, and for kobolds `head_points` (where hats and bubbles go) and `hand_points` (where a carried load goes) for every frame. Walking strips also give `move_px_per_frame`, which the scene moves the kobold by on each frame so the feet don't slide.
- In 64×64 kobold frames the lowest pixel of the feet is row 59; props, piles and creatures give their ground row as `bottom_row` or `ground_row`.

To change a strip, replace its PNG and JSON under the same name. To add a new one, add it to the lists in `manifest.ts` and use it in `src/render/scene.ts`. A missing or misnamed file shows as a magenta box. The scene test also checks that every sprite points at a real file.

### Layered pictures

- **Carry strips** (`kobold_walk_carry_front`, `kobold_walk_carry_basket`) are drawn as the body, then the load centred on the hand point, then the `_arm` layer on top.
- **The hoard** is a base of its main metal, then a layer for each metal or gem it holds at a coverage level of 1–5, then a sparkle loop. The layers are cached, so they're only redrawn when the mix changes. The scene shows sizes s1–s5; s6 is too wide for the lair.

### Still the older art

The dragon and egg aren't made yet, so they're the older, smaller sheets drawn 2× (`scale: 2`): one row per animation, with `frameW`, `frameH`, `frames` and `fps` in `manifest.ts`. When the new dragon arrives, give it a JSON like the other strips. It can be up to 384 px; the lair will need to be taller for the biggest sizes. The Chief's pat is lined up for a dragon whose head is to the Chief's right.

Notes:

- The scene steps 8 times a second at most, so frames shorter than 125 ms get merged.
- Room backgrounds are painted from the tiles in `src/render/backdrop.ts` and cached per room.
- `npm run art:placeholder` regenerates the old placeholder sheets. Only the dragon and egg ones are still used, and it **overwrites** them, so don't run it after adding real dragon art.

## Deploying

`.github/workflows/ci.yml` checks every pull request and push. On a push to `main`, once the checks pass, it runs `deploy.yml` to publish to GitHub Pages and `desktop.yml` to build the desktop app. Dependabot (`.github/dependabot.yml`) opens a pull request each week for newer packages, Rust crates and actions. One-time setup: in the repo go to **Settings > Pages > Build and deployment** and set **Source** to **GitHub Actions**.

`npm run build:single` makes `dist-single/index.html`, the whole game in one file, handy for sharing a quick preview.

`.github/workflows/desktop.yml` builds the Windows desktop app and, on version tags (or a hand-started CI run with the itch.io box ticked), can upload it and the browser build to itch.io. The steps are in [RELEASING.md](RELEASING.md).

The desktop app is a Tauri 2 window around the same `dist/` build (`src-tauri/`). `src/entry.ts` picks the platform first: in a browser nothing changes, and the desktop code (`src/desktop.ts`) is only loaded inside the app. The app gives the game file saves with backups, native Save and Open windows, an Open save folder button and Keep on top, and saves once more when the window closes. It has no self-updater (itch.io and Steam handle updates).

## Later: Android, Steam and save sync

Not built yet, but the code is set up so neither needs a rewrite:

- **Android:** the layout stacks to one column on a portrait phone, buttons are touch-sized, and confirmations are built into the buttons (no browser dialogs, which some webviews block). Tauri 2 can build the same `dist/` for Android.
- **Steam:** the Windows app can go on Steam as it is; Steam Cloud can sync its save folder (see [RELEASING.md](RELEASING.md#steam-later)).
- **Sync:** a save is one plain JSON document with a version and a `savedAt` timestamp, and income is computed from timestamps rather than counted ticks, so two devices can be reconciled by keeping the newer save (or merging by `totalEarned`). Storage already goes through `KeyValueStore` in `src/game/save.ts`, so a synced store can be swapped in there.
