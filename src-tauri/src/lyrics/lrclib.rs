use std::time::Duration;

use reqwest::StatusCode;
use serde::Deserialize;
use thiserror::Error;
use url::Url;

use crate::security::sanitize::{sanitize_multiline, sanitize_single_line};

const DEFAULT_LRCLIB_BASE_URL: &str = "https://lrclib.net";
const MAX_RESPONSE_BYTES: usize = 512 * 1024;
const REQUEST_TIMEOUT: Duration = Duration::from_secs(8);

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LrclibTrack {
    pub track_name: Option<String>,
    pub artist_name: Option<String>,
    pub album_name: Option<String>,
    pub duration: Option<f64>,
    #[serde(default)]
    pub instrumental: bool,
    pub synced_lyrics: Option<String>,
    pub plain_lyrics: Option<String>,
}

#[derive(Debug, Error)]
pub enum LrclibError {
    #[error("Lyrics not found on LRCLIB")]
    NotFound,
    #[error("Network request failed: {0}")]
    Network(String),
    #[error("Response exceeded safe size limit")]
    ResponseTooLarge,
    #[error("Malformed LRCLIB response: {0}")]
    Parse(String),
    #[error("Invalid LRCLIB endpoint URL: {0}")]
    InvalidUrl(String),
}

#[derive(Clone)]
pub struct LrclibClient {
    http: reqwest::Client,
    base_url: String,
}

impl LrclibClient {
    pub fn new() -> Result<Self, LrclibError> {
        Self::with_base_url(DEFAULT_LRCLIB_BASE_URL)
    }

    pub fn with_base_url(base_url: &str) -> Result<Self, LrclibError> {
        let parsed = Url::parse(base_url).map_err(|e| LrclibError::InvalidUrl(e.to_string()))?;
        let is_https = parsed.scheme() == "https";
        let is_loopback = parsed
            .host_str()
            .map(|h| h == "127.0.0.1" || h == "localhost")
            .unwrap_or(false);
        if !is_https && !is_loopback {
            return Err(LrclibError::InvalidUrl(
                "LRCLIB endpoint must use HTTPS (or loopback for tests).".into(),
            ));
        }

        let http = reqwest::Client::builder()
            .timeout(REQUEST_TIMEOUT)
            .user_agent(concat!(
                "YaYey/",
                env!("CARGO_PKG_VERSION"),
                " (https://github.com/bakayayeto/ya-yey)"
            ))
            .build()
            .map_err(|e| LrclibError::Network(e.to_string()))?;

        Ok(Self {
            http,
            base_url: base_url.trim_end_matches('/').to_string(),
        })
    }

    /// Fetch lyrics using `/api/get` first for exact match, falling back to `/api/search`
    /// if the exact query misses or returns only unsynced lyrics.
    pub async fn fetch_lyrics(
        &self,
        track_name: &str,
        artist_name: &str,
        album_name: &str,
        duration_secs: i64,
    ) -> Result<LrclibTrack, LrclibError> {
        let clean_track = sanitize_single_line(track_name, 200);
        let clean_artist = sanitize_single_line(artist_name, 200);
        let clean_album = sanitize_single_line(album_name, 200);

        if clean_track.is_empty() || clean_artist.is_empty() {
            return Err(LrclibError::NotFound);
        }

        let mut exact_fallback: Option<LrclibTrack> = None;

        if duration_secs > 0 {
            match self
                .fetch_exact(&clean_track, &clean_artist, &clean_album, duration_secs)
                .await
            {
                Ok(track) => {
                    if track.instrumental || has_non_empty(&track.synced_lyrics) {
                        return Ok(sanitize_track(track));
                    }
                    exact_fallback = Some(sanitize_track(track));
                }
                Err(LrclibError::NotFound) => {}
                Err(err) => {
                    // On transient network error, propagate so we don't negative-cache offline misses
                    if matches!(err, LrclibError::Network(_)) {
                        return Err(err);
                    }
                }
            }
        }

        // Fallback: fuzzy search and pick best duration-matched synced candidate
        match self
            .fetch_search(&clean_track, &clean_artist, duration_secs)
            .await
        {
            Ok(track) => Ok(sanitize_track(track)),
            Err(LrclibError::NotFound) => {
                if let Some(exact) = exact_fallback {
                    Ok(exact)
                } else {
                    Err(LrclibError::NotFound)
                }
            }
            Err(err) => {
                if let Some(exact) = exact_fallback {
                    Ok(exact)
                } else {
                    Err(err)
                }
            }
        }
    }

    async fn fetch_exact(
        &self,
        track_name: &str,
        artist_name: &str,
        album_name: &str,
        duration_secs: i64,
    ) -> Result<LrclibTrack, LrclibError> {
        let mut url = Url::parse(&format!("{}/api/get", self.base_url))
            .map_err(|e| LrclibError::InvalidUrl(e.to_string()))?;
        {
            let mut pairs = url.query_pairs_mut();
            pairs.append_pair("track_name", track_name);
            pairs.append_pair("artist_name", artist_name);
            if !album_name.is_empty() {
                pairs.append_pair("album_name", album_name);
            }
            pairs.append_pair("duration", &duration_secs.to_string());
        }

        let resp = self
            .http
            .get(url)
            .send()
            .await
            .map_err(|e| LrclibError::Network(e.to_string()))?;

        if resp.status() == StatusCode::NOT_FOUND {
            return Err(LrclibError::NotFound);
        }
        if !resp.status().is_success() {
            return Err(LrclibError::Network(format!(
                "LRCLIB /api/get returned HTTP {}",
                resp.status()
            )));
        }

        let bytes = read_bounded_bytes(resp).await?;
        serde_json::from_slice::<LrclibTrack>(&bytes)
            .map_err(|e| LrclibError::Parse(e.to_string()))
    }

    async fn fetch_search(
        &self,
        track_name: &str,
        artist_name: &str,
        duration_secs: i64,
    ) -> Result<LrclibTrack, LrclibError> {
        let mut url = Url::parse(&format!("{}/api/search", self.base_url))
            .map_err(|e| LrclibError::InvalidUrl(e.to_string()))?;
        {
            let mut pairs = url.query_pairs_mut();
            pairs.append_pair("track_name", track_name);
            pairs.append_pair("artist_name", artist_name);
        }

        let resp = self
            .http
            .get(url)
            .send()
            .await
            .map_err(|e| LrclibError::Network(e.to_string()))?;

        if resp.status() == StatusCode::NOT_FOUND {
            return Err(LrclibError::NotFound);
        }
        if !resp.status().is_success() {
            return Err(LrclibError::Network(format!(
                "LRCLIB /api/search returned HTTP {}",
                resp.status()
            )));
        }

        let bytes = read_bounded_bytes(resp).await?;
        let candidates = serde_json::from_slice::<Vec<LrclibTrack>>(&bytes)
            .map_err(|e| LrclibError::Parse(e.to_string()))?;

        pick_best_candidate(candidates, duration_secs).ok_or(LrclibError::NotFound)
    }
}

async fn read_bounded_bytes(resp: reqwest::Response) -> Result<Vec<u8>, LrclibError> {
    if let Some(len) = resp.content_length() {
        if len as usize > MAX_RESPONSE_BYTES {
            return Err(LrclibError::ResponseTooLarge);
        }
    }
    let bytes = resp
        .bytes()
        .await
        .map_err(|e| LrclibError::Network(e.to_string()))?;
    if bytes.len() > MAX_RESPONSE_BYTES {
        return Err(LrclibError::ResponseTooLarge);
    }
    Ok(bytes.to_vec())
}

fn has_non_empty(opt: &Option<String>) -> bool {
    opt.as_deref().map(|s| !s.trim().is_empty()).unwrap_or(false)
}

fn pick_best_candidate(
    candidates: Vec<LrclibTrack>,
    target_duration_secs: i64,
) -> Option<LrclibTrack> {
    let mut best: Option<(i32, f64, LrclibTrack)> = None;

    for cand in candidates {
        let dur_diff = match cand.duration {
            Some(d) if target_duration_secs > 0 => (d - target_duration_secs as f64).abs(),
            _ => 0.0,
        };

        // Ignore wildly mismatched durations (e.g., 10-minute live medley vs 3-minute studio)
        if target_duration_secs > 0 && dur_diff > 20.0 {
            continue;
        }

        let tier = if has_non_empty(&cand.synced_lyrics) {
            3
        } else if cand.instrumental {
            2
        } else if has_non_empty(&cand.plain_lyrics) {
            1
        } else {
            0
        };

        if tier == 0 {
            continue;
        }

        let replace = match &best {
            None => true,
            Some((best_tier, best_diff, _)) => {
                tier > *best_tier || (tier == *best_tier && dur_diff < *best_diff)
            }
        };

        if replace {
            best = Some((tier, dur_diff, cand));
        }
    }

    best.map(|(_, _, track)| track)
}

fn sanitize_track(mut track: LrclibTrack) -> LrclibTrack {
    track.track_name = track.track_name.map(|s| sanitize_single_line(&s, 200));
    track.artist_name = track.artist_name.map(|s| sanitize_single_line(&s, 200));
    track.album_name = track.album_name.map(|s| sanitize_single_line(&s, 200));
    track.synced_lyrics = track
        .synced_lyrics
        .map(|s| sanitize_multiline(&s, 200_000))
        .filter(|s| !s.trim().is_empty());
    track.plain_lyrics = track
        .plain_lyrics
        .map(|s| sanitize_multiline(&s, 200_000))
        .filter(|s| !s.trim().is_empty());
    track
}
