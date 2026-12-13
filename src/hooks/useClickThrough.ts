import { useCallback, useEffect, useRef, useState } from "react";
import { tauriApi } from "../lib/tauriApi";

export function useClickThrough() {
  const [locked, setLocked] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);
  const initializedRef = useRef(false);

  const flashToast = useCallback((isLocked: boolean) => {
    setToastMessage(
      isLocked
        ? "Overlay Locked · Click-Through Active"
        : "Overlay Unlocked · Drag or Resize",
    );
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 1400);
  }, []);

  useEffect(() => {
    let mounted = true;
    let unlisten: (() => void) | null = null;

    tauriApi
      .getLockState()
      .then((val) => {
        if (mounted) {
          setLocked(val);
          initializedRef.current = true;
        }
      })
      .catch(() => {
        initializedRef.current = true;
      });

    tauriApi
      .onLockChanged((nextLocked) => {
        if (!mounted) return;
        setLocked(nextLocked);
        if (initializedRef.current) {
          flashToast(nextLocked);
        }
      })
      .then((fn) => {
        unlisten = fn;
      });

    return () => {
      mounted = false;
      if (unlisten) unlisten();
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, [flashToast]);

  const toggleLock = useCallback(async () => {
    try {
      await tauriApi.setLockState(!locked);
    } catch (err) {
      console.error("Failed toggling click-through:", err);
    }
  }, [locked]);

  return { locked, toastMessage, toggleLock };
}
