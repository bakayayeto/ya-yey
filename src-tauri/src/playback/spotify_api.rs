use std::sync::{Arc, Mutex};
use std::time::Duration;

use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use chrono::Utc;
use rand::RngCore;
use reqwest::StatusCode;
use serde::Deserialize;
use sha2::{Digest, Sha256};
use thiserror::Error;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;
use tokio::sync::oneshot;
use url::Url;

use crate::playback::types::{PlaybackSnapshot, PlaybackSource, PlaybackState, TrackInfo};
use crate::security::credentials::{
    delete_spotify_tokens, load_spotify_tokens, store_spotify_tokens, SpotifyTokens,
};
use crate::security::sanitize::{
    sanitize_single_line, validate_https_url, validate_spotify_client_id,
};

pub const SPOTIFY_REDIRECT_URI: &str = "http://127.0.0.1:43821/callback";
const SPOTIFY_LOOPBACK_ADDR: &str = "127.0.0.1:43821";
const DEFAULT_ACCOUNTS_URL: &str = "https://accounts.spotify.com";
const DEFAULT_API_URL: &str = "https://api.spotify.com";
const SPOTIFY_DASHBOARD_URL: &str = "https://developer.spotify.com/dashboard";
const SPOTIFY_SCOPES: &str = "user-read-currently-playing user-read-playback-state";
const REQUEST_TIMEOUT: Duration = Duration::from_secs(8);
const OAUTH_TIMEOUT: Duration = Duration::from_secs(180);

/// Optional compile-time public PKCE Client ID (never a secret; RFC 7636 PKCE).
pub fn default_spotify_client_id() -> &'static str {
    option_env!("YAYEY_SPOTIFY_CLIENT_ID").unwrap_or("")
}

/// Resolve the effective Client ID from user config or optional compile-time default.
pub fn resolve_spotify_client_id(configured: &str) -> String {
    let trimmed = configured.trim();
    if !trimmed.is_empty() {
        trimmed.to_string()
    } else {
        default_spotify_client_id().trim().to_string()
    }
}

/// Open the official Spotify Developer Dashboard in the user's browser (strict HTTPS allowlist).
pub fn open_spotify_developer_dashboard() -> Result<(), SpotifyApiError> {
    validate_https_url(SPOTIFY_DASHBOARD_URL, &["developer.spotify.com"])
        .map_err(SpotifyApiError::OAuth)?;
    webbrowser::open(SPOTIFY_DASHBOARD_URL)
        .map_err(|e| SpotifyApiError::OAuth(format!("Failed to open browser: {e}")))
}

#[derive(Debug, Error)]
pub enum SpotifyApiError {
    #[error("Spotify Client ID is not configured")]
    MissingClientId,
    #[error("Spotify is not authenticated")]
    NotAuthenticated,
    #[error("Spotify API rate-limited; retry after {0}s")]
    RateLimited(u64),
    #[error("OAuth flow failed: {0}")]
    OAuth(String),
    #[error("HTTP/network error: {0}")]
    Network(String),
    #[error("Malformed Spotify response: {0}")]
    Parse(String),
    #[error("Credential store error: {0}")]
    Credentials(String),
}

#[derive(Debug, Deserialize)]
struct TokenResponse {
    access_token: String,
    refresh_token: Option<String>,
    expires_in: i64,
    scope: Option<String>,
}

#[derive(Debug, Deserialize)]
struct CurrentlyPlayingResponse {
    is_playing: bool,
    progress_ms: Option<i64>,
    item: Option<SpotifyTrackItem>,
}

#[derive(Debug, Deserialize)]
struct SpotifyTrackItem {
    id: Option<String>,
    name: String,
    duration_ms: i64,
    artists: Vec<SpotifyArtist>,
    album: Option<SpotifyAlbum>,
}

#[derive(Debug, Deserialize)]
struct SpotifyArtist {
    name: String,
}

#[derive(Debug, Deserialize)]
struct SpotifyAlbum {
    name: String,
}

pub struct PkcePair {
    pub verifier: String,
    pub challenge: String,
}

/// Generate a cryptographically random RFC 7636 PKCE verifier & S256 challenge.
pub fn generate_pkce_pair() -> PkcePair {
    let mut bytes = [0u8; 64];
    rand::rngs::OsRng.fill_bytes(&mut bytes);
    let verifier = URL_SAFE_NO_PAD.encode(bytes);
    let digest = Sha256::digest(verifier.as_bytes());
    let challenge = URL_SAFE_NO_PAD.encode(digest);
    PkcePair {
        verifier,
        challenge,
    }
}

fn generate_oauth_state() -> String {
    let mut bytes = [0u8; 24];
    rand::rngs::OsRng.fill_bytes(&mut bytes);
    URL_SAFE_NO_PAD.encode(bytes)
}

#[derive(Clone)]
pub struct SpotifyApiClient {
    http: reqwest::Client,
    accounts_base_url: String,
    api_base_url: String,
    oauth_cancel: Arc<Mutex<Option<oneshot::Sender<()>>>>,
}

impl SpotifyApiClient {
    pub fn new() -> Result<Self, SpotifyApiError> {
        Self::with_urls(DEFAULT_ACCOUNTS_URL, DEFAULT_API_URL)
    }

    pub fn with_urls(
        accounts_base_url: &str,
        api_base_url: &str,
    ) -> Result<Self, SpotifyApiError> {
        let http = reqwest::Client::builder()
            .timeout(REQUEST_TIMEOUT)
            .user_agent(concat!(
                "YaYey/",
                env!("CARGO_PKG_VERSION"),
                " (https://github.com/bakayayeto/ya-yey)"
            ))
            .build()
            .map_err(|e| SpotifyApiError::Network(e.to_string()))?;

        Ok(Self {
            http,
            accounts_base_url: accounts_base_url.trim_end_matches('/').to_string(),
            api_base_url: api_base_url.trim_end_matches('/').to_string(),
            oauth_cancel: Arc::new(Mutex::new(None)),
        })
    }

    /// Run interactive OAuth 2.0 PKCE login using a temporary loopback listener.
    /// Automatically cancels any previous pending OAuth listener on port 43821.
    pub async fn authenticate_pkce(&self, raw_client_id: &str) -> Result<(), SpotifyApiError> {
        let client_id =
            validate_spotify_client_id(raw_client_id).map_err(SpotifyApiError::OAuth)?;
        if client_id.is_empty() {
            return Err(SpotifyApiError::MissingClientId);
        }

        // Cancel any previously hanging OAuth callback listener so re-clicking Connect works cleanly
        if let Ok(mut guard) = self.oauth_cancel.lock() {
            if let Some(prev_cancel) = guard.take() {
                let _ = prev_cancel.send(());
            }
        }

        let pkce = generate_pkce_pair();
        let state = generate_oauth_state();

        let listener = bind_loopback_with_retry(SPOTIFY_LOOPBACK_ADDR).await?;

        let (cancel_tx, cancel_rx) = oneshot::channel::<()>();
        if let Ok(mut guard) = self.oauth_cancel.lock() {
            *guard = Some(cancel_tx);
        }

        let mut auth_url = Url::parse(&format!("{}/authorize", self.accounts_base_url))
            .map_err(|e| SpotifyApiError::OAuth(e.to_string()))?;
        {
            let mut pairs = auth_url.query_pairs_mut();
            pairs.append_pair("response_type", "code");
            pairs.append_pair("client_id", &client_id);
            pairs.append_pair("scope", SPOTIFY_SCOPES);
            pairs.append_pair("redirect_uri", SPOTIFY_REDIRECT_URI);
            pairs.append_pair("state", &state);
            pairs.append_pair("code_challenge_method", "S256");
            pairs.append_pair("code_challenge", &pkce.challenge);
            pairs.append_pair("show_dialog", "true");
        }

        // Enforce HTTPS + Spotify host allowlist before opening browser
        validate_https_url(auth_url.as_str(), &["accounts.spotify.com"])
            .map_err(SpotifyApiError::OAuth)?;

        webbrowser::open(auth_url.as_str())
            .map_err(|e| SpotifyApiError::OAuth(format!("Failed to open browser: {e}")))?;

        let code = tokio::time::timeout(
            OAUTH_TIMEOUT,
            wait_for_callback(listener, &state, cancel_rx),
        )
        .await
        .map_err(|_| SpotifyApiError::OAuth("Spotify login timed out after 3 minutes.".into()))??;

        let tokens = self
            .exchange_code(&client_id, &code, &pkce.verifier)
            .await?;
        store_spotify_tokens(&tokens).map_err(|e| SpotifyApiError::Credentials(e.to_string()))?;
        Ok(())
    }

    pub fn disconnect(&self) -> Result<(), SpotifyApiError> {
        delete_spotify_tokens().map_err(|e| SpotifyApiError::Credentials(e.to_string()))
    }

    pub fn is_connected(&self) -> bool {
        matches!(load_spotify_tokens(), Ok(Some(_)))
    }

    async fn exchange_code(
        &self,
        client_id: &str,
        code: &str,
        verifier: &str,
    ) -> Result<SpotifyTokens, SpotifyApiError> {
        let url = format!("{}/api/token", self.accounts_base_url);
        let resp = self
            .http
            .post(&url)
            .form(&[
                ("grant_type", "authorization_code"),
                ("code", code),
                ("redirect_uri", SPOTIFY_REDIRECT_URI),
                ("client_id", client_id),
                ("code_verifier", verifier),
            ])
            .send()
            .await
            .map_err(|e| SpotifyApiError::Network(e.to_string()))?;

        if !resp.status().is_success() {
            return Err(SpotifyApiError::OAuth(format!(
                "Spotify token exchange failed with HTTP {}",
                resp.status()
            )));
        }

        let body: TokenResponse = resp
            .json()
            .await
            .map_err(|e| SpotifyApiError::Parse(e.to_string()))?;

        Ok(SpotifyTokens {
            access_token: body.access_token,
            refresh_token: body.refresh_token,
            expires_at_unix: Utc::now().timestamp() + body.expires_in.max(60) - 30,
            scope: body.scope,
        })
    }

    pub async fn refresh_tokens(
        &self,
        client_id: &str,
        existing: &SpotifyTokens,
    ) -> Result<SpotifyTokens, SpotifyApiError> {
        let refresh = existing
            .refresh_token
            .as_deref()
            .ok_or(SpotifyApiError::NotAuthenticated)?;

        let url = format!("{}/api/token", self.accounts_base_url);
        let resp = self
            .http
            .post(&url)
            .form(&[
                ("grant_type", "refresh_token"),
                ("refresh_token", refresh),
                ("client_id", client_id),
            ])
            .send()
            .await
            .map_err(|e| SpotifyApiError::Network(e.to_string()))?;

        if resp.status() == StatusCode::BAD_REQUEST || resp.status() == StatusCode::UNAUTHORIZED {
            return Err(SpotifyApiError::NotAuthenticated);
        }
        if !resp.status().is_success() {
            return Err(SpotifyApiError::Network(format!(
                "Spotify token refresh failed with HTTP {}",
                resp.status()
            )));
        }

        let body: TokenResponse = resp
            .json()
            .await
            .map_err(|e| SpotifyApiError::Parse(e.to_string()))?;

        Ok(SpotifyTokens {
            access_token: body.access_token,
            refresh_token: body
                .refresh_token
                .or_else(|| existing.refresh_token.clone()),
            expires_at_unix: Utc::now().timestamp() + body.expires_in.max(60) - 30,
            scope: body.scope.or_else(|| existing.scope.clone()),
        })
    }

    /// Fetch the user's currently playing track from Spotify Web API using tokens stored
    /// in Windows Credential Manager (refreshing automatically when expired or on 401).
    pub async fn fetch_currently_playing(
        &self,
        client_id: &str,
    ) -> Result<Option<PlaybackSnapshot>, SpotifyApiError> {
        let mut tokens = load_spotify_tokens()
            .map_err(|e| SpotifyApiError::Credentials(e.to_string()))?
            .ok_or(SpotifyApiError::NotAuthenticated)?;

        if Utc::now().timestamp() >= tokens.expires_at_unix {
            if client_id.trim().is_empty() {
                return Err(SpotifyApiError::MissingClientId);
            }
            tokens = self.refresh_tokens(client_id, &tokens).await?;
            store_spotify_tokens(&tokens)
                .map_err(|e| SpotifyApiError::Credentials(e.to_string()))?;
        }

        match self.fetch_with_token(&tokens.access_token).await {
            Ok(snapshot) => Ok(snapshot),
            Err(SpotifyApiError::NotAuthenticated) => {
                if client_id.trim().is_empty() {
                    return Err(SpotifyApiError::MissingClientId);
                }
                let refreshed = self.refresh_tokens(client_id, &tokens).await?;
                store_spotify_tokens(&refreshed)
                    .map_err(|e| SpotifyApiError::Credentials(e.to_string()))?;
                self.fetch_with_token(&refreshed.access_token).await
            }
            Err(err) => Err(err),
        }
    }

    /// Fetch currently playing using an explicit access token (also used by integration tests).
    pub async fn fetch_with_token(
        &self,
        access_token: &str,
    ) -> Result<Option<PlaybackSnapshot>, SpotifyApiError> {
        let url = format!("{}/v1/me/player/currently-playing", self.api_base_url);
        let resp = self
            .http
            .get(&url)
            .bearer_auth(access_token)
            .send()
            .await
            .map_err(|e| SpotifyApiError::Network(e.to_string()))?;

        match resp.status() {
            StatusCode::NO_CONTENT => Ok(None),
            StatusCode::UNAUTHORIZED => Err(SpotifyApiError::NotAuthenticated),
            StatusCode::TOO_MANY_REQUESTS => {
                let retry_after = resp
                    .headers()
                    .get("retry-after")
                    .and_then(|v| v.to_str().ok())
                    .and_then(|s| s.parse::<u64>().ok())
                    .unwrap_or(5)
                    .clamp(1, 120);
                Err(SpotifyApiError::RateLimited(retry_after))
            }
            s if s.is_success() => {
                let parsed: CurrentlyPlayingResponse = resp
                    .json()
                    .await
                    .map_err(|e| SpotifyApiError::Parse(e.to_string()))?;

                let Some(item) = parsed.item else {
                    return Ok(None);
                };

                let title = sanitize_single_line(&item.name, 200);
                let artist = sanitize_single_line(
                    &item
                        .artists
                        .into_iter()
                        .map(|a| a.name)
                        .collect::<Vec<_>>()
                        .join(", "),
                    200,
                );
                let album = item
                    .album
                    .map(|a| sanitize_single_line(&a.name, 200))
                    .unwrap_or_default();

                let track_id = item.id.unwrap_or_else(|| {
                    format!(
                        "spotify::{}::{}",
                        artist.to_lowercase(),
                        title.to_lowercase()
                    )
                });

                Ok(Some(PlaybackSnapshot {
                    source: PlaybackSource::SpotifyApi,
                    state: if parsed.is_playing {
                        PlaybackState::Playing
                    } else {
                        PlaybackState::Paused
                    },
                    track: Some(TrackInfo {
                        track_id,
                        title,
                        artist,
                        album,
                        duration_ms: item.duration_ms.max(0),
                    }),
                    position_ms: parsed.progress_ms.unwrap_or(0).max(0),
                    recorded_at_unix_ms: Utc::now().timestamp_millis(),
                }))
            }
            status => Err(SpotifyApiError::Network(format!(
                "Spotify API returned HTTP {status}"
            ))),
        }
    }
}

async fn bind_loopback_with_retry(addr: &str) -> Result<TcpListener, SpotifyApiError> {
    let mut last_err = None;
    for attempt in 0..12 {
        match TcpListener::bind(addr).await {
            Ok(listener) => return Ok(listener),
            Err(e) => {
                last_err = Some(e);
                if attempt < 11 {
                    tokio::time::sleep(Duration::from_millis(50)).await;
                }
            }
        }
    }
    Err(SpotifyApiError::OAuth(format!(
        "Could not bind loopback callback on {addr}: {}",
        last_err.map(|e| e.to_string()).unwrap_or_default()
    )))
}

async fn wait_for_callback(
    listener: TcpListener,
    expected_state: &str,
    mut cancel_rx: oneshot::Receiver<()>,
) -> Result<String, SpotifyApiError> {
    loop {
        let mut stream = tokio::select! {
            _ = &mut cancel_rx => {
                return Err(SpotifyApiError::OAuth(
                    "Previous login attempt cancelled — starting new sign-in.".into(),
                ));
            }
            accepted = listener.accept() => {
                let (stream, _) = accepted
                    .map_err(|e| SpotifyApiError::OAuth(format!("Callback accept failed: {e}")))?;
                stream
            }
        };

        let mut buf = [0u8; 4096];
        let n = stream
            .read(&mut buf)
            .await
            .map_err(|e| SpotifyApiError::OAuth(format!("Callback read failed: {e}")))?;
        let req_str = String::from_utf8_lossy(&buf[..n]);

        let first_line = req_str.lines().next().unwrap_or("");
        let path_and_query = first_line.split_whitespace().nth(1).unwrap_or("");
        let full_url = match Url::parse(&format!("http://127.0.0.1{path_and_query}")) {
            Ok(u) => u,
            Err(_) => continue,
        };

        // Ignore browser auxiliary requests like /favicon.ico and keep listening for /callback
        if full_url.path() != "/callback" {
            let not_found =
                "HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n";
            let _ = stream.write_all(not_found.as_bytes()).await;
            let _ = stream.shutdown().await;
            continue;
        }

        let mut code = None;
        let mut state = None;
        let mut oauth_error = None;
        for (k, v) in full_url.query_pairs() {
            match k.as_ref() {
                "code" => code = Some(v.into_owned()),
                "state" => state = Some(v.into_owned()),
                "error" => oauth_error = Some(v.into_owned()),
                _ => {}
            }
        }

        let ok = oauth_error.is_none()
            && state.as_deref() == Some(expected_state)
            && code.as_deref().map(|c| !c.is_empty()).unwrap_or(false);

        // Static, non-reflected HTML response (zero XSS surface)
        let body = if ok {
            "<!doctype html><html><body style='font-family:system-ui;background:#F5F1EB;color:#2B2926;display:grid;place-items:center;height:100vh;margin:0'><div style='text-align:center'><h2>Ya Yey connected to Spotify</h2><p>You can safely close this browser tab.</p></div></body></html>"
        } else {
            "<!doctype html><html><body style='font-family:system-ui;background:#F5F1EB;color:#2B2926;display:grid;place-items:center;height:100vh;margin:0'><div style='text-align:center'><h2>Spotify authorization was cancelled</h2><p>Return to Ya Yey to try again.</p></div></body></html>"
        };

        let response = format!(
            "HTTP/1.1 {} {}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
            if ok { 200 } else { 400 },
            if ok { "OK" } else { "Bad Request" },
            body.len(),
            body
        );
        let _ = stream.write_all(response.as_bytes()).await;
        let _ = stream.shutdown().await;

        if let Some(err) = oauth_error {
            return Err(SpotifyApiError::OAuth(format!(
                "Spotify denied access: {err}"
            )));
        }
        if state.as_deref() != Some(expected_state) {
            return Err(SpotifyApiError::OAuth(
                "OAuth state mismatch; possible CSRF attempt.".into(),
            ));
        }
        return code.ok_or_else(|| SpotifyApiError::OAuth("Missing authorization code.".into()));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::net::TcpStream;

    #[test]
    fn pkce_challenge_matches_rfc7636_sha256() {
        let pair = generate_pkce_pair();
        assert!(pair.verifier.len() >= 43);
        let expected = URL_SAFE_NO_PAD.encode(Sha256::digest(pair.verifier.as_bytes()));
        assert_eq!(pair.challenge, expected);
    }

    #[tokio::test]
    async fn callback_ignores_favicon_and_accepts_valid_callback() {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let (_tx, rx) = oneshot::channel();

        let server = tokio::spawn(async move { wait_for_callback(listener, "state123", rx).await });

        // First request: /favicon.ico (must be ignored)
        let mut s1 = TcpStream::connect(addr).await.unwrap();
        s1.write_all(b"GET /favicon.ico HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n")
            .await
            .unwrap();
        let mut resp1 = [0u8; 128];
        let _ = s1.read(&mut resp1).await;

        // Second request: actual Spotify OAuth callback
        let mut s2 = TcpStream::connect(addr).await.unwrap();
        s2.write_all(b"GET /callback?code=authcode99&state=state123 HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n")
            .await
            .unwrap();

        let code = server.await.unwrap().unwrap();
        assert_eq!(code, "authcode99");
    }

    #[tokio::test]
    async fn cancelling_callback_releases_port_immediately() {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let (tx, rx) = oneshot::channel();

        let server = tokio::spawn(async move { wait_for_callback(listener, "state123", rx).await });
        tx.send(()).unwrap();
        assert!(server.await.unwrap().is_err());

        // Port must now be immediately re-bindable
        let rebound = bind_loopback_with_retry(&addr.to_string()).await;
        assert!(rebound.is_ok());
    }
}
