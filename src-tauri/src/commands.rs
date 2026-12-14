use std::sync::atomic::Ordering;
use std::sync::Arc;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
use tokio::sync::RwLock;

use crate::backdrop::BackdropTone;
use crate::config::AppConfig;
use crate::lyrics::{LyricsPayload, LyricsService};
use crate::playback::spotify_api::{
    open_spotify_developer_dashboard, resolve_spotify_client_id, SPOTIFY_REDIRECT_URI,
};
use crate::playback::spotify_launch::{is_spotify_process_running, launch_spotify_app};
use crate::playback::types::PlaybackSnapshot;
use crate::playback::{PlaybackCoordinator, EVENT_LYRICS_UPDATE};
use crate::window::{
    enter_overlay_from_landing, open_landing_window, open_settings_window,
    save_current_overlay_bounds, set_overlay_locked, set_overlay_visible, toggle_overlay_locked,
    OverlayWindowState, EVENT_CONFIG_CHANGED,
};

pub struct AppState {
    pub config: Arc<RwLock<AppConfig>>,
    pub lyrics_service: Arc<LyricsService>,
    pub coordinator: Arc<PlaybackCoordinator>,
    pub window_state: Arc<OverlayWindowState>,
    pub backdrop_tone: Arc<RwLock<BackdropTone>>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SpotifyStatusResponse {
    pub connected: bool,
    pub redirect_uri: &'static str,
    pub has_client_id: bool,
    pub has_default_client_id: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CacheStatsResponse {
    pub cached_tracks: i64,
}

#[tauri::command]
pub async fn get_config(state: State<'_, AppState>) -> Result<AppConfig, String> {
    Ok(state.config.read().await.clone())
}

#[tauri::command]
pub async fn update_config(
    app: AppHandle,
    state: State<'_, AppState>,
    new_config: AppConfig,
) -> Result<AppConfig, String> {
    let sanitized = new_config.sanitized()?;
    let old_shortcut = state.config.read().await.click_through_shortcut.clone();

    if sanitized.click_through_shortcut != old_shortcut {
        register_click_through_shortcut(&app, &sanitized.click_through_shortcut)?;
    }

    {
        let mut cfg = state.config.write().await;
        *cfg = sanitized.clone();
        cfg.save_to(&AppConfig::config_path())?;
    }

    let _ = app.emit(EVENT_CONFIG_CHANGED, &sanitized);
    Ok(sanitized)
}

#[tauri::command]
pub async fn get_playback_state(state: State<'_, AppState>) -> Result<PlaybackSnapshot, String> {
    Ok(state.coordinator.latest_snapshot.read().await.clone())
}

#[tauri::command]
pub async fn get_current_lyrics(state: State<'_, AppState>) -> Result<Option<LyricsPayload>, String> {
    Ok(state.coordinator.latest_lyrics.read().await.clone())
}

#[tauri::command]
pub async fn refresh_current_lyrics(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Option<LyricsPayload>, String> {
    let snap = state.coordinator.latest_snapshot.read().await.clone();
    let Some(track) = snap.track else {
        return Ok(None);
    };
    let duration_secs = (track.duration_ms + 500) / 1000;
    let payload = state
        .lyrics_service
        .resolve_lyrics(&track.title, &track.artist, &track.album, duration_secs, true)
        .await;
    *state.coordinator.latest_lyrics.write().await = Some(payload.clone());
    let _ = app.emit(EVENT_LYRICS_UPDATE, &payload);
    Ok(Some(payload))
}

#[tauri::command]
pub async fn nudge_track_offset(
    app: AppHandle,
    state: State<'_, AppState>,
    delta_ms: i64,
) -> Result<i64, String> {
    let delta = delta_ms.clamp(-5_000, 5_000);
    let mut guard = state.coordinator.latest_lyrics.write().await;
    let Some(payload) = guard.as_mut() else {
        return Err("No active track to adjust sync offset.".into());
    };
    let next_offset = payload.user_offset_ms.saturating_add(delta).clamp(-15_000, 15_000);
    state
        .lyrics_service
        .cache()
        .set_track_offset(&payload.cache_key, next_offset)
        .map_err(|e| e.to_string())?;
    payload.user_offset_ms = next_offset;
    let cloned = payload.clone();
    drop(guard);
    let _ = app.emit(EVENT_LYRICS_UPDATE, &cloned);
    Ok(next_offset)
}

#[tauri::command]
pub async fn get_lock_state(state: State<'_, AppState>) -> Result<bool, String> {
    Ok(state.window_state.locked.load(Ordering::SeqCst))
}

#[tauri::command]
pub async fn set_lock_state(
    app: AppHandle,
    state: State<'_, AppState>,
    locked: bool,
) -> Result<bool, String> {
    set_overlay_locked(&app, &state.window_state, locked)
}

#[tauri::command]
pub async fn hide_overlay(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    set_overlay_visible(&app, &state.window_state, None, false)?;
    Ok(())
}

#[tauri::command]
pub async fn open_settings(app: AppHandle) -> Result<(), String> {
    open_settings_window(&app)
}

#[tauri::command]
pub async fn is_spotify_open(state: State<'_, AppState>) -> Result<bool, String> {
    let process_running = tokio::task::spawn_blocking(is_spotify_process_running)
        .await
        .unwrap_or(false);
    if process_running {
        return Ok(true);
    }
    let snap = state.coordinator.latest_snapshot.read().await;
    Ok(snap.track.is_some())
}

#[tauri::command]
pub async fn open_spotify_app() -> Result<(), String> {
    tokio::task::spawn_blocking(launch_spotify_app)
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn enter_overlay_mode(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let bounds = state.config.read().await.overlay_bounds.clone();
    enter_overlay_from_landing(&app, &state.window_state, bounds.as_ref())
}

#[tauri::command]
pub async fn open_landing_room(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<(), String> {
    open_landing_window(&app, &state.window_state)
}

#[tauri::command]
pub async fn save_overlay_bounds(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<(), String> {
    save_current_overlay_bounds(&app, &state.config).await
}

#[tauri::command]
pub async fn get_spotify_status(state: State<'_, AppState>) -> Result<SpotifyStatusResponse, String> {
    let configured = state.config.read().await.spotify_client_id.clone();
    let has_default = !crate::playback::spotify_api::default_spotify_client_id()
        .trim()
        .is_empty();
    let has_client_id = !resolve_spotify_client_id(&configured).is_empty();
    Ok(SpotifyStatusResponse {
        connected: state.coordinator.spotify_client.is_connected(),
        redirect_uri: SPOTIFY_REDIRECT_URI,
        has_client_id,
        has_default_client_id: has_default,
    })
}

#[tauri::command]
pub async fn connect_spotify(
    state: State<'_, AppState>,
    client_id: String,
) -> Result<SpotifyStatusResponse, String> {
    let effective_raw = if client_id.trim().is_empty() {
        let configured = state.config.read().await.spotify_client_id.clone();
        resolve_spotify_client_id(&configured)
    } else {
        client_id
    };

    let sanitized_id = crate::security::sanitize::validate_spotify_client_id(&effective_raw)?;
    if sanitized_id.is_empty() {
        return Err(
            "Enter your Spotify Client ID once (click 'Open Spotify Dashboard' to get one in 30s)."
                .into(),
        );
    }

    if !client_id_is_default(&sanitized_id) {
        let mut cfg = state.config.write().await;
        cfg.spotify_client_id = sanitized_id.clone();
        cfg.save_to(&AppConfig::config_path())?;
    }

    state
        .coordinator
        .spotify_client
        .authenticate_pkce(&sanitized_id)
        .await
        .map_err(|e| e.to_string())?;

    let has_default = !crate::playback::spotify_api::default_spotify_client_id()
        .trim()
        .is_empty();
    Ok(SpotifyStatusResponse {
        connected: true,
        redirect_uri: SPOTIFY_REDIRECT_URI,
        has_client_id: true,
        has_default_client_id: has_default,
    })
}

fn client_id_is_default(id: &str) -> bool {
    let def = crate::playback::spotify_api::default_spotify_client_id().trim();
    !def.is_empty() && def == id
}

#[tauri::command]
pub async fn open_spotify_dashboard() -> Result<(), String> {
    open_spotify_developer_dashboard().map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn disconnect_spotify(state: State<'_, AppState>) -> Result<SpotifyStatusResponse, String> {
    state
        .coordinator
        .spotify_client
        .disconnect()
        .map_err(|e| e.to_string())?;
    let configured = state.config.read().await.spotify_client_id.clone();
    let has_default = !crate::playback::spotify_api::default_spotify_client_id()
        .trim()
        .is_empty();
    let has_client_id = !resolve_spotify_client_id(&configured).is_empty();
    Ok(SpotifyStatusResponse {
        connected: false,
        redirect_uri: SPOTIFY_REDIRECT_URI,
        has_client_id,
        has_default_client_id: has_default,
    })
}

#[tauri::command]
pub async fn get_backdrop_tone(state: State<'_, AppState>) -> Result<BackdropTone, String> {
    Ok(*state.backdrop_tone.read().await)
}

#[tauri::command]
pub async fn get_cache_stats(state: State<'_, AppState>) -> Result<CacheStatsResponse, String> {
    let cached_tracks = state
        .lyrics_service
        .cache()
        .cached_count()
        .map_err(|e| e.to_string())?;
    Ok(CacheStatsResponse { cached_tracks })
}

#[tauri::command]
pub async fn clear_lyrics_cache(state: State<'_, AppState>) -> Result<usize, String> {
    state
        .lyrics_service
        .cache()
        .clear_lyrics()
        .map_err(|e| e.to_string())
}

/// Register (or re-register) the global click-through shortcut cleanly.
pub fn register_click_through_shortcut(app: &AppHandle, shortcut: &str) -> Result<(), String> {
    let gs = app.global_shortcut();
    let _ = gs.unregister_all();

    let app_handle = app.clone();
    gs.on_shortcut(shortcut, move |app, _shortcut, event| {
        if event.state() == ShortcutState::Pressed {
            if let Some(state) = app.try_state::<AppState>() {
                let _ = toggle_overlay_locked(app, &state.window_state);
            }
        }
    })
    .map_err(|e| format!("Failed to register global shortcut '{shortcut}': {e}"))?;

    let _ = app_handle;
    Ok(())
}
