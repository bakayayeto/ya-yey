import { describe, expect, it } from "vitest";
import {
  buildAdaptiveTextShadow,
  getNextThemeId,
  resolveAdaptiveLyricColors,
  THEME_ORDER,
  THEME_PALETTES,
} from "../themes/palettes";

describe("light-focused theme palettes", () => {
  it("avoids stark #FFFFFF across all four curated palettes", () => {
    for (const id of THEME_ORDER) {
      const p = THEME_PALETTES[id];
      expect(p.surface.toUpperCase()).not.toBe("#FFFFFF");
      expect(p.swatchBg.toUpperCase()).not.toBe("#FFFFFF");
      expect(p.textPrimaryOnDark.toUpperCase()).not.toBe("#FFFFFF");
    }
  });

  it("cycles cleanly across all four themes", () => {
    expect(getNextThemeId("warmAlabaster")).toBe("frostedCloud");
    expect(getNextThemeId("mistGray")).toBe("warmAlabaster");
  });

  it("builds adaptive shadows scaled by strength", () => {
    const p = THEME_PALETTES.warmAlabaster;
    expect(buildAdaptiveTextShadow(p, 0, true)).toBe("none");
    expect(buildAdaptiveTextShadow(p, 0.85, true)).toContain(p.haloLightRgb);
    expect(buildAdaptiveTextShadow(p, 0.85, true, true)).toContain(p.haloDarkRgb);
  });

  it("adapts lyric ink to dark backgrounds unless soft backing is active", () => {
    const p = THEME_PALETTES.warmAlabaster;
    const onDark = resolveAdaptiveLyricColors(p, "dark", true, false, 0.85);
    expect(onDark.onDarkBackdrop).toBe(true);
    expect(onDark.primaryText).toBe(p.textPrimaryOnDark);

    const onLight = resolveAdaptiveLyricColors(p, "light", true, false, 0.85);
    expect(onLight.onDarkBackdrop).toBe(false);
    expect(onLight.primaryText).toBe(p.textPrimary);

    const withBacking = resolveAdaptiveLyricColors(p, "dark", true, true, 0.85);
    expect(withBacking.onDarkBackdrop).toBe(false);
    expect(withBacking.primaryText).toBe(p.textPrimary);
  });
});
