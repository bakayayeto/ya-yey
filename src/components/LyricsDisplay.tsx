import { Link2, Music2 } from "lucide-react";
import { getVisibleLyricSlots, type PlaybackSnapshot } from "../lib/syncMath";
import { romanizeLine } from "../lib/transliterate";
import type { AppConfig, LyricsPayload } from "../lib/tauriApi";
import {
  resolveAdaptiveLyricColors,
  type BackdropTone,
  type ThemePalette,
} from "../themes/palettes";

interface LyricsDisplayProps {
  snapshot: PlaybackSnapshot;
  lyrics: LyricsPayload | null;
  activeLineIndex: number;
  config: AppConfig;
  palette: ThemePalette;
  backdropTone: BackdropTone;
  locked: boolean;
  spotifyConnected: boolean;
  onConnectSpotify: () => void;
}

export function LyricsDisplay({
  snapshot,
  lyrics,
  activeLineIndex,
  config,
  palette,
  backdropTone,
  locked,
  spotifyConnected,
  onConnectSpotify,
}: LyricsDisplayProps) {
  const alignClass =
    config.textAlign === "left"
      ? "items-start text-left"
      : config.textAlign === "right"
        ? "items-end text-right"
        : "items-center text-center";

  const { primaryText, secondaryText, activeShadow, sideShadow } =
    resolveAdaptiveLyricColors(
      palette,
      backdropTone,
      config.adaptiveContrast,
      config.softBacking,
      config.haloStrength,
    );

  const containerBackingStyle = config.softBacking
    ? {
        backgroundColor: palette.surfaceBacking,
        backdropFilter: "blur(14px)",
        WebkitBackdropFilter: "blur(14px)",
        border: `1px solid ${palette.pillBorder}`,
      }
    : undefined;

  // Idle / waiting for Spotify
  if (!snapshot.track) {
    return (
      <div
        className={`flex flex-col ${alignClass} justify-center px-5 py-3 rounded-2xl transition-all duration-300`}
        style={containerBackingStyle}
      >
        <div
          className="flex items-center gap-2 font-medium tracking-tight transition-colors duration-300"
          style={{
            color: primaryText,
            fontSize: `${Math.max(15, Math.round(config.fontSize * 0.72))}px`,
            textShadow: activeShadow,
          }}
        >
          <Music2 className="w-4 h-4 shrink-0" style={{ color: palette.accent }} />
          <span>Ya Yey · Waiting for Spotify</span>
        </div>
        {!locked && (
          <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
            {!spotifyConnected && (
              <button
                type="button"
                onMouseDown={(e) => e.stopPropagation()}
                onClick={onConnectSpotify}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold shadow-xs transition-transform active:scale-95 cursor-pointer"
                style={{
                  backgroundColor: palette.accent,
                  color: palette.surface,
                }}
              >
                <Link2 className="w-3.5 h-3.5" />
                <span>Connect Spotify</span>
              </button>
            )}
            <p
              className="font-medium transition-colors duration-300"
              style={{
                color: secondaryText,
                fontSize: `${Math.max(11, Math.round(config.fontSize * 0.44))}px`,
                textShadow: sideShadow,
              }}
            >
              Play in Spotify · {formatShortcutLabel(config.clickThroughShortcut)} to lock
            </p>
          </div>
        )}
      </div>
    );
  }

  // Instrumental track
  if (lyrics?.status === "instrumental") {
    return (
      <div
        className={`flex flex-col ${alignClass} justify-center px-5 py-3 rounded-2xl transition-all duration-300`}
        style={containerBackingStyle}
      >
        <p
          className="lyric-line-enter font-semibold tracking-tight transition-colors duration-300"
          style={{
            color: primaryText,
            fontSize: `${Math.round(config.fontSize * 0.92)}px`,
            textShadow: activeShadow,
          }}
        >
          ♪ Instrumental ♪
        </p>
        <p
          className="mt-1 font-medium transition-colors duration-300"
          style={{
            color: secondaryText,
            fontSize: `${Math.max(12, Math.round(config.fontSize * 0.52))}px`,
            textShadow: sideShadow,
          }}
        >
          {snapshot.track.title} — {snapshot.track.artist}
        </p>
      </div>
    );
  }

  // Synced LRC lyrics (primary happy path)
  if (lyrics?.status === "synced" && lyrics.lyrics.lines.length > 0) {
    const slots = getVisibleLyricSlots(
      lyrics.lyrics.lines,
      activeLineIndex,
      config.visibleLines,
    );

    return (
      <div
        className={`flex flex-col ${alignClass} justify-center gap-1.5 px-5 py-2.5 rounded-2xl transition-all duration-300 w-full`}
        style={containerBackingStyle}
      >
        {slots.map((slot) => {
          const isActive = slot.role === "active";
          const romanized =
            config.showRomanization && isActive ? romanizeLine(slot.text) : null;
          const scaleFactor = isActive
            ? 1
            : slot.distance === 1
              ? 0.72
              : 0.58;
          const lineOpacity = isActive
            ? 1
            : slot.distance === 1
              ? 0.64
              : 0.4;

          return (
            <div
              key={`${lyrics.cacheKey}-${slot.index}`}
              className="lyric-line-enter max-w-full transition-all duration-300 ease-out"
              style={{ opacity: lineOpacity }}
            >
              <p
                className={`${isActive ? "font-bold tracking-tight" : "font-medium"} leading-snug break-words transition-colors duration-300`}
                style={{
                  color: isActive ? primaryText : secondaryText,
                  fontSize: `${Math.round(config.fontSize * scaleFactor)}px`,
                  textShadow: isActive ? activeShadow : sideShadow,
                }}
              >
                {slot.text}
              </p>
              {romanized && (
                <p
                  className="mt-0.5 font-medium tracking-wide leading-snug transition-colors duration-300"
                  style={{
                    color: secondaryText,
                    fontSize: `${Math.max(12, Math.round(config.fontSize * 0.52))}px`,
                    textShadow: sideShadow,
                  }}
                >
                  {romanized}
                </p>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  // Unsynced plain lyrics fallback
  if (lyrics?.status === "plain" && lyrics.lyrics.plainLines.length > 0) {
    const preview = lyrics.lyrics.plainLines.slice(0, config.visibleLines);
    return (
      <div
        className={`flex flex-col ${alignClass} justify-center gap-1 px-5 py-2.5 rounded-2xl transition-all duration-300`}
        style={containerBackingStyle}
      >
        <span
          className="text-[11px] uppercase tracking-widest font-semibold"
          style={{ color: palette.accent, textShadow: sideShadow }}
        >
          Unsynced Lyrics · {snapshot.track.title}
        </span>
        {preview.map((line, i) => (
          <p
            key={i}
            className="font-medium leading-snug transition-colors duration-300"
            style={{
              color: i === 0 ? primaryText : secondaryText,
              fontSize: `${Math.round(config.fontSize * (i === 0 ? 0.84 : 0.68))}px`,
              textShadow: i === 0 ? activeShadow : sideShadow,
            }}
          >
            {line}
          </p>
        ))}
      </div>
    );
  }

  // Loading / Not Found / Transient Error
  const subtitle =
    lyrics === null
      ? "Fetching lyrics…"
      : lyrics.status === "notFound"
        ? "No synced lyrics found"
        : "Lyrics unavailable offline";

  return (
    <div
      className={`flex flex-col ${alignClass} justify-center px-5 py-3 rounded-2xl transition-all duration-300`}
      style={containerBackingStyle}
    >
      <p
        className="font-semibold tracking-tight transition-colors duration-300"
        style={{
          color: primaryText,
          fontSize: `${Math.max(16, Math.round(config.fontSize * 0.78))}px`,
          textShadow: activeShadow,
        }}
      >
        {snapshot.track.title}
      </p>
      <p
        className="mt-0.5 font-medium transition-colors duration-300"
        style={{
          color: secondaryText,
          fontSize: `${Math.max(12, Math.round(config.fontSize * 0.5))}px`,
          textShadow: sideShadow,
        }}
      >
        {snapshot.track.artist} · {subtitle}
      </p>
    </div>
  );
}

function formatShortcutLabel(shortcut: string): string {
  return shortcut
    .replace(/CommandOrControl/gi, "Ctrl")
    .replace(/\+/g, "+");
}
