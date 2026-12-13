import {
  EyeOff,
  GripHorizontal,
  Link2,
  Lock,
  Minus,
  Palette,
  Plus,
  RefreshCw,
  Settings,
} from "lucide-react";
import type { ThemePalette } from "../themes/palettes";

interface FloatingControlPillProps {
  visible: boolean;
  palette: ThemePalette;
  userOffsetMs: number;
  hasTrack: boolean;
  spotifyConnected: boolean;
  onLock: () => void;
  onNudgeOffset: (deltaMs: number) => void;
  onCycleTheme: () => void;
  onRefreshLyrics: () => void;
  onConnectSpotify: () => void;
  onOpenSettings: () => void;
  onHide: () => void;
  onStartDrag: () => void;
}

export function FloatingControlPill({
  visible,
  palette,
  userOffsetMs,
  hasTrack,
  spotifyConnected,
  onLock,
  onNudgeOffset,
  onCycleTheme,
  onRefreshLyrics,
  onConnectSpotify,
  onOpenSettings,
  onHide,
  onStartDrag,
}: FloatingControlPillProps) {
  return (
    <div
      className={`pointer-events-auto flex items-center gap-1 px-2.5 py-1 rounded-full shadow-sm transition-all duration-200 ${
        visible
          ? "opacity-100 translate-y-0"
          : "opacity-0 -translate-y-1 pointer-events-none"
      }`}
      style={{
        backgroundColor: palette.pillBackground,
        border: `1px solid ${palette.pillBorder}`,
        backdropFilter: "blur(16px)",
        WebkitBackdropFilter: "blur(16px)",
        color: palette.textPrimary,
      }}
    >
      <button
        type="button"
        onMouseDown={onStartDrag}
        title="Drag overlay"
        className="p-1 rounded-full cursor-grab active:cursor-grabbing hover:bg-black/5 transition-colors"
      >
        <GripHorizontal className="w-3.5 h-3.5" />
      </button>

      <div className="w-px h-3.5 bg-black/10 mx-0.5" />

      <button
        type="button"
        onClick={onLock}
        title="Lock click-through (Ctrl+Shift+L)"
        className="flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold hover:bg-black/5 transition-colors cursor-pointer"
      >
        <Lock className="w-3 h-3" style={{ color: palette.accent }} />
        <span>Lock</span>
      </button>

      {hasTrack && (
        <>
          <div className="w-px h-3.5 bg-black/10 mx-0.5" />
          <div className="flex items-center gap-0.5" title="Per-track sync offset">
            <button
              type="button"
              onClick={() => onNudgeOffset(-100)}
              title="Delay lyrics (-100ms)"
              className="p-1 rounded-full hover:bg-black/5 transition-colors cursor-pointer"
            >
              <Minus className="w-3 h-3" />
            </button>
            <span
              className="text-[10px] font-semibold tabular-nums min-w-[38px] text-center"
              style={{ color: palette.textSecondary }}
            >
              {userOffsetMs === 0
                ? "0ms"
                : `${userOffsetMs > 0 ? "+" : ""}${userOffsetMs}ms`}
            </span>
            <button
              type="button"
              onClick={() => onNudgeOffset(100)}
              title="Advance lyrics (+100ms)"
              className="p-1 rounded-full hover:bg-black/5 transition-colors cursor-pointer"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>
        </>
      )}

      <div className="w-px h-3.5 bg-black/10 mx-0.5" />

      <button
        type="button"
        onClick={onCycleTheme}
        title={`Switch theme (${palette.name})`}
        className="p-1 rounded-full hover:bg-black/5 transition-colors cursor-pointer"
      >
        <Palette className="w-3.5 h-3.5" />
      </button>

      {hasTrack && (
        <button
          type="button"
          onClick={onRefreshLyrics}
          title="Refresh lyrics from LRCLIB"
          className="p-1 rounded-full hover:bg-black/5 transition-colors cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
        </button>
      )}

      {!spotifyConnected && (
        <button
          type="button"
          onClick={onConnectSpotify}
          title="Connect Spotify in browser"
          className="flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold hover:bg-black/5 transition-colors cursor-pointer"
          style={{ color: palette.accent }}
        >
          <Link2 className="w-3 h-3" />
          <span>Spotify</span>
        </button>
      )}

      <button
        type="button"
        onClick={onOpenSettings}
        title="Settings"
        className="p-1 rounded-full hover:bg-black/5 transition-colors cursor-pointer"
      >
        <Settings className="w-3.5 h-3.5" />
      </button>

      <button
        type="button"
        onClick={onHide}
        title="Hide to system tray"
        className="p-1 rounded-full hover:bg-black/5 transition-colors cursor-pointer"
      >
        <EyeOff className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
