import { useCallback, useEffect, useState } from "react";
import {
  Download,
  ExternalLink,
  Maximize2,
  Minimize2,
  Music2,
  Palette,
  Sparkles,
  X,
} from "lucide-react";
import { CozyLivingRoom } from "../components/CozyLivingRoom";
import {
  getNextThemeId,
  getThemePalette,
  resolveAdaptiveLyricColors,
  type ThemeId,
} from "../themes/palettes";

interface LatestReleaseInfo {
  version: string;
  setupExeUrl: string;
  msiUrl: string | null;
  releaseUrl: string;
}

const FALLBACK_RELEASE: LatestReleaseInfo = {
  version: "Latest",
  setupExeUrl: "https://github.com/bakayayeto/ya-yey/releases/latest",
  msiUrl: null,
  releaseUrl: "https://github.com/bakayayeto/ya-yey/releases/latest",
};

const DEMO_LYRICS = [
  "Sunlight drifting softly across the living room floor",
  "Quiet melodies floating above every window you work in",
  "Zero Alt-Tabbing — pure lyrics synced in real time",
  "Click-through when you focus, effortless when you listen",
  "Warm Alabaster, Frosted Cloud, Soft Ivory, Mist Gray",
  "Ya Yey · always right there with your Spotify playback",
];

export function WebShowcaseApp() {
  const [release, setRelease] = useState<LatestReleaseInfo>(FALLBACK_RELEASE);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showPlayHint, setShowPlayHint] = useState(true);
  const [previewLyrics, setPreviewLyrics] = useState(false);
  const [demoLineIdx, setDemoLineIdx] = useState(0);
  const [themeId, setThemeId] = useState<ThemeId>("warmAlabaster");

  // Fetch the latest signed GitHub Release installer links live
  useEffect(() => {
    let active = true;
    fetch("https://api.github.com/repos/bakayayeto/ya-yey/releases/latest", {
      headers: { Accept: "application/vnd.github+json" },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data) return;
        const assets: Array<{ name: string; browser_download_url: string }> =
          Array.isArray(data.assets) ? data.assets : [];
        const exe = assets.find((a) => a.name.endsWith("-setup.exe"));
        const msi = assets.find((a) => a.name.endsWith(".msi"));
        setRelease({
          version: typeof data.tag_name === "string" ? data.tag_name : "Latest",
          setupExeUrl: exe?.browser_download_url ?? data.html_url ?? FALLBACK_RELEASE.setupExeUrl,
          msiUrl: msi?.browser_download_url ?? null,
          releaseUrl: data.html_url ?? FALLBACK_RELEASE.releaseUrl,
        });
      })
      .catch(() => {
        // Keep clean fallback link to GitHub Releases
      });

    return () => {
      active = false;
    };
  }, []);

  // Animate demo synced lyrics when Live Preview is enabled
  useEffect(() => {
    if (!previewLyrics) return;
    const timer = window.setInterval(() => {
      setDemoLineIdx((prev) => (prev + 1) % DEMO_LYRICS.length);
    }, 3200);
    return () => window.clearInterval(timer);
  }, [previewLyrics]);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Browser may decline fullscreen if not user-initiated
    }
  }, []);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "F11") {
        e.preventDefault();
        toggleFullscreen();
      }
    };
    document.addEventListener("fullscreenchange", onFsChange);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("fullscreenchange", onFsChange);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [toggleFullscreen]);

  const palette = getThemePalette(themeId);
  const colors = resolveAdaptiveLyricColors(palette, "dark", true, false, 0.9);
  const prevLine =
    DEMO_LYRICS[(demoLineIdx - 1 + DEMO_LYRICS.length) % DEMO_LYRICS.length];
  const activeLine = DEMO_LYRICS[demoLineIdx];
  const nextLine = DEMO_LYRICS[(demoLineIdx + 1) % DEMO_LYRICS.length];

  return (
    <div className="relative w-full h-full overflow-hidden">
      {/* Full-bleed interactive 3D cozy living room */}
      <CozyLivingRoom onFirstInteract={() => setShowPlayHint(false)} />

      {/* Top-left subtle brand badge */}
      <div className="fixed top-4 left-4 z-40 flex items-center gap-2">
        <a
          href={release.releaseUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-transform hover:scale-[1.02]"
          style={{
            backgroundColor: "rgba(250, 245, 237, 0.80)",
            border: "1px solid rgba(255, 250, 242, 0.55)",
            color: "#26211C",
            backdropFilter: "blur(14px)",
          }}
        >
          <Music2 className="w-3.5 h-3.5 text-[#94643B]" />
          <span>Ya Yey</span>
          <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-black/8 text-[#5E5348]">
            {release.version}
          </span>
        </a>
      </div>

      {/* Top-right quiet controls (Theme Cycle, GitHub, Fullscreen) */}
      <div className="fixed top-4 right-4 z-40 flex items-center gap-2">
        <a
          href="https://github.com/bakayayeto/ya-yey"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-all hover:scale-[1.02]"
          style={{
            backgroundColor: "rgba(250, 245, 237, 0.80)",
            border: "1px solid rgba(255, 250, 242, 0.55)",
            color: "#3A322A",
            backdropFilter: "blur(14px)",
          }}
        >
          <span>GitHub</span>
          <ExternalLink className="w-3 h-3" />
        </a>

        <button
          type="button"
          onClick={toggleFullscreen}
          title="Toggle Fullscreen (F11)"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-all cursor-pointer hover:scale-[1.02]"
          style={{
            backgroundColor: "rgba(250, 245, 237, 0.80)",
            border: "1px solid rgba(255, 250, 242, 0.55)",
            color: "#3A322A",
            backdropFilter: "blur(14px)",
          }}
        >
          {isFullscreen ? (
            <>
              <Minimize2 className="w-3.5 h-3.5" />
              <span>Exit</span>
            </>
          ) : (
            <>
              <Maximize2 className="w-3.5 h-3.5" />
              <span>F11</span>
            </>
          )}
        </button>
      </div>

      {/* Optional floating live-lyrics preview right inside the cozy room */}
      {previewLyrics && (
        <div className="pointer-events-none fixed inset-x-0 top-[14%] z-30 flex flex-col items-center px-6">
          <div className="pointer-events-auto flex items-center gap-1.5 mb-2 px-2.5 py-1 rounded-full text-[11px] font-semibold"
            style={{
              backgroundColor: palette.pillBackground,
              border: `1px solid ${palette.pillBorder}`,
              color: palette.textPrimary,
              backdropFilter: "blur(14px)",
            }}
          >
            <Sparkles className="w-3 h-3" style={{ color: palette.accent }} />
            <span>Overlay Preview · {palette.name}</span>
            <button
              type="button"
              onClick={() => setThemeId(getNextThemeId(themeId))}
              title="Cycle light theme"
              className="p-1 rounded-full hover:bg-black/6 cursor-pointer"
            >
              <Palette className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => setPreviewLyrics(false)}
              title="Close preview"
              className="p-1 rounded-full hover:bg-black/6 cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          </div>

          <div className="max-w-2xl text-center space-y-1">
            <p
              className="text-sm sm:text-base font-medium transition-all duration-300 opacity-65"
              style={{ color: colors.secondaryText, textShadow: colors.sideShadow }}
            >
              {prevLine}
            </p>
            <p
              key={demoLineIdx}
              className="lyric-line-enter text-xl sm:text-2xl font-bold tracking-tight"
              style={{ color: colors.primaryText, textShadow: colors.activeShadow }}
            >
              {activeLine}
            </p>
            <p
              className="text-sm sm:text-base font-medium transition-all duration-300 opacity-65"
              style={{ color: colors.secondaryText, textShadow: colors.sideShadow }}
            >
              {nextLine}
            </p>
          </div>
        </div>
      )}

      {/* Slim frosted glass download & preview dock over the lower woven rug */}
      <div className="pointer-events-none fixed inset-x-0 bottom-5 z-30 flex flex-col items-center px-4">
        <div
          className="pointer-events-auto flex flex-wrap items-center justify-center gap-2.5 sm:gap-3.5 px-5 py-3 rounded-full shadow-xl"
          style={{
            backgroundColor: "rgba(250, 245, 237, 0.82)",
            border: "1px solid rgba(255, 250, 242, 0.58)",
            backdropFilter: "blur(18px)",
            WebkitBackdropFilter: "blur(18px)",
            boxShadow: "0 14px 36px -8px rgba(28, 20, 12, 0.34)",
          }}
        >
          <div className="leading-tight pl-1 pr-1 text-left">
            <div className="text-xs font-bold tracking-tight text-[#26211C]">
              Ya Yey for Windows
            </div>
            <div className="text-[11px] text-[#5E5348]">
              Transparent live Spotify lyrics · Auto-updates
            </div>
          </div>

          <a
            href={release.setupExeUrl}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-full text-xs sm:text-sm font-semibold shadow-sm transition-all duration-200 hover:-translate-y-0.5 active:translate-y-0"
            style={{
              backgroundColor: "#26211C",
              color: "#FAF6EE",
              boxShadow: "0 8px 18px -6px rgba(38, 33, 28, 0.5)",
            }}
          >
            <Download className="w-4 h-4" />
            <span>Download {release.version} (.exe)</span>
          </a>

          <button
            type="button"
            onClick={() => setPreviewLyrics((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold transition-colors cursor-pointer hover:bg-black/6"
            style={{ color: "#4E453B" }}
          >
            <Sparkles className="w-3.5 h-3.5 text-[#94643B]" />
            <span>{previewLyrics ? "Hide Preview" : "Preview Lyrics"}</span>
          </button>

          {release.msiUrl && (
            <a
              href={release.msiUrl}
              className="text-[11px] font-medium underline underline-offset-2 text-[#6B5F53] hover:text-[#26211C] pr-1"
            >
              .msi
            </a>
          )}
        </div>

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
