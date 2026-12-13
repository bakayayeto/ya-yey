import { useEffect, useRef, useState } from "react";
import {
  findActiveLineIndex,
  interpolatePositionMs,
  type PlaybackSnapshot,
} from "../lib/syncMath";
import { tauriApi, type LyricsPayload } from "../lib/tauriApi";

const IDLE_SNAPSHOT: PlaybackSnapshot = {
  source: "none",
  state: "stopped",
  track: null,
  positionMs: 0,
  recordedAtUnixMs: Date.now(),
};

export interface PlaybackSyncState {
  snapshot: PlaybackSnapshot;
  lyrics: LyricsPayload | null;
  positionMs: number;
  activeLineIndex: number;
  autoHidden: boolean;
}

export function usePlaybackSync(
  autoHideOnPause: boolean,
  autoHideDelaySecs: number,
  locked: boolean,
): PlaybackSyncState {
  const [snapshot, setSnapshot] = useState<PlaybackSnapshot>(IDLE_SNAPSHOT);
  const [lyrics, setLyrics] = useState<LyricsPayload | null>(null);
  const [positionMs, setPositionMs] = useState(0);
  const [autoHidden, setAutoHidden] = useState(false);

  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;

  useEffect(() => {
    let mounted = true;
    const unlisteners: Array<() => void> = [];

    Promise.all([tauriApi.getPlaybackState(), tauriApi.getCurrentLyrics()])
      .then(([snap, lyr]) => {
        if (!mounted) return;
        setSnapshot(snap);
        setLyrics(lyr);
        setPositionMs(interpolatePositionMs(snap, Date.now()));
      })
      .catch(() => {});

    tauriApi
      .onPlaybackUpdate((snap) => {
        if (!mounted) return;
        setSnapshot(snap);
        setPositionMs(interpolatePositionMs(snap, Date.now()));
      })
      .then((fn) => unlisteners.push(fn));

    tauriApi
      .onLyricsUpdate((payload) => {
        if (!mounted) return;
        setLyrics(payload);
      })
      .then((fn) => unlisteners.push(fn));

    return () => {
      mounted = false;
      unlisteners.forEach((u) => u());
    };
  }, []);

  // Lightweight interpolation loop: runs ONLY while actively playing to preserve ~0% idle CPU.
  useEffect(() => {
    if (snapshot.state !== "playing" || !snapshot.track) {
      setPositionMs(interpolatePositionMs(snapshot, Date.now()));
      return;
    }

    let rafId = 0;
    let lastTick = 0;

    const tick = (nowPerf: number) => {
      // Update React position at ~20Hz (50ms) — silky smooth for LRC sync with tiny CPU footprint
      if (nowPerf - lastTick >= 50) {
        lastTick = nowPerf;
        setPositionMs(interpolatePositionMs(snapshotRef.current, Date.now()));
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [snapshot]);

  // Auto-hide when Spotify pauses/stops (never hides while unlocked so you can always position it)
  useEffect(() => {
    if (!autoHideOnPause || !locked || snapshot.state === "playing") {
      setAutoHidden(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setAutoHidden(true);
    }, Math.max(1, autoHideDelaySecs) * 1000);
    return () => window.clearTimeout(timer);
  }, [autoHideOnPause, autoHideDelaySecs, locked, snapshot.state]);

  const activeLineIndex =
    lyrics && lyrics.status === "synced"
      ? findActiveLineIndex(lyrics.lyrics.lines, positionMs, lyrics.userOffsetMs)
      : -1;

  return {
    snapshot,
    lyrics,
    positionMs,
    activeLineIndex,
    autoHidden,
  };
}
