# Releasing Idle Hoard

The game ships three ways from the same code:

- **In a browser:** GitHub Pages (`.github/workflows/deploy.yml`, run by CI after its checks pass on every push to `main`) and itch.io's "play in browser".
- **Windows desktop app:** built by `.github/workflows/desktop.yml` with Tauri, run by CI after its checks pass. Saves are files in one folder, with backups.
- **Steam:** later, from the same desktop build (notes at the end).

## Every push: the Windows build

Every push to `main` builds the Windows app. Open the run under the repo's **Actions** tab, then **Desktop app**. When it finishes, its page has three downloads under **Artifacts**:

- `idle-hoard-windows-installers`: the setup `.exe` (installs for the current user, no admin needed) and an `.msi`.
- `idle-hoard-windows-app`: `Idle Hoard.exe` on its own, nothing to install. This is what goes to itch.io.
- `idle-hoard-web`: the browser build, for itch.io's "play in browser".

The app isn't code-signed, so Windows SmartScreen will warn on first run ("Windows protected your PC", then **More info > Run anyway**). Signing needs a paid certificate; it can be added later without changing anything else.

## One-time itch.io setup

1. On itch.io, make the game page (**Dashboard > Create new project**). Leave it as a draft until you're ready. Note its address: `https://<your-name>.itch.io/<game-name>`.
2. Get an API key: **itch.io > Settings > API keys > Generate new API key**. Copy it.
3. In the GitHub repo, go to **Settings > Secrets and variables > Actions**:
   - On the **Secrets** tab, **New repository secret**: name `BUTLER_API_KEY`, value the key from step 2.
   - On the **Variables** tab, **New repository variable**: name `ITCH_GAME`, value `<your-name>/<game-name>` from step 1 (for example `tuckerramey/idle-hoard`).

Until both are set, the itch.io step is skipped and the rest of the build still works. The key stays in GitHub's secret store; it never appears in the logs or the code.

## Putting a version on itch.io

1. Change `"version"` in `package.json`, for example to `0.2.0` (the app reads it from there). Commit and push. `src-tauri/Cargo.toml` has a version too, but it's only the Rust package's and isn't shown anywhere.
2. Tag it and push the tag:
   ```sh
   git tag v0.2.0
   git push origin v0.2.0
   ```
3. The **CI** run for the tag checks everything, then builds the app, uploads to itch.io as two channels, `windows` (the app) and `html5` (the browser game), and makes a **draft** GitHub release with the installers.

To upload without a tag, run **Actions > CI > Run workflow** and tick **Also upload to itch.io**.

The first time, on the itch.io page's edit screen:

- Under **Uploads**, the `windows` upload: tick **Windows** as its platform.
- The `html5` upload: tick **This file will be played in the browser**, and set the embed size (about 480 × 800 fits the game's own layout, or tick **Mobile friendly** and **Fullscreen button**).
- Set **Kind of project** to **HTML** if you want the browser game to be the main one, or **Downloadable** for the app.
- When it all looks right, set **Visibility** to **Public**. Nothing is public before that.

Later uploads to the same channels replace the files; players with the itch app get the update by themselves.

## Saves

- **Browser:** in the browser's own storage (`localStorage`, key `idle-hoard.save`). Clearing site data clears it, so Settings has **Download save** and **Load from file**.
- **Desktop:** plain files in one folder, opened with **Settings > Open save folder**. On Windows that's `%APPDATA%\com.tuckerramey.idlehoard\`:
  - `save.json`: the game (the same text as an exported save).
  - `save-before-update.json`, `save-unreadable.json`: kept only when needed, so nothing is ever thrown away.
  - `settings.json`: keep-on-top and the window size.
  - `backups/`: copies of `save.json`, the last 3 (at least 5 minutes apart) plus one a day for a week.
- A save moves between the two with **Save to file / Load from file** (desktop) and **Download save / Load from file** (browser): the files are the same format.

## Steam, later

Nothing needs rebuilding for Steam; it's the same Windows app.

- **Steam Cloud:** in Steamworks, **Steam Cloud > Auto-Cloud**, add a root of `WinAppDataRoaming`, subdirectory `com.tuckerramey.idlehoard`, pattern `*.json`, not recursive (so backups stay local). Every save file is already plain JSON in that one folder.
- **Upload:** use the `idle-hoard-windows-app` files (the plain `.exe`) as the depot content, launched as `Idle Hoard.exe`.
- **Achievements, overlay:** need the Steamworks SDK through a Rust crate (such as `steamworks`) in `src-tauri`. Not started.
- Keep the identifier `com.tuckerramey.idlehoard` in `tauri.conf.json` unchanged from now on: it decides where saves live, so changing it would make the app start with no save.

## No auto-updater

The desktop app doesn't update itself; itch.io's app and Steam handle updates. Tauri's updater would need a signing key to be kept safe, so it's left out on purpose.
