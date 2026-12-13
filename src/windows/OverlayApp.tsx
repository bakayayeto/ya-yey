import { useCallback, useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { FloatingControlPill } from "../components/FloatingControlPill";
import { LyricsDisplay } from "../components/LyricsDisplay";
import { ModeToast } from "../components/ModeToast";
import { ResizeHandles } from "../components/ResizeHandles";
import { useClickThrough } from "../hooks/useClickThrough";
import { useOverlaySettings } from "../hooks/useOverlaySettings";
import { usePlaybackSync } from "../hooks/usePlaybackSync";
import { tauriApi } from "../lib/tauriApi";
import {
  getNextThemeId,
  getThemePalette,
  type BackdropTone,
} from "../themes/palettes";

export function OverlayApp() {
  const { config, patchConfig } = useOverlaySettings();
  const { locked, toastMessage, toggleLock } = useClickThrough();
  const { snapshot, lyrics, activeLineIndex, autoHidden } = usePlaybackSync(
    config.autoHideOnPause,
    config.autoHideDelaySecs,
    locked,
  );
  const [hovered, setHovered] = useState(false);
  const [spotifyConnected, setSpotifyConnected] = useState(false);
  const [updateBanner, setUpdateBanner] = useState<string | null>(null);
  const [statusToast, setStatusToast] = useState<string | null>(null);
  const [backdropTone, setBackdropTone] = useState<BackdropTone>("light");

  const flashStatusToast = useCallback((msg: string, durationMs = 2400) => {
    setStatusToast(msg);
    window.setTimeout(() => {
      setStatusToast((prev) => (prev === msg ? null : prev));
    }, durationMs);
  }, []);

  const palette = getThemePalette(config.theme);

  useEffect(() => {
    let unlistenUpdate: (() => void) | null = null;
    let unlistenBackdrop: (() => void) | null = null;

    tauriApi
      .getBackdropTone()
      .then(setBackdropTone)
      .catch(() => {});

    tauriApi
      .onUpdateStatus((msg) => setUpdateBanner(msg))
      .then((fn) => {
        unlistenUpdate = fn;
      });
    tauriApi
      .onBackdropTone((tone) => setBackdropTone(tone))
      .then((fn) => {
        unlistenBackdrop = fn;
      });

    return () => {
      if (unlistenUpdate) unlistenUpdate();
      if (unlistenBackdrop) unlistenBackdrop();
    };
  }, []);

  useEffect(() => {
    tauriApi
      .getSpotifyStatus()
      .then((s) => setSpotifyConnected(s.connected))
      .catch(() => {});
  }, [config.spotifyClientId]);

  const handleConnectSpotify = useCallback(async () => {
    try {
      const status = await tauriApi.getSpotifyStatus();
      if (status.hasClientId) {
        flashStatusToast("Opening browser to sign in to Spotify…", 4000);
        try {
          const res = await tauriApi.connectSpotify("");
          setSpotifyConnected(res.connected);
          if (res.connected) {
            flashStatusToast("Spotify Connected · Play any song!", 2600);
          }
          return;
        } catch {
          if (status.hasDefaultClientId) {
            flashStatusToast("Spotify sign-in cancelled · Click Connect to retry", 2600);
            return;
          }
        }
      }
    } catch {
      // Fall through to Settings if status lookup fails
    }
    tauriApi.openSettings().catch(() => {});
  }, [flashStatusToast]);

  const handleStartDrag = useCallback(async () => {
    if (locked) return;
    try {
      await getCurrentWindow().startDragging();
      window.setTimeout(() => {
        tauriApi.saveOverlayBounds().catch(() => {});
      }, 250);
    } catch {
      // Safe no-op in non-Tauri browser preview
    }
  }, [locked]);

  const handleCycleTheme = useCallback(() => {
    const next = getNextThemeId(config.theme);
    patchConfig({ theme: next });
  }, [config.theme, patchConfig]);

  const handleNudgeOffset = useCallback((deltaMs: number) => {
    tauriApi.nudgeTrackOffset(deltaMs).catch(() => {});
  }, []);

  const handleRefreshLyrics = useCallback(() => {
    tauriApi.refreshCurrentLyrics().catch(() => {});
  }, []);

  const handleOpenSettings = useCallback(() => {
    tauriApi.openSettings().catch(() => {});
  }, []);

  const handleHide = useCallback(() => {
    tauriApi.hideOverlay().catch(() => {});
  }, []);

  const showUnlockedChrome = !locked && hovered;

  return (
    <main
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className="relative w-full h-full flex flex-col items-center justify-center px-3 py-2 transition-opacity duration-500"
      style={{
        opacity: autoHidden ? 0 : config.opacity,
        backgroundColor: "transparent",
      }}
    >
      <ResizeHandles enabled={!locked} />

      {/* Subtle guide outline ONLY when unlocked & hovered */}
      <div
        onMouseDown={(e) => {
          if (e.target === e.currentTarget && !locked) {
            handleStartDrag();
          }
        }}
        className={`relative w-full h-full flex flex-col items-center justify-center rounded-2xl transition-all duration-200 ${
          showUnlockedChrome ? "cursor-grab active:cursor-grabbing" : ""
        }`}
        style={{
          border: showUnlockedChrome
            ? `1px dashed ${palette.pillBorder}`
            : "1px solid transparent",
        }}
      >
        {/* Hover-only compact floating control pill when unlocked */}
        <div className="absolute top-1.5 left-1/2 -translate-x-1/2 z-30">
          <FloatingControlPill
            visible={showUnlockedChrome}
            palette={palette}
            userOffsetMs={lyrics?.userOffsetMs ?? 0}
            hasTrack={Boolean(snapshot.track)}
            spotifyConnected={spotifyConnected}
            onLock={toggleLock}
            onNudgeOffset={handleNudgeOffset}
            onCycleTheme={handleCycleTheme}
            onRefreshLyrics={handleRefreshLyrics}
            onConnectSpotify={handleConnectSpotify}
            onOpenSettings={handleOpenSettings}
            onHide={handleHide}
            onStartDrag={handleStartDrag}
          />
        </div>

        {/* Pure frameless floating lyrics */}
        <div
          onMouseDown={(e) => {
            if (!locked && e.button === 0) {
              handleStartDrag();
            }
          }}
          className="w-full flex items-center justify-center pt-5 pb-1"
        >
          <LyricsDisplay
            snapshot={snapshot}
            lyrics={lyrics}
            activeLineIndex={activeLineIndex}
            config={config}
            palette={palette}
            backdropTone={backdropTone}
            locked={locked}
            spotifyConnected={spotifyConnected}
            onConnectSpotify={handleConnectSpotify}
          />
        </div>
      </div>

      <ModeToast message={updateBanner ?? statusToast ?? toastMessage} palette={palette} />
    </main>
  );
}
