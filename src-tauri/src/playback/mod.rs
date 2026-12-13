pub mod smtc;
pub mod spotify_api;
pub mod spotify_launch;
pub mod types;

use std::sync::Arc;
use std::time::{Duration, Instant};

use tauri::{AppHandle, Emitter};
use tokio::sync::RwLock;

use crate::config::{AppConfig, PlaybackPreference};
use crate::lyrics::{LyricsPayload, LyricsService};
use crate::playback::smtc::read_spotify_smtc;
use crate::playback::spotify_api::{SpotifyApiClient, SpotifyApiError};
use crate::playback::types::{PlaybackSnapshot, PlaybackState, TrackInfo};

pub const EVENT_PLAYBACK_UPDATE: &str = "yayey://playback-update";
pub const EVENT_LYRICS_UPDATE: &str = "yayey://lyrics-update";

pub struct PlaybackCoordinator {
    pub latest_snapshot: RwLock<PlaybackSnapshot>,
    pub latest_lyrics: RwLock<Option<LyricsPayload>>,
    pub spotify_client: SpotifyApiClient,
}

impl PlaybackCoordinator {
    pub fn new() -> Self {
        Self {
            latest_snapshot: RwLock::new(PlaybackSnapshot::idle()),
            latest_lyrics: RwLock::new(None),
            spotify_client: SpotifyApiClient::new().expect("failed to build Spotify HTTP client"),
        }
    }

    /// Spawn the low-overhead background playback monitor.
    pub fn start_background_loop(
        coordinator: Arc<Self>,
        lyrics_service: Arc<LyricsService>,
        config_state: Arc<RwLock<AppConfig>>,
        app_handle: AppHandle,
    ) {
        tauri::async_runtime::spawn(async move {
            let mut last_track_key: Option<String> = None;
            let mut last_emitted: Option<PlaybackSnapshot> = None;
            let mut rate_limit_until: Option<Instant> = None;
            let mut last_api_poll: Option<Instant> = None;

            loop {
                let (pref, client_id) = {
                    let cfg = config_state.read().await;
                    (
                        cfg.playback_source,
                        crate::playback::spotify_api::resolve_spotify_client_id(
                            &cfg.spotify_client_id,
                        ),
                    )
                };

                let mut snapshot: Option<PlaybackSnapshot> = None;

                // 1. Primary: Zero-latency Windows SMTC
                if pref != PlaybackPreference::SpotifyApiOnly {
                    if let Ok(Some(smtc_snap)) = read_spotify_smtc().await {
                        snapshot = Some(smtc_snap);
                    }
                }

                // 2. Fallback: Spotify Web API OAuth PKCE (when SMTC has no session or Web API preferred)
                if snapshot.is_none()
                    && pref != PlaybackPreference::SmtcOnly
                    && !client_id.is_empty()
                    && coordinator.spotify_client.is_connected()
                {
                    let rate_ok = rate_limit_until
                        .map(|until| Instant::now() >= until)
                        .unwrap_or(true);
                    let interval_ok = last_api_poll
                        .map(|t| t.elapsed() >= Duration::from_millis(2_500))
                        .unwrap_or(true);

                    if rate_ok && interval_ok {
                        last_api_poll = Some(Instant::now());
                        match coordinator
                            .spotify_client
                            .fetch_currently_playing(&client_id)
                            .await
                        {
                            Ok(Some(api_snap)) => {
                                snapshot = Some(api_snap);
                            }
                            Ok(None) => {}
                            Err(SpotifyApiError::RateLimited(secs)) => {
                                rate_limit_until = Some(Instant::now() + Duration::from_secs(secs));
                            }
                            Err(err) => {
                                tracing::debug!("Spotify Web API poll error: {err}");
                            }
                        }
                    } else if let Some(prev) = last_emitted.as_ref() {
                        // Preserve last known Web API snapshot between poll ticks
                        if prev.track.is_some() {
                            snapshot = Some(prev.clone());
                        }
                    }
                }

                let current = snapshot.unwrap_or_else(PlaybackSnapshot::idle);

                // Determine if we need to fetch lyrics for a newly started track
                let current_track_key = current.track.as_ref().map(track_identity_key);
                if current_track_key != last_track_key {
                    last_track_key = current_track_key.clone();
                    if let Some(track) = current.track.clone() {
                        let lyrics_svc = Arc::clone(&lyrics_service);
                        let coord_clone = Arc::clone(&coordinator);
                        let app_clone = app_handle.clone();
                        tauri::async_runtime::spawn(async move {
                            let duration_secs = (track.duration_ms + 500) / 1000;
                            let payload = lyrics_svc
                                .resolve_lyrics(
                                    &track.title,
                                    &track.artist,
                                    &track.album,
                                    duration_secs,
                                    false,
                                )
                                .await;
                            *coord_clone.latest_lyrics.write().await = Some(payload.clone());
                            let _ = app_clone.emit(EVENT_LYRICS_UPDATE, &payload);
                        });
                    } else {
                        *coordinator.latest_lyrics.write().await = None;
                        let _ = app_handle.emit(EVENT_LYRICS_UPDATE, Option::<LyricsPayload>::None);
                    }
                }

                if should_emit_snapshot(last_emitted.as_ref(), &current) {
                    *coordinator.latest_snapshot.write().await = current.clone();
                    last_emitted = Some(current.clone());
                    let _ = app_handle.emit(EVENT_PLAYBACK_UPDATE, &current);
                }

                // Adaptive sleep: responsive while playing, ultra-low CPU when paused/idle
                let sleep_ms = match current.state {
                    PlaybackState::Playing => 450,
                    PlaybackState::Paused => 900,
                    PlaybackState::Stopped => 1_500,
                };
                tokio::time::sleep(Duration::from_millis(sleep_ms)).await;
            }
        });
    }
}

fn track_identity_key(track: &TrackInfo) -> String {
    format!(
        "{}::{}::{}",
        track.artist.to_lowercase(),
        track.title.to_lowercase(),
        (track.duration_ms + 500) / 1000
    )
}

/// Only emit IPC playback events when track, state, source, or drift changes significantly
/// (>350ms drift vs smooth client extrapolation), preventing unnecessary WebView wakeups.
fn should_emit_snapshot(prev: Option<&PlaybackSnapshot>, next: &PlaybackSnapshot) -> bool {
    let Some(prev) = prev else {
        return true;
    };
    if prev.source != next.source || prev.state != next.state || prev.track != next.track {
        return true;
    }
    if next.track.is_none() {
        return false;
    }
    let elapsed_ms = (next.recorded_at_unix_ms - prev.recorded_at_unix_ms).max(0);
    let expected_pos = if prev.state == PlaybackState::Playing {
        prev.position_ms.saturating_add(elapsed_ms)
    } else {
        prev.position_ms
    };
    (next.position_ms - expected_pos).abs() > 350
}
