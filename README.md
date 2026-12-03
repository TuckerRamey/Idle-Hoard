# Idle Hoard

A quiet idle game about kobolds raising a dragon, made to sit open on a side screen.

Kobolds like dragons, kobolds like shiny things, kobolds like their caves, and kobolds are afraid of most things. Your Chief found a dragon egg and wants to hatch it and raise it. They pile copper around the egg, dig out the cave to make room for more kobolds, and gather food to stay alive. The design is in `plans/kobold-plan-v2.md` in the project files; every number that sets the pace is in `src/game/tuning.ts`.

## Play it

- **Online:** once GitHub Pages is switched on (see [Deploying](#deploying)), every push to `main` publishes to `https://tuckerramey.github.io/Idle-Hoard/`.
- **Locally:** `npm install`, then `npm run dev`.

Add `?debug` to the URL to see how often the canvas is redrawn, and to get a `hoard` object in the browser console (`hoard.state`, `hoard.skip(3600)`, `hoard.save()`). Settings (the gear) has debug tools to skip ahead or run at 10× or 100×.

## Testing

```sh
npm test           # rules, pacing targets, saves, performance
npm run sim        # three weeks of a scripted player, printed day by day (SIM_DAYS=7 for fewer)
npm run typecheck
npm run charts     # rebuild balance/charts.html: the scaling curves worked out from tuning.ts
npm run build
```

`tests/sim-player.ts` is a scripted player who checks in every 30 minutes and makes sensible choices. `tests/sim.test.ts` holds the game to the plan's time targets: the egg hatches in the first hour, research opens around hour 4, and the first raid goes at the start of day two.

## How it plays

**The panel.** The hoard's worth, the dragon in one line and the next goal stay pinned at the top. Below are five tabs: Rooms, Expeditions, Dragon, Research and Kobolds. Settings and saves are behind the gear.

**Rooms** (`src/game/economy.ts`, `ROOMS` in `src/game/data.ts`). The warren is the dragon lair, the kobold den, the moss fields, the animal pens, the mushroom field, the deep hole and the expedition room, plus the laboratory and the shaman circle once research opens them. Kobolds put in a room work it up to what its size fits (10 paces each), and any extra kobolds dig it bigger. The lair and den have no work, so everyone put there digs. Digging costs wood and stone, more for every pace a room already has. Each room's store holds 24 hours of its work at full capacity, so a day away loses nothing. Metals and gems go on the hoard, which shares the lair with the dragon: every metal packs 10,000 pieces to a cubic pace (so silver takes a tenth the room of the same worth in copper) and gems 2,000. When the lair is full, the dragon stops growing and no new metal fits on the hoard.

**Food.** Each field kobold grows enough greens for 3 kobolds, and the grubs in the pens eat greens too. Kobolds never eat the meat; it's all for the dragon. When the greens run out, everyone but the field kobolds slows down to match what the fields make. Nobody starves.

**Kobolds arriving.** Appeal (the hoard's worth, the dragon's size and the oddities found) draws them in. A crowded warren and short food slow them down, and with just enough food nobody new comes. The den's beds are the hard limit. Newcomers go where they're needed (food first, then meat, then rooms with space) unless you pick a room.

**The dragon** (`src/game/dragon.ts`). The egg hatches once the hoard is worth 500. After that there are no stages: it grows 2 paces an hour while it's fed, has a hoard big enough for its size, and has room in the lair. It eats about 1 meat a pace each hour, and the hoard it needs grows exponentially. Its look changes with size (wyrmling, young, adult, elder, ancient), and each new look lets the Chief grow a stat.

**Research** (`src/game/research.ts`). Three hours after hatching, the dragon teaches the scientific method. From there it's a tech tree of six branches: fields and pens, digging, expeditions, shamanry, war and lore. A project needs the projects before it, its points from the lab, and a real amount of the resources it's about, paid up front. Every project done makes the rest take longer. Points made with nothing picked are saved for the next project. Multiplying bonuses multiply together, so nothing reaches zero. Lab mishaps name kobolds and now and then kill one.

**Shamans** (`src/game/shaman.ts`). Research opens the shaman circle. Shamans turn copper into silver, and after much harder research silver into gold and gold into platinum, each piece taking a little less than its worth, so the hoard's worth goes up. Their speed is counted in pieces going in (`refinePieces`): a shaman refines 1,000 copper, 50 silver or 2.5 gold an hour, so better metals come slower and more of the hoard stays bulky.

**Expeditions and discoveries** (`src/game/expeditions.ts`). Explorers bring back copper, gems, oddities and now and then a discovery: a place with a set amount of wood, stone, copper, silver, gold, iron or platinum, and a danger rated when it's found. Kobolds sent there take from it until it runs out, then come home. They die at the place's danger. A find of a kind already open merges into it, averaging the danger by amount. Iron only comes from iron seams. Each find costs ×1.05 more exploring than the last and holds ×1.05 more (`discoveryRise`, `discoveryGrowth`), so exploring points are worth the same all run. Miners get the expedition elder's bonus, and that elder can take Foreman (mining +20%, stacks) or Prospector (finds +25%). Mine carts and Deep shafts each speed mining ×1.3, and Charting repeats for exploring ×1.15 a round. The plan is `plans/mining.md`.

**Named kobolds and elders** (`src/game/named.ts`). Each elder seat holds at most one named kobold: one per room, plus the crafting bench and colony wardens. Every room with a seat has its own work stories (`src/game/stories.ts`), one per 50 worker-hours there, each giving an hour of the room's work at once. While a room's seat is empty, its next story names the kobold it happened to, so busy rooms fill their seats sooner. That's the only way a room gets a named kobold: finds, lab mishaps, raids and happenings only add to the history of kobolds already named. After 12 hours of work a named kobold becomes the room's elder, and the room works better, more the longer they hold it. Named kobolds never move rooms. The crafting bench and wardens' seats have no crowd of their own, so while one is empty a crowd kobold asks for it about every 4 hours (up to 3 at once), each bringing a trick; the player appoints one and the rest go back to work. Any elder can be sent back to the crowd, losing their name and tricks, to make way for someone new. Named kobolds stay home, so they never die. The crafting elder turns iron and wood into expedition kits (safer discoveries) or raid gear. The den's elder doesn't dig; instead the warren's appeal is multiplied by their bonus.

**Raids** (`src/game/raids.ts`). From 50 paces the dragon can raid the settlements above, with kobolds from Idle along. The list shows each place's odds and the likely losses before you send. Raid gear makes kobolds stronger and harder to kill. A failed raid against a place close to the dragon's power hurts it, and it has to rest. Each win at a place makes it richer (loot ×1.25, up to ×20), better guarded (×1.12) and slower to rebuild (the wait before the next raid is its trip time ×2, ×1.12 a win); all of that resets with a new run. A bigger dragon flies faster: trips take (50 ÷ size)^0.5 of their base time, never under a quarter. The numbers are under `raids` in `tuning.ts`; the plan is `plans/raids-grow.md`.

**The fear wall** (`src/game/fears.ts`). Every new way a kobold dies is carved on the wall the first time it happens, with a tally after.

**New runs and the Lineage tab** (`src/game/legacy.ts`, `src/game/heirlooms.ts`). The first win against the market town brings back an egg the townsfolk stole, and a kobold can leave with it to start a new warren. Each run after that is opened by the next place up (dwarf hold, wizard's tower, walled city), beaten in that run with the dragon also Adult (200 paces) in the same run; after the walled city (the platinum egg) new runs stay open (`runGates`, `runGateSize`). Milestones count once, ever: raids raise the strange egg (it makes the hoard *shine*, so it counts for more), research goals raise the singed notebook, dragon sizes raise the old dragon's scale, and challenge runs raise the first Chief's hat. Each climbs copper, silver, gold and platinum, and a tier won in a run takes effect from the next warren. The Chieftain's legacy gives points for how far a run got, for worth poured into the Chief's tomb and for kobolds sent down the deep stair, and spends them on small boosts, which take effect from the next warren. Lineage research appears from run 2. The plan is `plans/new-runs.md` in the project files; every number is under `legacy` and `boosts` in `tuning.ts`. `SIM_RUNS=5 npm run sim` plays several runs back to back.

**The Chief, the chronicle, happenings and oddities** work as before: the Chief is just a name now (no stats or quirks, so they can't skew the balance), silly happenings turn up now and then, and the oddities shelf collects what they leave behind, now with things only explorers bring back.

## How it stays light

- The economy ticks once a second and credits elapsed wall-clock time, so a hidden tab, a sleeping laptop and a closed game all count the same (up to 24 hours).
- The scene is a 256×144 canvas that wakes at most 8 times a second (once on Animation: low) and only redraws when a sprite changed. Everything stops while the tab is hidden.
- Ordinary kobolds are counts per room; only named kobolds are objects. Discoveries are capped at 12. A day away takes well under a second to work through.
- The side panel keeps its rows and only rewrites text that changed.

## Saves

Saves live in `localStorage` under `idle-hoard.save` and carry a version number. Adding a field needs nothing (`normalize` in `src/game/save.ts` fills defaults); renaming or changing one needs `SAVE_VERSION` bumped and a migration. Version 4 is the rebuild: older games start over (only the settings are kept), with the old save copied to `idle-hoard.save.backup`.

## Swapping in your own art

Sprites are PNG sprite sheets in `src/assets/art/`, described in `src/render/manifest.ts`.

The scene is a cutaway: the dragon's lair on top and every other room stacked beneath it, each with a dig face on its right where the room's spare kobolds dig. It's drawn at the resolution of the new kobold art: a 64×64 kobold frame is 64×64 scene pixels, and the canvas is only scaled up in whole steps. The scene is 480 pixels wide; the lair is 232 tall and each room band 88 (see `src/render/layout.ts`).

### New kobold strips (64×64)

The format the kobold pack uses (`src/assets/art/kobold/`):

- One strip per animation, 64×64 frames left to right, facing **right**, transparent background.
- The lowest pixel of the feet on row 59 in every frame.
- An entry in the JSON next to it (`kobold_jobs.json`) with `file`, `frames`, `durations_ms` per frame and `loop`.

To add one:

1. Put the PNG in `src/assets/art/kobold/` and add its entry to `kobold_jobs.json`.
2. In `manifest.ts`, add a sprite for it with `strip('<id>')`, and point the matching line in `ART` at it. Lines marked "stand-in" in `ART` are the old art waiting for their new strip. Room jobs (pluck moss, chop and so on) still use each room's old sprite and its `work` row; give them their own `ART` line as their strips arrive.
3. Run `npm run dev` and look. A missing or misnamed file shows as a magenta box.

Speech bubbles live in `src/assets/art/noises/` with `noise_bubbles.json`; each bubble's `anchor_px` (the tail tip) is placed on the kobold's head point.

### Older art (stand-ins)

The older sheets are grids: **each animation is one row, frames go left to right**. The old kobold sheets are 12×12 frames with rows `walk`, `carry` and `work`, and are drawn 4× (`scale: 4`) until their new versions arrive. The dragons, egg, hoard and goat pile are drawn 2×. To change one, edit its entry in `manifest.ts` (`frameW`, `frameH`, `scale`, `feet`, `head`, and each animation's `row`, `frames`, `fps` or `durations`); when a new version comes at the full resolution, drop `scale`.

Notes:

- `head` is where hats sit and bubbles point, in frame pixels, facing right. `feet` is the lowest row of the feet; the room's floor goes on the row below.
- The hoard sheet is one row of 6 frames, smallest pile to biggest. The pile shapes in `pileShape` in `src/render/scene.ts` decide where the dragon sits and where the Chief stands; adjust them if your pile is a different shape.
- Room backgrounds are painted in `src/render/backdrop.ts` as placeholders, and cached per room.
- Keep frames from being shorter than 125 ms where it matters: the scene steps 8 times a second at most, so shorter frames get merged.
- `npm run art:placeholder` regenerates the old placeholder art and **overwrites** those files, so don't run it after adding real art.

## Deploying

`.github/workflows/deploy.yml` builds and publishes to GitHub Pages on every push to `main`. One-time setup: in the repo go to **Settings > Pages > Build and deployment** and set **Source** to **GitHub Actions**.

`npm run build:single` makes `dist-single/index.html`, the whole game in one file, handy for sharing a quick preview.

## Later: Android and save sync

Not built yet, but the code is set up so neither needs a rewrite:

- **Android:** the layout stacks to one column on a portrait phone, buttons are touch-sized, and confirmations are built into the buttons (no browser dialogs, which some webviews block). Tauri 2 can build the same `dist/` for Android.
- **Sync:** a save is one plain JSON document with a version and a `savedAt` timestamp, and income is computed from timestamps rather than counted ticks, so two devices can be reconciled by keeping the newer save (or merging by `totalEarned`). Storage already goes through `KeyValueStore` in `src/game/save.ts`, so a synced store can be swapped in there.
