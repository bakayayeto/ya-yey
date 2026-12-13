export type ThemeId =
  | "warmAlabaster"
  | "frostedCloud"
  | "softIvory"
  | "mistGray";

export type BackdropTone = "light" | "dark";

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
  textPrimaryOnDark: string;
  textSecondaryOnDark: string;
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
    textPrimaryOnDark: "#F5F1EB",
    textSecondaryOnDark: "#D6CEC2",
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
    textPrimaryOnDark: "#EDF2F7",
    textSecondaryOnDark: "#C5D2E0",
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
    textPrimaryOnDark: "#FAF6EE",
    textSecondaryOnDark: "#DDD4C4",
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
    textPrimaryOnDark: "#ECEEF0",
    textSecondaryOnDark: "#C5CBD4",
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

export interface ResolvedLyricColors {
  primaryText: string;
  secondaryText: string;
  activeShadow: string;
  sideShadow: string;
  onDarkBackdrop: boolean;
}

/**
 * Resolve active/secondary lyric ink and halo shadows based on the live desktop
 * luminance directly behind the overlay. When Soft Backing is enabled, text sits
 * on the theme's light frosted strip so dark charcoal/slate ink is preserved.
 */
export function resolveAdaptiveLyricColors(
  palette: ThemePalette,
  backdropTone: BackdropTone,
  adaptiveContrast: boolean,
  softBacking: boolean,
  haloStrength: number,
): ResolvedLyricColors {
  const onDarkBackdrop = adaptiveContrast && !softBacking && backdropTone === "dark";
  return {
    primaryText: onDarkBackdrop ? palette.textPrimaryOnDark : palette.textPrimary,
    secondaryText: onDarkBackdrop ? palette.textSecondaryOnDark : palette.textSecondary,
    activeShadow: buildAdaptiveTextShadow(palette, haloStrength, true, onDarkBackdrop),
    sideShadow: buildAdaptiveTextShadow(palette, haloStrength, false, onDarkBackdrop),
    onDarkBackdrop,
  };
}

/**
 * Adaptive multi-layered halo shadow so floating typography stays effortlessly
 * legible over both dark code editors and bright white documents without harsh glare.
 */
export function buildAdaptiveTextShadow(
  palette: ThemePalette,
  strength: number,
  isActive: boolean,
  onDarkBackdrop = false,
): string {
  const s = Math.max(0, Math.min(1.5, strength));
  if (s < 0.02) {
    return "none";
  }

  if (onDarkBackdrop) {
    const darkCore = Math.min(0.92, (isActive ? 0.85 : 0.72) * s);
    const darkMid = Math.min(0.75, (isActive ? 0.62 : 0.48) * s);
    const darkBloom = Math.min(0.45, (isActive ? 0.38 : 0.26) * s);
    return [
      `0 1px 2px rgba(${palette.haloDarkRgb}, ${darkCore.toFixed(2)})`,
      `0 2px 10px rgba(${palette.haloDarkRgb}, ${darkMid.toFixed(2)})`,
      `0 0 22px rgba(${palette.haloDarkRgb}, ${darkBloom.toFixed(2)})`,
    ].join(", ");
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
