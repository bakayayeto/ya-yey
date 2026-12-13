import type { ThemePalette } from "../themes/palettes";

interface ModeToastProps {
  message: string | null;
  palette: ThemePalette;
}

export function ModeToast({ message, palette }: ModeToastProps) {
  if (!message) {
    return null;
  }

  return (
    <div
      className="fixed bottom-2 left-1/2 -translate-x-1/2 z-50 px-3 py-1 rounded-full text-[11px] font-semibold tracking-wide shadow-sm pointer-events-none lyric-line-enter"
      style={{
        backgroundColor: palette.pillBackground,
        border: `1px solid ${palette.pillBorder}`,
        color: palette.textPrimary,
        backdropFilter: "blur(14px)",
        WebkitBackdropFilter: "blur(14px)",
      }}
    >
      {message}
    </div>
  );
}
