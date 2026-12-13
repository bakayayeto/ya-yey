use serde::{Deserialize, Serialize};
use thiserror::Error;

const SERVICE_NAME: &str = "com.bakayayeto.yayey";
const SPOTIFY_TOKENS_ACCOUNT: &str = "spotify_oauth_tokens";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SpotifyTokens {
    pub access_token: String,
    pub refresh_token: Option<String>,
    pub expires_at_unix: i64,
    pub scope: Option<String>,
}

#[derive(Debug, Error)]
pub enum CredentialError {
    #[error("OS credential store error: {0}")]
    Keyring(String),
    #[error("Failed to serialize or deserialize credentials: {0}")]
    Serde(#[from] serde_json::Error),
}

/// Store Spotify OAuth PKCE tokens exclusively in the OS Credential Manager
/// (Windows Credential Manager on Windows). Tokens are never persisted to plaintext files.
pub fn store_spotify_tokens(tokens: &SpotifyTokens) -> Result<(), CredentialError> {
    let entry = keyring::Entry::new(SERVICE_NAME, SPOTIFY_TOKENS_ACCOUNT)
        .map_err(|e| CredentialError::Keyring(e.to_string()))?;
    let serialized = serde_json::to_string(tokens)?;
    entry
        .set_password(&serialized)
        .map_err(|e| CredentialError::Keyring(e.to_string()))
}

/// Load stored Spotify OAuth tokens from Windows Credential Manager, if present.
pub fn load_spotify_tokens() -> Result<Option<SpotifyTokens>, CredentialError> {
    let entry = keyring::Entry::new(SERVICE_NAME, SPOTIFY_TOKENS_ACCOUNT)
        .map_err(|e| CredentialError::Keyring(e.to_string()))?;
    match entry.get_password() {
        Ok(secret) => {
            let parsed = serde_json::from_str::<SpotifyTokens>(&secret)?;
            Ok(Some(parsed))
        }
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(CredentialError::Keyring(e.to_string())),
    }
}

/// Remove stored Spotify OAuth tokens from Windows Credential Manager.
pub fn delete_spotify_tokens() -> Result<(), CredentialError> {
    let entry = keyring::Entry::new(SERVICE_NAME, SPOTIFY_TOKENS_ACCOUNT)
        .map_err(|e| CredentialError::Keyring(e.to_string()))?;
    match entry.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(CredentialError::Keyring(e.to_string())),
    }
}
