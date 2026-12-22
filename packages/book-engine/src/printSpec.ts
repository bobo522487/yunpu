/**
 * Prepress PDF/X-4 CMYK color palette, exact mm/pt conversion, and
 * 3 mm full-book bleed / MediaBox / BleedBox / TrimBox / Crop Marks geometry
 * (ADR-0152).
 */

export const PT_PER_INCH = 72;
export const MM_PER_INCH = 25.4;

/** Standard 3 mm full-book bleed required by commercial offset printers (ADR-0152). */
export const DEFAULT_PRINT_BLEED_MM = 3;

/** Extra outer margin around BleedBox when optional corner crop marks are enabled. */
export const DEFAULT_CROP_MARK_MARGIN_MM = 6;
export const DEFAULT_CROP_MARK_LENGTH_MM = 4;
export const DEFAULT_CROP_MARK_OFFSET_MM = 2;
export const DEFAULT_CROP_MARK_STROKE_PT = 0.25;

/**
 * Exact floating-point conversion from millimeters to typographic points (pt).
 * Use for vector geometry calculations so cumulative drift stays well below 0.05 mm.
 */
export function mmToPtExact(mm: number): number {
  return (mm * PT_PER_INCH) / MM_PER_INCH;
}

/**
 * Rounded mm -> pt conversion (2 decimal places, ~0.0035 mm precision)
 * compatible with standard PDF page box dictionaries.
 */
export function mmToPt(mm: number): number {
  return Number(mmToPtExact(mm).toFixed(2));
}

/** Exact conversion from typographic points (pt) back to millimeters (mm). */
export function ptToMm(pt: number): number {
  return (pt * MM_PER_INCH) / PT_PER_INCH;
}

/**
 * DeviceCMYK percentage tuple `[C, M, Y, K]`, each channel in `[0, 100]`.
 * Matches pdfkit's native CMYK color tuple convention.
 */
export type CmykColor = readonly [c: number, m: number, y: number, k: number];

/**
 * Canonical CMYK palette for Yunpu Print-Ready PDFs (ADR-0152).
 *
 * - All body text, headings, outer/inner frames, fishtails, page numbers, and
 *   lineage connectors MUST use `inkBlack` (`C0 M0 Y0 K100`) to prevent 4-color
 *   rich-black misregistration blur.
 * - Vermilion seals and ornate red borders use fixed offset CMYK recipes.
 */
export const PRINT_CMYK_PALETTE = {
  /** Strict single-black (K100) for all text, headings, frames, fishtails & lines. */
  inkBlack: [0, 0, 0, 100] as CmykColor,
  /** Pure paper white (zero ink). */
  paperWhite: [0, 0, 0, 0] as CmykColor,
  /** Traditional vermilion seal / red lineage connector / ornate red border (朱红). */
  vermilionSeal: [0, 88, 85, 15] as CmykColor,
  /** Traditional light ochre secondary rule (浅赭辅线). */
  ochreAccent: [18, 48, 52, 8] as CmykColor,
  /** Neutral black-channel-only subtle divider (纯黑灰度辅线, zero CMY). */
  mutedRule: [0, 0, 0, 45] as CmykColor,
  /** Neutral black-channel-only light tint (淡灰底色, zero CMY). */
  subtleTint: [0, 0, 0, 6] as CmykColor,
  /** Four-channel registration black (ONLY for printer crop marks outside TrimBox). */
  registration: [100, 100, 100, 100] as CmykColor,
} as const;

export const PRINT_OUTPUT_INTENT = {
  standard: "PDF/X-4",
  pdfVersion: "1.6",
  outputConditionIdentifier: "JC200103",
  registryName: "http://www.color.org",
  info: "Japan Color 2001 Coated",
  targetImageDpi: 300,
  digitalImageDpi: 120,
} as const;

/** Returns true iff the CMYK tuple is strict single-black `C0 M0 Y0 K100`. */
export function isPureBlackK100(color: CmykColor): boolean {
  return color[0] === 0 && color[1] === 0 && color[2] === 0 && color[3] === 100;
}

/** Returns true iff the CMYK tuple uses only the K channel (no CMY ink). */
export function isBlackChannelOnly(color: CmykColor): boolean {
  return color[0] === 0 && color[1] === 0 && color[2] === 0;
}

function formatNormalizedChannel(pct: number): string {
  const clamped = Math.max(0, Math.min(100, pct)) / 100;
  if (clamped === 0) return "0";
  if (clamped === 1) return "1";
  return Number(clamped.toFixed(4)).toString();
}

/**
 * Formats a CMYK tuple as a raw PDF content-stream non-stroking fill operator
 * (`c m y k k`), e.g. `inkBlack` -> `'0 0 0 1 k'`.
 */
export function formatPdfCmykFill(color: CmykColor): string {
  return `${formatNormalizedChannel(color[0])} ${formatNormalizedChannel(color[1])} ${formatNormalizedChannel(color[2])} ${formatNormalizedChannel(color[3])} k`;
}

/**
 * Formats a CMYK tuple as a raw PDF content-stream stroking operator
 * (`c m y k K`), e.g. `inkBlack` -> `'0 0 0 1 K'`.
 */
export function formatPdfCmykStroke(color: CmykColor): string {
  return `${formatNormalizedChannel(color[0])} ${formatNormalizedChannel(color[1])} ${formatNormalizedChannel(color[2])} ${formatNormalizedChannel(color[3])} K`;
}

/** Standard PDF rectangle `[llx, lly, urx, ury]` in points (origin bottom-left). */
export type PdfBoxRectPt = readonly [
  llx: number,
  lly: number,
  urx: number,
  ury: number,
];

export interface CropMarkSegmentPt {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  strokeWidthPt: number;
}

export interface RegistrationMarkPt {
  cx: number;
  cy: number;
  radiusPt: number;
  crosshairHalfPt: number;
  strokeWidthPt: number;
}

export interface PrintPageBoxSpec {
  trimWidthMm: number;
  trimHeightMm: number;
  bleedMm: number;
  includeCropMarks: boolean;
  cropMarkMarginMm: number;
  mediaWidthPt: number;
  mediaHeightPt: number;
  /** Full physical PDF canvas box `[0, 0, mediaWidthPt, mediaHeightPt]`. */
  mediaBoxPt: PdfBoxRectPt;
  /** Bleed box extending `bleedMm` (default 3 mm) beyond TrimBox on all 4 sides. */
  bleedBoxPt: PdfBoxRectPt;
  /** Finished trimmed book page box. */
  trimBoxPt: PdfBoxRectPt;
  /**
   * Top-left origin `(x, y)` of the TrimBox in top-down layout coordinates
   * (used by pdfkit / canvas renderers so all banxin & prose coordinates stay
   * anchored to TrimBox with 0.00 mm drift regardless of bleed or crop marks).
   */
  trimOriginPt: { x: number; y: number };
  /**
   * 8 corner crop mark segments (2 per corner) in top-down layout coordinates.
   * Empty when `includeCropMarks` is false (default per ADR-0152).
   */
  cropMarksPt: CropMarkSegmentPt[];
  /**
   * 4 edge-midpoint registration target marks (circle + crosshair in C100 M100 Y100 K100)
   * positioned in the outer mark margin. Empty when `includeCropMarks` is false.
   */
  registrationMarksPt: RegistrationMarkPt[];
}

export interface ResolvePrintPageBoxesOptions {
  trimWidthMm: number;
  trimHeightMm: number;
  bleedMm?: number;
  includeCropMarks?: boolean;
  cropMarkMarginMm?: number;
}

/**
 * Computes exact PDF/X-4 page boxes (`MediaBox`, `BleedBox`, `TrimBox`),
 * `trimOriginPt`, and optional 0.25 pt corner crop marks for a given trim size.
 */
export function resolvePrintPageBoxes(
  options: ResolvePrintPageBoxesOptions,
): PrintPageBoxSpec {
  const trimWidthMm = options.trimWidthMm;
  const trimHeightMm = options.trimHeightMm;
  const bleedMm = options.bleedMm ?? DEFAULT_PRINT_BLEED_MM;
  const includeCropMarks = options.includeCropMarks ?? false;
  const cropMarkMarginMm = includeCropMarks
    ? (options.cropMarkMarginMm ?? DEFAULT_CROP_MARK_MARGIN_MM)
    : 0;

  if (!Number.isFinite(trimWidthMm) || trimWidthMm <= 0) {
    throw new RangeError(`trimWidthMm must be positive, got ${trimWidthMm}`);
  }
  if (!Number.isFinite(trimHeightMm) || trimHeightMm <= 0) {
    throw new RangeError(`trimHeightMm must be positive, got ${trimHeightMm}`);
  }
  if (!Number.isFinite(bleedMm) || bleedMm < 0) {
    throw new RangeError(`bleedMm must be >= 0, got ${bleedMm}`);
  }
  if (!Number.isFinite(cropMarkMarginMm) || cropMarkMarginMm < 0) {
    throw new RangeError(
      `cropMarkMarginMm must be >= 0, got ${cropMarkMarginMm}`,
    );
  }

  const bleedPt = mmToPtExact(bleedMm);
  const markMarginPt = mmToPtExact(cropMarkMarginMm);
  const trimWidthPt = mmToPtExact(trimWidthMm);
  const trimHeightPt = mmToPtExact(trimHeightMm);

  const mediaWidthPt = Number(
    (trimWidthPt + 2 * (bleedPt + markMarginPt)).toFixed(4),
  );
  const mediaHeightPt = Number(
    (trimHeightPt + 2 * (bleedPt + markMarginPt)).toFixed(4),
  );

  const bleedL = Number(markMarginPt.toFixed(4));
  const bleedB = Number(markMarginPt.toFixed(4));
  const bleedR = Number((markMarginPt + trimWidthPt + 2 * bleedPt).toFixed(4));
  const bleedT = Number((markMarginPt + trimHeightPt + 2 * bleedPt).toFixed(4));

  const trimL = Number((markMarginPt + bleedPt).toFixed(4));
  const trimB = Number((markMarginPt + bleedPt).toFixed(4));
  const trimR = Number((markMarginPt + bleedPt + trimWidthPt).toFixed(4));
  const trimT = Number((markMarginPt + bleedPt + trimHeightPt).toFixed(4));

  const cropMarksPt: CropMarkSegmentPt[] = [];
  const registrationMarksPt: RegistrationMarkPt[] = [];
  if (includeCropMarks) {
    const offsetPt = mmToPtExact(bleedMm + DEFAULT_CROP_MARK_OFFSET_MM);
    const lengthPt = Math.min(
      mmToPtExact(DEFAULT_CROP_MARK_LENGTH_MM),
      Math.max(0, markMarginPt - mmToPtExact(DEFAULT_CROP_MARK_OFFSET_MM)),
    );
    if (lengthPt > 0) {
      const sw = DEFAULT_CROP_MARK_STROKE_PT;

      // Top-down coordinates: TrimBox spans [trimL..trimR] horizontally, [trimL_y..trimB_y] vertically.
      const tLeft = trimL;
      const tRight = trimR;
      const tTop = trimB;
      const tBottom = trimT;

      const pushMark = (x1: number, y1: number, x2: number, y2: number) => {
        cropMarksPt.push({
          x1: Number(x1.toFixed(4)),
          y1: Number(y1.toFixed(4)),
          x2: Number(x2.toFixed(4)),
          y2: Number(y2.toFixed(4)),
          strokeWidthPt: sw,
        });
      };

      // Top-left corner
      pushMark(tLeft - offsetPt - lengthPt, tTop, tLeft - offsetPt, tTop);
      pushMark(tLeft, tTop - offsetPt - lengthPt, tLeft, tTop - offsetPt);
      // Top-right corner
      pushMark(tRight + offsetPt, tTop, tRight + offsetPt + lengthPt, tTop);
      pushMark(tRight, tTop - offsetPt - lengthPt, tRight, tTop - offsetPt);
      // Bottom-left corner
      pushMark(tLeft - offsetPt - lengthPt, tBottom, tLeft - offsetPt, tBottom);
      pushMark(tLeft, tBottom + offsetPt, tLeft, tBottom + offsetPt + lengthPt);
      // Bottom-right corner
      pushMark(
        tRight + offsetPt,
        tBottom,
        tRight + offsetPt + lengthPt,
        tBottom,
      );
      pushMark(
        tRight,
        tBottom + offsetPt,
        tRight,
        tBottom + offsetPt + lengthPt,
      );

      // 4 edge-midpoint registration marks (top, bottom, left, right) centered in outer mark zone
      const regOffsetPt = offsetPt + lengthPt / 2;
      const radiusPt = Number(mmToPtExact(1.4).toFixed(4));
      const crosshairHalfPt = Number(mmToPtExact(2.4).toFixed(4));
      const midX = Number(((tLeft + tRight) / 2).toFixed(4));
      const midY = Number(((tTop + tBottom) / 2).toFixed(4));
      const pushReg = (cx: number, cy: number) => {
        registrationMarksPt.push({
          cx: Number(cx.toFixed(4)),
          cy: Number(cy.toFixed(4)),
          radiusPt,
          crosshairHalfPt,
          strokeWidthPt: sw,
        });
      };
      pushReg(midX, tTop - regOffsetPt);
      pushReg(midX, tBottom + regOffsetPt);
      pushReg(tLeft - regOffsetPt, midY);
      pushReg(tRight + regOffsetPt, midY);
    }
  }

  return {
    trimWidthMm,
    trimHeightMm,
    bleedMm,
    includeCropMarks,
    cropMarkMarginMm,
    mediaWidthPt,
    mediaHeightPt,
    mediaBoxPt: [0, 0, mediaWidthPt, mediaHeightPt],
    bleedBoxPt: [bleedL, bleedB, bleedR, bleedT],
    trimBoxPt: [trimL, trimB, trimR, trimT],
    trimOriginPt: { x: trimL, y: trimB },
    cropMarksPt,
    registrationMarksPt,
  };
}
