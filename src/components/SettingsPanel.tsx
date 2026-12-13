import { useCallback, useEffect, useRef, useState } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { check } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import {
  disable as disableAutostart,
  enable as enableAutostart,
  isEnabled as isAutostartEnabled,
} from "@tauri-apps/plugin-autostart";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Check,
  Copy,
  Database,
  Download,
  ExternalLink,
  KeyRound,
  Link2,
  Link2Off,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useOverlaySettings } from "../hooks/useOverlaySettings";
import {
  tauriApi,
  type PlaybackPreference,
  type SpotifyStatusResponse,
  type TextAlign,
} from "../lib/tauriApi";
import {
  getThemePalette,
  THEME_ORDER,
  THEME_PALETTES,
} from "../themes/palettes";

export function SettingsPanel() {
  const { config, patchConfig } = useOverlaySettings();
  const palette = getThemePalette(config.theme);

  const [spotifyStatus, setSpotifyStatus] = useState<SpotifyStatusResponse>({
    connected: false,
    redirectUri: "http://127.0.0.1:43821/callback",
    hasClientId: false,
    hasDefaultClientId: false,
  });
  const [clientIdInput, setClientIdInput] = useState("");
  const [showAdvancedSpotify, setShowAdvancedSpotify] = useState(false);
  const [spotifyBusy, setSpotifyBusy] = useState(false);
  const [spotifyNotice, setSpotifyNotice] = useState<string | null>(null);
  const [copiedUri, setCopiedUri] = useState(false);
  const spotifySectionRef = useRef<HTMLElement | null>(null);

  const [shortcutInput, setShortcutInput] = useState(config.clickThroughShortcut);
  const [shortcutNotice, setShortcutNotice] = useState<string | null>(null);

  const [autostart, setAutostart] = useState(false);
  const [cachedTracks, setCachedTracks] = useState<number>(0);

  const [updateStatus, setUpdateStatus] = useState<string>("Ready to check");
  const [updateBusy, setUpdateBusy] = useState(false);
  const [appVersion, setAppVersion] = useState<string>("0.1.1");

  useEffect(() => {
    setClientIdInput(config.spotifyClientId);
  }, [config.spotifyClientId]);

  useEffect(() => {
    setShortcutInput(config.clickThroughShortcut);
  }, [config.clickThroughShortcut]);

  const refreshMeta = useCallback(() => {
    tauriApi
      .getSpotifyStatus()
      .then(setSpotifyStatus)
      .catch(() => {});
    tauriApi
      .getCacheStats()
      .then((s) => setCachedTracks(s.cachedTracks))
      .catch(() => {});
    isAutostartEnabled()
      .then(setAutostart)
      .catch(() => {});
    getVersion()
      .then(setAppVersion)
      .catch(() => {});
  }, []);

  useEffect(() => {
    refreshMeta();
  }, [refreshMeta]);

  const handleCheckUpdates = useCallback(async () => {
    setUpdateBusy(true);
    setUpdateStatus("Checking GitHub Releases…");
    try {
      const update = await check();
      if (!update) {
        setUpdateStatus("Ya Yey is up to date.");
      } else {
        setUpdateStatus(`Downloading v${update.version}…`);
        await update.downloadAndInstall();
        setUpdateStatus(`Installed v${update.version}. Restarting…`);
        await relaunch();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setUpdateStatus(`Update check note: ${msg}`);
    } finally {
      setUpdateBusy(false);
    }
  }, []);

  useEffect(() => {
    let unlistenUpdates: (() => void) | null = null;
    let unlistenSpotify: (() => void) | null = null;
    tauriApi
      .onCheckUpdates(() => {
        handleCheckUpdates();
      })
      .then((fn) => {
        unlistenUpdates = fn;
      });
    tauriApi
      .onFocusSpotify(() => {
        spotifySectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      })
      .then((fn) => {
        unlistenSpotify = fn;
      });
    return () => {
      if (unlistenUpdates) unlistenUpdates();
      if (unlistenSpotify) unlistenSpotify();
    };
  }, [handleCheckUpdates]);

  const handleToggleAutostart = async (next: boolean) => {
    try {
      if (next) {
        await enableAutostart();
      } else {
        await disableAutostart();
      }
      setAutostart(next);
    } catch (err) {
      console.error("Autostart toggle failed:", err);
    }
  };

  const handleConnectSpotify = async () => {
    const trimmed = clientIdInput.trim();
    if (!trimmed && !spotifyStatus.hasClientId) {
      setSpotifyNotice(
        "One-time setup: click 'Open Spotify Dashboard' below, create a free app with Redirect URI http://127.0.0.1:43821/callback, paste its Client ID, then click Connect Spotify to sign in (including via Google).",
      );
      return;
    }
    setSpotifyBusy(true);
    setSpotifyNotice(
      "Opening your browser to Spotify — sign in (e.g. Continue with Google) and click Agree to bind Ya Yey…",
    );
    try {
      const status = await tauriApi.connectSpotify(trimmed);
      setSpotifyStatus(status);
      setSpotifyNotice("Connected securely via Windows Credential Manager.");
    } catch (err) {
      setSpotifyNotice(err instanceof Error ? err.message : String(err));
    } finally {
      setSpotifyBusy(false);
    }
  };

  const handleOpenSpotifyDashboard = async () => {
    try {
      await tauriApi.openSpotifyDashboard();
    } catch (err) {
      setSpotifyNotice(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDisconnectSpotify = async () => {
    setSpotifyBusy(true);
    try {
      const status = await tauriApi.disconnectSpotify();
      setSpotifyStatus(status);
      setSpotifyNotice("Disconnected and removed tokens from Windows Credential Manager.");
    } catch (err) {
      setSpotifyNotice(err instanceof Error ? err.message : String(err));
    } finally {
      setSpotifyBusy(false);
    }
  };

  const handleCopyRedirectUri = async () => {
    try {
      await navigator.clipboard.writeText(spotifyStatus.redirectUri);
      setCopiedUri(true);
      window.setTimeout(() => setCopiedUri(false), 1800);
    } catch {
      // Clipboard may be unavailable
    }
  };

  const handleSaveShortcut = async () => {
    setShortcutNotice(null);
    try {
      await patchConfig({ clickThroughShortcut: shortcutInput.trim() });
      setShortcutNotice("Shortcut updated.");
    } catch (err) {
      setShortcutNotice(err instanceof Error ? err.message : String(err));
    }
  };

  const handleClearCache = async () => {
    try {
      await tauriApi.clearLyricsCache();
      setCachedTracks(0);
    } catch {
      // Ignore
    }
  };

  return (
    <div
      className="min-h-screen w-full px-6 py-5 transition-colors duration-300"
      style={{
        backgroundColor: palette.surface,
        color: palette.textPrimary,
      }}
    >
      <header className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Ya Yey</h1>
          <p className="text-xs mt-0.5" style={{ color: palette.textSecondary }}>
            Transparent live Spotify lyrics · com.bakayayeto.yayey
          </p>
        </div>
        <span
          className="text-[11px] font-semibold px-2.5 py-1 rounded-full"
          style={{
            backgroundColor: palette.accentSoft,
            color: palette.accent,
          }}
        >
          v{appVersion}
        </span>
      </header>

      <div className="space-y-5 pb-6">
        {/* 1. Theme Palette */}
        <section
          className="rounded-2xl p-4"
          style={{
            backgroundColor: palette.surfaceStrong,
            border: `1px solid ${palette.pillBorder}`,
          }}
        >
          <div className="flex items-center gap-2 mb-3">
            <Sparkles className="w-4 h-4" style={{ color: palette.accent }} />
            <h2 className="text-sm font-semibold">Light-Focused Themes</h2>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {THEME_ORDER.map((id) => {
              const t = THEME_PALETTES[id];
              const selected = config.theme === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => patchConfig({ theme: id })}
                  className="flex items-center gap-3 p-2.5 rounded-xl text-left transition-all cursor-pointer"
                  style={{
                    backgroundColor: t.swatchBg,
                    border: selected
                      ? `2px solid ${t.accent}`
                      : `1px solid ${t.swatchBorder}`,
                    color: t.textPrimary,
                  }}
                >
                  <span
                    className="w-6 h-6 rounded-full shrink-0 border flex items-center justify-center"
                    style={{
                      backgroundColor: t.textPrimary,
                      borderColor: t.swatchBorder,
                      color: t.swatchBg,
                    }}
                  >
                    {selected && <Check className="w-3.5 h-3.5" />}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{t.name}</div>
                    <div
                      className="text-[10px] truncate"
                      style={{ color: t.textSecondary }}
                    >
                      {t.tagline}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* 2. Typography & Readability */}
        <section
          className="rounded-2xl p-4 space-y-3.5"
          style={{
            backgroundColor: palette.surfaceStrong,
            border: `1px solid ${palette.pillBorder}`,
          }}
        >
          <h2 className="text-sm font-semibold">Typography & Readability</h2>

          <SliderRow
            label="Font Size"
            valueLabel={`${config.fontSize}px`}
            min={14}
            max={48}
            step={1}
            value={config.fontSize}
            onChange={(v) => patchConfig({ fontSize: v })}
            accent={palette.accent}
            muted={palette.textSecondary}
          />

          <SliderRow
            label="Overlay Opacity"
            valueLabel={`${Math.round(config.opacity * 100)}%`}
            min={35}
            max={100}
            step={1}
            value={Math.round(config.opacity * 100)}
            onChange={(v) => patchConfig({ opacity: v / 100 })}
            accent={palette.accent}
            muted={palette.textSecondary}
          />

          <SliderRow
            label="Adaptive Halo Shadow"
            valueLabel={`${Math.round(config.haloStrength * 100)}%`}
            min={0}
            max={150}
            step={5}
            value={Math.round(config.haloStrength * 100)}
            onChange={(v) => patchConfig({ haloStrength: v / 100 })}
            accent={palette.accent}
            muted={palette.textSecondary}
          />

          <div className="flex items-center justify-between pt-1">
            <span className="text-xs font-medium">Visible Lines</span>
            <div className="flex gap-1.5">
              {([1, 3, 5] as const).map((count) => (
                <button
                  key={count}
                  type="button"
                  onClick={() => patchConfig({ visibleLines: count })}
                  className="px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors"
                  style={{
                    backgroundColor:
                      config.visibleLines === count
                        ? palette.accent
                        : palette.surface,
                    color:
                      config.visibleLines === count
                        ? palette.surface
                        : palette.textPrimary,
                  }}
                >
                  {count}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-xs font-medium">Text Alignment</span>
            <div className="flex gap-1.5">
              {(
                [
                  { id: "left", Icon: AlignLeft },
                  { id: "center", Icon: AlignCenter },
                  { id: "right", Icon: AlignRight },
                ] as Array<{ id: TextAlign; Icon: typeof AlignLeft }>
              ).map(({ id, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => patchConfig({ textAlign: id })}
                  className="p-1.5 rounded-lg cursor-pointer transition-colors"
                  style={{
                    backgroundColor:
                      config.textAlign === id ? palette.accent : palette.surface,
                    color:
                      config.textAlign === id
                        ? palette.surface
                        : palette.textPrimary,
                  }}
                >
                  <Icon className="w-3.5 h-3.5" />
                </button>
              ))}
            </div>
          </div>

          <ToggleRow
            label="Adaptive Text Colors"
            description="Automatically switch between soft light ink and deep charcoal ink based on the window behind the overlay"
            checked={config.adaptiveContrast}
            onChange={(v) => patchConfig({ adaptiveContrast: v })}
            accent={palette.accent}
            muted={palette.textSecondary}
          />

          <ToggleRow
            label="Soft Frosted Backing"
            description="Subtle tinted strip behind lyrics for dense code editors"
            checked={config.softBacking}
            onChange={(v) => patchConfig({ softBacking: v })}
            accent={palette.accent}
            muted={palette.textSecondary}
          />

          <ToggleRow
            label="Offline Romanization"
            description="Show Latin reading under Korean, Japanese Kana, and Cyrillic lines"
            checked={config.showRomanization}
            onChange={(v) => patchConfig({ showRomanization: v })}
            accent={palette.accent}
            muted={palette.textSecondary}
          />
        </section>

        {/* 3. Overlay Behavior & Shortcuts */}
        <section
          className="rounded-2xl p-4 space-y-3.5"
          style={{
            backgroundColor: palette.surfaceStrong,
            border: `1px solid ${palette.pillBorder}`,
          }}
        >
          <h2 className="text-sm font-semibold">Behavior & Global Shortcut</h2>

          <ToggleRow
            label="Auto-Hide When Paused"
            description="Fade lyrics out when Spotify pauses or stops (when locked)"
            checked={config.autoHideOnPause}
            onChange={(v) => patchConfig({ autoHideOnPause: v })}
            accent={palette.accent}
            muted={palette.textSecondary}
          />

          {config.autoHideOnPause && (
            <SliderRow
              label="Auto-Hide Delay"
              valueLabel={`${config.autoHideDelaySecs}s`}
              min={1}
              max={30}
              step={1}
              value={config.autoHideDelaySecs}
              onChange={(v) => patchConfig({ autoHideDelaySecs: v })}
              accent={palette.accent}
              muted={palette.textSecondary}
            />
          )}

          <ToggleRow
            label="Start with Windows"
            description="Launch Ya Yey quietly in the background on login"
            checked={autostart}
            onChange={handleToggleAutostart}
            accent={palette.accent}
            muted={palette.textSecondary}
          />

          <ToggleRow
            label="Auto-Update on Startup"
            description="Automatically download & install signed GitHub Releases when Ya Yey opens"
            checked={config.autoUpdateOnStartup}
            onChange={(v) => patchConfig({ autoUpdateOnStartup: v })}
            accent={palette.accent}
            muted={palette.textSecondary}
          />

          <div className="pt-1">
            <label className="text-xs font-medium block mb-1.5">
              Click-Through Global Shortcut
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={shortcutInput}
                onChange={(e) => setShortcutInput(e.target.value)}
                placeholder="CommandOrControl+Shift+L"
                className="flex-1 px-3 py-1.5 rounded-lg text-xs font-mono outline-none"
                style={{
                  backgroundColor: palette.surface,
                  border: `1px solid ${palette.pillBorder}`,
                  color: palette.textPrimary,
                }}
              />
              <button
                type="button"
                onClick={handleSaveShortcut}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                style={{
                  backgroundColor: palette.accent,
                  color: palette.surface,
                }}
              >
                Apply
              </button>
            </div>
            {shortcutNotice && (
              <p className="text-[11px] mt-1" style={{ color: palette.textSecondary }}>
                {shortcutNotice}
              </p>
            )}
          </div>
        </section>

        {/* 4. Spotify Playback Sync & OAuth PKCE Fallback */}
        <section
          ref={spotifySectionRef}
          className="rounded-2xl p-4 space-y-3"
          style={{
            backgroundColor: palette.surfaceStrong,
            border: `1px solid ${palette.pillBorder}`,
          }}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4" style={{ color: palette.accent }} />
              <h2 className="text-sm font-semibold">Spotify Playback Sync</h2>
            </div>
            <span
              className="text-[11px] font-semibold px-2 py-0.5 rounded-full flex items-center gap-1"
              style={{
                backgroundColor: palette.accentSoft,
                color: palette.accent,
              }}
            >
              <ShieldCheck className="w-3 h-3" />
              {spotifyStatus.connected ? "PKCE Connected" : "SMTC Ready"}
            </span>
          </div>

          <p className="text-[11px] leading-relaxed" style={{ color: palette.textSecondary }}>
            Local Windows SMTC syncs Spotify Desktop automatically with zero latency.
            Optionally connect Spotify Web API (OAuth 2.0 PKCE) as a fallback for Web
            Player or Spotify Connect devices—tokens are stored exclusively in Windows
            Credential Manager.
          </p>

          <div className="flex gap-1.5">
            {(
              [
                { id: "auto", label: "Auto (SMTC + API)" },
                { id: "smtcOnly", label: "SMTC Only" },
                { id: "spotifyApiOnly", label: "Web API Only" },
              ] as Array<{ id: PlaybackPreference; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => patchConfig({ playbackSource: opt.id })}
                className="flex-1 py-1.5 px-2 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors"
                style={{
                  backgroundColor:
                    config.playbackSource === opt.id
                      ? palette.accent
                      : palette.surface,
                  color:
                    config.playbackSource === opt.id
                      ? palette.surface
                      : palette.textPrimary,
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="space-y-2.5 pt-1">
            <div className="flex flex-wrap gap-2">
              {!spotifyStatus.connected ? (
                <>
                  <button
                    type="button"
                    disabled={spotifyBusy}
                    onClick={handleConnectSpotify}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                    style={{
                      backgroundColor: palette.accent,
                      color: palette.surface,
                    }}
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    {spotifyBusy
                      ? "Waiting for Browser…"
                      : "Connect Spotify (Browser / Google)"}
                  </button>
                  {!spotifyStatus.hasDefaultClientId && (
                    <button
                      type="button"
                      onClick={handleOpenSpotifyDashboard}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold cursor-pointer"
                      style={{
                        backgroundColor: palette.surface,
                        border: `1px solid ${palette.pillBorder}`,
                        color: palette.textPrimary,
                      }}
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Open Spotify Dashboard
                    </button>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  disabled={spotifyBusy}
                  onClick={handleDisconnectSpotify}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                  style={{
                    backgroundColor: palette.surface,
                    border: `1px solid ${palette.pillBorder}`,
                    color: palette.textPrimary,
                  }}
                >
                  <Link2Off className="w-3.5 h-3.5" />
                  Disconnect Spotify
                </button>
              )}
            </div>

            {spotifyStatus.hasDefaultClientId && (
              <button
                type="button"
                onClick={() => setShowAdvancedSpotify((prev) => !prev)}
                className="text-[11px] underline underline-offset-2 cursor-pointer"
                style={{ color: palette.textSecondary }}
              >
                {showAdvancedSpotify
                  ? "Hide custom Client ID settings"
                  : "Advanced: Use your own Spotify Client ID"}
              </button>
            )}

            {(!spotifyStatus.hasDefaultClientId || showAdvancedSpotify) && (
              <div className="space-y-2 pt-1">
                <label className="text-xs font-medium block">
                  Spotify Client ID (No Secret Needed)
                </label>
                <input
                  type="text"
                  value={clientIdInput}
                  onChange={(e) => setClientIdInput(e.target.value)}
                  placeholder="Paste your 32-character Spotify Developer Client ID"
                  className="w-full px-3 py-1.5 rounded-lg text-xs font-mono outline-none"
                  style={{
                    backgroundColor: palette.surface,
                    border: `1px solid ${palette.pillBorder}`,
                    color: palette.textPrimary,
                  }}
                />

                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span style={{ color: palette.textSecondary }}>
                    Redirect URI:{" "}
                    <code className="font-mono">{spotifyStatus.redirectUri}</code>
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyRedirectUri}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md cursor-pointer"
                    style={{
                      backgroundColor: palette.surface,
                      border: `1px solid ${palette.pillBorder}`,
                    }}
                  >
                    {copiedUri ? (
                      <>
                        <Check className="w-3 h-3" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" /> Copy
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {spotifyNotice && (
              <p className="text-[11px]" style={{ color: palette.textSecondary }}>
                {spotifyNotice}
              </p>
            )}
          </div>
        </section>

        {/* 5. Offline Cache & Auto-Updater */}
        <section
          className="rounded-2xl p-4 space-y-3"
          style={{
            backgroundColor: palette.surfaceStrong,
            border: `1px solid ${palette.pillBorder}`,
          }}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Database className="w-4 h-4" style={{ color: palette.accent }} />
              <div>
                <h2 className="text-sm font-semibold">Offline SQLite Lyrics Cache</h2>
                <p className="text-[11px]" style={{ color: palette.textSecondary }}>
                  {cachedTracks} cached {cachedTracks === 1 ? "song" : "songs"} load instantly offline
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleClearCache}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
              style={{
                backgroundColor: palette.surface,
                border: `1px solid ${palette.pillBorder}`,
              }}
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear
            </button>
          </div>

          <div
            className="pt-3 flex items-center justify-between gap-3"
            style={{ borderTop: `1px solid ${palette.pillBorder}` }}
          >
            <div className="min-w-0">
              <div className="text-xs font-semibold">GitHub Releases Auto-Updater</div>
              <div
                className="text-[11px] truncate"
                style={{ color: palette.textSecondary }}
              >
                {updateStatus}
              </div>
            </div>
            <button
              type="button"
              disabled={updateBusy}
              onClick={handleCheckUpdates}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 cursor-pointer disabled:opacity-50"
              style={{
                backgroundColor: palette.accent,
                color: palette.surface,
              }}
            >
              <Download className="w-3.5 h-3.5" />
              {updateBusy ? "Checking…" : "Check Updates"}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}

interface SliderRowProps {
  label: string;
  valueLabel: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (val: number) => void;
  accent: string;
  muted: string;
}

function SliderRow({
  label,
  valueLabel,
  min,
  max,
  step,
  value,
  onChange,
  accent,
  muted,
}: SliderRowProps) {
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-xs">
        <span className="font-medium">{label}</span>
        <span className="tabular-nums font-semibold" style={{ color: muted }}>
          {valueLabel}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full h-1.5 rounded-lg cursor-pointer"
        style={{ accentColor: accent }}
      />
    </div>
  );
}

interface ToggleRowProps {
  label: string;
  description: string;
  checked: boolean;
  onChange: (val: boolean) => void;
  accent: string;
  muted: string;
}

function ToggleRow({
  label,
  description,
  checked,
  onChange,
  accent,
  muted,
}: ToggleRowProps) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div>
        <div className="text-xs font-medium">{label}</div>
        <div className="text-[11px]" style={{ color: muted }}>
          {description}
        </div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className="relative w-10 h-5 rounded-full transition-colors cursor-pointer shrink-0"
        style={{
          backgroundColor: checked ? accent : "rgba(0,0,0,0.16)",
        }}
      >
        <span
          className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow-xs transition-transform ${
            checked ? "translate-x-5" : "translate-x-0"
          }`}
        />
      </button>
    </div>
  );
}
