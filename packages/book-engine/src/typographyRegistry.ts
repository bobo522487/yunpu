import type { CmykColor } from "./printSpec.ts";

/**
 * Single Source of Truth for Typography, Font Roles, Legacy Aliases,
 * Front-Matter Field Keys, and Calibrated Cover CMYK Swatches (ADR-0152 / C01).
 *
 * Pure, zero-dependency registry consumed by `@yunpu/shared`, `apps/api`,
 * and `apps/web`.
 */

export const CANONICAL_FONT_IDS = [
  "zhaohua",
  "kinghwa",
  "song",
  "hei",
  "qijic",
  "kai",
  "mashanzheng",
  "fangsong",
] as const;

export type CanonicalFontId = (typeof CANONICAL_FONT_IDS)[number];

/** Legacy alias preserved strictly for read-only backwards compatibility. */
export const LEGACY_FONT_ID_ALIASES = {
  calligraphy: "mashanzheng",
} as const satisfies Readonly<Record<string, CanonicalFontId>>;

export type LegacyFontAlias = keyof typeof LEGACY_FONT_ID_ALIASES;

/**
 * DisplayList / Print Font Role type.
 * Accepts canonical font IDs plus the legacy `"calligraphy"` alias so older
 * serialized DisplayLists and server manifests remain type-compatible.
 */
export type DisplayListFontRole = CanonicalFontId | LegacyFontAlias;

export interface FontRegistryEntry {
  id: CanonicalFontId;
  label: string;
  shortLabel: string;
  fullLabel: string;
  cssStack: string;
  apiDisplayName: string;
  license: string;
  fileName: string;
  ttcSubfont?: string;
  visibleInFrontMatterPicker: boolean;
  visibleInProsePicker: boolean;
  /** Optional silent runtime fallback when this font is hidden or retired. */
  fallbackId?: CanonicalFontId;
}

export const FONT_REGISTRY: Readonly<
  Record<CanonicalFontId, FontRegistryEntry>
> = {
  zhaohua: {
    id: "zhaohua",
    label: "朝华标题体",
    shortLabel: "朝华标题体",
    fullLabel: "朝华标题体",
    cssStack:
      '"ZhaohuaMinA Bold", "ZhaohuaMinA", "Noto Serif SC", "Songti SC", serif',
    apiDisplayName: "Zhaohua Mincho A (朝华标题体)",
    license: "Free Commercial (特里王)",
    fileName: "ZhaohuaMinA-Regular.otf",
    visibleInFrontMatterPicker: true,
    visibleInProsePicker: true,
  },
  kinghwa: {
    id: "kinghwa",
    label: "京华老宋体",
    shortLabel: "京华老宋",
    fullLabel: "京华老宋体",
    cssStack: '"KingHwa_OldSong", "Noto Serif SC", "Songti SC", serif',
    apiDisplayName: "KingHwa OldSong (京华老宋体)",
    license: "Free Commercial (特里王)",
    fileName: "KingHwa_OldSong.ttf",
    visibleInFrontMatterPicker: true,
    visibleInProsePicker: true,
  },
  song: {
    id: "song",
    label: "思源宋体",
    shortLabel: "思源宋体",
    fullLabel: "思源宋体",
    cssStack: '"Noto Serif SC", "Source Han Serif SC", "Songti SC", serif',
    apiDisplayName: "Source Han Serif SC (思源宋体)",
    license: "SIL OFL 1.1",
    fileName: "SourceHanSerifSC-Regular.otf",
    visibleInFrontMatterPicker: true,
    visibleInProsePicker: true,
  },
  hei: {
    id: "hei",
    label: "思源黑体",
    shortLabel: "思源黑体",
    fullLabel: "思源黑体",
    cssStack:
      '"Noto Sans SC", "Source Han Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif',
    apiDisplayName: "Source Han Sans SC Bold (思源黑体)",
    license: "SIL OFL 1.1",
    fileName: "SourceHanSansSC-Bold.otf",
    visibleInFrontMatterPicker: true,
    visibleInProsePicker: true,
  },
  qijic: {
    id: "qijic",
    label: "齐伋复刻体",
    shortLabel: "齐伋复刻体",
    fullLabel: "黄令东齐伋复刻体 (QIJIC)",
    cssStack: '"QIJIC", "QIJIFALLBACK", "Noto Serif SC", "Songti SC", serif',
    apiDisplayName: "Huang Lingdong Qiji Combo (黄令东齐伋复刻体)",
    license: "SIL OFL 1.1",
    fileName: "qiji-combo.ttf",
    visibleInFrontMatterPicker: true,
    visibleInProsePicker: false,
  },
  kai: {
    id: "kai",
    label: "霞鹜文楷",
    shortLabel: "霞鹜文楷",
    fullLabel: "霞鹜文楷",
    cssStack:
      '"LXGW WenKai GB", "KaiTi", "STKaiti", "Kaiti SC", "Noto Serif SC", serif',
    apiDisplayName: "LXGW WenKai Regular (霞鹜文楷)",
    license: "SIL OFL 1.1",
    fileName: "LXGWWenKai-Regular.ttf",
    visibleInFrontMatterPicker: true,
    visibleInProsePicker: true,
  },
  mashanzheng: {
    id: "mashanzheng",
    label: "马善政楷书",
    shortLabel: "马善政楷书",
    fullLabel: "马善政书法楷",
    cssStack: '"Ma Shan Zheng", "KaiTi", "STKaiti", serif',
    apiDisplayName: "Ma Shan Zheng Regular (马善政楷书)",
    license: "SIL OFL 1.1",
    fileName: "MaShanZheng-Regular.ttf",
    visibleInFrontMatterPicker: true,
    visibleInProsePicker: false,
  },
  fangsong: {
    id: "fangsong",
    label: "朱雀仿宋",
    shortLabel: "朱雀仿宋",
    fullLabel: "朱雀仿宋",
    cssStack: '"Noto Serif SC", "Source Han Serif SC", "Songti SC", serif',
    apiDisplayName: "Zhuque Fangsong Regular (朱雀仿宋)",
    license: "SIL OFL 1.1",
    fileName: "ZhuqueFangsong-Regular.ttf",
    visibleInFrontMatterPicker: false,
    visibleInProsePicker: false,
    fallbackId: "song",
  },
};

const CANONICAL_FONT_ID_SET: ReadonlySet<string> = new Set(CANONICAL_FONT_IDS);

/**
 * Normalizes any font ID or legacy alias (`"calligraphy"` -> `"mashanzheng"`)
 * into a canonical font ID. Falls back to `"song"` for unknown inputs.
 */
export function normalizeFontId(
  raw?: string | null,
  fallback: CanonicalFontId = "song",
): CanonicalFontId {
  if (typeof raw !== "string") return fallback;
  const key = raw.trim().toLowerCase();
  if (Object.hasOwn(LEGACY_FONT_ID_ALIASES, key)) {
    return LEGACY_FONT_ID_ALIASES[key as LegacyFontAlias];
  }
  if (CANONICAL_FONT_ID_SET.has(key)) {
    return key as CanonicalFontId;
  }
  return fallback;
}

/**
 * Resolves a font ID to its effective active ID: normalizes legacy aliases
 * (`"calligraphy"` -> `"mashanzheng"`) and silently maps hidden/retired fonts
 * (`"fangsong"` -> `"song"`).
 */
export function resolveEffectiveFontId(
  raw?: string | null,
  fallback: CanonicalFontId = "song",
): CanonicalFontId {
  const normalized = normalizeFontId(raw, fallback);
  return FONT_REGISTRY[normalized].fallbackId ?? normalized;
}

/** Returns the localized Chinese label for any canonical font ID or legacy alias. */
export function getFontLabel(role: string): string {
  const key = (role ?? "").trim().toLowerCase();
  if (Object.hasOwn(LEGACY_FONT_ID_ALIASES, key)) {
    return FONT_REGISTRY[LEGACY_FONT_ID_ALIASES[key as LegacyFontAlias]].label;
  }
  if (CANONICAL_FONT_ID_SET.has(key)) {
    return FONT_REGISTRY[key as CanonicalFontId].label;
  }
  return role;
}

/** Returns the CSS font-family stack for any canonical font ID or legacy alias. */
export function getFontCssStack(
  raw?: string | null,
  fallback: CanonicalFontId = "song",
): string {
  const effective = resolveEffectiveFontId(raw, fallback);
  return FONT_REGISTRY[effective].cssStack;
}

/** Picker options for front-matter (cover / title page), excluding hidden fonts (`fangsong`). */
export const FRONT_MATTER_FONT_OPTIONS = CANONICAL_FONT_IDS.map(
  (id) => FONT_REGISTRY[id],
)
  .filter((entry) => entry.visibleInFrontMatterPicker)
  .map((entry) => ({
    value: entry.id,
    label: entry.fullLabel,
    shortLabel: entry.shortLabel,
    stack: entry.cssStack,
  }));

/** Picker options for prose / body typography (canonical order: song, hei, zhaohua, kinghwa, kai). */
export const PROSE_FONT_OPTIONS: ReadonlyArray<{
  value: "song" | "hei" | "zhaohua" | "kinghwa" | "kai";
  label: string;
}> = (["song", "hei", "zhaohua", "kinghwa", "kai"] as const).map((id) => ({
  value: id,
  label: FONT_REGISTRY[id].label,
}));

/**
 * Classifies a Canvas 2D CSS `font` string (e.g. `bold 18px "Source Han Serif SC", serif`)
 * into a canonical `CanonicalFontId`.
 */
export function matchCssFontId(fontCss: string): CanonicalFontId {
  const raw = (fontCss || "").trim();
  const lower = raw.toLowerCase();
  if (lower.includes("zhaohua") || raw.includes("朝华")) return "zhaohua";
  if (lower.includes("kinghwa") || raw.includes("京华")) return "kinghwa";
  if (lower.includes("qiji") || raw.includes("齐伋")) return "qijic";
  if (lower.includes("ma shan zheng") || raw.includes("马善政")) {
    return "mashanzheng";
  }
  if (
    lower.includes("zhuque") ||
    lower.includes("fangsong") ||
    raw.includes("朱雀") ||
    raw.includes("仿宋")
  ) {
    return "fangsong";
  }
  if (
    lower.includes("wenkai") ||
    lower.includes("kaiti") ||
    lower.includes("stkaiti") ||
    raw.includes("霞鹜") ||
    raw.includes("楷")
  ) {
    return "kai";
  }
  if (
    lower.includes("sans") ||
    lower.includes("hei") ||
    lower.includes("pingfang") ||
    lower.includes("microsoft yahei") ||
    raw.includes("黑体") ||
    raw.includes("思源黑")
  ) {
    return "hei";
  }
  return "song";
}

/**
 * Canonical dot-case front-matter field keys (ADR-0102 / C01).
 */
export const FRONT_MATTER_FIELD_KEYS = {
  COVER_TITLE: "cover.title",
  COVER_SUBTITLE: "cover.subtitle",
  COVER_JUNWANG: "cover.junwang",
  COVER_HALL: "cover.hall",
  COVER_VOLUME: "cover.volume",
  TITLE_TITLE: "title.title",
  TITLE_SUBTITLE: "title.subtitle",
  TITLE_JUNWANG: "title.junwang",
  TITLE_HALL: "title.hall",
  TITLE_VOLUME: "title.volume",
  TITLE_COMPILATION_DATE: "title.compilationDate",
  TITLE_EDITOR: "title.editor",
  TITLE_RESPONSIBLE_EDITOR: "title.responsibleEditor",
} as const;

export type FrontMatterFieldKey =
  (typeof FRONT_MATTER_FIELD_KEYS)[keyof typeof FRONT_MATTER_FIELD_KEYS];

/** Read-only fallback mapping from legacy camelCase keys to canonical dot-case keys. */
export const LEGACY_FRONT_MATTER_FIELD_KEY_ALIASES: Readonly<
  Record<string, FrontMatterFieldKey>
> = {
  coverTitle: FRONT_MATTER_FIELD_KEYS.COVER_TITLE,
  titleTitle: FRONT_MATTER_FIELD_KEYS.TITLE_TITLE,
};

const REVERSE_LEGACY_FIELD_KEYS: Partial<Record<FrontMatterFieldKey, string>> =
  {
    [FRONT_MATTER_FIELD_KEYS.COVER_TITLE]: "coverTitle",
    [FRONT_MATTER_FIELD_KEYS.TITLE_TITLE]: "titleTitle",
  };

/**
 * Reads a front-matter field typography override using canonical dot-case first,
 * falling back (read-only) to any legacy camelCase key saved by older UI builds.
 */
export function readFrontMatterFieldStyle<T>(
  overrides: Readonly<Record<string, T>> | undefined,
  fieldKey: FrontMatterFieldKey | string,
): T | undefined {
  if (!overrides) return undefined;
  if (Object.hasOwn(overrides, fieldKey)) {
    return overrides[fieldKey];
  }
  const legacyKey = REVERSE_LEGACY_FIELD_KEYS[fieldKey as FrontMatterFieldKey];
  if (legacyKey && Object.hasOwn(overrides, legacyKey)) {
    return overrides[legacyKey];
  }
  return undefined;
}

/**
 * Single source of truth for calibrated classical cover, title slip, vermilion
 * seal, and ornate border CMYK swatches (ADR-0152 §3 / §4.1).
 */
export const CALIBRATED_COVER_SWATCHES = {
  // cinnabar_gold
  "#8c221c": [0, 88, 85, 35] as CmykColor,
  "#631612": [0, 90, 88, 55] as CmykColor,
  "#faf5eb": [2, 3, 7, 0] as CmykColor,
  // pine_gold
  "#132220": [78, 35, 58, 76] as CmykColor,
  "#0b1615": [80, 35, 58, 85] as CmykColor,
  "#f3f4f2": [2, 1, 2, 2] as CmykColor,
  // indigo_gold（对齐实拍古籍藏蓝 #2C5081 / #1E3A63，保留历史键兼容旧快照）
  "#2c5081": [86, 60, 15, 18] as CmykColor,
  "#1e3a63": [92, 68, 22, 42] as CmykColor,
  "#0f213a": [92, 68, 22, 65] as CmykColor,
  "#091527": [94, 70, 24, 78] as CmykColor,
  "#f3f4f6": [2, 1, 0, 2] as CmykColor,
  // ochre_ivory
  "#c9a735": [12, 26, 84, 6] as CmykColor,
  "#a88824": [18, 34, 88, 16] as CmykColor,
  "#faf7ee": [2, 3, 7, 0] as CmykColor,
  // Gold title slip & vermilion seal
  "#f4da6b": [0, 12, 62, 0] as CmykColor,
  "#b8332a": [0, 88, 85, 15] as CmykColor,
  // Ornate classical borders
  "#7c2d23": [22, 85, 82, 42] as CmykColor,
  "#b97a6b": [18, 55, 52, 8] as CmykColor,
} as const satisfies Readonly<Record<string, CmykColor>>;
