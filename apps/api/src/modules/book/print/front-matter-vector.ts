import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  buildSealText,
  COVER_CMYK_PALETTE_BY_STYLE,
  computeClassicalCoverSceneGeometry,
  FRONT_MATTER_COPYRIGHT_FOOTER,
  FRONT_MATTER_CUSTODY_NOTE,
  FRONT_MATTER_QR_CAPTION,
  mmToPtExact,
  normalizeCoverStyle,
  normalizeTitleStyle,
  PRINT_CMYK_PALETTE,
  type PrintPageBoxSpec,
  resolveFieldTypography,
  TITLE_TEMPLATE_SPEC_BY_STYLE,
} from "@yunpu/book-engine";
import { convertImageToPrintCmykJpeg } from "./cmyk-image";
import type { PrintFontRole, ResolvedPrintFont } from "./font-registry";
import type {
  PrintBookRenderInput,
  PrintCompiledPageInput,
} from "./vector-print-renderer";

const SAFE_DATA_IMAGE_RE =
  /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,([A-Za-z0-9+/=]+)$/i;

const frontMatterAssetCache = new Map<string, Buffer | null>();

function resolveFrontMatterAssetBytes(fileName?: string): Buffer | null {
  if (!fileName) return null;
  if (frontMatterAssetCache.has(fileName)) {
    return frontMatterAssetCache.get(fileName) ?? null;
  }
  const candidates = [
    process.env.YUNPU_FRONT_MATTER_ASSETS_DIR
      ? path.join(process.env.YUNPU_FRONT_MATTER_ASSETS_DIR, fileName)
      : "",
    path.resolve(
      process.cwd(),
      "apps/web/public/images/front-matter",
      fileName,
    ),
    path.resolve(process.cwd(), "../web/public/images/front-matter", fileName),
    path.resolve("/app/apps/web/public/images/front-matter", fileName),
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      try {
        const bytes = readFileSync(candidate);
        frontMatterAssetCache.set(fileName, bytes);
        return bytes;
      } catch {
        // Continue trying fallback candidates
      }
    }
  }
  frontMatterAssetCache.set(fileName, null);
  return null;
}

function decodeBase64DataUrl(url?: string): Buffer | null {
  if (!url) return null;
  const match = SAFE_DATA_IMAGE_RE.exec(url.trim());
  if (!match) return null;
  try {
    return Buffer.from(match[1], "base64");
  } catch {
    return null;
  }
}

export type FontResolverFn = (
  family: string | undefined,
  fallback: PrintFontRole,
) => ResolvedPrintFont;

function applyFont(doc: PDFKit.PDFDocument, font: ResolvedPrintFont): void {
  if (font.family) {
    doc.font(font.path, font.family);
  } else {
    doc.font(font.path);
  }
}

function drawVerticalColumnPt(
  doc: PDFKit.PDFDocument,
  text: string,
  centerX: number,
  startTopY: number,
  fontSizePt: number,
  stepPt: number,
  maxBottomY: number,
): void {
  const chars = Array.from(text.trim());
  if (chars.length === 0) return;
  const availableH = Math.max(fontSizePt, maxBottomY - startTopY);
  const effectiveStep = Math.min(stepPt, availableH / chars.length);
  const actualSize = Math.max(6, Math.min(fontSizePt, effectiveStep * 0.94));
  doc.fontSize(actualSize);
  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i];
    const y = startTopY + i * effectiveStep;
    if (y + actualSize * 0.5 > maxBottomY + 2) break;
    const w = doc.widthOfString(ch);
    doc.text(ch, centerX - w / 2, y, { lineBreak: false });
  }
}

function drawSpacedHorizontalCenterPt(
  doc: PDFKit.PDFDocument,
  text: string,
  centerX: number,
  topY: number,
  fontSizePt: number,
  letterSpacingPt: number,
  maxWidthPt: number,
): void {
  const clean = text.trim();
  if (!clean) return;
  doc.fontSize(fontSizePt);
  const chars = Array.from(clean);
  if (chars.length <= 1 || letterSpacingPt <= 0) {
    const w = Math.min(maxWidthPt, doc.widthOfString(clean) + 4);
    doc.text(clean, centerX - w / 2, topY, {
      width: w,
      align: "center",
      lineBreak: false,
    });
    return;
  }
  const widths = chars.map((ch) => doc.widthOfString(ch));
  const rawTotal =
    widths.reduce((sum, w) => sum + w, 0) +
    letterSpacingPt * (chars.length - 1);
  const scaleDown = rawTotal > maxWidthPt ? maxWidthPt / rawTotal : 1;
  const effSize = Math.max(7, fontSizePt * scaleDown);
  const effGap = letterSpacingPt * scaleDown;
  doc.fontSize(effSize);
  const effWidths = chars.map((ch) => doc.widthOfString(ch));
  const totalW =
    effWidths.reduce((sum, w) => sum + w, 0) + effGap * (chars.length - 1);
  let cursorX = centerX - totalW / 2;
  for (let i = 0; i < chars.length; i += 1) {
    doc.text(chars[i], cursorX, topY, { lineBreak: false });
    cursorX += effWidths[i] + effGap;
  }
}

function resolveCoverStyleForPage(
  page: PrintCompiledPageInput,
  input: PrintBookRenderInput,
) {
  return normalizeCoverStyle(
    page.frontMatter?.style ??
      page.pageTemplate ??
      input.layout.publishingMeta?.pageTemplates?.cover,
  );
}

function resolveTitleStyleForPage(
  page: PrintCompiledPageInput,
  input: PrintBookRenderInput,
) {
  return normalizeTitleStyle(
    page.frontMatter?.style ??
      page.pageTemplate ??
      input.layout.publishingMeta?.pageTemplates?.title,
  );
}

/**
 * Full-color CMYK vector cover renderer consuming shared `frontMatterSpec`
 * geometry & fixed CMYK palettes (ADR-0152 §3–§4).
 */
export function drawVectorCoverPage(
  doc: PDFKit.PDFDocument,
  boxSpec: PrintPageBoxSpec,
  page: PrintCompiledPageInput,
  input: PrintBookRenderInput,
  getFont: FontResolverFn,
  coverPhoto: Buffer | null,
): void {
  const [bL, bB, bR, bT] = boxSpec.bleedBoxPt;
  const bleedW = bR - bL;
  const bleedH = bT - bB;
  const trimX = boxSpec.trimOriginPt.x;
  const trimY = boxSpec.trimOriginPt.y;
  const trimW = mmToPtExact(boxSpec.trimWidthMm);
  const trimH = mmToPtExact(boxSpec.trimHeightMm);
  const scale = trimW / 560;

  const fm = page.frontMatter;
  const coverStyle = resolveCoverStyleForPage(page, input);
  const palette = COVER_CMYK_PALETTE_BY_STYLE[coverStyle];
  const openDirection =
    input.layout.openDirection ??
    (input.layout.bindingStyle === "thread" ? "right" : "left");
  const spineSide: "left" | "right" =
    openDirection === "right" ? "right" : "left";
  const isThreadBinding = input.layout.bindingStyle === "thread";
  const fieldStyles =
    fm?.fieldStyles ?? input.layout.publishingMeta?.fieldStyles;

  const junwang = (
    fm?.junwang ??
    input.layout.publishingMeta?.junwang ??
    ""
  ).trim();
  const hallName = (
    fm?.hallName !== undefined ? fm.hallName : (input.hallName ?? "")
  ).trim();
  const fallbackEyebrow =
    !junwang && !hallName ? (fm?.eyebrow ?? "").trim() : "";
  const eyebrowText =
    [junwang, hallName]
      .filter(Boolean)
      .join(palette.isThreadBound ? "·" : " · ") || fallbackEyebrow;
  const title = (fm?.title !== undefined ? fm.title : input.bookName).trim();
  const subtitle = (
    fm?.subtitle !== undefined ? fm.subtitle : (input.subtitle ?? "")
  ).trim();
  const volumeNo = (
    fm?.volumeNo !== undefined ? fm.volumeNo : (input.volumeNo ?? "")
  ).trim();
  const sealText = (fm?.sealText || buildSealText(hallName)).trim();

  doc.save();

  // Full-bleed cloth/paper background extending to BleedBox edges
  doc
    .fillColor([...palette.clothBg])
    .rect(bL, bB, bleedW, bleedH)
    .fill();

  if (coverPhoto) {
    doc.image(coverPhoto, bL, bB, { width: bleedW, height: bleedH });
  }

  if (palette.isThreadBound) {
    const geom = computeClassicalCoverSceneGeometry(trimW, trimH, spineSide);
    const spineOnRight = spineSide === "right";

    // Thread-binding 4-hole stitch line & ties (extending into bleed edge)
    if (isThreadBinding) {
      const stitchX = trimX + geom.stitchLineX;
      const bleedEdgeX = spineOnRight ? bR : bL;
      doc
        .strokeColor([...palette.threadColor])
        .lineWidth(Math.max(1.2, 1.5 * scale))
        .moveTo(stitchX, bB)
        .lineTo(stitchX, bT)
        .stroke();

      for (const hyRel of geom.stitchHoleYs) {
        const hy = trimY + hyRel;
        doc
          .strokeColor([...palette.threadColor])
          .lineWidth(Math.max(1.2, 1.5 * scale))
          .moveTo(bleedEdgeX, hy)
          .lineTo(stitchX, hy)
          .stroke();
        doc
          .fillColor([...palette.threadColor])
          .circle(stitchX, hy, Math.max(2.2, 2.5 * scale))
          .fill();
      }
    } else {
      const creaseX = trimX + trimW * (spineOnRight ? 0.96 : 0.04);
      doc
        .strokeColor([0, 0, 0, 22])
        .lineWidth(Math.max(0.8, 1 * scale))
        .moveTo(creaseX, bB)
        .lineTo(creaseX, bT)
        .stroke();
    }

    // Traditional title slip (题签) in gold/ivory with double K100 borders
    const slipX = trimX + geom.titleSlipRect.x;
    const slipY = trimY + geom.titleSlipRect.y;
    const slipW = geom.titleSlipRect.w;
    const slipH = geom.titleSlipRect.h;

    doc
      .fillColor([...palette.slipBg])
      .rect(slipX, slipY, slipW, slipH)
      .fill();

    const padOuter = 7 * scale;
    const padInner = 12 * scale;
    doc
      .strokeColor([...palette.slipBorder])
      .lineWidth(Math.max(1.5, 2 * scale))
      .rect(
        slipX + padOuter,
        slipY + padOuter,
        slipW - padOuter * 2,
        slipH - padOuter * 2,
      )
      .stroke();
    doc
      .lineWidth(Math.max(0.75, 1 * scale))
      .rect(
        slipX + padInner,
        slipY + padInner,
        slipW - padInner * 2,
        slipH - padInner * 2,
      )
      .stroke();

    const innerTop = slipY + padInner + 14 * scale;
    const innerBot = slipY + slipH - padInner - 14 * scale;
    const innerH = innerBot - innerTop;

    // Center vertical book title (K100)
    if (title) {
      const titleChars = Array.from(title);
      const typo = resolveFieldTypography(
        "cover.title",
        coverStyle,
        fieldStyles,
      );
      const maxFitPt =
        (innerH - 16 * scale) / Math.max(4, titleChars.length) / 1.12;
      const fontSizePt = Math.min(typo.fontSize * scale, maxFitPt);
      const stepPt =
        fontSizePt + Math.max(2 * scale, typo.letterSpacing * scale);
      const totalH = titleChars.length * stepPt;
      applyFont(doc, getFont(typo.fontFamily, "qijic"));
      doc.fillColor([...palette.slipText]);
      drawVerticalColumnPt(
        doc,
        title,
        slipX + slipW / 2,
        innerTop + Math.max(0, (innerH - totalH) / 2),
        fontSizePt,
        stepPt,
        innerBot,
      );
    }

    // Right column inside slip: eyebrow (junwang·hallName) at top, volumeNo at bottom
    const rightColX = slipX + slipW - padInner - 16 * scale;
    if (eyebrowText) {
      const typo = resolveFieldTypography(
        junwang ? "cover.junwang" : "cover.hall",
        coverStyle,
        fieldStyles,
      );
      const fontSizePt = Math.min(typo.fontSize * scale, slipW * 0.14);
      const stepPt =
        fontSizePt + Math.max(1.5 * scale, typo.letterSpacing * scale);
      applyFont(doc, getFont(typo.fontFamily, "qijic"));
      doc.fillColor([...palette.slipText]);
      drawVerticalColumnPt(
        doc,
        eyebrowText,
        rightColX,
        innerTop,
        fontSizePt,
        stepPt,
        innerTop + innerH * 0.65,
      );
    }

    if (volumeNo) {
      const typo = resolveFieldTypography(
        "cover.volume",
        coverStyle,
        fieldStyles,
      );
      const fontSizePt = Math.min(typo.fontSize * scale, slipW * 0.14);
      const stepPt =
        fontSizePt + Math.max(1.5 * scale, typo.letterSpacing * scale);
      const volH = Array.from(volumeNo).length * stepPt;
      applyFont(doc, getFont(typo.fontFamily, "qijic"));
      doc.fillColor([...palette.slipText]);
      drawVerticalColumnPt(
        doc,
        volumeNo,
        rightColX,
        Math.max(innerTop + innerH * 0.62, innerBot - volH),
        fontSizePt,
        stepPt,
        innerBot + 4,
      );
    }

    // Left column inside slip: subtitle above vermilion solid-ground hall seal
    const leftColX = slipX + padInner + 16 * scale;
    const sealSize = Math.min(slipW * 0.17, 26 * scale);
    if (subtitle) {
      const typo = resolveFieldTypography(
        "cover.subtitle",
        coverStyle,
        fieldStyles,
      );
      const fontSizePt = Math.min(typo.fontSize * scale, slipW * 0.13);
      const stepPt =
        fontSizePt + Math.max(1.5 * scale, typo.letterSpacing * scale);
      const subMaxY = innerBot - sealSize - 14 * scale;
      const subH = Array.from(subtitle).length * stepPt;
      applyFont(doc, getFont(typo.fontFamily, "qijic"));
      doc.fillColor([...palette.slipText]);
      drawVerticalColumnPt(
        doc,
        subtitle,
        leftColX,
        Math.max(innerTop, subMaxY - subH),
        fontSizePt,
        stepPt,
        subMaxY,
      );
    }

    // Solid vermilion square hall seal (朱红实底白字方印 2x2 竖排右起)
    const sealX = leftColX - sealSize / 2;
    const sealY = innerBot - sealSize;
    doc
      .fillColor([...palette.sealBg])
      .rect(sealX, sealY, sealSize, sealSize)
      .fill();

    const sChars = Array.from(sealText).slice(0, 4);
    if (sChars.length >= 2) {
      const sealCharPt = Math.max(6, sealSize * 0.4);
      applyFont(doc, getFont("song", "song"));
      doc.fillColor([...palette.sealText]).fontSize(sealCharPt);
      const positions: Array<[string | undefined, number, number]> = [
        [sChars[0], sealX + sealSize * 0.72, sealY + sealSize * 0.08],
        [sChars[1], sealX + sealSize * 0.72, sealY + sealSize * 0.5],
        [sChars[2], sealX + sealSize * 0.28, sealY + sealSize * 0.08],
        [sChars[3], sealX + sealSize * 0.28, sealY + sealSize * 0.5],
      ];
      for (const [ch, cx, ty] of positions) {
        if (!ch) continue;
        const cw = doc.widthOfString(ch);
        doc.text(ch, cx - cw / 2, ty, { lineBreak: false });
      }
    }

    doc.restore();
    return;
  }

  // Modern cover layout
  doc
    .strokeColor([...PRINT_CMYK_PALETTE.inkBlack])
    .lineWidth(Math.max(1.4, 1.5 * scale))
    .rect(
      trimX + trimW * 0.08,
      trimY + trimH * 0.06,
      trimW * 0.84,
      trimH * 0.88,
    )
    .stroke();
  doc
    .lineWidth(Math.max(0.7, 0.8 * scale))
    .rect(
      trimX + trimW * 0.092,
      trimY + trimH * 0.072,
      trimW * 0.816,
      trimH * 0.856,
    )
    .stroke();

  if (eyebrowText) {
    const typo = resolveFieldTypography("cover.hall", "modern", fieldStyles);
    applyFont(doc, getFont(typo.fontFamily, "hei"));
    doc.fillColor([0, 0, 0, 72]);
    drawSpacedHorizontalCenterPt(
      doc,
      eyebrowText,
      trimX + trimW / 2,
      trimY + trimH * 0.21,
      typo.fontSize * scale,
      typo.letterSpacing * scale,
      trimW * 0.72,
    );
  }
  if (title) {
    const typo = resolveFieldTypography("cover.title", "modern", fieldStyles);
    applyFont(doc, getFont(typo.fontFamily, "hei"));
    doc.fillColor([...PRINT_CMYK_PALETTE.inkBlack]);
    drawSpacedHorizontalCenterPt(
      doc,
      title,
      trimX + trimW / 2,
      trimY + trimH * 0.44,
      typo.fontSize * scale,
      typo.letterSpacing * scale,
      trimW * 0.76,
    );
  }
  if (subtitle) {
    const typo = resolveFieldTypography(
      "cover.subtitle",
      "modern",
      fieldStyles,
    );
    applyFont(doc, getFont(typo.fontFamily, "hei"));
    doc.fillColor([0, 0, 0, 72]);
    drawSpacedHorizontalCenterPt(
      doc,
      subtitle,
      trimX + trimW / 2,
      trimY + trimH * 0.53,
      typo.fontSize * scale,
      typo.letterSpacing * scale,
      trimW * 0.72,
    );
  }
  if (volumeNo) {
    const typo = resolveFieldTypography("cover.volume", "modern", fieldStyles);
    applyFont(doc, getFont(typo.fontFamily, "hei"));
    doc.fillColor([...PRINT_CMYK_PALETTE.vermilionSeal]);
    drawSpacedHorizontalCenterPt(
      doc,
      volumeNo,
      trimX + trimW / 2,
      trimY + trimH * 0.63,
      typo.fontSize * scale,
      typo.letterSpacing * scale,
      trimW * 0.68,
    );
  }

  doc.restore();
}

/**
 * Full-color CMYK vector back-cover renderer matching `coverStyle` & mirrored spine.
 */
export function drawVectorBackCoverPage(
  doc: PDFKit.PDFDocument,
  boxSpec: PrintPageBoxSpec,
  page: PrintCompiledPageInput,
  input: PrintBookRenderInput,
): void {
  const [bL, bB, bR, bT] = boxSpec.bleedBoxPt;
  const bleedW = bR - bL;
  const bleedH = bT - bB;
  const trimX = boxSpec.trimOriginPt.x;
  const trimY = boxSpec.trimOriginPt.y;
  const trimW = mmToPtExact(boxSpec.trimWidthMm);
  const trimH = mmToPtExact(boxSpec.trimHeightMm);
  const scale = trimW / 560;

  const coverStyle = resolveCoverStyleForPage(page, input);
  const palette = COVER_CMYK_PALETTE_BY_STYLE[coverStyle];
  const openDirection =
    input.layout.openDirection ??
    (input.layout.bindingStyle === "thread" ? "right" : "left");
  // Back cover spine is opposite to front cover spine
  const spineSide: "left" | "right" =
    openDirection === "right" ? "left" : "right";
  const isThreadBinding = input.layout.bindingStyle === "thread";

  doc.save();
  doc
    .fillColor([...palette.clothBg])
    .rect(bL, bB, bleedW, bleedH)
    .fill();

  if (palette.isThreadBound) {
    const geom = computeClassicalCoverSceneGeometry(trimW, trimH, spineSide);
    const spineOnLeft = spineSide === "left";
    if (isThreadBinding) {
      const stitchX = trimX + geom.stitchLineX;
      const bleedEdgeX = spineOnLeft ? bL : bR;
      doc
        .strokeColor([...palette.threadColor])
        .lineWidth(Math.max(1.2, 1.5 * scale))
        .moveTo(stitchX, bB)
        .lineTo(stitchX, bT)
        .stroke();
      for (const hyRel of geom.stitchHoleYs) {
        const hy = trimY + hyRel;
        doc.moveTo(stitchX, hy).lineTo(bleedEdgeX, hy).stroke();
      }
    } else {
      const creaseX = trimX + trimW * (spineOnLeft ? 0.04 : 0.96);
      doc
        .strokeColor([0, 0, 0, 22])
        .lineWidth(Math.max(0.8, 1 * scale))
        .moveTo(creaseX, bB)
        .lineTo(creaseX, bT)
        .stroke();
    }
    doc.restore();
    return;
  }

  doc
    .strokeColor([...PRINT_CMYK_PALETTE.vermilionSeal])
    .lineWidth(Math.max(1.4, 1.6 * scale))
    .rect(
      trimX + trimW * 0.08,
      trimY + trimH * 0.06,
      trimW * 0.84,
      trimH * 0.88,
    )
    .stroke();
  doc.restore();
}

/**
 * Dedicated Title Page (`title_page`) CMYK vector renderer (ADR-0152 §4–§5).
 */
export async function drawVectorTitlePage(
  doc: PDFKit.PDFDocument,
  boxSpec: PrintPageBoxSpec,
  page: PrintCompiledPageInput,
  input: PrintBookRenderInput,
  getFont: FontResolverFn,
): Promise<void> {
  const [bL, bB, bR, bT] = boxSpec.bleedBoxPt;
  const bleedW = bR - bL;
  const bleedH = bT - bB;
  const trimX = boxSpec.trimOriginPt.x;
  const trimY = boxSpec.trimOriginPt.y;
  const trimW = mmToPtExact(boxSpec.trimWidthMm);
  const trimH = mmToPtExact(boxSpec.trimHeightMm);
  const scale = trimW / 560;

  const fm = page.frontMatter;
  const titleStyle = resolveTitleStyleForPage(page, input);
  const spec = TITLE_TEMPLATE_SPEC_BY_STYLE[titleStyle];
  const isModern = titleStyle === "modern";
  const fieldStyles =
    fm?.fieldStyles ?? input.layout.publishingMeta?.fieldStyles;

  const junwang = (
    fm?.junwang ??
    input.layout.publishingMeta?.junwang ??
    ""
  ).trim();
  const hallName = (
    fm?.hallName !== undefined ? fm.hallName : (input.hallName ?? "")
  ).trim();
  const eyebrowText = [junwang, hallName]
    .filter(Boolean)
    .join(isModern ? " · " : "·");
  const title = (fm?.title !== undefined ? fm.title : input.bookName).trim();
  const subtitle = (
    fm?.subtitle !== undefined ? fm.subtitle : (input.subtitle ?? "")
  ).trim();
  const volumeNo = (
    fm?.volumeNo !== undefined ? fm.volumeNo : (input.volumeNo ?? "")
  ).trim();
  const dateStr = (
    fm?.compilationDate !== undefined
      ? fm.compilationDate
      : (input.compilationDate ?? "")
  ).trim();

  doc.save();
  doc
    .fillColor([...PRINT_CMYK_PALETTE.paperWhite])
    .rect(bL, bB, bleedW, bleedH)
    .fill();

  if (!isModern) {
    let drewBg = false;
    if (spec.bgImageFile) {
      const rawBg = resolveFrontMatterAssetBytes(spec.bgImageFile);
      if (rawBg) {
        const cmykBg = await convertImageToPrintCmykJpeg(rawBg, {
          targetWidthPx: Math.round(
            ((boxSpec.trimWidthMm + boxSpec.bleedMm * 2) / 25.4) * 300,
          ),
          targetHeightPx: Math.round(
            ((boxSpec.trimHeightMm + boxSpec.bleedMm * 2) / 25.4) * 300,
          ),
          fontsDir: input.fontsDir,
        });
        doc.image(cmykBg.jpegBuffer, bL, bB, { width: bleedW, height: bleedH });
        drewBg = true;
      }
    }

    if (!drewBg) {
      doc
        .strokeColor([...PRINT_CMYK_PALETTE.inkBlack])
        .lineWidth(Math.max(1.8, 2.2 * scale))
        .rect(
          trimX + trimW * 0.065,
          trimY + trimH * 0.05,
          trimW * 0.87,
          trimH * 0.9,
        )
        .stroke();
      doc
        .lineWidth(Math.max(0.8, 1 * scale))
        .rect(
          trimX + trimW * 0.078,
          trimY + trimH * 0.062,
          trimW * 0.844,
          trimH * 0.876,
        )
        .stroke();
      doc
        .strokeColor([...PRINT_CMYK_PALETTE.mutedRule])
        .lineWidth(Math.max(0.6, 0.8 * scale))
        .moveTo(trimX + trimW * 0.41, trimY + trimH * 0.062)
        .lineTo(trimX + trimW * 0.41, trimY + trimH * 0.938)
        .moveTo(trimX + trimW * 0.59, trimY + trimH * 0.062)
        .lineTo(trimX + trimW * 0.59, trimY + trimH * 0.938)
        .stroke();
    }

    if (title) {
      const tChars = Array.from(title);
      const typo = resolveFieldTypography(
        "title.title",
        titleStyle,
        fieldStyles,
      );
      const maxTitlePt = (trimH * 0.72) / Math.max(4, tChars.length) / 1.12;
      const fontSizePt = Math.min(typo.fontSize * scale, maxTitlePt);
      const stepPt =
        fontSizePt + Math.max(3 * scale, typo.letterSpacing * scale);
      const totalH = tChars.length * stepPt;
      applyFont(doc, getFont(typo.fontFamily, "qijic"));
      doc.fillColor([...PRINT_CMYK_PALETTE.inkBlack]);
      drawVerticalColumnPt(
        doc,
        title,
        trimX + trimW / 2,
        trimY + Math.max(trimH * 0.1, (trimH - totalH) / 2),
        fontSizePt,
        stepPt,
        trimY + trimH * 0.88,
      );
    }

    if (subtitle) {
      const typo = resolveFieldTypography(
        "title.subtitle",
        titleStyle,
        fieldStyles,
      );
      const fontSizePt = typo.fontSize * scale;
      const stepPt =
        fontSizePt + Math.max(2 * scale, typo.letterSpacing * scale);
      const subX = trimX + trimW * (spec.insetFrame ? 1 - 0.115 : 1 - 0.095);
      const subY = trimY + trimH * (spec.insetFrame ? 0.115 : 0.075);
      applyFont(doc, getFont(typo.fontFamily, "qijic"));
      doc.fillColor([...PRINT_CMYK_PALETTE.inkBlack]);
      drawVerticalColumnPt(
        doc,
        subtitle,
        subX,
        subY,
        fontSizePt,
        stepPt,
        trimY + trimH * 0.65,
      );
    }

    const metaParts = [eyebrowText, volumeNo].filter(Boolean);
    const metaStr = metaParts.join("\u3000");
    if (metaStr || dateStr) {
      const baseLeftX = trimX + trimW * (spec.insetFrame ? 0.115 : 0.095);
      const baseBotY = trimY + trimH * (spec.insetFrame ? 0.9 : 0.925);
      const colGap = 24 * scale;

      const metaTypo = resolveFieldTypography(
        junwang ? "title.junwang" : hallName ? "title.hall" : "title.volume",
        titleStyle,
        fieldStyles,
      );
      const dateTypo = resolveFieldTypography(
        "title.compilationDate",
        titleStyle,
        fieldStyles,
      );
      const metaSize = metaTypo.fontSize * scale;
      const dateSize = dateTypo.fontSize * scale;
      const metaStep =
        metaSize + Math.max(1.5 * scale, metaTypo.letterSpacing * scale);
      const dateStep =
        dateSize + Math.max(1.5 * scale, dateTypo.letterSpacing * scale);
      const metaH = Array.from(metaStr).length * metaStep;
      const dateH = Array.from(dateStr).length * dateStep;
      const maxColH = Math.max(metaH, dateH);

      if (spec.insetFrame && drewBg) {
        const bgPad = 8 * scale;
        const maxFont = Math.max(metaSize, dateSize);
        const colsW = (metaStr && dateStr ? colGap : 0) + maxFont + bgPad * 2;
        doc
          .fillColor([...PRINT_CMYK_PALETTE.paperWhite])
          .rect(
            baseLeftX - maxFont / 2 - bgPad,
            baseBotY - maxColH - bgPad,
            colsW,
            maxColH + bgPad * 2,
          )
          .fill();
      }

      doc.fillColor([...PRINT_CMYK_PALETTE.inkBlack]);
      if (dateStr) {
        applyFont(doc, getFont(dateTypo.fontFamily, "qijic"));
        drawVerticalColumnPt(
          doc,
          dateStr,
          baseLeftX,
          baseBotY - dateH,
          dateSize,
          dateStep,
          baseBotY + 4,
        );
      }
      if (metaStr) {
        const rightMetaX = dateStr ? baseLeftX + colGap : baseLeftX;
        applyFont(doc, getFont(metaTypo.fontFamily, "qijic"));
        drawVerticalColumnPt(
          doc,
          metaStr,
          rightMetaX,
          baseBotY - metaH,
          metaSize,
          metaStep,
          baseBotY + 4,
        );
      }
    }

    doc.restore();
    return;
  }

  // Modern title page
  const padX = trimW * 0.09;
  const topLineY = trimY + trimH * 0.08;
  const botLineY = trimY + trimH * 0.92;
  doc
    .strokeColor([...PRINT_CMYK_PALETTE.inkBlack])
    .lineWidth(Math.max(1, 1.2 * scale))
    .moveTo(trimX + padX, topLineY)
    .lineTo(trimX + trimW - padX, topLineY)
    .moveTo(trimX + padX, botLineY)
    .lineTo(trimX + trimW - padX, botLineY)
    .stroke();

  if (eyebrowText) {
    const typo = resolveFieldTypography("title.hall", "modern", fieldStyles);
    applyFont(doc, getFont(typo.fontFamily, "hei"));
    doc.fillColor([0, 0, 0, 72]);
    drawSpacedHorizontalCenterPt(
      doc,
      eyebrowText,
      trimX + trimW / 2,
      topLineY + 38 * scale,
      typo.fontSize * scale,
      typo.letterSpacing * scale,
      trimW * 0.72,
    );
  }
  if (title) {
    const typo = resolveFieldTypography("title.title", "modern", fieldStyles);
    applyFont(doc, getFont(typo.fontFamily, "hei"));
    doc.fillColor([...PRINT_CMYK_PALETTE.inkBlack]);
    drawSpacedHorizontalCenterPt(
      doc,
      title,
      trimX + trimW / 2,
      trimY + trimH * 0.45,
      typo.fontSize * scale,
      typo.letterSpacing * scale,
      trimW * 0.76,
    );
  }
  if (subtitle) {
    const typo = resolveFieldTypography(
      "title.subtitle",
      "modern",
      fieldStyles,
    );
    applyFont(doc, getFont(typo.fontFamily, "hei"));
    doc.fillColor([0, 0, 0, 72]);
    drawSpacedHorizontalCenterPt(
      doc,
      subtitle,
      trimX + trimW / 2,
      trimY + trimH * 0.55,
      typo.fontSize * scale,
      typo.letterSpacing * scale,
      trimW * 0.72,
    );
  }
  if (volumeNo) {
    const typo = resolveFieldTypography("title.volume", "modern", fieldStyles);
    applyFont(doc, getFont(typo.fontFamily, "hei"));
    doc.fillColor([0, 0, 0, 75]);
    drawSpacedHorizontalCenterPt(
      doc,
      volumeNo,
      trimX + trimW / 2,
      botLineY - 58 * scale,
      typo.fontSize * scale,
      typo.letterSpacing * scale,
      trimW * 0.68,
    );
  }
  if (dateStr) {
    const typo = resolveFieldTypography(
      "title.compilationDate",
      "modern",
      fieldStyles,
    );
    applyFont(doc, getFont(typo.fontFamily, "hei"));
    doc.fillColor([0, 0, 0, 75]);
    drawSpacedHorizontalCenterPt(
      doc,
      dateStr,
      trimX + trimW / 2,
      botLineY - 32 * scale,
      typo.fontSize * scale,
      typo.letterSpacing * scale,
      trimW * 0.68,
    );
  }

  doc.restore();
}

/**
 * Dedicated Copyright Page (`copyright`) CMYK vector renderer (ADR-0152 §4–§5).
 */
export async function drawVectorCopyrightPage(
  doc: PDFKit.PDFDocument,
  boxSpec: PrintPageBoxSpec,
  page: PrintCompiledPageInput,
  input: PrintBookRenderInput,
  getFont: FontResolverFn,
): Promise<void> {
  const [bL, bB, bR, bT] = boxSpec.bleedBoxPt;
  const trimX = boxSpec.trimOriginPt.x;
  const trimY = boxSpec.trimOriginPt.y;
  const trimW = mmToPtExact(boxSpec.trimWidthMm);
  const trimH = mmToPtExact(boxSpec.trimHeightMm);
  const scale = trimW / 560;

  const fm = page.frontMatter;
  const titleStyle = resolveTitleStyleForPage(page, input);
  const isModern = titleStyle === "modern";
  const fieldStyles =
    fm?.fieldStyles ?? input.layout.publishingMeta?.fieldStyles;

  const titleText = (
    fm?.title !== undefined ? fm.title : input.bookName
  ).trim();
  const hallName = (
    fm?.hallName !== undefined ? fm.hallName : (input.hallName ?? "")
  ).trim();
  const editor = (
    fm?.editor !== undefined ? fm.editor : (input.editor ?? "")
  ).trim();
  const respEditor = (
    fm?.responsibleEditor ??
    input.layout.publishingMeta?.responsibleEditor ??
    ""
  ).trim();
  const dateStr = (
    fm?.compilationDate !== undefined
      ? fm.compilationDate
      : (input.compilationDate ?? "")
  ).trim();
  const custodyNote = (fm?.custodyNote || FRONT_MATTER_CUSTODY_NOTE).trim();
  const footerNote = (fm?.footerNote || FRONT_MATTER_COPYRIGHT_FOOTER).trim();

  doc.save();
  doc
    .fillColor([...PRINT_CMYK_PALETTE.paperWhite])
    .rect(bL, bB, bR - bL, bT - bB)
    .fill();

  // Outer copyright frame
  doc
    .strokeColor(isModern ? [0, 0, 0, 50] : [...PRINT_CMYK_PALETTE.ochreAccent])
    .lineWidth(Math.max(1.1, 1.4 * scale))
    .rect(
      trimX + trimW * 0.085,
      trimY + trimH * 0.065,
      trimW * 0.83,
      trimH * 0.87,
    )
    .stroke();

  // QR code + vermilion circular halo
  const qrSize = trimW * 0.24;
  const qrX = trimX + (trimW - qrSize) / 2;
  const qrY = trimY + trimH * 0.19;

  doc
    .strokeColor([0, 72, 68, 10])
    .lineWidth(Math.max(1.2, 1.6 * scale))
    .circle(trimX + trimW / 2, qrY + qrSize / 2, qrSize * 0.68)
    .stroke();

  const rawQr = decodeBase64DataUrl(fm?.qrImageDataUrl);
  if (rawQr) {
    const targetPx = Math.max(240, Math.round((qrSize / 72) * 300));
    const cmykQr = await convertImageToPrintCmykJpeg(rawQr, {
      targetWidthPx: targetPx,
      targetHeightPx: targetPx,
      fontsDir: input.fontsDir,
    });
    doc.image(cmykQr.jpegBuffer, qrX, qrY, { width: qrSize, height: qrSize });
  } else {
    doc
      .strokeColor([...PRINT_CMYK_PALETTE.inkBlack])
      .lineWidth(0.8)
      .rect(qrX, qrY, qrSize, qrSize)
      .stroke();
  }

  const songFont = getFont("song", "song");
  applyFont(doc, songFont);
  doc.fillColor([0, 0, 0, 68]).fontSize(Math.max(7.5, trimW * 0.017));
  doc.text(FRONT_MATTER_QR_CAPTION, trimX, qrY + qrSize + 22 * scale, {
    width: trimW,
    align: "center",
    lineBreak: false,
  });

  // Title & divider rule
  if (titleText) {
    const titleTypo = resolveFieldTypography(
      "title.title",
      titleStyle,
      fieldStyles,
    );
    applyFont(doc, getFont(titleTypo.fontFamily, "qijic"));
    doc
      .fillColor([...PRINT_CMYK_PALETTE.inkBlack])
      .fontSize(Math.min(titleTypo.fontSize * scale, trimW * 0.044))
      .text(titleText, trimX + trimW * 0.12, trimY + trimH * 0.535, {
        width: trimW * 0.76,
        align: "center",
        lineBreak: false,
      });
  }

  doc
    .strokeColor([...PRINT_CMYK_PALETTE.mutedRule])
    .lineWidth(Math.max(0.7, 1 * scale))
    .moveTo(trimX + trimW * 0.22, trimY + trimH * 0.585)
    .lineTo(trimX + trimW * 0.78, trimY + trimH * 0.585)
    .stroke();

  // Structured copyright rows (strict K100)
  const rows: Array<[string, string]> = [];
  if (hallName) rows.push(["堂\u3000\u3000号", hallName]);
  if (editor) rows.push(["编\u3000\u3000纂", editor]);
  if (respEditor) rows.push(["责任编辑", respEditor]);
  if (dateStr) rows.push(["编修时间", dateStr]);
  if (custodyNote) rows.push(["典藏说明", custodyNote]);

  const editorTypo = resolveFieldTypography(
    "title.editor",
    titleStyle,
    fieldStyles,
  );
  const rowFontPt = Math.min(editorTypo.fontSize * scale, trimW * 0.022);
  applyFont(doc, getFont(editorTypo.fontFamily, "song"));
  doc.fontSize(rowFontPt);

  let cursorY = trimY + trimH * 0.62;
  const labelX = trimX + trimW * 0.2;
  const valueX = trimX + trimW * 0.36;
  const valueW = trimW * 0.45;

  for (const [label, value] of rows) {
    if (cursorY > trimY + trimH * 0.85) break;
    doc
      .fillColor([0, 0, 0, 72])
      .text(`${label}：`, labelX, cursorY, { lineBreak: false });
    doc
      .fillColor([...PRINT_CMYK_PALETTE.inkBlack])
      .text(value, valueX, cursorY, {
        width: valueW,
        lineGap: rowFontPt * 0.35,
      });
    cursorY = Math.max(cursorY + rowFontPt * 1.65, doc.y + rowFontPt * 0.45);
  }

  // Footer note
  applyFont(doc, songFont);
  doc
    .fillColor([0, 0, 0, 68])
    .fontSize(Math.max(7.5, trimW * 0.017))
    .text(footerNote, trimX, trimY + trimH * 0.885, {
      width: trimW,
      align: "center",
      lineBreak: false,
    });

  doc.restore();
}
