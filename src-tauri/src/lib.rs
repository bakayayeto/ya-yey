pub mod backdrop;
pub mod commands;
pub mod config;
pub mod lyrics;
pub mod playback;
pub mod security;
pub mod tray;
pub mod window;

use std::sync::Arc;

use tauri::{AppHandle, Manager, WindowEvent};
use tauri_plugin_autostart::MacosLauncher;
use tokio::sync::RwLock;

pub const EVENT_UPDATE_STATUS: &str = "yayey://update-status";

use crate::backdrop::{start_backdrop_monitor, BackdropTone};
use crate::commands::{register_click_through_shortcut, AppState};
use crate::config::AppConfig;
use crate::lyrics::cache::LyricsCache;
use crate::lyrics::lrclib::LrclibClient;
use crate::lyrics::LyricsService;
use crate::playback::PlaybackCoordinator;
use crate::tray::build_system_tray;
use crate::window::{
    restore_overlay_bounds, OverlayWindowState, LANDING_LABEL, OVERLAY_LABEL, SETTINGS_LABEL,
};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let _ = tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| tracing_subscriber::EnvFilter::new("info")),
        )
        .try_init();

    let initial_config = AppConfig::load_from(&AppConfig::config_path());
    let config_state = Arc::new(RwLock::new(initial_config.clone()));

    let cache = Arc::new(
        LyricsCache::open(&AppConfig::cache_db_path())
            .or_else(|_| LyricsCache::open_in_memory())
            .expect("failed to initialize lyrics cache"),
    );
    let lrclib_client = LrclibClient::new().expect("failed to initialize LRCLIB client");
    let lyrics_service = Arc::new(LyricsService::new(cache, lrclib_client));
    let coordinator = Arc::new(PlaybackCoordinator::new());
    let window_state = Arc::new(OverlayWindowState::new());
    let backdrop_tone = Arc::new(RwLock::new(BackdropTone::Light));

    let app_state = AppState {
        config: Arc::clone(&config_state),
        lyrics_service: Arc::clone(&lyrics_service),
        coordinator: Arc::clone(&coordinator),
        window_state: Arc::clone(&window_state),
        backdrop_tone: Arc::clone(&backdrop_tone),
    };

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            let overlay_active = app
                .try_state::<AppState>()
                .map(|s| s.window_state.visible.load(std::sync::atomic::Ordering::SeqCst))
                .unwrap_or(false);

            if overlay_active {
                if let Some(win) = app.get_webview_window(OVERLAY_LABEL) {
                    let _ = win.show();
                    let _ = win.unminimize();
                    let _ = win.set_always_on_top(true);
                }
            } else if let Some(landing) = app.get_webview_window(LANDING_LABEL) {
                let _ = landing.show();
                let _ = landing.unminimize();
                let _ = landing.set_focus();
            }
        }))
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec!["--minimized"]),
        ))
        .manage(app_state)
        .invoke_handler(tauri::generate_handler![
            commands::get_config,
            commands::update_config,
            commands::get_playback_state,
            commands::get_current_lyrics,
            commands::refresh_current_lyrics,
            commands::nudge_track_offset,
            commands::get_lock_state,
            commands::set_lock_state,
            commands::hide_overlay,
            commands::open_settings,
            commands::is_spotify_open,
            commands::open_spotify_app,
            commands::enter_overlay_mode,
            commands::open_landing_room,
            commands::save_overlay_bounds,
            commands::get_spotify_status,
            commands::connect_spotify,
            commands::disconnect_spotify,
            commands::open_spotify_dashboard,
            commands::get_backdrop_tone,
            commands::get_cache_stats,
            commands::clear_lyrics_cache,
        ])
        .setup(move |app| {
            let handle = app.handle().clone();

            // Restore dual-monitor overlay bounds safely
            if let Some(overlay) = app.get_webview_window(OVERLAY_LABEL) {
                restore_overlay_bounds(&overlay, initial_config.overlay_bounds.as_ref());
                let _ = overlay.set_always_on_top(true);
            }

            // Closing the landing room quits cleanly if overlay isn't active; otherwise just hides it
            if let Some(landing_win) = app.get_webview_window(LANDING_LABEL) {
                let win_clone = landing_win.clone();
                let app_close = handle.clone();
                let ws_close = Arc::clone(&window_state);
                landing_win.on_window_event(move |event| {
                    if let WindowEvent::CloseRequested { api, .. } = event {
                        api.prevent_close();
                        if ws_close.visible.load(std::sync::atomic::Ordering::SeqCst) {
                            let _ = win_clone.hide();
                        } else {
                            app_close.exit(0);
                        }
                    }
                });
            }

            // Hide settings window on close instead of destroying it
            if let Some(settings_win) = app.get_webview_window(SETTINGS_LABEL) {
                let win_clone = settings_win.clone();
                settings_win.on_window_event(move |event| {
                    if let WindowEvent::CloseRequested { api, .. } = event {
                        api.prevent_close();
                        let _ = win_clone.hide();
                    }
                });
            }

            // System tray
            build_system_tray(&handle, Arc::clone(&config_state), Arc::clone(&window_state))?;

            // Global click-through shortcut (Ctrl+Shift+L by default)
            if let Err(err) =
                register_click_through_shortcut(&handle, &initial_config.click_through_shortcut)
            {
                tracing::warn!("{err}");
            }

            // Start zero-latency SMTC + Spotify Web API fallback coordinator
            PlaybackCoordinator::start_background_loop(
                Arc::clone(&coordinator),
                Arc::clone(&lyrics_service),
                Arc::clone(&config_state),
                handle.clone(),
            );

            // Real-time background luminance monitor so lyrics adapt to light/dark windows
            start_backdrop_monitor(
                handle.clone(),
                Arc::clone(&config_state),
                Arc::clone(&window_state),
                Arc::clone(&backdrop_tone),
            );

            // Discord-style silent startup auto-updater (runs in release builds when enabled)
            if initial_config.auto_update_on_startup {
                spawn_startup_auto_updater(handle);
            }

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Ya Yey");
}

#[cfg(not(debug_assertions))]
fn spawn_startup_auto_updater(app: AppHandle) {
    use std::time::Duration;
    use tauri::Emitter;
    use tauri_plugin_updater::UpdaterExt;

    tauri::async_runtime::spawn(async move {
        // Brief delay so the overlay renders immediately with zero startup lag
        tokio::time::sleep(Duration::from_secs(3)).await;

        let Ok(updater) = app.updater() else {
            return;
        };

        let Ok(Some(update)) = updater.check().await else {
            return;
        };

        let version = update.version.clone();
        tracing::info!("Found signed Ya Yey update v{version}; downloading...");
        let _ = app.emit(
            EVENT_UPDATE_STATUS,
            format!("Updating Ya Yey to v{version}…"),
        );

        let app_progress = app.clone();
        let version_progress = version.clone();
        let mut downloaded: usize = 0;

        let app_finish = app.clone();
        let version_finish = version.clone();

        match update
            .download_and_install(
                move |chunk_len, content_len| {
                    downloaded = downloaded.saturating_add(chunk_len);
                    if let Some(total) = content_len.filter(|&t| t > 0) {
                        let pct = ((downloaded as f64 / total as f64) * 100.0).min(100.0) as u8;
                        let _ = app_progress.emit(
                            EVENT_UPDATE_STATUS,
                            format!("Updating Ya Yey to v{version_progress} ({pct}%)…"),
                        );
                    }
                },
                move || {
                    let _ = app_finish.emit(
                        EVENT_UPDATE_STATUS,
                        format!("Installing Ya Yey v{version_finish} — restarting…"),
                    );
                },
            )
            .await
        {
            Ok(()) => {
                tracing::info!("Installed Ya Yey v{version}; restarting into new version.");
                app.restart();
            }
            Err(err) => {
                tracing::warn!("Background auto-update skipped: {err}");
                let _ = app.emit(EVENT_UPDATE_STATUS, Option::<String>::None);
            }
        }
    });
}

#[cfg(debug_assertions)]
fn spawn_startup_auto_updater(_app: AppHandle) {
    // Skipped in debug/dev builds so `tauri dev` does not self-overwrite while developing.
}
