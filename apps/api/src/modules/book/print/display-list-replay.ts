import {
  type AlignmentAuditReport,
  auditPrintBoxBleed,
  type BookDisplayList,
  type CmykColor,
  cssColorToPrintCmyk,
  DEFAULT_PRINT_BLEED_MM,
  type DisplayListOp,
  type DisplayListPathCmd,
  type FallbackGlyphAuditEntry,
  isBlankLinerPageKind,
  type MissingImageAuditEntry,
  type PrintPageBoxSpec,
  parseCssColorToRgba,
  resolvePrintPageBoxes,
} from "@yunpu/book-engine";
import PDFDocument from "pdfkit";
import { resolveCmykIccProfile } from "./font-registry";
import {
  applyPrintPageBoxes,
  attachPdfX4OutputIntent,
  drawPrintPrepressMarks,
  embedCmykFlateImage,
} from "./pdfx4-helpers";
import { LazyPrintFontManager } from "./print-font-manager";
import { ReplayImageResolver } from "./replay-image-resolver";

type PdfDoc = InstanceType<typeof PDFDocument>;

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

export type PrintBookRenderInput = ReplayDisplayListInput;
export type PrintBookRenderResult = ReplayDisplayListResult;

function pdfCmyk(color: CmykColor): [number, number, number, number] {
  return [color[0], color[1], color[2], color[3]];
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

/**
 * Deterministic server-side CMYK/K100 PDFKit replay engine for `BookDisplayList`
 * (ADR-0152 Slice B & D).
 *
 * Guarantees 1:1 visual parity with the frontend Canvas 2D pipeline while outputting
 * PDF/X-4 compliant DeviceCMYK + strict K100 single-black text/rules, 3 mm bleed,
 * 300 DPI CMYK photos, and zero `/DeviceRGB` leakage on the `print` track.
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

  const imageResolver = new ReplayImageResolver({
    iccProfilePath: icc?.path,
    fontsDir: input.fontsDir,
    resolveImageBytes: input.resolveImageBytes,
  });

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
            case "C":
              doc.bezierCurveTo(
                trimOx + cmd.cp1x,
                trimOy + cmd.cp1y,
                trimOx + cmd.cp2x,
                trimOy + cmd.cp2y,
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
        if (op.rotateDeg && Math.abs(op.rotateDeg) > 0.01) {
          doc.rotate(op.rotateDeg, { origin: [trimOx + op.x, trimOy + op.y] });
        }
        const effectiveAlpha = alpha * (op.alpha ?? 1);
        if (effectiveAlpha < 1) {
          doc.fillOpacity(Math.max(0, Math.min(1, effectiveAlpha)));
        }
        doc.fillColor(pdfColor);
        if (op.bold) {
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
          const resolved = await imageResolver.resolveDigitalRgbImage(
            op.imageRef,
            w,
            h,
            crop,
          );
          if (!resolved.image) {
            imageResolver.recordMissingImage(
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
          const resolved = await imageResolver.resolvePrintFlateImage(
            op.imageRef,
            w,
            h,
            crop,
          );
          if (!resolved.image) {
            imageResolver.recordMissingImage(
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
    missingImages: imageResolver.getMissingImages(),
  };
}
