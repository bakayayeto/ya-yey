import { useCallback, useEffect, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  ArrowRight,
  Maximize2,
  Minimize2,
  Music2,
  Settings,
} from "lucide-react";
import { CozyLivingRoom } from "../components/CozyLivingRoom";
import { tauriApi } from "../lib/tauriApi";

export function LandingApp() {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [spotifyRunning, setSpotifyRunning] = useState(false);
  const [launching, setLaunching] = useState(false);
  const [enteringOverlay, setEnteringOverlay] = useState(false);
  const [statusText, setStatusText] = useState<string>(
    "Open Spotify to start floating lyrics automatically",
  );
  const [updateBanner, setUpdateBanner] = useState<string | null>(null);
  const [showPlayHint, setShowPlayHint] = useState(true);

  useEffect(() => {
    let unlisten: (() => void) | null = null;
    tauriApi
      .onUpdateStatus((msg) => setUpdateBanner(msg))
      .then((fn) => {
        unlisten = fn;
      });
    return () => {
      if (unlisten) unlisten();
    };
  }, []);

  const initialSpotifyOpenRef = useRef<boolean | null>(null);
  const armedTransitionRef = useRef(false);
  const transitionedRef = useRef(false);

  const triggerOverlayTransition = useCallback(() => {
    if (transitionedRef.current) return;
    transitionedRef.current = true;
    setEnteringOverlay(true);
    setStatusText("Spotify detected — opening lyrics overlay…");
    window.setTimeout(() => {
      tauriApi.enterOverlayMode().catch(() => {});
      // Reset after hiding so revisiting the room from tray works cleanly again
      window.setTimeout(() => {
        transitionedRef.current = false;
        armedTransitionRef.current = false;
        setEnteringOverlay(false);
        setLaunching(false);
      }, 600);
    }, 520);
  }, []);

  // Poll Spotify open status quietly every 1.2s while landing room is open
  useEffect(() => {
    let active = true;

    const checkSpotify = async () => {
      try {
        const open = await tauriApi.isSpotifyOpen();
        if (!active) return;

        if (initialSpotifyOpenRef.current === null) {
          initialSpotifyOpenRef.current = open;
          setSpotifyRunning(open);
          if (open) {
            setStatusText("Spotify is already open — click Open Spotify to enter lyrics");
          }
          return;
        }

        setSpotifyRunning(open);

        // Auto-close landing window & open overlay when Spotify starts
        // (either opened externally after Ya Yey launched, or after clicking Open Spotify)
        if (open && (!initialSpotifyOpenRef.current || armedTransitionRef.current)) {
          triggerOverlayTransition();
        }
      } catch {
        // Ignore in browser preview
      }
    };

    checkSpotify();
    const interval = window.setInterval(checkSpotify, 1200);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [triggerOverlayTransition]);

  // F11 Fullscreen toggle (and Esc to exit fullscreen)
  const toggleFullscreen = useCallback(async () => {
    try {
      const win = getCurrentWindow();
      const current = await win.isFullscreen();
      await win.setFullscreen(!current);
      setIsFullscreen(!current);
    } catch {
      // Safe fallback outside Tauri
    }
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "F11") {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.key === "Escape" && isFullscreen) {
        e.preventDefault();
        toggleFullscreen();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isFullscreen, toggleFullscreen]);

  const handleOpenSpotify = async () => {
    setLaunching(true);
    armedTransitionRef.current = true;
    setStatusText("Opening Spotify…");
    try {
      await tauriApi.openSpotifyApp();
      const alreadyOpen = await tauriApi.isSpotifyOpen();
      if (alreadyOpen) {
        window.setTimeout(() => {
          triggerOverlayTransition();
        }, 700);
      } else {
        setStatusText("Waiting for Spotify to start…");
      }
    } catch (err) {
      setLaunching(false);
      armedTransitionRef.current = false;
      setStatusText(
        err instanceof Error
          ? err.message
          : "Could not launch Spotify — open it manually and Ya Yey will switch automatically.",
      );
    }
  };

  return (
    <div
      className={`relative w-full h-full overflow-hidden transition-opacity duration-500 ${
        enteringOverlay ? "opacity-0" : "opacity-100"
      }`}
    >
      {/* Interactive cozy minimalist living room background */}
      <CozyLivingRoom onFirstInteract={() => setShowPlayHint(false)} />

      {/* Top-right quiet controls (F11 Fullscreen + Settings) */}
      <div className="fixed top-4 right-4 z-40 flex items-center gap-2">
        <button
          type="button"
          onClick={toggleFullscreen}
          title="Toggle Fullscreen (F11)"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-all cursor-pointer hover:scale-[1.02]"
          style={{
            backgroundColor: "rgba(248, 243, 235, 0.78)",
            border: "1px solid rgba(58, 48, 38, 0.14)",
            color: "#3A322A",
            backdropFilter: "blur(12px)",
          }}
        >
          {isFullscreen ? (
            <>
              <Minimize2 className="w-3.5 h-3.5" />
              <span>Exit Fullscreen</span>
            </>
          ) : (
            <>
              <Maximize2 className="w-3.5 h-3.5" />
              <span>F11</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={() => tauriApi.openSettings().catch(() => {})}
          title="Settings"
          className="p-2 rounded-full transition-all cursor-pointer hover:scale-[1.04]"
          style={{
            backgroundColor: "rgba(248, 243, 235, 0.78)",
            border: "1px solid rgba(58, 48, 38, 0.14)",
            color: "#3A322A",
            backdropFilter: "blur(12px)",
          }}
        >
          <Settings className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Minimalist slim glassmorphic dock anchored cleanly near the bottom rug so the 3D room & painting shine */}
      <div className="pointer-events-none fixed inset-x-0 bottom-5 z-30 flex flex-col items-center px-4">
        <div
          className="pointer-events-auto flex flex-wrap items-center justify-center gap-3 sm:gap-4 px-5 py-3 rounded-full shadow-xl"
          style={{
            backgroundColor: "rgba(250, 245, 237, 0.78)",
            border: "1px solid rgba(255, 250, 242, 0.55)",
            backdropFilter: "blur(18px)",
            WebkitBackdropFilter: "blur(18px)",
            boxShadow: "0 14px 36px -8px rgba(28, 20, 12, 0.32)",
          }}
        >
          <div className="flex items-center gap-2.5 pl-1 pr-1 text-left">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{
                backgroundColor: spotifyRunning ? "#5A8B61" : "#C88B63",
                boxShadow: spotifyRunning
                  ? "0 0 8px rgba(90, 139, 97, 0.55)"
                  : "0 0 8px rgba(200, 139, 99, 0.45)",
              }}
            />
            <div className="leading-tight">
              <div
                className="text-xs font-bold tracking-tight"
                style={{ color: "#26211C" }}
              >
                Ya Yey
              </div>
              <div
                className="text-[11px] max-w-[230px] truncate"
                style={{ color: "#5E5348" }}
              >
                {updateBanner ?? statusText}
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={launching}
            onClick={handleOpenSpotify}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-full text-xs sm:text-sm font-semibold shadow-sm transition-all duration-200 hover:-translate-y-0.5 active:translate-y-0 cursor-pointer disabled:opacity-65"
            style={{
              backgroundColor: "#26211C",
              color: "#FAF6EE",
              boxShadow: "0 8px 18px -6px rgba(38, 33, 28, 0.5)",
            }}
          >
            <Music2 className="w-4 h-4" />
            <span>
              {launching
                ? "Opening Spotify…"
                : spotifyRunning
                  ? "Open Spotify"
                  : "Open Spotify"}
            </span>
          </button>

          <button
            type="button"
            onClick={triggerOverlayTransition}
            title="Go straight to lyrics overlay"
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer hover:bg-black/6"
            style={{ color: "#4E453B" }}
          >
            <span>Overlay</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Subtle interactive hint underneath */}
        <div
          className={`mt-2 px-3 py-0.5 rounded-full text-[11px] font-medium transition-opacity duration-700 ${
            showPlayHint ? "opacity-90" : "opacity-0"
          }`}
          style={{
            backgroundColor: "rgba(38, 31, 24, 0.45)",
            color: "#F7F1E7",
            backdropFilter: "blur(8px)",
          }}
        >
          Drag or toss the ball · Brush the olive leaves · Click the lamp · F11 fullscreen
        </div>
      </div>
    </div>
  );
}
