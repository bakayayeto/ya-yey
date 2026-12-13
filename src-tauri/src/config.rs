use std::path::{Path, PathBuf};

use directories::ProjectDirs;
use serde::{Deserialize, Serialize};

use crate::security::sanitize::validate_spotify_client_id;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ThemeId {
    WarmAlabaster,
    FrostedCloud,
    SoftIvory,
    MistGray,
}

impl Default for ThemeId {
    fn default() -> Self {
        Self::WarmAlabaster
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum TextAlign {
    Left,
    Center,
    Right,
}

impl Default for TextAlign {
    fn default() -> Self {
        Self::Center
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum PlaybackPreference {
    Auto,
    SmtcOnly,
    SpotifyApiOnly,
}

impl Default for PlaybackPreference {
    fn default() -> Self {
        Self::Auto
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowBounds {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
    pub monitor_name: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[serde(default)]
pub struct AppConfig {
    pub theme: ThemeId,
    pub font_size: u16,
    pub opacity: f32,
    pub halo_strength: f32,
    pub visible_lines: u8,
    pub text_align: TextAlign,
    pub soft_backing: bool,
    pub adaptive_contrast: bool,
    pub show_romanization: bool,
    pub auto_hide_on_pause: bool,
    pub auto_hide_delay_secs: u16,
    pub auto_update_on_startup: bool,
    pub click_through_shortcut: String,
    pub playback_source: PlaybackPreference,
    pub spotify_client_id: String,
    pub overlay_bounds: Option<WindowBounds>,
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            theme: ThemeId::WarmAlabaster,
            font_size: 26,
            opacity: 0.96,
            halo_strength: 0.85,
            visible_lines: 3,
            text_align: TextAlign::Center,
            soft_backing: false,
            adaptive_contrast: true,
            show_romanization: false,
            auto_hide_on_pause: true,
            auto_hide_delay_secs: 5,
            auto_update_on_startup: true,
            click_through_shortcut: "CommandOrControl+Shift+L".into(),
            playback_source: PlaybackPreference::Auto,
            spotify_client_id: String::new(),
            overlay_bounds: None,
        }
    }
}

impl AppConfig {
    /// Enforce safe bounds on every user-modifiable setting.
    pub fn sanitized(mut self) -> Result<Self, String> {
        self.font_size = self.font_size.clamp(14, 52);
        self.opacity = self.opacity.clamp(0.25, 1.0);
        self.halo_strength = self.halo_strength.clamp(0.0, 1.5);
        self.visible_lines = match self.visible_lines {
            1 => 1,
            5 => 5,
            _ => 3,
        };
        self.auto_hide_delay_secs = self.auto_hide_delay_secs.clamp(1, 120);
        self.spotify_client_id = validate_spotify_client_id(&self.spotify_client_id)?;
        let shortcut = self.click_through_shortcut.trim();
        if shortcut.is_empty() || shortcut.len() > 64 {
            self.click_through_shortcut = "CommandOrControl+Shift+L".into();
        } else {
            self.click_through_shortcut = shortcut.to_string();
        }
        if let Some(ref mut b) = self.overlay_bounds {
            b.width = b.width.clamp(320, 3840);
            b.height = b.height.clamp(96, 1200);
        }
        Ok(self)
    }

    pub fn app_data_dir() -> PathBuf {
        ProjectDirs::from("com", "bakayayeto", "yayey")
            .map(|d| d.data_local_dir().to_path_buf())
            .unwrap_or_else(|| PathBuf::from(".yayey"))
    }

    pub fn config_path() -> PathBuf {
        Self::app_data_dir().join("config.json")
    }

    pub fn cache_db_path() -> PathBuf {
        Self::app_data_dir().join("lyrics_cache.db")
    }

    pub fn load_from(path: &Path) -> Self {
        match std::fs::read_to_string(path) {
            Ok(raw) => serde_json::from_str::<AppConfig>(&raw)
                .ok()
                .and_then(|cfg| cfg.sanitized().ok())
                .unwrap_or_default(),
            Err(_) => Self::default(),
        }
    }

    pub fn save_to(&self, path: &Path) -> Result<(), String> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent).map_err(|e| format!("Failed creating config dir: {e}"))?;
        }
        let json = serde_json::to_string_pretty(self)
            .map_err(|e| format!("Failed serializing config: {e}"))?;
        std::fs::write(path, json).map_err(|e| format!("Failed writing config: {e}"))
    }
}
