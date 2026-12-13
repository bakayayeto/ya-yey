import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type { LyricLine, PlaybackSnapshot } from "./syncMath";
import type { BackdropTone, ThemeId } from "../themes/palettes";

export type TextAlign = "left" | "center" | "right";
export type PlaybackPreference = "auto" | "smtcOnly" | "spotifyApiOnly";

export interface WindowBounds {
  x: number;
  y: number;
  width: number;
  height: number;
  monitorName?: string | null;
}

export interface AppConfig {
  theme: ThemeId;
  fontSize: number;
  opacity: number;
  haloStrength: number;
  visibleLines: 1 | 3 | 5;
  textAlign: TextAlign;
  softBacking: boolean;
  adaptiveContrast: boolean;
  showRomanization: boolean;
  autoHideOnPause: boolean;
  autoHideDelaySecs: number;
  autoUpdateOnStartup: boolean;
  clickThroughShortcut: string;
  playbackSource: PlaybackPreference;
  spotifyClientId: string;
  overlayBounds?: WindowBounds | null;
}

export interface ParsedLyrics {
  lines: LyricLine[];
  offsetMs: number;
  isSynced: boolean;
  plainLines: string[];
  instrumental: boolean;
}

export interface LyricsPayload {
  cacheKey: string;
  status: "synced" | "plain" | "instrumental" | "notFound" | "error";
  fromCache: boolean;
  userOffsetMs: number;
  lyrics: ParsedLyrics;
  errorMessage?: string | null;
}

export interface SpotifyStatusResponse {
  connected: boolean;
  redirectUri: string;
  hasClientId: boolean;
  hasDefaultClientId: boolean;
}

export interface CacheStatsResponse {
  cachedTracks: number;
}

export const DEFAULT_CONFIG: AppConfig = {
  theme: "warmAlabaster",
  fontSize: 26,
  opacity: 0.96,
  haloStrength: 0.85,
  visibleLines: 3,
  textAlign: "center",
  softBacking: false,
  adaptiveContrast: true,
  showRomanization: false,
  autoHideOnPause: true,
  autoHideDelaySecs: 5,
  autoUpdateOnStartup: true,
  clickThroughShortcut: "CommandOrControl+Shift+L",
  playbackSource: "auto",
  spotifyClientId: "",
  overlayBounds: null,
};

export const tauriApi = {
  getConfig: () => invoke<AppConfig>("get_config"),
  updateConfig: (newConfig: AppConfig) =>
    invoke<AppConfig>("update_config", { newConfig }),
  getPlaybackState: () => invoke<PlaybackSnapshot>("get_playback_state"),
  getCurrentLyrics: () => invoke<LyricsPayload | null>("get_current_lyrics"),
  refreshCurrentLyrics: () =>
    invoke<LyricsPayload | null>("refresh_current_lyrics"),
  nudgeTrackOffset: (deltaMs: number) =>
    invoke<number>("nudge_track_offset", { deltaMs }),
  getLockState: () => invoke<boolean>("get_lock_state"),
  setLockState: (locked: boolean) =>
    invoke<boolean>("set_lock_state", { locked }),
  hideOverlay: () => invoke<void>("hide_overlay"),
  openSettings: () => invoke<void>("open_settings"),
  isSpotifyOpen: () => invoke<boolean>("is_spotify_open"),
  openSpotifyApp: () => invoke<void>("open_spotify_app"),
  enterOverlayMode: () => invoke<void>("enter_overlay_mode"),
  openLandingRoom: () => invoke<void>("open_landing_room"),
  saveOverlayBounds: () => invoke<void>("save_overlay_bounds"),
  getSpotifyStatus: () => invoke<SpotifyStatusResponse>("get_spotify_status"),
  connectSpotify: (clientId: string) =>
    invoke<SpotifyStatusResponse>("connect_spotify", { clientId }),
  disconnectSpotify: () =>
    invoke<SpotifyStatusResponse>("disconnect_spotify"),
  openSpotifyDashboard: () => invoke<void>("open_spotify_dashboard"),
  getBackdropTone: () => invoke<BackdropTone>("get_backdrop_tone"),
  getCacheStats: () => invoke<CacheStatsResponse>("get_cache_stats"),
  clearLyricsCache: () => invoke<number>("clear_lyrics_cache"),

  onPlaybackUpdate: (cb: (snap: PlaybackSnapshot) => void): Promise<UnlistenFn> =>
    listen<PlaybackSnapshot>("yayey://playback-update", (e) => cb(e.payload)),
  onLyricsUpdate: (cb: (payload: LyricsPayload | null) => void): Promise<UnlistenFn> =>
    listen<LyricsPayload | null>("yayey://lyrics-update", (e) => cb(e.payload)),
  onLockChanged: (cb: (locked: boolean) => void): Promise<UnlistenFn> =>
    listen<boolean>("yayey://lock-changed", (e) => cb(e.payload)),
  onConfigChanged: (cb: (cfg: AppConfig) => void): Promise<UnlistenFn> =>
    listen<AppConfig>("yayey://config-changed", (e) => cb(e.payload)),
  onCheckUpdates: (cb: () => void): Promise<UnlistenFn> =>
    listen<boolean>("yayey://check-updates", () => cb()),
  onFocusSpotify: (cb: () => void): Promise<UnlistenFn> =>
    listen<boolean>("yayey://focus-spotify", () => cb()),
  onUpdateStatus: (cb: (status: string | null) => void): Promise<UnlistenFn> =>
    listen<string | null>("yayey://update-status", (e) => cb(e.payload)),
  onBackdropTone: (cb: (tone: BackdropTone) => void): Promise<UnlistenFn> =>
    listen<BackdropTone>("yayey://backdrop-tone", (e) => cb(e.payload)),
};
