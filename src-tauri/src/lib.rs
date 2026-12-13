// Idle Hoard's desktop app. The game itself is the same web build that runs on
// GitHub Pages and itch.io; this side only gives it:
//
// - saves as plain files in one folder (the app's data folder), written safely
//   (to a temporary file, then renamed over the old one) with rolling backups,
// - native Save / Open windows for exporting and importing a save,
// - a button to open the save folder,
// - a window that can stay on top of other windows, remembered between runs,
// - a last save when the window is closed.
//
// The page never names a path. It can only ask for one of the game's own save
// slots by its key, so nothing in the page can read or write anywhere else.
//
// Everything lives in one folder so it can be synced later (Steam Cloud, for
// one, can be pointed at it):
//
//   save.json               the game
//   save-before-update.json the old game, kept when a save from an older version is replaced
//   save-unreadable.json    a save that couldn't be read, kept rather than lost
//   settings.json           desktop settings (keep on top)
//   backups/                rolling copies of save.json

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, RunEvent, WindowEvent};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

/// The game's save keys and the files they live in. Nothing else can be written.
const SLOTS: &[(&str, &str)] = &[
    ("idle-hoard.save", "save.json"),
    ("idle-hoard.save.backup", "save-before-update.json"),
    ("idle-hoard.save.unreadable", "save-unreadable.json"),
];
const MAIN_SLOT: &str = "idle-hoard.save";
const SETTINGS_FILE: &str = "settings.json";
const BACKUP_DIR: &str = "backups";
/// Recent backups: the last few saves, at least this far apart...
const RECENT_KEEP: usize = 3;
const RECENT_GAP: Duration = Duration::from_secs(5 * 60);
/// ...and one a day for this many days.
const DAILY_KEEP: usize = 7;
/// A save file can't be bigger than this (a real one is well under 1 MB).
const MAX_SAVE_BYTES: usize = 16 * 1024 * 1024;
/// How long a close waits for the game's last save before closing anyway.
const CLOSE_WAIT: Duration = Duration::from_secs(3);

#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase", default)]
struct Settings {
    always_on_top: bool,
    /// The window's size, so it opens the way it was left.
    width: Option<f64>,
    height: Option<f64>,
}

struct AppState {
    dir: PathBuf,
    settings: Mutex<Settings>,
    /// One write at a time, so a save and its backup never interleave.
    write_lock: Mutex<()>,
    /// Set once the game has had its chance to save; the next close goes through.
    closing: AtomicBool,
}

fn slot_file(key: &str) -> Result<&'static str, String> {
    SLOTS
        .iter()
        .find(|(k, _)| *k == key)
        .map(|(_, f)| *f)
        .ok_or_else(|| format!("unknown save slot: {key}"))
}

/// Write a file safely: to a temporary file beside it, flushed to disk, then renamed over it.
fn write_atomic(path: &Path, text: &str) -> std::io::Result<()> {
    use std::io::Write;
    let tmp = path.with_extension("json.tmp");
    {
        let mut f = fs::File::create(&tmp)?;
        f.write_all(text.as_bytes())?;
        f.sync_all()?;
    }
    fs::rename(&tmp, path)
}

fn now_secs() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}

/// Backups are named by the time they were made: save-<unix seconds>.json.
fn backups(dir: &Path) -> Vec<(u64, PathBuf)> {
    let mut out: Vec<(u64, PathBuf)> = fs::read_dir(dir.join(BACKUP_DIR))
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|e| {
            let name = e.file_name().to_string_lossy().to_string();
            let secs = name.strip_prefix("save-")?.strip_suffix(".json")?.parse::<u64>().ok()?;
            Some((secs, e.path()))
        })
        .collect();
    out.sort_by_key(|(t, _)| std::cmp::Reverse(*t));
    out
}

/// Copy the current save into backups/ if the newest backup is old enough,
/// then thin them out: the newest few, plus the newest of each of the last days.
fn rotate_backups(dir: &Path) {
    let Ok(file) = slot_file(MAIN_SLOT) else {
        return;
    };
    let save = dir.join(file);
    if !save.exists() {
        return;
    }
    let now = now_secs();
    let list = backups(dir);
    if list.first().map_or(true, |(t, _)| now.saturating_sub(*t) >= RECENT_GAP.as_secs()) {
        let _ = fs::create_dir_all(dir.join(BACKUP_DIR));
        let _ = fs::copy(&save, dir.join(BACKUP_DIR).join(format!("save-{now}.json")));
    }
    let list = backups(dir);
    let mut keep: Vec<&PathBuf> = list.iter().take(RECENT_KEEP).map(|(_, p)| p).collect();
    let mut days_seen: Vec<u64> = Vec::new();
    for (t, p) in &list {
        let day = t / 86_400;
        if (now / 86_400).saturating_sub(day) >= DAILY_KEEP as u64 || days_seen.contains(&day) {
            continue;
        }
        days_seen.push(day);
        keep.push(p);
    }
    for (_, p) in &list {
        if !keep.contains(&p) {
            let _ = fs::remove_file(p);
        }
    }
}

/// A lock's data even if a thread panicked while holding it. The settings and
/// the write guard can't be left half-changed by a panic, so one failed write
/// mustn't stop every later save.
fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(PoisonError::into_inner)
}

fn save_settings(state: &AppState) {
    let settings = lock(&state.settings).clone();
    if let Ok(text) = serde_json::to_string_pretty(&settings) {
        let _ = write_atomic(&state.dir.join(SETTINGS_FILE), &text);
    }
}

/// Every save slot that has a file, read once when the game starts.
#[tauri::command]
fn load_slots(state: tauri::State<AppState>) -> std::collections::HashMap<String, String> {
    SLOTS
        .iter()
        .filter_map(|(key, file)| fs::read_to_string(state.dir.join(file)).ok().map(|t| (key.to_string(), t)))
        .collect()
}

#[tauri::command]
fn get_settings(state: tauri::State<AppState>) -> Settings {
    lock(&state.settings).clone()
}

#[tauri::command]
fn write_slot(state: tauri::State<AppState>, key: String, value: String) -> Result<(), String> {
    let file = slot_file(&key)?;
    if value.len() > MAX_SAVE_BYTES {
        return Err("the save is too big to write".into());
    }
    let _guard = lock(&state.write_lock);
    fs::create_dir_all(&state.dir).map_err(|e| format!("couldn't make the save folder: {e}"))?;
    if key == MAIN_SLOT {
        rotate_backups(&state.dir);
    }
    write_atomic(&state.dir.join(file), &value).map_err(|e| format!("couldn't write the save: {e}"))
}

/// Save a copy of the game wherever the player picks. True if it was written.
#[tauri::command]
async fn export_save(app: AppHandle, text: String, name: String) -> Result<bool, String> {
    let name: String = name.chars().filter(|c| c.is_alphanumeric() || "-_. ".contains(*c)).collect();
    let name = if name.trim().is_empty() {
        "idle-hoard-save.json".to_string()
    } else {
        name
    };
    let picked = app
        .dialog()
        .file()
        .set_file_name(&name)
        .add_filter("Idle Hoard save", &["json", "txt"])
        .blocking_save_file();
    let Some(path) = picked.and_then(|p| p.into_path().ok()) else {
        return Ok(false);
    };
    fs::write(&path, text).map_err(|e| format!("couldn't write {}: {e}", path.display()))?;
    Ok(true)
}

/// Read a save file the player picks. None if they picked nothing.
#[tauri::command]
async fn import_save(app: AppHandle) -> Result<Option<String>, String> {
    let picked = app
        .dialog()
        .file()
        .add_filter("Idle Hoard save", &["json", "txt"])
        .blocking_pick_file();
    let Some(path) = picked.and_then(|p| p.into_path().ok()) else {
        return Ok(None);
    };
    let size = fs::metadata(&path).map(|m| m.len()).unwrap_or(0);
    if size as usize > MAX_SAVE_BYTES {
        return Err("that file is too big to be a save".into());
    }
    fs::read_to_string(&path)
        .map(Some)
        .map_err(|e| format!("couldn't read {}: {e}", path.display()))
}

#[tauri::command]
fn open_save_folder(app: AppHandle, state: tauri::State<AppState>) -> Result<(), String> {
    fs::create_dir_all(&state.dir).map_err(|e| e.to_string())?;
    app.opener()
        .open_path(state.dir.to_string_lossy(), None::<&str>)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn set_always_on_top(app: AppHandle, state: tauri::State<AppState>, on: bool) -> Result<(), String> {
    if let Some(w) = app.get_webview_window("main") {
        w.set_always_on_top(on).map_err(|e| e.to_string())?;
    }
    lock(&state.settings).always_on_top = on;
    save_settings(&state);
    Ok(())
}

/// The game has saved: close for real.
#[tauri::command]
fn close_now(app: AppHandle, state: tauri::State<AppState>) {
    state.closing.store(true, Ordering::SeqCst);
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.close();
    }
}

fn remember_size(app: &AppHandle) {
    let (Some(w), Some(state)) = (app.get_webview_window("main"), app.try_state::<AppState>()) else {
        return;
    };
    if let (Ok(size), Ok(scale)) = (w.inner_size(), w.scale_factor()) {
        let logical = size.to_logical::<f64>(scale);
        let mut s = lock(&state.settings);
        s.width = Some(logical.width);
        s.height = Some(logical.height);
    }
    save_settings(&state);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            fs::create_dir_all(&dir)?;
            let settings: Settings = fs::read_to_string(dir.join(SETTINGS_FILE))
                .ok()
                .and_then(|t| serde_json::from_str(&t).ok())
                .unwrap_or_default();
            if let Some(w) = app.get_webview_window("main") {
                if let (Some(width), Some(height)) = (settings.width, settings.height) {
                    if width >= 360.0 && height >= 480.0 && width <= 4000.0 && height <= 4000.0 {
                        let _ = w.set_size(tauri::LogicalSize::new(width, height));
                    }
                }
                let _ = w.set_always_on_top(settings.always_on_top);
                let _ = w.show();
            }
            app.manage(AppState {
                dir,
                settings: Mutex::new(settings),
                write_lock: Mutex::new(()),
                closing: AtomicBool::new(false),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            load_slots,
            get_settings,
            write_slot,
            export_save,
            import_save,
            open_save_folder,
            set_always_on_top,
            close_now
        ])
        .build(tauri::generate_context!())
        .expect("error while building Idle Hoard");

    app.run(|app, event| {
        if let RunEvent::WindowEvent {
            label,
            event: WindowEvent::CloseRequested { api, .. },
            ..
        } = event
        {
            if label != "main" {
                return;
            }
            let state = app.state::<AppState>();
            if state.closing.load(Ordering::SeqCst) {
                return;
            }
            // hold the window open while the game saves; it calls close_now when done
            api.prevent_close();
            remember_size(app);
            state.closing.store(true, Ordering::SeqCst);
            let _ = app.emit_to("main", "close-requested", ());
            // if the page doesn't answer (it froze, or failed to load), close anyway
            let handle = app.clone();
            std::thread::spawn(move || {
                std::thread::sleep(CLOSE_WAIT);
                if let Some(w) = handle.get_webview_window("main") {
                    let _ = w.close();
                }
            });
        }
    });
}
