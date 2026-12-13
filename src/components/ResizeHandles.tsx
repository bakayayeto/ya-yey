import { getCurrentWindow } from "@tauri-apps/api/window";
import { tauriApi } from "../lib/tauriApi";

type ResizeDirection =
  | "East"
  | "North"
  | "NorthEast"
  | "NorthWest"
  | "South"
  | "SouthEast"
  | "SouthWest"
  | "West";

interface ResizeHandlesProps {
  enabled: boolean;
}

export function ResizeHandles({ enabled }: ResizeHandlesProps) {
  if (!enabled) {
    return null;
  }

  const startResize = async (direction: ResizeDirection) => {
    try {
      await getCurrentWindow().startResizeDragging(direction);
      window.setTimeout(() => {
        tauriApi.saveOverlayBounds().catch(() => {});
      }, 250);
    } catch {
      // Ignore if window unavailable in browser preview
    }
  };

  return (
    <>
      <div
        onMouseDown={() => startResize("North")}
        className="fixed top-0 left-3 right-3 h-1.5 cursor-n-resize z-40"
      />
      <div
        onMouseDown={() => startResize("South")}
        className="fixed bottom-0 left-3 right-3 h-1.5 cursor-s-resize z-40"
      />
      <div
        onMouseDown={() => startResize("West")}
        className="fixed top-3 bottom-3 left-0 w-1.5 cursor-w-resize z-40"
      />
      <div
        onMouseDown={() => startResize("East")}
        className="fixed top-3 bottom-3 right-0 w-1.5 cursor-e-resize z-40"
      />
      <div
        onMouseDown={() => startResize("NorthWest")}
        className="fixed top-0 left-0 w-3 h-3 cursor-nw-resize z-50"
      />
      <div
        onMouseDown={() => startResize("NorthEast")}
        className="fixed top-0 right-0 w-3 h-3 cursor-ne-resize z-50"
      />
      <div
        onMouseDown={() => startResize("SouthWest")}
        className="fixed bottom-0 left-0 w-3 h-3 cursor-sw-resize z-50"
      />
      <div
        onMouseDown={() => startResize("SouthEast")}
        className="fixed bottom-0 right-0 w-3 h-3 cursor-se-resize z-50"
      />
    </>
  );
}
