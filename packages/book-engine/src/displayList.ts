import { type CmykColor, PRINT_CMYK_PALETTE } from "./printSpec.ts";

/**
 * Unified Book DisplayList protocol (ADR-0152 Slice B).
 *
 * All coordinates are expressed in typographic points (`pt`) relative to the
 * finished trimmed page (`TrimBox`) top-left origin `(0, 0)`.
 * The server-side CMYK replay engine translates every page by `(trimOriginPt.x, trimOriginPt.y)`
 * and automatically expands `extendToBleed: true` ops to the full `BleedBox`.
 */

export const BOOK_DISPLAY_LIST_VERSION = 1 as const;

export type DisplayListFontRole =
  | "song"
  | "hei"
  | "zhaohua"
  | "kinghwa"
  | "kai"
  | "fangsong"
  | "calligraphy"
  | "qijic";

export type DisplayListTextAlign = "left" | "center" | "right";
export type DisplayListTextBaseline =
  | "top"
  | "hanging"
  | "middle"
  | "alphabetic"
  | "ideographic"
  | "bottom";

export type DisplayListPathCmd =
  | { t: "M"; x: number; y: number }
  | { t: "L"; x: number; y: number }
  | { t: "Q"; cpx: number; cpy: number; x: number; y: number }
  | {
      t: "A";
      x: number;
      y: number;
      r: number;
      startAngle: number;
      endAngle: number;
      ccw?: boolean;
    }
  | { t: "R"; x: number; y: number; w: number; h: number }
  | { t: "RR"; x: number; y: number; w: number; h: number; r: number }
  | { t: "Z" };

export type DisplayListOp =
  | { op: "save" }
  | { op: "restore" }
  | {
      op: "rect";
      x: number;
      y: number;
      w: number;
      h: number;
      fill?: string;
      stroke?: string;
      lineWidth?: number;
      dash?: number[];
      radius?: number;
      alpha?: number;
      extendToBleed?: boolean;
    }
  | {
      op: "path";
      cmds: DisplayListPathCmd[];
      fill?: string;
      stroke?: string;
      lineWidth?: number;
      dash?: number[];
      clip?: boolean;
      alpha?: number;
    }
  | {
      op: "text";
      text: string;
      x: number;
      y: number;
      fontRole: DisplayListFontRole;
      fontSizePt: number;
      bold?: boolean;
      italic?: boolean;
      fill: string;
      align?: DisplayListTextAlign;
      baseline?: DisplayListTextBaseline;
      maxWidthPt?: number;
      alpha?: number;
    }
  | {
      op: "image";
      imageRef: string;
      x: number;
      y: number;
      w: number;
      h: number;
      sx?: number;
      sy?: number;
      sw?: number;
      sh?: number;
      alpha?: number;
      extendToBleed?: boolean;
    };

export interface DisplayListPage {
  pageNo: number;
  kind: string;
  ops: DisplayListOp[];
}

export interface BookDisplayList {
  version: typeof BOOK_DISPLAY_LIST_VERSION;
  trimWidthMm: number;
  trimHeightMm: number;
  pages: DisplayListPage[];
}

export interface FallbackGlyphAuditEntry {
  char: string;
  codePoint: string;
  requestedFont: DisplayListFontRole;
  fallbackFont: string;
  count: number;
}

export interface MissingImageAuditEntry {
  imageRef: string;
  pageIndex: number;
  reason: string;
}

export interface ParsedCssFont {
  fontRole: DisplayListFontRole;
  fontSizePx: number;
  bold: boolean;
  italic: boolean;
}

/** Round a point coordinate to 2 decimal places (~0.0035 mm precision). */
export function roundPt(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

/**
 * Classifies a Canvas 2D CSS `font` string (e.g. `bold 18px "Source Han Serif SC", serif`)
 * into a canonical server-side `DisplayListFontRole`, pixel size, and style flags.
 */
export function parseCssCanvasFont(fontCss: string): ParsedCssFont {
  const raw = (fontCss || "").trim();
  const bold =
    /\b(bold|bolder|[6-9]00)\b/i.test(raw) &&
    !/\bnormal\b/i.test(raw.split(/\d+px/i)[0] ?? "");
  const italic = /\b(italic|oblique)\b/i.test(raw);
  const sizeMatch = raw.match(/(\d+(?:\.\d+)?)\s*px/i);
  const fontSizePx = sizeMatch?.[1] ? Number.parseFloat(sizeMatch[1]) : 12;

  const lower = raw.toLowerCase();
  let fontRole: DisplayListFontRole = "song";
  if (lower.includes("zhaohua") || raw.includes("朝华")) {
    fontRole = "zhaohua";
  } else if (lower.includes("kinghwa") || raw.includes("京华")) {
    fontRole = "kinghwa";
  } else if (lower.includes("qiji") || raw.includes("齐伋")) {
    fontRole = "qijic";
  } else if (lower.includes("ma shan zheng") || raw.includes("马善政")) {
    fontRole = "calligraphy";
  } else if (
    lower.includes("zhuque") ||
    lower.includes("fangsong") ||
    raw.includes("朱雀") ||
    raw.includes("仿宋")
  ) {
    fontRole = "fangsong";
  } else if (
    lower.includes("wenkai") ||
    lower.includes("kaiti") ||
    lower.includes("stkaiti") ||
    raw.includes("霞鹜") ||
    raw.includes("楷")
  ) {
    fontRole = "kai";
  } else if (
    lower.includes("sans") ||
    lower.includes("hei") ||
    lower.includes("pingfang") ||
    lower.includes("microsoft yahei") ||
    raw.includes("黑体") ||
    raw.includes("思源黑")
  ) {
    fontRole = "hei";
  }

  return {
    fontRole,
    fontSizePx: Number.isFinite(fontSizePx) && fontSizePx > 0 ? fontSizePx : 12,
    bold,
    italic,
  };
}

export interface ParsedCssColor {
  r: number;
  g: number;
  b: number;
  alpha: number;
}

const NAMED_COLORS: Readonly<Record<string, [number, number, number, number]>> =
  {
    black: [0, 0, 0, 1],
    white: [255, 255, 255, 1],
    transparent: [0, 0, 0, 0],
    red: [200, 30, 30, 1],
    gray: [128, 128, 128, 1],
    grey: [128, 128, 128, 1],
  };

export function parseCssColorToRgba(css: string): ParsedCssColor | null {
  const raw = (css || "").trim().toLowerCase();
  if (!raw) return null;
  const named = NAMED_COLORS[raw];
  if (named) {
    return { r: named[0], g: named[1], b: named[2], alpha: named[3] };
  }
  if (raw.startsWith("#")) {
    const hex = raw.slice(1);
    if (hex.length === 3 || hex.length === 4) {
      const [h0 = "0", h1 = "0", h2 = "0", h3 = "f"] = hex;
      const r = Number.parseInt(h0 + h0, 16);
      const g = Number.parseInt(h1 + h1, 16);
      const b = Number.parseInt(h2 + h2, 16);
      const a = hex.length === 4 ? Number.parseInt(h3 + h3, 16) / 255 : 1;
      if ([r, g, b].every((n) => Number.isFinite(n))) {
        return { r, g, b, alpha: a };
      }
    } else if (hex.length === 6 || hex.length === 8) {
      const r = Number.parseInt(hex.slice(0, 2), 16);
      const g = Number.parseInt(hex.slice(2, 4), 16);
      const b = Number.parseInt(hex.slice(4, 6), 16);
      const a =
        hex.length === 8 ? Number.parseInt(hex.slice(6, 8), 16) / 255 : 1;
      if ([r, g, b].every((n) => Number.isFinite(n))) {
        return { r, g, b, alpha: a };
      }
    }
    return null;
  }

  const rgbaMatch = raw.match(
    /^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/,
  );
  if (rgbaMatch?.[1] && rgbaMatch[2] && rgbaMatch[3]) {
    const r = Math.max(0, Math.min(255, Number.parseFloat(rgbaMatch[1])));
    const g = Math.max(0, Math.min(255, Number.parseFloat(rgbaMatch[2])));
    const b = Math.max(0, Math.min(255, Number.parseFloat(rgbaMatch[3])));
    let alpha = 1;
    if (rgbaMatch[4] !== undefined) {
      alpha = rgbaMatch[4].endsWith("%")
        ? Number.parseFloat(rgbaMatch[4]) / 100
        : Number.parseFloat(rgbaMatch[4]);
    }
    return {
      r,
      g,
      b,
      alpha: Math.max(0, Math.min(1, Number.isFinite(alpha) ? alpha : 1)),
    };
  }
  return null;
}

/**
 * Track 1 (ADR-0152 §4.1): Calibrated CMYK swatches for classical covers, title slips,
 * ornate borders, and vermilion seals. Checked BEFORE neutral-black snapping so dark
 * chromatic covers such as `pine_gold` (`#132220`) keep their pine-soot hue instead of
 * collapsing to K100 black.
 */
const CALIBRATED_PRINT_SWATCHES: Readonly<Record<string, CmykColor>> = {
  // cinnabar_gold
  "#8c221c": [0, 88, 85, 35],
  "#631612": [0, 90, 88, 55],
  "#faf5eb": [2, 3, 7, 0],
  // pine_gold
  "#132220": [78, 35, 58, 76],
  "#0b1615": [80, 35, 58, 85],
  "#f3f4f2": [2, 1, 2, 2],
  // indigo_gold
  "#0f213a": [92, 68, 22, 65],
  "#091527": [94, 70, 24, 78],
  "#f3f4f6": [2, 1, 0, 2],
  // ochre_ivory
  "#c9a735": [12, 26, 84, 6],
  "#a88824": [18, 34, 88, 16],
  "#faf7ee": [2, 3, 7, 0],
  // Gold title slip & vermilion seal
  "#f4da6b": [0, 12, 62, 0],
  "#b8332a": [0, 88, 85, 15],
  // Ornate classical borders
  "#7c2d23": [22, 85, 82, 42],
  "#b97a6b": [18, 55, 52, 8],
};

/** Track 2 (ADR-0152 §4.2): Banxin / body dark ink hexes locked strictly to K100. */
const STRICT_K100_INK_HEXES: ReadonlySet<string> = new Set([
  "#111827",
  "#2b2118",
  "#1f2937",
  "#1e293b",
  "#141210",
  "#161412",
  "#1a1815",
  "#1b1916",
  "#1f2933",
]);

/** Track 2 (ADR-0152 §4.2): Paper stock white / warm paper backgrounds -> zero ink. */
const ZERO_INK_PAPER_HEXES: ReadonlySet<string> = new Set([
  "#ffffff",
  "#fdfcf8",
  "#fafaf8",
]);

function rgbToHexKey(r: number, g: number, b: number): string {
  const toHex = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/**
 * Converts any CSS color string into a calibrated prepress `DeviceCMYK` tuple
 * following ADR-0152 §4 (Three-Track CMYK Color Routing):
 *
 * 1. Track 1 — Calibrated Cover & Ornate Swatch Table (checked BEFORE neutral-black snapping
 *    so `pine_gold` `#132220` retains its pine-soot CMYK recipe).
 * 2. Track 2 — Strict K100 Banxin/Body Ink (`STRICT_K100_INK_HEXES` or `chroma <= 24 && lum <= 0.25`)
 *    and Zero-Ink Paper Stock (`ZERO_INK_PAPER_HEXES` or `lum >= 0.985 && chroma <= 12`), plus
 *    pure K-channel mid/light grays (`chroma <= 18`).
 * 3. Track 3 — General Chromatic Conversion (vermilion seal shortcut + calibrated sRGB -> CMYK).
 */
export function cssColorToPrintCmyk(css: string): {
  cmyk: CmykColor;
  alpha: number;
} {
  const parsed = parseCssColorToRgba(css);
  if (!parsed) {
    return { cmyk: PRINT_CMYK_PALETTE.inkBlack, alpha: 1 };
  }
  const { r, g, b, alpha } = parsed;
  const hexKey = rgbToHexKey(r, g, b);

  // Track 1: Calibrated cover & ornate swatch table (precedes neutral snapping)
  const swatch = CALIBRATED_PRINT_SWATCHES[hexKey];
  if (swatch) {
    return { cmyk: swatch, alpha };
  }

  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);
  const chroma = maxC - minC;
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;

  // Track 2a: Paper white / warm paper stock -> zero ink (C0 M0 Y0 K0)
  if (ZERO_INK_PAPER_HEXES.has(hexKey) || (lum >= 0.985 && chroma <= 12)) {
    return { cmyk: PRINT_CMYK_PALETTE.paperWhite, alpha };
  }

  // Track 2b: Strict K100 banxin/body dark ink (zero CMY registration ghosting)
  if (STRICT_K100_INK_HEXES.has(hexKey) || (chroma <= 24 && lum <= 0.25)) {
    return { cmyk: PRINT_CMYK_PALETTE.inkBlack, alpha };
  }

  // Track 2c: Neutral / near-neutral mid & light grays -> pure K-channel only
  if (chroma <= 18) {
    const k = Math.max(1, Math.min(99, Math.round((1 - lum) * 100)));
    return { cmyk: [0, 0, 0, k], alpha };
  }

  // Track 3a: Canonical vermilion seal / red lineage connectors (#c81e1e, #b91c1c, #991b1b, #b22222, #a8201a)
  if (r >= 145 && g <= 65 && b <= 65 && r - g >= 95 && r - b >= 95) {
    return { cmyk: PRINT_CMYK_PALETTE.vermilionSeal, alpha };
  }

  // General chromatic sRGB -> DeviceCMYK conversion
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const k = 1 - Math.max(rn, gn, bn);
  if (k >= 0.999) {
    return { cmyk: PRINT_CMYK_PALETTE.inkBlack, alpha };
  }
  const denom = 1 - k;
  const c = Math.round(((1 - rn - k) / denom) * 100);
  const m = Math.round(((1 - gn - k) / denom) * 100);
  const y = Math.round(((1 - bn - k) / denom) * 100);
  const kPct = Math.round(k * 100);
  return {
    cmyk: [
      Math.max(0, Math.min(100, c)),
      Math.max(0, Math.min(100, m)),
      Math.max(0, Math.min(100, y)),
      Math.max(0, Math.min(100, kPct)),
    ],
    alpha,
  };
}

/** Collects all unique non-empty `imageRef` values referenced by a DisplayList. */
export function collectDisplayListImageRefs(
  displayList: BookDisplayList,
): string[] {
  const refs = new Set<string>();
  for (const page of displayList.pages) {
    for (const op of page.ops) {
      if (op.op === "image" && op.imageRef.trim().length > 0) {
        refs.add(op.imageRef);
      }
    }
  }
  return Array.from(refs);
}
