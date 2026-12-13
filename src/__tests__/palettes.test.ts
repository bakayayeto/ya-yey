import { describe, expect, it } from "vitest";
import {
  buildAdaptiveTextShadow,
  getNextThemeId,
  THEME_ORDER,
  THEME_PALETTES,
} from "../themes/palettes";

describe("light-focused theme palettes", () => {
  it("avoids stark #FFFFFF across all four curated palettes", () => {
    for (const id of THEME_ORDER) {
      const p = THEME_PALETTES[id];
      expect(p.surface.toUpperCase()).not.toBe("#FFFFFF");
      expect(p.swatchBg.toUpperCase()).not.toBe("#FFFFFF");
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
  });
});
