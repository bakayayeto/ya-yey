pub mod cache;
pub mod lrclib;
pub mod parser;
pub mod sync;

use std::sync::Arc;

use chrono::Utc;
use serde::{Deserialize, Serialize};

use crate::lyrics::cache::{CachedLyricsRecord, LyricsCache};
use crate::lyrics::lrclib::{LrclibClient, LrclibError};
use crate::lyrics::parser::{instrumental_lyrics, parse_lrc, parse_plain_lyrics, ParsedLyrics};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum LyricsStatus {
    Synced,
    Plain,
    Instrumental,
    NotFound,
    Error,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LyricsPayload {
    pub cache_key: String,
    pub status: LyricsStatus,
    pub from_cache: bool,
    pub user_offset_ms: i64,
    pub lyrics: ParsedLyrics,
    pub error_message: Option<String>,
}

pub struct LyricsService {
    cache: Arc<LyricsCache>,
    client: LrclibClient,
}

impl LyricsService {
    pub fn new(cache: Arc<LyricsCache>, client: LrclibClient) -> Self {
        Self { cache, client }
    }

    pub fn cache(&self) -> &Arc<LyricsCache> {
        &self.cache
    }

    /// Resolve lyrics for a track: checks local SQLite cache first, then falls back to LRCLIB API.
    pub async fn resolve_lyrics(
        &self,
        track_name: &str,
        artist_name: &str,
        album_name: &str,
        duration_secs: i64,
        force_refresh: bool,
    ) -> LyricsPayload {
        let cache_key = LyricsCache::make_cache_key(artist_name, track_name, duration_secs);
        let user_offset_ms = self.cache.get_track_offset(&cache_key).unwrap_or(0);

        if !force_refresh {
            if let Ok(Some(rec)) = self.cache.get(&cache_key) {
                return record_to_payload(&rec, true, user_offset_ms);
            }
        }

        match self
            .client
            .fetch_lyrics(track_name, artist_name, album_name, duration_secs)
            .await
        {
            Ok(track) => {
                let record = CachedLyricsRecord {
                    cache_key: cache_key.clone(),
                    track_name: track_name.to_string(),
                    artist_name: artist_name.to_string(),
                    album_name: album_name.to_string(),
                    duration_secs,
                    synced_lyrics: track.synced_lyrics,
                    plain_lyrics: track.plain_lyrics,
                    instrumental: track.instrumental,
                    not_found: false,
                    fetched_at: Utc::now().timestamp(),
                };
                let _ = self.cache.put(&record);
                record_to_payload(&record, false, user_offset_ms)
            }
            Err(LrclibError::NotFound) => {
                let record = CachedLyricsRecord {
                    cache_key: cache_key.clone(),
                    track_name: track_name.to_string(),
                    artist_name: artist_name.to_string(),
                    album_name: album_name.to_string(),
                    duration_secs,
                    synced_lyrics: None,
                    plain_lyrics: None,
                    instrumental: false,
                    not_found: true,
                    fetched_at: Utc::now().timestamp(),
                };
                let _ = self.cache.put(&record);
                LyricsPayload {
                    cache_key,
                    status: LyricsStatus::NotFound,
                    from_cache: false,
                    user_offset_ms,
                    lyrics: ParsedLyrics {
                        lines: Vec::new(),
                        offset_ms: 0,
                        is_synced: false,
                        plain_lines: Vec::new(),
                        instrumental: false,
                    },
                    error_message: None,
                }
            }
            Err(err) => LyricsPayload {
                cache_key,
                status: LyricsStatus::Error,
                from_cache: false,
                user_offset_ms,
                lyrics: ParsedLyrics {
                    lines: Vec::new(),
                    offset_ms: 0,
                    is_synced: false,
                    plain_lines: Vec::new(),
                    instrumental: false,
                },
                error_message: Some(err.to_string()),
            },
        }
    }
}

fn record_to_payload(
    rec: &CachedLyricsRecord,
    from_cache: bool,
    user_offset_ms: i64,
) -> LyricsPayload {
    if rec.not_found {
        return LyricsPayload {
            cache_key: rec.cache_key.clone(),
            status: LyricsStatus::NotFound,
            from_cache,
            user_offset_ms,
            lyrics: ParsedLyrics {
                lines: Vec::new(),
                offset_ms: 0,
                is_synced: false,
                plain_lines: Vec::new(),
                instrumental: false,
            },
            error_message: None,
        };
    }

    if rec.instrumental {
        return LyricsPayload {
            cache_key: rec.cache_key.clone(),
            status: LyricsStatus::Instrumental,
            from_cache,
            user_offset_ms,
            lyrics: instrumental_lyrics(),
            error_message: None,
        };
    }

    if let Some(ref synced) = rec.synced_lyrics {
        let parsed = parse_lrc(synced);
        if parsed.is_synced {
            return LyricsPayload {
                cache_key: rec.cache_key.clone(),
                status: LyricsStatus::Synced,
                from_cache,
                user_offset_ms,
                lyrics: parsed,
                error_message: None,
            };
        }
    }

    if let Some(ref plain) = rec.plain_lyrics {
        let parsed = parse_plain_lyrics(plain);
        if !parsed.plain_lines.is_empty() {
            return LyricsPayload {
                cache_key: rec.cache_key.clone(),
                status: LyricsStatus::Plain,
                from_cache,
                user_offset_ms,
                lyrics: parsed,
                error_message: None,
            };
        }
    }

    LyricsPayload {
        cache_key: rec.cache_key.clone(),
        status: LyricsStatus::NotFound,
        from_cache,
        user_offset_ms,
        lyrics: ParsedLyrics {
            lines: Vec::new(),
            offset_ms: 0,
            is_synced: false,
            plain_lines: Vec::new(),
            instrumental: false,
        },
        error_message: None,
    }
}
