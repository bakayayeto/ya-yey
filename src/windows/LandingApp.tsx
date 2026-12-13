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
  const [showPlayHint, setShowPlayHint] = useState(true);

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

      {/* Minimalist floating lounge controls anchored cleanly in the lower center */}
      <div className="pointer-events-none fixed inset-x-0 bottom-[7.5%] z-30 flex flex-col items-center px-4">
        <div
          className="pointer-events-auto flex flex-col items-center text-center px-7 py-5 rounded-3xl shadow-lg max-w-md"
          style={{
            backgroundColor: "rgba(250, 246, 239, 0.80)",
            border: "1px solid rgba(64, 52, 40, 0.13)",
            backdropFilter: "blur(16px)",
            WebkitBackdropFilter: "blur(16px)",
            boxShadow: "0 16px 40px -12px rgba(58, 44, 30, 0.18)",
          }}
        >
          <div className="flex items-center gap-2 mb-1">
            <span
              className="w-2 h-2 rounded-full"
              style={{
                backgroundColor: spotifyRunning ? "#5F8D65" : "#C87856",
              }}
            />
            <span
              className="text-[11px] font-semibold uppercase tracking-[0.18em]"
              style={{ color: "#76695C" }}
            >
              Ya Yey
            </span>
          </div>

          <h1
            className="text-lg sm:text-xl font-semibold tracking-tight"
            style={{ color: "#2B2621" }}
          >
            Ready for some music?
          </h1>

          <p
            className="mt-1 text-xs leading-relaxed"
            style={{ color: "#685D52" }}
          >
            {statusText}
          </p>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              disabled={launching}
              onClick={handleOpenSpotify}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-xs sm:text-sm font-semibold shadow-sm transition-all duration-200 hover:-translate-y-0.5 active:translate-y-0 cursor-pointer disabled:opacity-65"
              style={{
                backgroundColor: "#2B2621",
                color: "#FAF6EE",
                boxShadow: "0 8px 20px -6px rgba(43, 38, 33, 0.42)",
              }}
            >
              <Music2 className="w-4 h-4" />
              <span>
                {launching
                  ? "Opening Spotify…"
                  : spotifyRunning
                    ? "Open Spotify & Start Lyrics"
                    : "Open Spotify"}
              </span>
            </button>

            <button
              type="button"
              onClick={triggerOverlayTransition}
              className="inline-flex items-center gap-1 px-3.5 py-2 rounded-full text-xs font-medium transition-colors cursor-pointer hover:bg-black/5"
              style={{ color: "#5C5248" }}
            >
              <span>Overlay</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Subtle cozy interactive hint in bottom-left */}
      <div
        className={`pointer-events-none fixed bottom-3.5 left-4 z-30 text-[11px] font-medium transition-opacity duration-700 ${
          showPlayHint ? "opacity-75" : "opacity-0"
        }`}
        style={{ color: "#5E5246" }}
      >
        Drag or toss the ball · Brush the leaves · Click the lamp · F11 fullscreen
      </div>
    </div>
  );
}
