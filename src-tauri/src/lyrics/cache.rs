use std::path::Path;
use std::sync::Mutex;

use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension};
use thiserror::Error;

const NEGATIVE_CACHE_TTL_SECS: i64 = 24 * 60 * 60;

#[derive(Debug, Clone)]
pub struct CachedLyricsRecord {
    pub cache_key: String,
    pub track_name: String,
    pub artist_name: String,
    pub album_name: String,
    pub duration_secs: i64,
    pub synced_lyrics: Option<String>,
    pub plain_lyrics: Option<String>,
    pub instrumental: bool,
    pub not_found: bool,
    pub fetched_at: i64,
}

#[derive(Debug, Error)]
pub enum CacheError {
    #[error("SQLite error: {0}")]
    Sqlite(#[from] rusqlite::Error),
    #[error("IO error: {0}")]
    Io(#[from] std::io::Error),
    #[error("Cache mutex poisoned")]
    LockPoisoned,
}

pub struct LyricsCache {
    conn: Mutex<Connection>,
}

impl LyricsCache {
    pub fn open(path: &Path) -> Result<Self, CacheError> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let conn = Connection::open(path)?;
        let cache = Self {
            conn: Mutex::new(conn),
        };
        cache.init_schema()?;
        Ok(cache)
    }

    pub fn open_in_memory() -> Result<Self, CacheError> {
        let conn = Connection::open_in_memory()?;
        let cache = Self {
            conn: Mutex::new(conn),
        };
        cache.init_schema()?;
        Ok(cache)
    }

    fn init_schema(&self) -> Result<(), CacheError> {
        let conn = self.conn.lock().map_err(|_| CacheError::LockPoisoned)?;
        conn.execute_batch(
            "
            PRAGMA journal_mode = WAL;
            PRAGMA synchronous = NORMAL;

            CREATE TABLE IF NOT EXISTS lyrics_cache (
                cache_key TEXT PRIMARY KEY,
                track_name TEXT NOT NULL,
                artist_name TEXT NOT NULL,
                album_name TEXT NOT NULL,
                duration_secs INTEGER NOT NULL,
                synced_lyrics TEXT,
                plain_lyrics TEXT,
                instrumental INTEGER NOT NULL DEFAULT 0,
                not_found INTEGER NOT NULL DEFAULT 0,
                fetched_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS track_offsets (
                cache_key TEXT PRIMARY KEY,
                offset_ms INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            );
            ",
        )?;
        Ok(())
    }

    /// Normalize `(artist, title, duration_secs)` into a deterministic cache key.
    /// Duration is bucketed into 3-second slices so minor SMTC vs Web API rounding still hits cache.
    pub fn make_cache_key(artist: &str, title: &str, duration_secs: i64) -> String {
        let norm_artist = normalize_token(artist);
        let norm_title = normalize_token(title);
        let bucket = if duration_secs > 0 {
            (duration_secs + 1) / 3
        } else {
            0
        };
        format!("{norm_artist}::{norm_title}::{bucket}")
    }

    pub fn get(&self, cache_key: &str) -> Result<Option<CachedLyricsRecord>, CacheError> {
        let conn = self.conn.lock().map_err(|_| CacheError::LockPoisoned)?;
        let record = conn
            .query_row(
                "SELECT cache_key, track_name, artist_name, album_name, duration_secs,
                        synced_lyrics, plain_lyrics, instrumental, not_found, fetched_at
                 FROM lyrics_cache WHERE cache_key = ?1",
                params![cache_key],
                |row| {
                    Ok(CachedLyricsRecord {
                        cache_key: row.get(0)?,
                        track_name: row.get(1)?,
                        artist_name: row.get(2)?,
                        album_name: row.get(3)?,
                        duration_secs: row.get(4)?,
                        synced_lyrics: row.get(5)?,
                        plain_lyrics: row.get(6)?,
                        instrumental: row.get::<_, i64>(7)? != 0,
                        not_found: row.get::<_, i64>(8)? != 0,
                        fetched_at: row.get(9)?,
                    })
                },
            )
            .optional()?;

        if let Some(ref rec) = record {
            if rec.not_found {
                let age = Utc::now().timestamp().saturating_sub(rec.fetched_at);
                if age > NEGATIVE_CACHE_TTL_SECS {
                    return Ok(None);
                }
            }
        }

        Ok(record)
    }

    pub fn put(&self, record: &CachedLyricsRecord) -> Result<(), CacheError> {
        let conn = self.conn.lock().map_err(|_| CacheError::LockPoisoned)?;
        conn.execute(
            "INSERT INTO lyrics_cache (
                cache_key, track_name, artist_name, album_name, duration_secs,
                synced_lyrics, plain_lyrics, instrumental, not_found, fetched_at
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
             ON CONFLICT(cache_key) DO UPDATE SET
                track_name = excluded.track_name,
                artist_name = excluded.artist_name,
                album_name = excluded.album_name,
                duration_secs = excluded.duration_secs,
                synced_lyrics = excluded.synced_lyrics,
                plain_lyrics = excluded.plain_lyrics,
                instrumental = excluded.instrumental,
                not_found = excluded.not_found,
                fetched_at = excluded.fetched_at",
            params![
                record.cache_key,
                record.track_name,
                record.artist_name,
                record.album_name,
                record.duration_secs,
                record.synced_lyrics,
                record.plain_lyrics,
                if record.instrumental { 1i64 } else { 0i64 },
                if record.not_found { 1i64 } else { 0i64 },
                record.fetched_at,
            ],
        )?;
        Ok(())
    }

    pub fn get_track_offset(&self, cache_key: &str) -> Result<i64, CacheError> {
        let conn = self.conn.lock().map_err(|_| CacheError::LockPoisoned)?;
        let offset = conn
            .query_row(
                "SELECT offset_ms FROM track_offsets WHERE cache_key = ?1",
                params![cache_key],
                |row| row.get::<_, i64>(0),
            )
            .optional()?;
        Ok(offset.unwrap_or(0))
    }

    pub fn set_track_offset(&self, cache_key: &str, offset_ms: i64) -> Result<(), CacheError> {
        let clamped = offset_ms.clamp(-15_000, 15_000);
        let conn = self.conn.lock().map_err(|_| CacheError::LockPoisoned)?;
        conn.execute(
            "INSERT INTO track_offsets (cache_key, offset_ms, updated_at)
             VALUES (?1, ?2, ?3)
             ON CONFLICT(cache_key) DO UPDATE SET
                offset_ms = excluded.offset_ms,
                updated_at = excluded.updated_at",
            params![cache_key, clamped, Utc::now().timestamp()],
        )?;
        Ok(())
    }

    pub fn clear_lyrics(&self) -> Result<usize, CacheError> {
        let conn = self.conn.lock().map_err(|_| CacheError::LockPoisoned)?;
        let deleted = conn.execute("DELETE FROM lyrics_cache", [])?;
        Ok(deleted)
    }

    pub fn cached_count(&self) -> Result<i64, CacheError> {
        let conn = self.conn.lock().map_err(|_| CacheError::LockPoisoned)?;
        let count: i64 = conn.query_row(
            "SELECT COUNT(*) FROM lyrics_cache WHERE not_found = 0",
            [],
            |row| row.get(0),
        )?;
        Ok(count)
    }
}

fn normalize_token(input: &str) -> String {
    input
        .trim()
        .to_lowercase()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trips_cached_lyrics_and_offsets() {
        let cache = LyricsCache::open_in_memory().unwrap();
        let key = LyricsCache::make_cache_key("YOASOBI", "Idol", 213);
        let rec = CachedLyricsRecord {
            cache_key: key.clone(),
            track_name: "Idol".into(),
            artist_name: "YOASOBI".into(),
            album_name: "THE BOOK 3".into(),
            duration_secs: 213,
            synced_lyrics: Some("[00:01.00]Test".into()),
            plain_lyrics: Some("Test".into()),
            instrumental: false,
            not_found: false,
            fetched_at: Utc::now().timestamp(),
        };
        cache.put(&rec).unwrap();

        let loaded = cache.get(&key).unwrap().unwrap();
        assert_eq!(loaded.synced_lyrics.as_deref(), Some("[00:01.00]Test"));
        assert_eq!(cache.cached_count().unwrap(), 1);

        cache.set_track_offset(&key, -350).unwrap();
        assert_eq!(cache.get_track_offset(&key).unwrap(), -350);
    }

    #[test]
    fn expires_stale_negative_cache_entries() {
        let cache = LyricsCache::open_in_memory().unwrap();
        let key = LyricsCache::make_cache_key("Unknown", "Track", 120);
        let stale = CachedLyricsRecord {
            cache_key: key.clone(),
            track_name: "Track".into(),
            artist_name: "Unknown".into(),
            album_name: String::new(),
            duration_secs: 120,
            synced_lyrics: None,
            plain_lyrics: None,
            instrumental: false,
            not_found: true,
            fetched_at: Utc::now().timestamp() - NEGATIVE_CACHE_TTL_SECS - 10,
        };
        cache.put(&stale).unwrap();
        assert!(cache.get(&key).unwrap().is_none());
    }
}
