use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum PlaybackSource {
    Smtc,
    SpotifyApi,
    None,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum PlaybackState {
    Playing,
    Paused,
    Stopped,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrackInfo {
    pub track_id: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub duration_ms: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaybackSnapshot {
    pub source: PlaybackSource,
    pub state: PlaybackState,
    pub track: Option<TrackInfo>,
    /// Anchored track playback position in milliseconds at `recorded_at_unix_ms`.
    pub position_ms: i64,
    /// UTC Unix timestamp (ms) when `position_ms` was measured, enabling smooth 60fps UI interpolation.
    pub recorded_at_unix_ms: i64,
}

impl PlaybackSnapshot {
    pub fn idle() -> Self {
        Self {
            source: PlaybackSource::None,
            state: PlaybackState::Stopped,
            track: None,
            position_ms: 0,
            recorded_at_unix_ms: chrono::Utc::now().timestamp_millis(),
        }
    }
}
