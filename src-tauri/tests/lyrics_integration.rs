use std::sync::Arc;

use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

use ya_yey_lib::lyrics::cache::LyricsCache;
use ya_yey_lib::lyrics::lrclib::LrclibClient;
use ya_yey_lib::lyrics::{LyricsService, LyricsStatus};
use ya_yey_lib::playback::spotify_api::{SpotifyApiClient, SpotifyApiError};
use ya_yey_lib::playback::types::PlaybackState;

async fn start_mock_server<F>(handler: F) -> String
where
    F: Fn(&str) -> (u16, &'static str, String) + Send + Sync + 'static,
{
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    let handler = Arc::new(handler);

    tokio::spawn(async move {
        loop {
            let Ok((mut socket, _)) = listener.accept().await else {
                break;
            };
            let h = Arc::clone(&handler);
            tokio::spawn(async move {
                let mut buf = [0u8; 4096];
                let n = socket.read(&mut buf).await.unwrap_or(0);
                if n == 0 {
                    return;
                }
                let req = String::from_utf8_lossy(&buf[..n]);
                let first_line = req.lines().next().unwrap_or("");
                let path = first_line.split_whitespace().nth(1).unwrap_or("/");
                let (status, extra_headers, body) = h(path);
                let reason = match status {
                    200 => "OK",
                    204 => "No Content",
                    401 => "Unauthorized",
                    404 => "Not Found",
                    429 => "Too Many Requests",
                    _ => "Error",
                };
                let resp = format!(
                    "HTTP/1.1 {status} {reason}\r\nContent-Type: application/json\r\nContent-Length: {}\r\n{extra_headers}Connection: close\r\n\r\n{body}",
                    body.len()
                );
                let _ = socket.write_all(resp.as_bytes()).await;
            });
        }
    });

    format!("http://{addr}")
}

#[tokio::test]
async fn lrclib_exact_hit_caches_offline_for_subsequent_calls() {
    let base_url = start_mock_server(|path| {
        if path.starts_with("/api/get") {
            let body = r#"{
                "trackName": "Idol",
                "artistName": "YOASOBI",
                "albumName": "THE BOOK 3",
                "duration": 213.0,
                "instrumental": false,
                "syncedLyrics": "[00:01.00]Muteki no egao de\n[00:05.50]Arasu media",
                "plainLyrics": "Muteki no egao de\nArasu media"
            }"#;
            (200, "", body.to_string())
        } else {
            (404, "", "{}".to_string())
        }
    })
    .await;

    let cache = Arc::new(LyricsCache::open_in_memory().unwrap());
    let client = LrclibClient::with_base_url(&base_url).unwrap();
    let svc = LyricsService::new(cache, client);

    let first = svc.resolve_lyrics("Idol", "YOASOBI", "THE BOOK 3", 213, false).await;
    assert_eq!(first.status, LyricsStatus::Synced);
    assert!(!first.from_cache);
    assert_eq!(first.lyrics.lines.len(), 2);

    // Second call must hit SQLite cache instantly
    let second = svc.resolve_lyrics("Idol", "YOASOBI", "THE BOOK 3", 213, false).await;
    assert_eq!(second.status, LyricsStatus::Synced);
    assert!(second.from_cache);
    assert_eq!(second.lyrics.lines[1].text, "Arasu media");
}

#[tokio::test]
async fn lrclib_falls_back_to_fuzzy_search_on_exact_404() {
    let base_url = start_mock_server(|path| {
        if path.starts_with("/api/get") {
            (404, "", r#"{"message":"not found"}"#.to_string())
        } else if path.starts_with("/api/search") {
            let body = r#"[
                {"trackName":"Track","artistName":"Artist","duration":180.0,"instrumental":false,"syncedLyrics":null,"plainLyrics":"Unsynced only"},
                {"trackName":"Track","artistName":"Artist","duration":182.0,"instrumental":false,"syncedLyrics":"[00:10.00]Synced winner","plainLyrics":"Synced winner"}
            ]"#;
            (200, "", body.to_string())
        } else {
            (404, "", "{}".to_string())
        }
    })
    .await;

    let cache = Arc::new(LyricsCache::open_in_memory().unwrap());
    let client = LrclibClient::with_base_url(&base_url).unwrap();
    let svc = LyricsService::new(cache, client);

    let res = svc.resolve_lyrics("Track", "Artist", "", 181, false).await;
    assert_eq!(res.status, LyricsStatus::Synced);
    assert_eq!(res.lyrics.lines[0].text, "Synced winner");
}

#[tokio::test]
async fn handles_instrumental_tracks_cleanly() {
    let base_url = start_mock_server(|_| {
        let body = r#"{
            "trackName": "Orion",
            "artistName": "Metallica",
            "duration": 507.0,
            "instrumental": true,
            "syncedLyrics": null,
            "plainLyrics": null
        }"#;
        (200, "", body.to_string())
    })
    .await;

    let cache = Arc::new(LyricsCache::open_in_memory().unwrap());
    let client = LrclibClient::with_base_url(&base_url).unwrap();
    let svc = LyricsService::new(cache, client);

    let res = svc.resolve_lyrics("Orion", "Metallica", "Master of Puppets", 507, false).await;
    assert_eq!(res.status, LyricsStatus::Instrumental);
    assert!(res.lyrics.instrumental);
}

#[tokio::test]
async fn handles_missing_lyrics_and_network_drop() {
    let base_url = start_mock_server(|_| (404, "", "{}".to_string())).await;
    let cache = Arc::new(LyricsCache::open_in_memory().unwrap());
    let client = LrclibClient::with_base_url(&base_url).unwrap();
    let svc = LyricsService::new(cache, client);

    let missing = svc.resolve_lyrics("Nonexistent", "Nobody", "", 120, false).await;
    assert_eq!(missing.status, LyricsStatus::NotFound);

    // Closed port simulates a network drop
    let dead_listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let dead_addr = dead_listener.local_addr().unwrap();
    drop(dead_listener);

    let dead_cache = Arc::new(LyricsCache::open_in_memory().unwrap());
    let dead_client = LrclibClient::with_base_url(&format!("http://{dead_addr}")).unwrap();
    let dead_svc = LyricsService::new(dead_cache, dead_client);

    let err_res = dead_svc.resolve_lyrics("Song", "Artist", "", 200, false).await;
    assert_eq!(err_res.status, LyricsStatus::Error);
    assert!(err_res.error_message.is_some());
}

#[tokio::test]
async fn handles_malformed_json_gracefully() {
    let base_url = start_mock_server(|_| (200, "", "<<<not valid json>>>".to_string())).await;
    let cache = Arc::new(LyricsCache::open_in_memory().unwrap());
    let client = LrclibClient::with_base_url(&base_url).unwrap();
    let svc = LyricsService::new(cache, client);

    let res = svc.resolve_lyrics("Song", "Artist", "", 200, false).await;
    assert_eq!(res.status, LyricsStatus::Error);
}

#[tokio::test]
async fn spotify_api_handles_playing_204_401_and_429() {
    let api_url = start_mock_server(|path| {
        if path.contains("currently-playing") {
            let body = r#"{
                "is_playing": true,
                "progress_ms": 42000,
                "item": {
                    "id": "track123",
                    "name": "Nights",
                    "duration_ms": 307000,
                    "artists": [{"name": "Frank Ocean"}],
                    "album": {"name": "Blonde"}
                }
            }"#;
            (200, "", body.to_string())
        } else {
            (404, "", "{}".to_string())
        }
    })
    .await;

    let client = SpotifyApiClient::with_urls(&api_url, &api_url).unwrap();
    let snap = client.fetch_with_token("test-token").await.unwrap().unwrap();
    assert_eq!(snap.state, PlaybackState::Playing);
    assert_eq!(snap.position_ms, 42_000);
    assert_eq!(snap.track.unwrap().title, "Nights");

    let rate_limited_url =
        start_mock_server(|_| (429, "Retry-After: 7\r\n", "{}".to_string())).await;
    let rl_client = SpotifyApiClient::with_urls(&rate_limited_url, &rate_limited_url).unwrap();
    match rl_client.fetch_with_token("test-token").await {
        Err(SpotifyApiError::RateLimited(7)) => {}
        other => panic!("expected RateLimited(7), got {other:?}"),
    }

    let unauth_url = start_mock_server(|_| (401, "", "{}".to_string())).await;
    let unauth_client = SpotifyApiClient::with_urls(&unauth_url, &unauth_url).unwrap();
    assert!(matches!(
        unauth_client.fetch_with_token("expired").await,
        Err(SpotifyApiError::NotAuthenticated)
    ));

    let empty_url = start_mock_server(|_| (204, "", String::new())).await;
    let empty_client = SpotifyApiClient::with_urls(&empty_url, &empty_url).unwrap();
    assert!(empty_client.fetch_with_token("token").await.unwrap().is_none());
}
