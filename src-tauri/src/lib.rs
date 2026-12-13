pub mod commands;
pub mod config;
pub mod lyrics;
pub mod playback;
pub mod security;
pub mod tray;
pub mod window;

use std::sync::Arc;

use tauri::{Manager, WindowEvent};
use tauri_plugin_autostart::MacosLauncher;
use tokio::sync::RwLock;

use crate::commands::{register_click_through_shortcut, AppState};
use crate::config::AppConfig;
use crate::lyrics::cache::LyricsCache;
use crate::lyrics::lrclib::LrclibClient;
use crate::lyrics::LyricsService;
use crate::playback::PlaybackCoordinator;
use crate::tray::build_system_tray;
use crate::window::{restore_overlay_bounds, OverlayWindowState, OVERLAY_LABEL, SETTINGS_LABEL};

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

    let app_state = AppState {
        config: Arc::clone(&config_state),
        lyrics_service: Arc::clone(&lyrics_service),
        coordinator: Arc::clone(&coordinator),
        window_state: Arc::clone(&window_state),
    };

    tauri::Builder::default()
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
            commands::save_overlay_bounds,
            commands::get_spotify_status,
            commands::connect_spotify,
            commands::disconnect_spotify,
            commands::open_spotify_dashboard,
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
                handle,
            );

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Ya Yey");
}
