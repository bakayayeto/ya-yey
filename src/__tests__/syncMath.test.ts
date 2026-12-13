import { describe, expect, it } from "vitest";
import {
  findActiveLineIndex,
  getVisibleLyricSlots,
  interpolatePositionMs,
  type LyricLine,
  type PlaybackSnapshot,
} from "../lib/syncMath";

const sampleLines: LyricLine[] = [
  { timeMs: 4000, text: "Line A" },
  { timeMs: 8000, text: "Line B" },
  { timeMs: 12000, text: "Line C" },
  { timeMs: 16000, text: "Line D" },
  { timeMs: 20000, text: "Line E" },
];

describe("interpolatePositionMs", () => {
  it("extrapolates smoothly while playing and clamps to duration", () => {
    const snap: PlaybackSnapshot = {
      source: "smtc",
      state: "playing",
      track: {
        trackId: "t1",
        title: "Song",
        artist: "Artist",
        album: "Album",
        durationMs: 10000,
      },
      positionMs: 8000,
      recordedAtUnixMs: 100000,
    };
    expect(interpolatePositionMs(snap, 100500)).toBe(8500);
    expect(interpolatePositionMs(snap, 105000)).toBe(10000);
  });

  it("holds steady when paused", () => {
    const snap: PlaybackSnapshot = {
      source: "smtc",
      state: "paused",
      track: {
        trackId: "t1",
        title: "Song",
        artist: "Artist",
        album: "Album",
        durationMs: 10000,
      },
      positionMs: 4200,
      recordedAtUnixMs: 100000,
    };
    expect(interpolatePositionMs(snap, 109000)).toBe(4200);
  });
});

describe("findActiveLineIndex", () => {
  it("returns -1 before first lyric and locates exact line with offset", () => {
    expect(findActiveLineIndex(sampleLines, 3999, 0)).toBe(-1);
    expect(findActiveLineIndex(sampleLines, 4000, 0)).toBe(0);
    expect(findActiveLineIndex(sampleLines, 11999, 0)).toBe(1);
    expect(findActiveLineIndex(sampleLines, 11800, 300)).toBe(2);
    expect(findActiveLineIndex(sampleLines, 12200, -300)).toBe(1);
  });
});

describe("getVisibleLyricSlots", () => {
  it("windows 3 lines symmetrically around active line", () => {
    const slots = getVisibleLyricSlots(sampleLines, 2, 3);
    expect(slots.map((s) => `${s.role}:${s.text}`)).toEqual([
      "prev:Line B",
      "active:Line C",
      "next:Line D",
    ]);
  });

  it("previews upcoming lines before track vocals start", () => {
    const slots = getVisibleLyricSlots(sampleLines, -1, 3);
    expect(slots.length).toBe(2);
    expect(slots[0].role).toBe("next");
    expect(slots[0].text).toBe("Line A");
  });
});
