import { type CmykColor, PRINT_CMYK_PALETTE } from "./printSpec.ts";
import {
  CALIBRATED_COVER_SWATCHES,
  CANONICAL_FONT_IDS,
  type CanonicalFontId,
  FRONT_MATTER_FIELD_KEYS,
  readFrontMatterFieldStyle,
  resolveEffectiveFontId,
} from "./typographyRegistry.ts";

/**
 * Shared Front-Matter & Page-Kind Specification (ADR-0102 / ADR-0122 / ADR-0152).
 *
 * Pure geometry, template normalization, CMYK palettes, typography defaults,
 * seal text derivation, and page-kind classification consumed by both Web
 * preview/Canvas and Server Print-Ready CMYK Vector PDF backends.
 */

export type NormalizedCoverStyle =
  | "cinnabar_gold"
  | "pine_gold"
  | "indigo_gold"
  | "ochre_ivory"
  | "modern";

export type NormalizedTitleStyle =
  | "palace_dragon"
  | "song_landscape"
  | "traditional"
  | "modern";

export type FrontMatterFontFamily = CanonicalFontId;

export interface FrontMatterFieldTypography {
  fontFamily?: FrontMatterFontFamily | string;
  fontSize?: number;
  letterSpacing?: number;
}

export interface ResolvedFieldTypography {
  fontFamily: FrontMatterFontFamily;
  fontSize: number;
  letterSpacing: number;
}

export const FRONT_MATTER_CUSTODY_NOTE = "珍贵族谱 · 妥为珍藏";
export const FRONT_MATTER_COPYRIGHT_FOOTER = "内部资料 · 免费赠阅";
export const FRONT_MATTER_QR_CAPTION = "微信扫码 · 随时查阅电子家谱";

export const COVER_STITCH_HOLE_RATIOS = [0.16, 0.39, 0.61, 0.84] as const;

export const COVER_SPINE_LINE_X_RATIO = {
  left: 0.072,
  right: 0.928,
} as const;

export const COVER_TITLE_SLIP_RATIOS = {
  top: 0.075,
  side: 0.095,
  width: 0.295,
  height: 0.585,
} as const;

export interface NormalizedRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ClassicalCoverSceneGeometry {
  spineSide: "left" | "right";
  stitchLineX: number;
  stitchHoleYs: number[];
  titleSlipRect: NormalizedRect;
}

export function computeClassicalCoverSceneGeometry(
  width: number,
  height: number,
  spineSide: "left" | "right",
): ClassicalCoverSceneGeometry {
  const stitchLineX =
    width *
    (spineSide === "right"
      ? COVER_SPINE_LINE_X_RATIO.right
      : COVER_SPINE_LINE_X_RATIO.left);
  const stitchHoleYs = COVER_STITCH_HOLE_RATIOS.map((ratio) => height * ratio);
  const slipW = width * COVER_TITLE_SLIP_RATIOS.width;
  const slipH = height * COVER_TITLE_SLIP_RATIOS.height;
  const slipX =
    spineSide === "right"
      ? width * COVER_TITLE_SLIP_RATIOS.side
      : width * (1 - COVER_TITLE_SLIP_RATIOS.side) - slipW;
  const slipY = height * COVER_TITLE_SLIP_RATIOS.top;

  return {
    spineSide,
    stitchLineX,
    stitchHoleYs,
    titleSlipRect: { x: slipX, y: slipY, w: slipW, h: slipH },
  };
}

export interface CoverTemplateCmykPalette {
  style: NormalizedCoverStyle;
  name: string;
  clothBg: CmykColor;
  clothBorder: CmykColor;
  threadColor: CmykColor;
  slipBg: CmykColor;
  slipBorder: CmykColor;
  slipText: CmykColor;
  sealBg: CmykColor;
  sealText: CmykColor;
  isThreadBound: boolean;
}

/**
 * Deterministic offset-print CMYK palettes for all 5 cover styles (ADR-0152 §3).
 * Derived directly from `CALIBRATED_COVER_SWATCHES` and `PRINT_CMYK_PALETTE`.
 */
export const COVER_CMYK_PALETTE_BY_STYLE: Record<
  NormalizedCoverStyle,
  CoverTemplateCmykPalette
> = {
  cinnabar_gold: {
    style: "cinnabar_gold",
    name: "朱红鎏金",
    clothBg: CALIBRATED_COVER_SWATCHES["#8c221c"],
    clothBorder: CALIBRATED_COVER_SWATCHES["#631612"],
    threadColor: CALIBRATED_COVER_SWATCHES["#faf5eb"],
    slipBg: CALIBRATED_COVER_SWATCHES["#f4da6b"],
    slipBorder: PRINT_CMYK_PALETTE.inkBlack,
    slipText: PRINT_CMYK_PALETTE.inkBlack,
    sealBg: CALIBRATED_COVER_SWATCHES["#b8332a"],
    sealText: PRINT_CMYK_PALETTE.paperWhite,
    isThreadBound: true,
  },
  pine_gold: {
    style: "pine_gold",
    name: "墨绿松烟",
    clothBg: CALIBRATED_COVER_SWATCHES["#132220"],
    clothBorder: CALIBRATED_COVER_SWATCHES["#0b1615"],
    threadColor: CALIBRATED_COVER_SWATCHES["#f3f4f2"],
    slipBg: CALIBRATED_COVER_SWATCHES["#f4da6b"],
    slipBorder: PRINT_CMYK_PALETTE.inkBlack,
    slipText: PRINT_CMYK_PALETTE.inkBlack,
    sealBg: CALIBRATED_COVER_SWATCHES["#b8332a"],
    sealText: PRINT_CMYK_PALETTE.paperWhite,
    isThreadBound: true,
  },
  indigo_gold: {
    style: "indigo_gold",
    name: "藏青绀蓝",
    clothBg: CALIBRATED_COVER_SWATCHES["#0f213a"],
    clothBorder: CALIBRATED_COVER_SWATCHES["#091527"],
    threadColor: CALIBRATED_COVER_SWATCHES["#f3f4f6"],
    slipBg: CALIBRATED_COVER_SWATCHES["#f4da6b"],
    slipBorder: PRINT_CMYK_PALETTE.inkBlack,
    slipText: PRINT_CMYK_PALETTE.inkBlack,
    sealBg: CALIBRATED_COVER_SWATCHES["#b8332a"],
    sealText: PRINT_CMYK_PALETTE.paperWhite,
    isThreadBound: true,
  },
  ochre_ivory: {
    style: "ochre_ivory",
    name: "御黄洒金",
    clothBg: CALIBRATED_COVER_SWATCHES["#c9a735"],
    clothBorder: CALIBRATED_COVER_SWATCHES["#a88824"],
    threadColor: [2, 3, 6, 0],
    slipBg: CALIBRATED_COVER_SWATCHES["#faf7ee"],
    slipBorder: PRINT_CMYK_PALETTE.inkBlack,
    slipText: PRINT_CMYK_PALETTE.inkBlack,
    sealBg: CALIBRATED_COVER_SWATCHES["#b8332a"],
    sealText: PRINT_CMYK_PALETTE.paperWhite,
    isThreadBound: true,
  },
  modern: {
    style: "modern",
    name: "现代素雅",
    clothBg: PRINT_CMYK_PALETTE.paperWhite,
    clothBorder: [0, 0, 0, 18],
    threadColor: PRINT_CMYK_PALETTE.inkBlack,
    slipBg: PRINT_CMYK_PALETTE.paperWhite,
    slipBorder: PRINT_CMYK_PALETTE.inkBlack,
    slipText: PRINT_CMYK_PALETTE.inkBlack,
    sealBg: CALIBRATED_COVER_SWATCHES["#b8332a"],
    sealText: PRINT_CMYK_PALETTE.paperWhite,
    isThreadBound: false,
  },
};

export interface TitleTemplateSpec {
  style: NormalizedTitleStyle;
  bgImageFile?: string;
  insetFrame: boolean;
}

export const TITLE_TEMPLATE_SPEC_BY_STYLE: Record<
  NormalizedTitleStyle,
  TitleTemplateSpec
> = {
  traditional: {
    style: "traditional",
    insetFrame: false,
  },
  song_landscape: {
    style: "song_landscape",
    bgImageFile: "title-song-landscape.jpg",
    insetFrame: false,
  },
  palace_dragon: {
    style: "palace_dragon",
    bgImageFile: "title-palace-dragon.jpg",
    insetFrame: true,
  },
  modern: {
    style: "modern",
    insetFrame: false,
  },
};

export function normalizeCoverStyle(
  style?: string | null,
): NormalizedCoverStyle {
  if (style === "cinnabar_gold") return "cinnabar_gold";
  if (style === "pine_gold") return "pine_gold";
  if (style === "indigo_gold") return "indigo_gold";
  if (style === "ochre_ivory") return "ochre_ivory";
  if (style === "modern") return "modern";
  return "cinnabar_gold";
}

export function normalizeTitleStyle(
  style?: string | null,
): NormalizedTitleStyle {
  if (style === "palace_dragon") return "palace_dragon";
  if (style === "song_landscape") return "song_landscape";
  if (style === "modern") return "modern";
  if (style === "traditional") return "traditional";
  return "palace_dragon";
}

const VALID_FRONT_MATTER_FONTS: ReadonlySet<string> = new Set([
  ...CANONICAL_FONT_IDS,
  "calligraphy",
]);

const MODERN_HEADING_FIELD_KEYS = new Set<string>([
  FRONT_MATTER_FIELD_KEYS.COVER_TITLE,
  FRONT_MATTER_FIELD_KEYS.TITLE_TITLE,
]);

export const DEFAULT_FRONT_MATTER_FIELD_STYLES: Readonly<
  Record<string, ResolvedFieldTypography>
> = {
  [FRONT_MATTER_FIELD_KEYS.COVER_TITLE]: {
    fontFamily: "zhaohua",
    fontSize: 35,
    letterSpacing: 5,
  },
  [FRONT_MATTER_FIELD_KEYS.COVER_SUBTITLE]: {
    fontFamily: "zhaohua",
    fontSize: 14,
    letterSpacing: 2,
  },
  [FRONT_MATTER_FIELD_KEYS.COVER_JUNWANG]: {
    fontFamily: "zhaohua",
    fontSize: 14,
    letterSpacing: 2,
  },
  [FRONT_MATTER_FIELD_KEYS.COVER_HALL]: {
    fontFamily: "zhaohua",
    fontSize: 14,
    letterSpacing: 2,
  },
  [FRONT_MATTER_FIELD_KEYS.COVER_VOLUME]: {
    fontFamily: "zhaohua",
    fontSize: 14,
    letterSpacing: 3,
  },
  [FRONT_MATTER_FIELD_KEYS.TITLE_TITLE]: {
    fontFamily: "zhaohua",
    fontSize: 48,
    letterSpacing: 8,
  },
  [FRONT_MATTER_FIELD_KEYS.TITLE_SUBTITLE]: {
    fontFamily: "zhaohua",
    fontSize: 14,
    letterSpacing: 2,
  },
  [FRONT_MATTER_FIELD_KEYS.TITLE_JUNWANG]: {
    fontFamily: "zhaohua",
    fontSize: 14,
    letterSpacing: 2,
  },
  [FRONT_MATTER_FIELD_KEYS.TITLE_HALL]: {
    fontFamily: "zhaohua",
    fontSize: 14,
    letterSpacing: 2,
  },
  [FRONT_MATTER_FIELD_KEYS.TITLE_VOLUME]: {
    fontFamily: "zhaohua",
    fontSize: 14,
    letterSpacing: 2,
  },
  [FRONT_MATTER_FIELD_KEYS.TITLE_COMPILATION_DATE]: {
    fontFamily: "kinghwa",
    fontSize: 12,
    letterSpacing: 2,
  },
  [FRONT_MATTER_FIELD_KEYS.TITLE_EDITOR]: {
    fontFamily: "kinghwa",
    fontSize: 12,
    letterSpacing: 1,
  },
  [FRONT_MATTER_FIELD_KEYS.TITLE_RESPONSIBLE_EDITOR]: {
    fontFamily: "kinghwa",
    fontSize: 12,
    letterSpacing: 1,
  },
};

export function resolveFieldTypography(
  fieldKey: string,
  style: string,
  overrides?: Record<string, FrontMatterFieldTypography>,
): ResolvedFieldTypography {
  const base = DEFAULT_FRONT_MATTER_FIELD_STYLES[fieldKey] ?? {
    fontFamily: "zhaohua" as const,
    fontSize: 14,
    letterSpacing: 2,
  };
  const defaultFont: FrontMatterFontFamily =
    style === "modern"
      ? MODERN_HEADING_FIELD_KEYS.has(fieldKey)
        ? "hei"
        : "song"
      : base.fontFamily;
  const custom = readFrontMatterFieldStyle(overrides, fieldKey);
  const resolvedFont: FrontMatterFontFamily =
    typeof custom?.fontFamily === "string" &&
    VALID_FRONT_MATTER_FONTS.has(custom.fontFamily.trim().toLowerCase())
      ? resolveEffectiveFontId(custom.fontFamily)
      : defaultFont;
  return {
    fontFamily: resolvedFont,
    fontSize:
      typeof custom?.fontSize === "number" && Number.isFinite(custom.fontSize)
        ? Math.min(72, Math.max(8, custom.fontSize))
        : base.fontSize,
    letterSpacing:
      typeof custom?.letterSpacing === "number" &&
      Number.isFinite(custom.letterSpacing)
        ? Math.min(40, Math.max(-4, custom.letterSpacing))
        : base.letterSpacing,
  };
}

/**
 * Derives the 4-character traditional vermilion seal text from hall name
 * (e.g. `聚兴堂` -> `聚兴堂印`, empty -> `宗谱珍藏`).
 */
export function buildSealText(hallName?: string | null): string {
  const clean = (hallName ?? "").trim().replace(/\s+/g, "");
  if (!clean) return "宗谱珍藏";
  if (clean.length === 1) return `${clean}氏珍藏`;
  if (clean.length === 2) return `${clean}之印`;
  if (clean.length === 3) return `${clean}印`;
  return clean.slice(0, 4);
}

/**
 * Returns true iff the compiled page kind is a pure blank endpaper/spacer
 * (cover_inside / back_cover_inside / blank_spacer / blank) that MUST render
 * with zero chrome, zero header, zero title, and zero page number (ADR-0152 §5).
 */
export function isBlankLinerPageKind(kind?: string | null): boolean {
  return (
    kind === "cover_inside" ||
    kind === "back_cover_inside" ||
    kind === "blank_spacer" ||
    kind === "blank"
  );
}

function normalizeHeadingForCompare(text: string): string {
  return text.replace(/[\s\u3000·•：:、，,。；;（）()【】[\]]+/g, "").trim();
}

function getLeadingArticleHeading(
  contentHtml?: string,
): { tag: "h1" | "h2" | "h3"; text: string } | null {
  if (!contentHtml) return null;
  const trimmed = contentHtml
    .replace(/^(?:\s|<p>\s*(?:<br\s*\/?>|&nbsp;)?\s*<\/p>)+/gi, "")
    .trim();
  const match = /^<(h[1-3])\b[^>]*>([\s\S]*?)<\/\1>/i.exec(trimmed);
  if (!match) return null;
  const tag = match[1].toLowerCase() as "h1" | "h2" | "h3";
  const text = match[2]
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .trim();
  return text ? { tag, text } : null;
}

/**
 * Shared WYSIWYG rule matching `bookTypesettingSpec.shouldSuppressArticlePageTitle`:
 * suppresses the redundant top `page.title` heading when `page.title` is empty
 * (continuation page) or when `contentHtml` already opens with `<h1>` or an
 * equivalent `<h2>`/`<h3>`.
 */
export function shouldSuppressArticlePageTitle(
  pageTitle?: string,
  contentHtml?: string,
): boolean {
  const title = (pageTitle || "").trim();
  if (!title) return true;
  const leading = getLeadingArticleHeading(contentHtml);
  if (!leading) return false;
  if (leading.tag === "h1") return true;
  if (
    (leading.tag === "h2" || leading.tag === "h3") &&
    normalizeHeadingForCompare(leading.text) ===
      normalizeHeadingForCompare(title)
  ) {
    return true;
  }
  return false;
}
