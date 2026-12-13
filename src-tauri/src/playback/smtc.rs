use crate::playback::types::PlaybackSnapshot;

#[cfg(target_os = "windows")]
mod imp {
    use chrono::Utc;
    use windows::Media::Control::{
        GlobalSystemMediaTransportControlsSessionManager,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus,
    };

    use crate::playback::types::{PlaybackSnapshot, PlaybackSource, PlaybackState, TrackInfo};
    use crate::security::sanitize::sanitize_single_line;

    /// Windows FILETIME epoch (1601-01-01) to Unix epoch (1970-01-01) in milliseconds.
    const WINDOWS_TO_UNIX_EPOCH_MS: i64 = 11_644_473_600_000;

    fn is_spotify_aumid(aumid: &str) -> bool {
        let lower = aumid.to_ascii_lowercase();
        lower.contains("spotify")
    }

    pub fn read_spotify_smtc_blocking() -> Result<Option<PlaybackSnapshot>, String> {
        let manager = GlobalSystemMediaTransportControlsSessionManager::RequestAsync()
            .map_err(|e| format!("SMTC RequestAsync failed: {e}"))?
            .get()
            .map_err(|e| format!("SMTC manager get failed: {e}"))?;

        let sessions = manager
            .GetSessions()
            .map_err(|e| format!("SMTC GetSessions failed: {e}"))?;

        let count = sessions.Size().unwrap_or(0);
        let mut selected = None;

        for idx in 0..count {
            if let Ok(session) = sessions.GetAt(idx) {
                let aumid = session
                    .SourceAppUserModelId()
                    .map(|s| s.to_string_lossy())
                    .unwrap_or_default();
                if is_spotify_aumid(&aumid) {
                    selected = Some(session);
                    break;
                }
            }
        }

        let Some(session) = selected else {
            return Ok(None);
        };

        let playback_info = session
            .GetPlaybackInfo()
            .map_err(|e| format!("SMTC GetPlaybackInfo failed: {e}"))?;
        let status = playback_info
            .PlaybackStatus()
            .unwrap_or(GlobalSystemMediaTransportControlsSessionPlaybackStatus::Closed);

        let state = match status {
            GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing => {
                PlaybackState::Playing
            }
            GlobalSystemMediaTransportControlsSessionPlaybackStatus::Paused => {
                PlaybackState::Paused
            }
            _ => PlaybackState::Stopped,
        };

        let media_props = session
            .TryGetMediaPropertiesAsync()
            .map_err(|e| format!("SMTC TryGetMediaPropertiesAsync failed: {e}"))?
            .get()
            .map_err(|e| format!("SMTC media properties get failed: {e}"))?;

        let raw_title = media_props
            .Title()
            .map(|s| s.to_string_lossy())
            .unwrap_or_default();
        let raw_artist = media_props
            .Artist()
            .map(|s| s.to_string_lossy())
            .unwrap_or_default();
        let raw_album = media_props
            .AlbumTitle()
            .map(|s| s.to_string_lossy())
            .unwrap_or_default();

        let title = sanitize_single_line(&raw_title, 200);
        let artist = sanitize_single_line(&raw_artist, 200);
        let album = sanitize_single_line(&raw_album, 200);

        if title.is_empty() && artist.is_empty() {
            return Ok(None);
        }

        let timeline = session
            .GetTimelineProperties()
            .map_err(|e| format!("SMTC GetTimelineProperties failed: {e}"))?;

        let raw_pos_ms = timeline
            .Position()
            .map(|t| t.Duration / 10_000)
            .unwrap_or(0)
            .max(0);
        let duration_ms = timeline
            .EndTime()
            .map(|t| t.Duration / 10_000)
            .unwrap_or(0)
            .max(0);

        let now_ms = Utc::now().timestamp_millis();
        let last_updated_unix_ms = timeline
            .LastUpdatedTime()
            .ok()
            .and_then(|dt| {
                if dt.UniversalTime <= 0 {
                    None
                } else {
                    Some((dt.UniversalTime / 10_000) - WINDOWS_TO_UNIX_EPOCH_MS)
                }
            })
            .filter(|ts| *ts > 0 && *ts <= now_ms + 2_000 && now_ms - *ts < 3_600_000)
            .unwrap_or(now_ms);

        // Anchor position to `now_ms` using SMTC's LastUpdatedTime when Playing
        let extrapolated_pos = if state == PlaybackState::Playing {
            let elapsed = (now_ms - last_updated_unix_ms).max(0);
            let pos = raw_pos_ms.saturating_add(elapsed);
            if duration_ms > 0 {
                pos.min(duration_ms)
            } else {
                pos
            }
        } else {
            raw_pos_ms
        };

        let track_id = format!(
            "smtc::{}::{}::{}",
            artist.to_lowercase(),
            title.to_lowercase(),
            duration_ms / 1000
        );

        Ok(Some(PlaybackSnapshot {
            source: PlaybackSource::Smtc,
            state,
            track: Some(TrackInfo {
                track_id,
                title,
                artist,
                album,
                duration_ms,
            }),
            position_ms: extrapolated_pos,
            recorded_at_unix_ms: now_ms,
        }))
    }
}

#[cfg(not(target_os = "windows"))]
mod imp {
    use crate::playback::types::PlaybackSnapshot;

    pub fn read_spotify_smtc_blocking() -> Result<Option<PlaybackSnapshot>, String> {
        Ok(None)
    }
}

/// Async wrapper around blocking WinRT SMTC queries so Tokio runtime threads never stall.
pub async fn read_spotify_smtc() -> Result<Option<PlaybackSnapshot>, String> {
    tokio::task::spawn_blocking(imp::read_spotify_smtc_blocking)
        .await
        .map_err(|e| format!("SMTC worker join error: {e}"))?
}
