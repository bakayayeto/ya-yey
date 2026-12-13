export type ThemeId =
  | "warmAlabaster"
  | "frostedCloud"
  | "softIvory"
  | "mistGray";

export interface ThemePalette {
  id: ThemeId;
  name: string;
  tagline: string;
  surface: string;
  surfaceStrong: string;
  surfaceBacking: string;
  pillBackground: string;
  pillBorder: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentSoft: string;
  haloLightRgb: string;
  haloDarkRgb: string;
  swatchBg: string;
  swatchBorder: string;
}

export const THEME_ORDER: ThemeId[] = [
  "warmAlabaster",
  "frostedCloud",
  "softIvory",
  "mistGray",
];

export const THEME_PALETTES: Record<ThemeId, ThemePalette> = {
  warmAlabaster: {
    id: "warmAlabaster",
    name: "Warm Alabaster",
    tagline: "Soft warm parchment with deep charcoal ink",
    surface: "#F5F1EB",
    surfaceStrong: "#ECE5DB",
    surfaceBacking: "rgba(245, 241, 235, 0.72)",
    pillBackground: "rgba(245, 241, 235, 0.90)",
    pillBorder: "rgba(43, 41, 38, 0.14)",
    textPrimary: "#2B2926",
    textSecondary: "#5A534B",
    textMuted: "#7E766C",
    accent: "#94643B",
    accentSoft: "rgba(148, 100, 59, 0.13)",
    haloLightRgb: "245, 241, 235",
    haloDarkRgb: "30, 27, 24",
    swatchBg: "#F5F1EB",
    swatchBorder: "#D7CEC1",
  },
  frostedCloud: {
    id: "frostedCloud",
    name: "Frosted Cloud",
    tagline: "Airy cool mist paired with crisp slate text",
    surface: "#EDF2F7",
    surfaceStrong: "#E1E9F1",
    surfaceBacking: "rgba(237, 242, 247, 0.72)",
    pillBackground: "rgba(237, 242, 247, 0.90)",
    pillBorder: "rgba(30, 41, 59, 0.14)",
    textPrimary: "#1E293B",
    textSecondary: "#475569",
    textMuted: "#6B7C93",
    accent: "#3F6791",
    accentSoft: "rgba(63, 103, 145, 0.13)",
    haloLightRgb: "237, 242, 247",
    haloDarkRgb: "15, 23, 42",
    swatchBg: "#EDF2F7",
    swatchBorder: "#CBD6E2",
  },
  softIvory: {
    id: "softIvory",
    name: "Soft Ivory",
    tagline: "Gentle linen cream with warm espresso contrast",
    surface: "#FAF6EE",
    surfaceStrong: "#F0E9DC",
    surfaceBacking: "rgba(250, 246, 238, 0.72)",
    pillBackground: "rgba(250, 246, 238, 0.90)",
    pillBorder: "rgba(51, 46, 41, 0.14)",
    textPrimary: "#332E29",
    textSecondary: "#62584E",
    textMuted: "#877B6F",
    accent: "#8A6638",
    accentSoft: "rgba(138, 102, 56, 0.13)",
    haloLightRgb: "250, 246, 238",
    haloDarkRgb: "36, 30, 24",
    swatchBg: "#FAF6EE",
    swatchBorder: "#DDD3C2",
  },
  mistGray: {
    id: "mistGray",
    name: "Mist Gray",
    tagline: "Neutral overcast stone with balanced graphite ink",
    surface: "#ECEEF0",
    surfaceStrong: "#E0E4E8",
    surfaceBacking: "rgba(236, 238, 240, 0.72)",
    pillBackground: "rgba(236, 238, 240, 0.90)",
    pillBorder: "rgba(38, 42, 48, 0.14)",
    textPrimary: "#262A30",
    textSecondary: "#515964",
    textMuted: "#747D8A",
    accent: "#4E5D6C",
    accentSoft: "rgba(78, 93, 108, 0.14)",
    haloLightRgb: "236, 238, 240",
    haloDarkRgb: "22, 25, 30",
    swatchBg: "#ECEEF0",
    swatchBorder: "#CED3D9",
  },
};

export function getThemePalette(id: ThemeId): ThemePalette {
  return THEME_PALETTES[id] ?? THEME_PALETTES.warmAlabaster;
}

export function getNextThemeId(current: ThemeId): ThemeId {
  const idx = THEME_ORDER.indexOf(current);
  return THEME_ORDER[(idx + 1) % THEME_ORDER.length];
}

/**
 * Adaptive multi-layered halo shadow so charcoal/slate floating typography stays
 * effortlessly legible over both dark code editors and bright white documents.
 */
export function buildAdaptiveTextShadow(
  palette: ThemePalette,
  strength: number,
  isActive: boolean,
): string {
  const s = Math.max(0, Math.min(1.5, strength));
  if (s < 0.02) {
    return "none";
  }

  const lightCore = Math.min(0.96, (isActive ? 0.92 : 0.78) * s);
  const lightMid = Math.min(0.82, (isActive ? 0.72 : 0.56) * s);
  const lightBloom = Math.min(0.55, (isActive ? 0.48 : 0.34) * s);
  const darkAnchor = Math.min(0.28, (isActive ? 0.18 : 0.12) * s);

  return [
    `0 0 2px rgba(${palette.haloLightRgb}, ${lightCore.toFixed(2)})`,
    `0 0 8px rgba(${palette.haloLightRgb}, ${lightMid.toFixed(2)})`,
    `0 0 20px rgba(${palette.haloLightRgb}, ${lightBloom.toFixed(2)})`,
    `0 2px 6px rgba(${palette.haloDarkRgb}, ${darkAnchor.toFixed(2)})`,
  ].join(", ");
}
