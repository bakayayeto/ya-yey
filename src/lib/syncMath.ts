export interface LyricLine {
  timeMs: number;
  text: string;
}

export interface PlaybackSnapshot {
  source: "smtc" | "spotifyApi" | "none";
  state: "playing" | "paused" | "stopped";
  track: {
    trackId: string;
    title: string;
    artist: string;
    album: string;
    durationMs: number;
  } | null;
  positionMs: number;
  recordedAtUnixMs: number;
}

export interface VisibleLyricSlot {
  index: number;
  timeMs: number;
  text: string;
  role: "prev" | "active" | "next";
  distance: number;
}

/**
 * Smoothly extrapolate playback position from the latest anchored backend snapshot.
 */
export function interpolatePositionMs(
  snapshot: PlaybackSnapshot,
  nowUnixMs: number,
): number {
  if (!snapshot.track) {
    return 0;
  }
  const base = Math.max(0, snapshot.positionMs);
  if (snapshot.state !== "playing") {
    return base;
  }
  const elapsed = Math.max(0, nowUnixMs - snapshot.recordedAtUnixMs);
  const extrapolated = base + elapsed;
  if (snapshot.track.durationMs > 0) {
    return Math.min(extrapolated, snapshot.track.durationMs);
  }
  return extrapolated;
}

/**
 * O(log N) binary search matching the Rust sync engine.
 * Positive `userOffsetMs` shifts lyrics earlier (helpful when lyrics lag behind audio).
 */
export function findActiveLineIndex(
  lines: LyricLine[],
  positionMs: number,
  userOffsetMs = 0,
): number {
  if (lines.length === 0) {
    return -1;
  }
  const effectivePos = positionMs + userOffsetMs;
  if (effectivePos < lines[0].timeMs) {
    return -1;
  }

  let lo = 0;
  let hi = lines.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (lines[mid].timeMs <= effectivePos) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  return lo - 1;
}

/**
 * Slice a distraction-free display window (1, 3, or 5 lines) around the active line.
 */
export function getVisibleLyricSlots(
  lines: LyricLine[],
  activeIndex: number,
  visibleLines: 1 | 3 | 5,
): VisibleLyricSlot[] {
  if (lines.length === 0) {
    return [];
  }

  // Before the first lyric starts: preview upcoming line(s) softly
  if (activeIndex < 0) {
    const previewCount = visibleLines === 1 ? 1 : Math.min(2, lines.length);
    return lines.slice(0, previewCount).map((line, i) => ({
      index: i,
      timeMs: line.timeMs,
      text: line.text,
      role: "next",
      distance: i + 1,
    }));
  }

  const radius = visibleLines === 1 ? 0 : visibleLines === 5 ? 2 : 1;
  const start = Math.max(0, activeIndex - radius);
  const end = Math.min(lines.length - 1, activeIndex + radius);

  const slots: VisibleLyricSlot[] = [];
  for (let i = start; i <= end; i++) {
    const line = lines[i];
    if (!line.text.trim() && i !== activeIndex) {
      continue;
    }
    const role: VisibleLyricSlot["role"] =
      i < activeIndex ? "prev" : i === activeIndex ? "active" : "next";
    slots.push({
      index: i,
      timeMs: line.timeMs,
      text: line.text || "♪",
      role,
      distance: Math.abs(i - activeIndex),
    });
  }
  return slots;
}
