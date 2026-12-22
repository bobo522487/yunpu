import {
  type AlignmentAuditReport,
  auditPrintBoxBleed,
  type BookDisplayList,
  type CmykColor,
  cssColorToPrintCmyk,
  DEFAULT_PRINT_BLEED_MM,
  type DisplayListFontRole,
  type DisplayListOp,
  type DisplayListPathCmd,
  type FallbackGlyphAuditEntry,
  isBlankLinerPageKind,
  type MissingImageAuditEntry,
  PRINT_OUTPUT_INTENT,
  type PrintPageBoxSpec,
  parseCssColorToRgba,
  resolvePrintPageBoxes,
} from "@yunpu/book-engine";
import PDFDocument from "pdfkit";
import {
  convertImageToDigitalRgbJpeg,
  convertImageToPrintCmykFlate,
  type PrintCmykFlateImageResult,
} from "./cmyk-image";
import {
  type PrintFontRole,
  type ResolvedPrintFont,
  resolveCmykIccProfile,
  resolvePrintFont,
} from "./font-registry";
import {
  applyPrintPageBoxes,
  attachPdfX4OutputIntent,
  drawPrintPrepressMarks,
  embedCmykFlateImage,
} from "./pdfx4-helpers";

type PdfDoc = InstanceType<typeof PDFDocument>;

interface FontkitLikeFont {
  hasGlyphForCodePoint?: (cp: number) => boolean;
  ascent?: number;
  descent?: number;
  unitsPerEm?: number;
}

interface PdfKitInternalDoc {
  _font?: {
    font?: FontkitLikeFont;
    ascender?: number;
    descender?: number;
  };
}

export type PdfExportProfile = "print" | "digital";

export interface ReplayDisplayListInput {
  bookName: string;
  editor?: string;
  displayList: BookDisplayList;
  /** Output track: `print` = PDF/X-4 CMYK 300 DPI lossless ZIP + 3mm bleed; `digital` = RGB 120 DPI no bleed searchable text. */
  profile?: PdfExportProfile;
  bleedMm?: number;
  includeCropMarks?: boolean;
  fontsDir?: string;
  resolveImageBytes?: (imageRef: string) => Promise<Buffer | null>;
}

export interface ReplayDisplayListResult {
  pdfBuffer: Buffer;
  pageCount: number;
  boxSpec: PrintPageBoxSpec;
  bleedAudit: AlignmentAuditReport;
  fontsUsed: string[];
  fallbackGlyphs: FallbackGlyphAuditEntry[];
  missingImages: MissingImageAuditEntry[];
}

function pdfCmyk(color: CmykColor): [number, number, number, number] {
  return [color[0], color[1], color[2], color[3]];
}

function decodeDataUriToBuffer(dataUri: string): Buffer | null {
  const match = dataUri.match(/^data:image\/[^;]+;base64,(.+)$/i);
  if (!match?.[1]) return null;
  try {
    return Buffer.from(match[1], "base64");
  } catch {
    return null;
  }
}

/**
 * Approximates a Canvas 2D `arc(cx, cy, r, startAngle, endAngle, ccw)`
 * using 1..4 cubic Bezier segments on a PDFKit path.
 */
function appendArcToPdfPath(
  doc: PdfDoc,
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number,
  ccw: boolean,
  hasCurrentPoint: boolean,
): void {
  if (r <= 0) return;
  let sweep = endAngle - startAngle;
  if (ccw) {
    if (sweep >= 0) {
      sweep = (sweep % (Math.PI * 2)) - Math.PI * 2;
      if (sweep === 0) sweep = -Math.PI * 2;
    }
  } else {
    if (sweep <= 0) {
      sweep = (sweep % (Math.PI * 2)) + Math.PI * 2;
      if (sweep === 0) sweep = Math.PI * 2;
    }
  }
  if (Math.abs(sweep) > Math.PI * 2) {
    sweep = ccw ? -Math.PI * 2 : Math.PI * 2;
  }

  const startX = cx + r * Math.cos(startAngle);
  const startY = cy + r * Math.sin(startAngle);
  if (hasCurrentPoint) {
    doc.lineTo(startX, startY);
  } else {
    doc.moveTo(startX, startY);
  }

  const segments = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 2)));
  const delta = sweep / segments;
  const k = (4 / 3) * Math.tan(delta / 4);

  let angle = startAngle;
  for (let i = 0; i < segments; i += 1) {
    const nextAngle = angle + delta;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    const cosB = Math.cos(nextAngle);
    const sinB = Math.sin(nextAngle);

    const p1x = cx + r * (cosA - k * sinA);
    const p1y = cy + r * (sinA + k * cosA);
    const p2x = cx + r * (cosB + k * sinB);
    const p2y = cy + r * (sinB - k * cosB);
    const ex = cx + r * cosB;
    const ey = cy + r * sinB;

    doc.bezierCurveTo(p1x, p1y, p2x, p2y, ex, ey);
    angle = nextAngle;
  }
}

class LazyPrintFontManager {
  private readonly registered = new Map<PrintFontRole, ResolvedPrintFont>();
  private readonly fontkitCache = new Map<
    PrintFontRole,
    FontkitLikeFont | null
  >();
  private readonly fallbackAudit = new Map<string, FallbackGlyphAuditEntry>();

  private readonly doc: PdfDoc;
  private readonly fontsDir?: string;

  constructor(doc: PdfDoc, fontsDir?: string) {
    this.doc = doc;
    this.fontsDir = fontsDir;
  }

  ensureFont(role: PrintFontRole): ResolvedPrintFont {
    const existing = this.registered.get(role);
    if (existing) return existing;
    const resolved = resolvePrintFont(role, this.fontsDir);
    if (resolved.family) {
      this.doc.registerFont(role, resolved.path, resolved.family);
    } else {
      this.doc.registerFont(role, resolved.path);
    }
    this.registered.set(role, resolved);
    return resolved;
  }

  private getFontkitFont(role: PrintFontRole): FontkitLikeFont | null {
    if (this.fontkitCache.has(role)) {
      return this.fontkitCache.get(role) ?? null;
    }
    this.ensureFont(role);
    this.doc.font(role);
    const fk = (this.doc as unknown as PdfKitInternalDoc)._font?.font ?? null;
    this.fontkitCache.set(role, fk);
    return fk;
  }

  /**
   * Zero-width, directional, BOM, variation selector, and soft-hyphen controls that
   * carry no visible glyph in print typography and must be stripped before font lookup
   * so they never trigger phantom fallback audits or tofu boxes.
   */
  private isInvisibleFormatCodePoint(cp: number): boolean {
    return (
      cp === 0x00ad ||
      (cp >= 0x200b && cp <= 0x200f) ||
      (cp >= 0x2028 && cp <= 0x202e) ||
      (cp >= 0x2060 && cp <= 0x206f) ||
      (cp >= 0xfe00 && cp <= 0xfe0f) ||
      cp === 0xfeff
    );
  }

  private isWhitespaceOrControlCodePoint(cp: number): boolean {
    return (
      cp <= 0x20 ||
      cp === 0x7f ||
      (cp >= 0x80 && cp <= 0x00a0) ||
      (cp >= 0x2000 && cp <= 0x200a) ||
      cp === 0x202f ||
      cp === 0x205f ||
      cp === 0x3000
    );
  }

  private hasGlyph(role: PrintFontRole, cp: number): boolean {
    // Control / Unicode whitespace characters always pass through the primary font
    if (this.isWhitespaceOrControlCodePoint(cp)) return true;
    const fk = this.getFontkitFont(role);
    if (!fk || typeof fk.hasGlyphForCodePoint !== "function") return true;
    try {
      return Boolean(fk.hasGlyphForCodePoint(cp));
    } catch {
      return true;
    }
  }

  /**
   * Segments `text` into contiguous runs across the ADR-0152 §7 fallback chain:
   * `primaryRole -> song -> hei`. Any character requiring fallback is audited.
   */
  segmentRuns(
    text: string,
    primaryRole: DisplayListFontRole,
  ): Array<{ role: PrintFontRole; text: string }> {
    const chain: PrintFontRole[] = [primaryRole];
    if (!chain.includes("song")) chain.push("song");
    if (!chain.includes("hei")) chain.push("hei");

    const runs: Array<{ role: PrintFontRole; text: string }> = [];
    for (const ch of text) {
      const cp = ch.codePointAt(0);
      if (cp !== undefined && this.isInvisibleFormatCodePoint(cp)) {
        continue;
      }
      let chosen: PrintFontRole = primaryRole;
      if (cp !== undefined && !this.hasGlyph(primaryRole, cp)) {
        for (const candidate of chain.slice(1)) {
          if (this.hasGlyph(candidate, cp)) {
            chosen = candidate;
            break;
          }
        }
        if (chosen !== primaryRole) {
          const codePoint = `U+${cp.toString(16).toUpperCase().padStart(4, "0")}`;
          const key = `${primaryRole}:${chosen}:${codePoint}`;
          const prev = this.fallbackAudit.get(key);
          if (prev) {
            prev.count += 1;
          } else {
            this.fallbackAudit.set(key, {
              char: ch,
              codePoint,
              requestedFont: primaryRole,
              fallbackFont: chosen,
              count: 1,
            });
          }
        }
      }
      const last = runs[runs.length - 1];
      if (last && last.role === chosen) {
        last.text += ch;
      } else {
        runs.push({ role: chosen, text: ch });
      }
    }
    return runs;
  }

  getAscentRatio(role: PrintFontRole): number {
    const fk = this.getFontkitFont(role);
    if (fk?.ascent && fk.unitsPerEm && fk.unitsPerEm > 0) {
      return fk.ascent / fk.unitsPerEm;
    }
    return 0.85;
  }

  getFontsUsed(): string[] {
    return Array.from(this.registered.values()).map(
      (f) => `${f.role}:${f.source}`,
    );
  }

  getFallbackGlyphs(): FallbackGlyphAuditEntry[] {
    return Array.from(this.fallbackAudit.values()).sort(
      (a, b) => b.count - a.count || a.codePoint.localeCompare(b.codePoint),
    );
  }
}

/**
 * Deterministic server-side CMYK/K100 PDFKit replay engine for `BookDisplayList`
 * (ADR-0152 Slice B).
 *
 * Guarantees 1:1 visual parity with the frontend Canvas 2D pipeline while outputting
 * PDF/X-4 compliant DeviceCMYK + strict K100 single-black text/rules, 3 mm bleed,
 * 300 DPI CMYK photos, and zero `/DeviceRGB` leakage.
 */
export async function replayDisplayListToPrintPdf(
  input: ReplayDisplayListInput,
): Promise<ReplayDisplayListResult> {
  const { displayList } = input;
  const profile: PdfExportProfile = input.profile ?? "print";
  const isDigital = profile === "digital";
  const bleedMm = isDigital ? 0 : (input.bleedMm ?? DEFAULT_PRINT_BLEED_MM);
  const includeCropMarks = isDigital ? false : Boolean(input.includeCropMarks);

  const boxSpec = resolvePrintPageBoxes({
    trimWidthMm: displayList.trimWidthMm,
    trimHeightMm: displayList.trimHeightMm,
    bleedMm,
    includeCropMarks,
  });
  const bleedAudit = auditPrintBoxBleed(boxSpec);
  const icc = isDigital ? null : resolveCmykIccProfile(input.fontsDir);

  const doc = new PDFDocument({
    autoFirstPage: false,
    pdfVersion: "1.6",
    compress: true,
    margin: 0,
    info: {
      Title: input.bookName || "家族宗谱",
      Author: input.editor || "云谱 Yunpu",
      Creator: "Yunpu DisplayList Replay Engine (ADR-0152)",
      Producer: isDigital
        ? "Yunpu Digital Share RGB PDF Engine"
        : "Yunpu PDF/X-4 CMYK Engine",
    },
  });

  if (!isDigital && icc) {
    attachPdfX4OutputIntent(doc, icc.bytes, input.bookName || "家族宗谱");
  }

  function resolveReplayColor(css: string): {
    pdfColor: [number, number, number] | [number, number, number, number];
    alpha: number;
  } {
    if (isDigital) {
      const parsed = parseCssColorToRgba(css);
      if (!parsed) {
        return { pdfColor: [0, 0, 0], alpha: 1 };
      }
      return {
        pdfColor: [
          Math.round(parsed.r),
          Math.round(parsed.g),
          Math.round(parsed.b),
        ],
        alpha: parsed.alpha,
      };
    }
    const { cmyk, alpha } = cssColorToPrintCmyk(css);
    return { pdfColor: pdfCmyk(cmyk), alpha };
  }

  const chunks: Buffer[] = [];
  const donePromise = new Promise<Buffer>((resolveBuf, rejectBuf) => {
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolveBuf(Buffer.concat(chunks)));
    doc.on("error", rejectBuf);
  });

  const fontManager = new LazyPrintFontManager(doc, input.fontsDir);
  // Pre-register song so PDF always has at least one embedded CJK font
  fontManager.ensureFont("song");

  const MAX_CACHED_IMAGE_BYTES = 256 * 1024;
  const smallPrintImageCache = new Map<
    string,
    { image: PrintCmykFlateImageResult | null; reason?: string }
  >();
  const smallDigitalImageCache = new Map<
    string,
    { image: Buffer | null; reason?: string }
  >();
  const missingImages: MissingImageAuditEntry[] = [];
  const missingImageKeys = new Set<string>();

  function formatAuditImageRef(imageRef: string): string {
    if (imageRef.startsWith("data:") && imageRef.length > 80) {
      return `${imageRef.slice(0, 64)}…`;
    }
    return imageRef;
  }

  function recordMissingImage(
    imageRef: string,
    pageIndex: number,
    reason: string,
  ): void {
    const normalizedRef = formatAuditImageRef(imageRef);
    const dedupKey = `${pageIndex}:${normalizedRef}`;
    if (missingImageKeys.has(dedupKey)) return;
    missingImageKeys.add(dedupKey);
    missingImages.push({
      imageRef: normalizedRef,
      pageIndex,
      reason,
    });
  }

  async function loadRawImageBytes(
    imageRef: string,
  ): Promise<{ bytes: Buffer | null; reason?: string }> {
    if (imageRef.startsWith("data:image/")) {
      const decoded = decodeDataUriToBuffer(imageRef);
      return decoded && decoded.byteLength > 0
        ? { bytes: decoded }
        : { bytes: null, reason: "invalid_data_uri" };
    }
    if (!input.resolveImageBytes) {
      return { bytes: null, reason: "no_image_resolver" };
    }
    try {
      const bytes = await input.resolveImageBytes(imageRef);
      return bytes && bytes.byteLength > 0
        ? { bytes }
        : { bytes: null, reason: "not_found_or_empty" };
    } catch {
      return { bytes: null, reason: "image_load_error" };
    }
  }

  async function resolvePrintFlateImage(
    imageRef: string,
    targetWpt: number,
    targetHpt: number,
    crop?: { sx: number; sy: number; sw: number; sh: number },
  ): Promise<{ image: PrintCmykFlateImageResult | null; reason?: string }> {
    const targetWidthPx = Math.max(
      16,
      Math.round((targetWpt / 72) * PRINT_OUTPUT_INTENT.targetImageDpi),
    );
    const targetHeightPx = Math.max(
      16,
      Math.round((targetHpt / 72) * PRINT_OUTPUT_INTENT.targetImageDpi),
    );
    const cropKey = crop
      ? `${Math.round(crop.sx)},${Math.round(crop.sy)},${Math.round(crop.sw)},${Math.round(crop.sh)}`
      : "full";
    const cacheKey = `${imageRef}|${cropKey}|${targetWidthPx}x${targetHeightPx}`;
    const cached = smallPrintImageCache.get(cacheKey);
    if (cached) {
      return cached;
    }

    const loaded = await loadRawImageBytes(imageRef);
    if (!loaded.bytes) {
      const miss = {
        image: null,
        reason: loaded.reason ?? "not_found_or_empty",
      };
      smallPrintImageCache.set(cacheKey, miss);
      return miss;
    }

    try {
      const converted = await convertImageToPrintCmykFlate(loaded.bytes, {
        targetWidthPx,
        targetHeightPx,
        iccProfilePath: icc?.path,
        fontsDir: input.fontsDir,
        extract: crop
          ? {
              left: Math.max(0, Math.round(crop.sx)),
              top: Math.max(0, Math.round(crop.sy)),
              width: Math.max(1, Math.round(crop.sw)),
              height: Math.max(1, Math.round(crop.sh)),
            }
          : undefined,
      });
      const hit = { image: converted };
      // 2C1G safety: only cache small repeated assets (seals/QR); release large photos immediately after embed.
      if (converted.flateBuffer.byteLength <= MAX_CACHED_IMAGE_BYTES) {
        smallPrintImageCache.set(cacheKey, hit);
      }
      return hit;
    } catch {
      const miss = { image: null, reason: "image_decode_or_convert_failed" };
      smallPrintImageCache.set(cacheKey, miss);
      return miss;
    }
  }

  async function resolveDigitalRgbImage(
    imageRef: string,
    targetWpt: number,
    targetHpt: number,
    crop?: { sx: number; sy: number; sw: number; sh: number },
  ): Promise<{ image: Buffer | null; reason?: string }> {
    const targetWidthPx = Math.max(
      16,
      Math.round((targetWpt / 72) * PRINT_OUTPUT_INTENT.digitalImageDpi),
    );
    const targetHeightPx = Math.max(
      16,
      Math.round((targetHpt / 72) * PRINT_OUTPUT_INTENT.digitalImageDpi),
    );
    const cropKey = crop
      ? `${Math.round(crop.sx)},${Math.round(crop.sy)},${Math.round(crop.sw)},${Math.round(crop.sh)}`
      : "full";
    const cacheKey = `${imageRef}|${cropKey}|${targetWidthPx}x${targetHeightPx}`;
    const cached = smallDigitalImageCache.get(cacheKey);
    if (cached) {
      return cached;
    }

    const loaded = await loadRawImageBytes(imageRef);
    if (!loaded.bytes) {
      const miss = {
        image: null,
        reason: loaded.reason ?? "not_found_or_empty",
      };
      smallDigitalImageCache.set(cacheKey, miss);
      return miss;
    }

    try {
      const converted = await convertImageToDigitalRgbJpeg(loaded.bytes, {
        targetWidthPx,
        targetHeightPx,
        extract: crop
          ? {
              left: Math.max(0, Math.round(crop.sx)),
              top: Math.max(0, Math.round(crop.sy)),
              width: Math.max(1, Math.round(crop.sw)),
              height: Math.max(1, Math.round(crop.sh)),
            }
          : undefined,
      });
      const hit = { image: converted.jpegBuffer };
      if (converted.jpegBuffer.byteLength <= MAX_CACHED_IMAGE_BYTES) {
        smallDigitalImageCache.set(cacheKey, hit);
      }
      return hit;
    } catch {
      const miss = { image: null, reason: "image_decode_or_convert_failed" };
      smallDigitalImageCache.set(cacheKey, miss);
      return miss;
    }
  }

  const trimOx = boxSpec.trimOriginPt.x;
  const trimOy = boxSpec.trimOriginPt.y;
  const bleedLeft = boxSpec.bleedBoxPt[0];
  const bleedWidth = boxSpec.bleedBoxPt[2] - boxSpec.bleedBoxPt[0];
  const bleedHeight = boxSpec.bleedBoxPt[3] - boxSpec.bleedBoxPt[1];
  // Top-down bleed origin in PDFKit coordinates (mediaHeight - bleedTopPdf)
  const bleedTop = boxSpec.mediaHeightPt - boxSpec.bleedBoxPt[3];

  const pages = displayList.pages ?? [];

  async function replayOp(op: DisplayListOp, pageIndex: number): Promise<void> {
    switch (op.op) {
      case "save":
        doc.save();
        return;

      case "restore":
        doc.restore();
        return;

      case "rect": {
        const x = op.extendToBleed ? bleedLeft : trimOx + op.x;
        const y = op.extendToBleed ? bleedTop : trimOy + op.y;
        const w = op.extendToBleed ? bleedWidth : op.w;
        const h = op.extendToBleed ? bleedHeight : op.h;
        if (w <= 0 || h <= 0) return;

        doc.save();
        if (op.alpha !== undefined && op.alpha < 1) {
          doc.opacity(Math.max(0, Math.min(1, op.alpha)));
        }
        const hasFill = Boolean(op.fill);
        const hasStroke = Boolean(op.stroke) && (op.lineWidth ?? 1) > 0;

        if (hasFill && op.fill) {
          const { pdfColor, alpha } = resolveReplayColor(op.fill);
          if (alpha > 0) {
            doc.fillColor(pdfColor);
            if (alpha < 1) doc.fillOpacity(alpha * (op.alpha ?? 1));
          }
        }
        if (hasStroke && op.stroke) {
          const { pdfColor, alpha } = resolveReplayColor(op.stroke);
          if (alpha > 0) {
            doc.strokeColor(pdfColor);
            doc.lineWidth(op.lineWidth ?? 1);
            if (alpha < 1) doc.strokeOpacity(alpha * (op.alpha ?? 1));
            if (op.dash && op.dash.length >= 2) {
              const [dashLen = 2, dashSpace = 2] = op.dash;
              doc.dash(dashLen, { space: dashSpace });
            }
          }
        }

        if (op.radius && op.radius > 0) {
          doc.roundedRect(x, y, w, h, op.radius);
        } else {
          doc.rect(x, y, w, h);
        }

        if (hasFill && hasStroke) {
          doc.fillAndStroke();
        } else if (hasFill) {
          doc.fill();
        } else if (hasStroke) {
          doc.stroke();
        }
        doc.restore();
        return;
      }

      case "path": {
        if (!op.cmds || op.cmds.length === 0) return;
        const isClip = Boolean(op.clip);
        if (!isClip) {
          doc.save();
          if (op.alpha !== undefined && op.alpha < 1) {
            doc.opacity(Math.max(0, Math.min(1, op.alpha)));
          }
        }

        let hasCurrentPoint = false;
        for (const cmd of op.cmds as DisplayListPathCmd[]) {
          switch (cmd.t) {
            case "M":
              doc.moveTo(trimOx + cmd.x, trimOy + cmd.y);
              hasCurrentPoint = true;
              break;
            case "L":
              doc.lineTo(trimOx + cmd.x, trimOy + cmd.y);
              hasCurrentPoint = true;
              break;
            case "Q":
              doc.quadraticCurveTo(
                trimOx + cmd.cpx,
                trimOy + cmd.cpy,
                trimOx + cmd.x,
                trimOy + cmd.y,
              );
              hasCurrentPoint = true;
              break;
            case "A":
              appendArcToPdfPath(
                doc,
                trimOx + cmd.x,
                trimOy + cmd.y,
                cmd.r,
                cmd.startAngle,
                cmd.endAngle,
                Boolean(cmd.ccw),
                hasCurrentPoint,
              );
              hasCurrentPoint = true;
              break;
            case "R":
              doc.rect(trimOx + cmd.x, trimOy + cmd.y, cmd.w, cmd.h);
              hasCurrentPoint = true;
              break;
            case "RR":
              doc.roundedRect(
                trimOx + cmd.x,
                trimOy + cmd.y,
                cmd.w,
                cmd.h,
                cmd.r,
              );
              hasCurrentPoint = true;
              break;
            case "Z":
              doc.closePath();
              hasCurrentPoint = false;
              break;
          }
        }

        if (isClip) {
          doc.clip();
          return;
        }

        const hasFill = Boolean(op.fill);
        const hasStroke = Boolean(op.stroke) && (op.lineWidth ?? 1) > 0;
        if (hasFill && op.fill) {
          const { pdfColor, alpha } = resolveReplayColor(op.fill);
          if (alpha > 0) {
            doc.fillColor(pdfColor);
            if (alpha < 1) doc.fillOpacity(alpha * (op.alpha ?? 1));
          }
        }
        if (hasStroke && op.stroke) {
          const { pdfColor, alpha } = resolveReplayColor(op.stroke);
          if (alpha > 0) {
            doc.strokeColor(pdfColor);
            doc.lineWidth(op.lineWidth ?? 1);
            if (alpha < 1) doc.strokeOpacity(alpha * (op.alpha ?? 1));
            if (op.dash && op.dash.length >= 2) {
              const [dashLen = 2, dashSpace = 2] = op.dash;
              doc.dash(dashLen, { space: dashSpace });
            }
          }
        }
        if (hasFill && hasStroke) {
          doc.fillAndStroke();
        } else if (hasFill) {
          doc.fill();
        } else if (hasStroke) {
          doc.stroke();
        }
        doc.restore();
        return;
      }

      case "text": {
        if (!op.text) return;
        const { pdfColor, alpha } = resolveReplayColor(op.fill);
        if (alpha <= 0) return;

        const fontSize = Math.max(2, op.fontSizePt);
        const runs = fontManager.segmentRuns(op.text, op.fontRole);
        if (runs.length === 0) return;

        // Measure total run width for center/right alignment
        let totalWidth = 0;
        const measuredRuns = runs.map((run) => {
          fontManager.ensureFont(run.role);
          doc.font(run.role).fontSize(fontSize);
          const w = doc.widthOfString(run.text);
          totalWidth += w;
          return { ...run, width: w };
        });

        let drawX = trimOx + op.x;
        if (op.align === "center") {
          drawX -= totalWidth / 2;
        } else if (op.align === "right") {
          drawX -= totalWidth;
        }

        // Convert Canvas 2D textBaseline to PDFKit top-origin y
        const ascentRatio = fontManager.getAscentRatio(op.fontRole);
        let drawY = trimOy + op.y;
        switch (op.baseline) {
          case "top":
          case "hanging":
            break;
          case "middle":
            drawY -= fontSize * 0.52;
            break;
          case "bottom":
          case "ideographic":
            drawY -= fontSize;
            break;
          default:
            drawY -= fontSize * ascentRatio;
            break;
        }

        doc.save();
        const effectiveAlpha = alpha * (op.alpha ?? 1);
        if (effectiveAlpha < 1) {
          doc.fillOpacity(Math.max(0, Math.min(1, effectiveAlpha)));
        }
        doc.fillColor(pdfColor);
        if (op.bold) {
          // Subtle synthetic stroke-embolden when font family has single weight
          doc.strokeColor(pdfColor);
          doc.lineWidth(fontSize * 0.025);
        }

        let cursorX = drawX;
        for (const run of measuredRuns) {
          doc.font(run.role).fontSize(fontSize);
          doc.text(run.text, cursorX, drawY, {
            lineBreak: false,
            stroke: Boolean(op.bold),
            fill: true,
          });
          cursorX += run.width;
        }
        doc.restore();
        return;
      }

      case "image": {
        const x = op.extendToBleed ? bleedLeft : trimOx + op.x;
        const y = op.extendToBleed ? bleedTop : trimOy + op.y;
        const w = op.extendToBleed ? bleedWidth : op.w;
        const h = op.extendToBleed ? bleedHeight : op.h;
        if (w <= 0 || h <= 0) return;

        const crop =
          op.sx !== undefined &&
          op.sy !== undefined &&
          op.sw !== undefined &&
          op.sh !== undefined &&
          op.sw > 0 &&
          op.sh > 0
            ? { sx: op.sx, sy: op.sy, sw: op.sw, sh: op.sh }
            : undefined;
        if (isDigital) {
          const resolved = await resolveDigitalRgbImage(
            op.imageRef,
            w,
            h,
            crop,
          );
          if (!resolved.image) {
            recordMissingImage(
              op.imageRef,
              pageIndex,
              resolved.reason ?? "not_found_or_empty",
            );
            return;
          }
          doc.save();
          if (op.alpha !== undefined && op.alpha < 1) {
            doc.opacity(Math.max(0, Math.min(1, op.alpha)));
          }
          doc.image(resolved.image, x, y, { width: w, height: h });
          doc.restore();
        } else {
          const resolved = await resolvePrintFlateImage(
            op.imageRef,
            w,
            h,
            crop,
          );
          if (!resolved.image) {
            recordMissingImage(
              op.imageRef,
              pageIndex,
              resolved.reason ?? "not_found_or_empty",
            );
            return;
          }
          doc.save();
          if (op.alpha !== undefined && op.alpha < 1) {
            doc.opacity(Math.max(0, Math.min(1, op.alpha)));
          }
          embedCmykFlateImage(doc, resolved.image, x, y, w, h);
          doc.restore();
        }
        return;
      }
    }
  }

  for (let pageIndex = 0; pageIndex < pages.length; pageIndex += 1) {
    const page = pages[pageIndex];
    if (!page) continue;
    doc.addPage({
      size: [boxSpec.mediaWidthPt, boxSpec.mediaHeightPt],
      margin: 0,
    });
    if (!isDigital) {
      applyPrintPageBoxes(doc, boxSpec);
    }

    // ADR-0152 §5: Blank liner pages MUST emit zero content drawing ops.
    if (!isBlankLinerPageKind(page.kind)) {
      for (const op of page.ops) {
        await replayOp(op, pageIndex);
      }
    }

    if (!isDigital) {
      drawPrintPrepressMarks(doc, boxSpec);
    }
  }

  doc.end();
  const pdfBuffer = await donePromise;

  return {
    pdfBuffer,
    pageCount: pages.length,
    boxSpec,
    bleedAudit,
    fontsUsed: fontManager.getFontsUsed(),
    fallbackGlyphs: fontManager.getFallbackGlyphs(),
    missingImages,
  };
}
