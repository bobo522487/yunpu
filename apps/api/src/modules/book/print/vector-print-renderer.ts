import {
  type AlignmentAuditReport,
  auditPrintBoxBleed,
  auditSpreadBanxinAlignment,
  type BanxinRailSide,
  type BookOpenDirection,
  DEFAULT_PRINT_BLEED_MM,
  mmToPtExact,
  type PageBoxSnapshotMm,
  type PageMarginsMm,
  PRINT_CMYK_PALETTE,
  type PrintPageBoxSpec,
  ptToMm,
  resolveCanonicalPageMarginsMm,
  resolveMirroredPageEdgeMarginsMm,
  resolvePaperDimensionsMm,
  resolvePrintPageBoxes,
} from "@yunpu/book-engine";
import PDFDocument from "pdfkit";
import { convertImageToPrintCmykJpeg } from "./cmyk-image";
import {
  type PrintFontRole,
  type ResolvedPrintFont,
  resolveCmykIccProfile,
  resolvePrintFont,
} from "./font-registry";
import { applyPrintPageBoxes, attachPdfX4OutputIntent } from "./pdfx4-helpers";

export interface PrintCompiledTocItem {
  title: string;
  sectionLabel?: string;
  pageNo: number;
  level?: number;
}

export interface PrintCompiledLineageEntry {
  id: string;
  name: string;
  generation: number;
  fatherName?: string;
  spousesText?: string;
  summaryText?: string;
  childrenNames?: string[];
  avatarUrl?: string;
}

export interface PrintCompiledTreePerson {
  id: string;
  name: string;
  generation: number;
  fatherId?: string | null;
  spousesText?: string;
}

export interface PrintCompiledPageInput {
  pageNo: number;
  kind:
    | "cover"
    | "back_cover"
    | "toc"
    | "article"
    | "lineage_table"
    | "lineage_tree"
    | "lineage_index"
    | "blank"
    | string;
  title?: string;
  chapterTitle?: string;
  banxinTitle?: string;
  headerTitle?: string;
  hallName?: string;
  author?: string;
  contentHtml?: string;
  tocEntries?: PrintCompiledTocItem[];
  lineageEntries?: PrintCompiledLineageEntry[];
  treePersons?: PrintCompiledTreePerson[];
  indexRows?: Array<{
    name: string;
    generation?: number;
    targetPageNo?: number;
  }>;
  coverImageUrl?: string;
}

export interface PrintBookLayoutInput {
  paperSize?: string;
  bindingStyle?: "thread" | "hardcover" | string;
  openDirection?: BookOpenDirection;
  headerStyle?: string;
  borderStyle?: string;
  fishtailStyle?: "black" | "white" | string;
  fontFamily?:
    | "qijic"
    | "song"
    | "kai"
    | "fangsong"
    | "hei"
    | "mashanzheng"
    | string;
  pageNumberStyle?: "chinese" | "arabic" | string;
  pageMarginsMm?: PageMarginsMm;
  showHeaderName?: boolean;
  showHallName?: boolean;
  publishingMeta?: {
    fieldStyles?: Record<string, { fontFamily?: string }>;
  };
}

export interface PrintBookRenderInput {
  bookName: string;
  volumeNo?: string;
  hallName?: string;
  subtitle?: string;
  layout: PrintBookLayoutInput;
  pages: PrintCompiledPageInput[];
  /** Full-book four-sided bleed in mm (default 3 mm per ADR-0152). */
  bleedMm?: number;
  /** Whether to draw 0.25 pt corner crop marks outside BleedBox (default false). */
  includeCropMarks?: boolean;
  /** Optional custom fonts/ICC directory override. */
  fontsDir?: string;
  /** Optional async image loader for converting embedded photos to 300 DPI CMYK. */
  resolveImageBytes?: (url: string) => Promise<Buffer | null>;
}

export interface PrintBookRenderResult {
  pdfBuffer: Buffer;
  pageCount: number;
  boxSpec: PrintPageBoxSpec;
  bleedAudit: AlignmentAuditReport;
  spreadAlignmentAudits: AlignmentAuditReport[];
  fontsUsed: string[];
}

interface VectorChromeBoxPt {
  frame: { x: number; y: number; w: number; h: number };
  inner: { x: number; y: number; w: number; h: number };
  rail: { x: number; y: number; w: number; h: number } | null;
  content: { x: number; y: number; w: number; h: number };
  railOnLeft: boolean;
  isTongziCenter: boolean;
}

function stripHtmlToParagraphs(html?: string): string[] {
  if (!html) return [];
  const normalized = html
    .replace(/<\/(p|div|h[1-6]|li|blockquote|br)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
  return normalized
    .split(/\n+/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

function resolveBanxinSideForPage(
  pageNo: number,
  openDirection: BookOpenDirection,
): BanxinRailSide {
  const isOdd = pageNo % 2 === 1;
  // Standard left-bound book: odd pages are right-hand (outer=right), even pages are left-hand (outer=left).
  // Right-bound traditional thread book: odd pages are left-hand (outer=left), even pages are right-hand (outer=right).
  if (openDirection === "right") {
    return isOdd ? "left" : "right";
  }
  return isOdd ? "right" : "left";
}

function resolveVectorChromePt(params: {
  trimWidthMm: number;
  trimHeightMm: number;
  layout: PrintBookLayoutInput;
  banxinSide: BanxinRailSide;
  originPt: { x: number; y: number };
}): VectorChromeBoxPt {
  const headerStyle = params.layout.headerStyle ?? "style_1";
  const openDirection: BookOpenDirection =
    params.layout.openDirection ??
    (params.layout.bindingStyle === "thread" ? "right" : "left");

  const marginsMm = resolveCanonicalPageMarginsMm({
    pageMarginsMm: params.layout.pageMarginsMm,
    headerStyle,
    bindingStyle: params.layout.bindingStyle,
  });
  const edgeMm = resolveMirroredPageEdgeMarginsMm({
    margins: marginsMm,
    headerStyle,
    openDirection,
    banxinSide: params.banxinSide,
  });

  const trimW = mmToPtExact(params.trimWidthMm);
  const trimH = mmToPtExact(params.trimHeightMm);
  const mL = mmToPtExact(edgeMm.leftMm);
  const mR = mmToPtExact(edgeMm.rightMm);
  const mT = mmToPtExact(edgeMm.topMm);
  const mB = mmToPtExact(edgeMm.bottomMm);

  const frame = {
    x: params.originPt.x + mL,
    y: params.originPt.y + mT,
    w: Math.max(40, trimW - mL - mR),
    h: Math.max(40, trimH - mT - mB),
  };

  if (headerStyle === "none" || headerStyle === "style_3") {
    const padPt =
      headerStyle === "style_3"
        ? mmToPtExact(4.5)
        : params.layout.borderStyle && params.layout.borderStyle !== "none"
          ? mmToPtExact(4)
          : 0;
    const headerStripPt = headerStyle === "style_3" ? mmToPtExact(10) : 0;
    const footerStripPt = headerStyle === "style_3" ? mmToPtExact(8) : 0;
    const inner = {
      x: frame.x + padPt,
      y: frame.y + padPt,
      w: Math.max(40, frame.w - padPt * 2),
      h: Math.max(40, frame.h - padPt * 2),
    };
    const content = {
      x: inner.x,
      y: inner.y + headerStripPt,
      w: inner.w,
      h: Math.max(40, inner.h - headerStripPt - footerStripPt),
    };
    return {
      frame,
      inner,
      rail: null,
      content,
      railOnLeft: params.banxinSide === "left",
      isTongziCenter: false,
    };
  }

  const isTongziCenter = headerStyle === "tongzi_center";
  const isSplitTongzi = headerStyle === "tongzi" || isTongziCenter;
  const effectiveSide: BanxinRailSide = isTongziCenter
    ? params.banxinSide === "left"
      ? "right"
      : "left"
    : params.banxinSide;
  const railOnLeft = effectiveSide === "left";

  const innerInsetPt = mmToPtExact(1.8);
  const inner = {
    x: frame.x + innerInsetPt,
    y: frame.y + innerInsetPt,
    w: Math.max(20, frame.w - innerInsetPt * 2),
    h: Math.max(20, frame.h - innerInsetPt * 2),
  };

  const railWidthPt = isSplitTongzi ? trimW * 0.044 : trimW * 0.064;
  const railX = railOnLeft ? inner.x : inner.x + inner.w - railWidthPt;
  const rail = {
    x: railX,
    y: inner.y,
    w: railWidthPt,
    h: inner.h,
  };

  const contentPadPt = trimW * 0.022;
  const contentX = railOnLeft
    ? rail.x + rail.w + contentPadPt
    : inner.x + contentPadPt;
  const content = {
    x: contentX,
    y: inner.y + contentPadPt,
    w: Math.max(20, inner.w - railWidthPt - contentPadPt * 2),
    h: Math.max(20, inner.h - contentPadPt * 2),
  };

  return {
    frame,
    inner,
    rail,
    content,
    railOnLeft,
    isTongziCenter,
  };
}

function toSnapshotMm(
  pageNo: number,
  side: BanxinRailSide,
  trimWidthMm: number,
  trimHeightMm: number,
  chrome: VectorChromeBoxPt,
  originPt: { x: number; y: number },
): PageBoxSnapshotMm {
  const rel = (r: { x: number; y: number; w: number; h: number }) => ({
    x: ptToMm(r.x - originPt.x),
    y: ptToMm(r.y - originPt.y),
    w: ptToMm(r.w),
    h: ptToMm(r.h),
  });
  return {
    pageNo,
    side,
    trimWidthMm,
    trimHeightMm,
    frameRectMm: rel(chrome.frame),
    innerRectMm: rel(chrome.inner),
    railRectMm: chrome.rail ? rel(chrome.rail) : null,
    contentBoxMm: rel(chrome.content),
  };
}

function applyResolvedFont(
  doc: PDFKit.PDFDocument,
  font: ResolvedPrintFont,
): void {
  if (font.family) {
    doc.font(font.path, font.family);
  } else {
    doc.font(font.path);
  }
}

function drawVerticalChars(
  doc: PDFKit.PDFDocument,
  text: string,
  centerX: number,
  startY: number,
  fontSizePt: number,
  maxHeightPt: number,
): void {
  const chars = Array.from(text.trim());
  if (chars.length === 0) return;
  const step = Math.min(fontSizePt * 1.18, maxHeightPt / chars.length);
  const actualSize = Math.max(6, Math.min(fontSizePt, step * 0.92));
  doc.fontSize(actualSize);
  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i];
    const w = doc.widthOfString(ch);
    doc.text(ch, centerX - w / 2, startY + i * step, {
      lineBreak: false,
    });
  }
}

function drawFishtail(
  doc: PDFKit.PDFDocument,
  x: number,
  y: number,
  w: number,
  h: number,
  isWhite: boolean,
): void {
  doc.save();
  doc
    .moveTo(x, y)
    .lineTo(x + w, y)
    .lineTo(x + w, y + h)
    .lineTo(x + w / 2, y + h * 0.65)
    .lineTo(x, y + h)
    .closePath();
  if (isWhite) {
    doc
      .lineWidth(0.75)
      .strokeColor([...PRINT_CMYK_PALETTE.inkBlack])
      .stroke();
  } else {
    doc.fillColor([...PRINT_CMYK_PALETTE.inkBlack]).fill();
  }
  doc.restore();
}

function drawPageChrome(
  doc: PDFKit.PDFDocument,
  chrome: VectorChromeBoxPt,
  page: PrintCompiledPageInput,
  input: PrintBookRenderInput,
  bodyFont: ResolvedPrintFont,
  headingFont: ResolvedPrintFont,
): void {
  const headerStyle = input.layout.headerStyle ?? "style_1";
  const borderStyle = input.layout.borderStyle ?? "double_line";
  const isRedBorder = borderStyle === "ornate_red" || borderStyle === "red";
  const frameColor = isRedBorder
    ? PRINT_CMYK_PALETTE.vermilionSeal
    : PRINT_CMYK_PALETTE.inkBlack;

  doc.save();
  doc.strokeColor([...frameColor]);
  doc.fillColor([...PRINT_CMYK_PALETTE.inkBlack]);

  if (headerStyle === "style_3") {
    const topRuleY = chrome.inner.y + mmToPtExact(6.5);
    const botRuleY = chrome.inner.y + chrome.inner.h - mmToPtExact(5.5);
    doc
      .lineWidth(0.6)
      .moveTo(chrome.inner.x, topRuleY)
      .lineTo(chrome.inner.x + chrome.inner.w, topRuleY)
      .stroke();
    doc
      .lineWidth(0.5)
      .moveTo(chrome.inner.x, botRuleY)
      .lineTo(chrome.inner.x + chrome.inner.w, botRuleY)
      .stroke();

    applyResolvedFont(doc, bodyFont);
    const headerTitle = page.headerTitle || input.bookName;
    if (input.layout.showHeaderName !== false && headerTitle) {
      doc.fontSize(9.5).text(headerTitle, chrome.inner.x, chrome.inner.y, {
        width: chrome.inner.w,
        align: chrome.railOnLeft ? "left" : "right",
        lineBreak: false,
      });
    }
    doc
      .fontSize(8.8)
      .text(String(page.pageNo), chrome.inner.x, botRuleY + mmToPtExact(1.2), {
        width: chrome.inner.w,
        align: "center",
        lineBreak: false,
      });
    doc.restore();
    return;
  }

  if (headerStyle === "none") {
    if (borderStyle !== "none") {
      doc
        .lineWidth(1.2)
        .rect(chrome.frame.x, chrome.frame.y, chrome.frame.w, chrome.frame.h)
        .stroke();
    }
    doc.restore();
    return;
  }

  // Classical / Modern Banxin double-line frame in strict K100 (or fixed vermilion)
  doc
    .lineWidth(1.5)
    .rect(chrome.frame.x, chrome.frame.y, chrome.frame.w, chrome.frame.h)
    .stroke();
  doc
    .lineWidth(0.6)
    .rect(chrome.inner.x, chrome.inner.y, chrome.inner.w, chrome.inner.h)
    .stroke();

  if (chrome.rail) {
    const rail = chrome.rail;
    const dividerX = chrome.railOnLeft ? rail.x + rail.w : rail.x;
    doc
      .lineWidth(0.6)
      .moveTo(dividerX, rail.y)
      .lineTo(dividerX, rail.y + rail.h)
      .stroke();

    const isWhiteFishtail =
      headerStyle === "style_1" && input.layout.fishtailStyle === "white";
    const upperFishY = rail.y + rail.h * 0.24;
    const lowerFishY = rail.y + rail.h * 0.72;
    const fishH = Math.min(14, rail.w * 0.65);

    drawFishtail(
      doc,
      rail.x + 1,
      upperFishY,
      rail.w - 2,
      fishH,
      isWhiteFishtail,
    );
    if (headerStyle === "style_2" || headerStyle === "classical_3") {
      drawFishtail(doc, rail.x + 1, lowerFishY, rail.w - 2, fishH, false);
    }

    const railCenterX = rail.x + rail.w / 2;
    const headerTitle = page.headerTitle || input.bookName;
    if (input.layout.showHeaderName !== false && headerTitle) {
      applyResolvedFont(doc, headingFont);
      drawVerticalChars(
        doc,
        headerTitle,
        railCenterX,
        rail.y + 6,
        Math.min(11, rail.w * 0.55),
        upperFishY - rail.y - 12,
      );
    }

    const midText = [
      input.volumeNo?.trim(),
      page.banxinTitle || page.chapterTitle || page.title,
    ]
      .filter(Boolean)
      .join(" ");
    if (midText) {
      applyResolvedFont(doc, bodyFont);
      drawVerticalChars(
        doc,
        midText,
        railCenterX,
        upperFishY + fishH + 8,
        Math.min(10, rail.w * 0.5),
        lowerFishY - (upperFishY + fishH) - 16,
      );
    }

    applyResolvedFont(doc, bodyFont);
    const hall = page.hallName || input.hallName || "";
    const footerStr =
      input.layout.showHallName !== false && hall
        ? `${hall} ${page.pageNo}`
        : String(page.pageNo);
    drawVerticalChars(
      doc,
      footerStr,
      railCenterX,
      lowerFishY + fishH + 6,
      Math.min(9.5, rail.w * 0.48),
      rail.y + rail.h - (lowerFishY + fishH) - 10,
    );
  }

  doc.restore();
}

function drawCoverPage(
  doc: PDFKit.PDFDocument,
  boxSpec: PrintPageBoxSpec,
  input: PrintBookRenderInput,
  headingFont: ResolvedPrintFont,
  bodyFont: ResolvedPrintFont,
  coverPhoto: Buffer | null,
): void {
  const [bL, bB, bR, bT] = boxSpec.bleedBoxPt;
  const bleedW = bR - bL;
  const bleedH = bT - bB;
  const trimX = boxSpec.trimOriginPt.x;
  const trimY = boxSpec.trimOriginPt.y;
  const trimW = mmToPtExact(boxSpec.trimWidthMm);
  const trimH = mmToPtExact(boxSpec.trimHeightMm);

  // Full-bleed paper tint extending all the way to BleedBox edges (ADR-0152 §4)
  doc.save();
  doc
    .fillColor([...PRINT_CMYK_PALETTE.subtleTint])
    .rect(bL, bB, bleedW, bleedH)
    .fill();

  if (coverPhoto) {
    doc.image(coverPhoto, bL, bB, { width: bleedW, height: bleedH });
  }

  // Traditional title slip (题签) anchored to TrimBox
  const slipW = mmToPtExact(36);
  const slipH = mmToPtExact(155);
  const slipX = trimX + trimW - mmToPtExact(54);
  const slipY = trimY + mmToPtExact(32);

  doc
    .fillColor([...PRINT_CMYK_PALETTE.paperWhite])
    .rect(slipX, slipY, slipW, slipH)
    .fill();
  doc
    .lineWidth(1.2)
    .strokeColor([...PRINT_CMYK_PALETTE.inkBlack])
    .rect(slipX, slipY, slipW, slipH)
    .stroke();
  doc
    .lineWidth(0.5)
    .strokeColor([...PRINT_CMYK_PALETTE.ochreAccent])
    .rect(slipX + 3, slipY + 3, slipW - 6, slipH - 6)
    .stroke();

  doc.fillColor([...PRINT_CMYK_PALETTE.inkBlack]);
  applyResolvedFont(doc, headingFont);
  drawVerticalChars(
    doc,
    input.bookName,
    slipX + slipW / 2,
    slipY + 14,
    22,
    slipH - 28,
  );

  if (input.volumeNo) {
    applyResolvedFont(doc, bodyFont);
    drawVerticalChars(
      doc,
      input.volumeNo,
      slipX - mmToPtExact(10),
      slipY + 24,
      13,
      mmToPtExact(70),
    );
  }

  // Vermilion hall seal (朱红堂号方印 C0 M88 Y85 K15)
  if (input.hallName) {
    const sealSize = mmToPtExact(16);
    const sealX = trimX + mmToPtExact(34);
    const sealY = trimY + trimH - mmToPtExact(50);
    doc
      .lineWidth(1.2)
      .strokeColor([...PRINT_CMYK_PALETTE.vermilionSeal])
      .rect(sealX, sealY, sealSize, sealSize)
      .stroke();
    doc.fillColor([...PRINT_CMYK_PALETTE.vermilionSeal]);
    applyResolvedFont(doc, headingFont);
    doc.fontSize(9.5).text(input.hallName, sealX + 2, sealY + 4, {
      width: sealSize - 4,
      align: "center",
    });
  }

  doc.restore();
}

function drawBackCoverPage(
  doc: PDFKit.PDFDocument,
  boxSpec: PrintPageBoxSpec,
  input: PrintBookRenderInput,
  bodyFont: ResolvedPrintFont,
): void {
  const [bL, bB, bR, bT] = boxSpec.bleedBoxPt;
  const trimX = boxSpec.trimOriginPt.x;
  const trimY = boxSpec.trimOriginPt.y;
  const trimW = mmToPtExact(boxSpec.trimWidthMm);
  const trimH = mmToPtExact(boxSpec.trimHeightMm);

  doc.save();
  doc
    .fillColor([...PRINT_CMYK_PALETTE.subtleTint])
    .rect(bL, bB, bR - bL, bT - bB)
    .fill();
  doc.fillColor([...PRINT_CMYK_PALETTE.inkBlack]);
  applyResolvedFont(doc, bodyFont);
  doc
    .fontSize(10)
    .text(input.bookName, trimX, trimY + trimH - mmToPtExact(28), {
      width: trimW,
      align: "center",
      lineBreak: false,
    });
  doc.restore();
}

function drawTocBody(
  doc: PDFKit.PDFDocument,
  box: { x: number; y: number; w: number; h: number },
  page: PrintCompiledPageInput,
  headingFont: ResolvedPrintFont,
  bodyFont: ResolvedPrintFont,
): void {
  doc.save();
  doc.fillColor([...PRINT_CMYK_PALETTE.inkBlack]);
  applyResolvedFont(doc, headingFont);
  doc.fontSize(18).text(page.title || "目 录", box.x, box.y, {
    width: box.w,
    align: "center",
  });

  let cursorY = box.y + 32;
  applyResolvedFont(doc, bodyFont);
  const entries = page.tocEntries ?? [];
  for (const item of entries) {
    if (cursorY > box.y + box.h - 16) break;
    const indent = (item.level ?? 1) > 1 ? 14 : 0;
    const fontSize = (item.level ?? 1) > 1 ? 11 : 12.5;
    doc.fontSize(fontSize);
    const label = item.sectionLabel
      ? `${item.sectionLabel}  ${item.title}`
      : item.title;
    doc.text(label, box.x + indent, cursorY, {
      width: box.w - indent - 38,
      lineBreak: false,
    });
    doc.text(String(item.pageNo), box.x + box.w - 34, cursorY, {
      width: 34,
      align: "right",
      lineBreak: false,
    });
    cursorY += fontSize * 1.65;
  }
  doc.restore();
}

function drawArticleBody(
  doc: PDFKit.PDFDocument,
  box: { x: number; y: number; w: number; h: number },
  page: PrintCompiledPageInput,
  headingFont: ResolvedPrintFont,
  bodyFont: ResolvedPrintFont,
): void {
  doc.save();
  doc.fillColor([...PRINT_CMYK_PALETTE.inkBlack]);
  let cursorY = box.y;

  if (page.title) {
    applyResolvedFont(doc, headingFont);
    doc.fontSize(18).text(page.title, box.x, cursorY, {
      width: box.w,
      align: "center",
    });
    cursorY = doc.y + 10;
  }
  if (page.author) {
    applyResolvedFont(doc, bodyFont);
    doc.fontSize(11).text(page.author, box.x, cursorY, {
      width: box.w,
      align: "center",
    });
    cursorY = doc.y + 10;
  }

  applyResolvedFont(doc, bodyFont);
  const paragraphs = stripHtmlToParagraphs(page.contentHtml);
  for (const para of paragraphs) {
    if (cursorY >= box.y + box.h - 14) break;
    doc.fontSize(12.5).text(para, box.x, cursorY, {
      width: box.w,
      height: Math.max(14, box.y + box.h - cursorY),
      indent: 25,
      lineGap: 5,
    });
    cursorY = doc.y + 6;
  }
  doc.restore();
}

async function drawLineageTableBody(
  doc: PDFKit.PDFDocument,
  box: { x: number; y: number; w: number; h: number },
  page: PrintCompiledPageInput,
  headingFont: ResolvedPrintFont,
  bodyFont: ResolvedPrintFont,
  resolveImageBytes?: (url: string) => Promise<Buffer | null>,
  fontsDir?: string,
): Promise<void> {
  doc.save();
  doc.fillColor([...PRINT_CMYK_PALETTE.inkBlack]);
  doc.strokeColor([...PRINT_CMYK_PALETTE.inkBlack]);

  const entries = page.lineageEntries ?? [];
  const cursorY = box.y;
  const colCount = 2;
  const colGap = mmToPtExact(4);
  const colW = (box.w - colGap * (colCount - 1)) / colCount;
  const rowH = mmToPtExact(30);

  // Draw vertical column divider rail in strict K100
  doc
    .lineWidth(0.5)
    .moveTo(box.x + colW + colGap / 2, box.y)
    .lineTo(box.x + colW + colGap / 2, box.y + box.h)
    .stroke();

  for (let idx = 0; idx < entries.length; idx += 1) {
    const entry = entries[idx];
    const col = idx % colCount;
    const row = Math.floor(idx / colCount);
    const cellX = box.x + col * (colW + colGap);
    const cellY = cursorY + row * rowH;
    if (cellY + rowH > box.y + box.h) break;

    let textOffsetX = 0;
    if (entry.avatarUrl && resolveImageBytes) {
      const rawBytes = await resolveImageBytes(entry.avatarUrl);
      if (rawBytes) {
        const photoSizePt = mmToPtExact(16);
        const targetPx = Math.round((16 / 25.4) * 300);
        const cmyk = await convertImageToPrintCmykJpeg(rawBytes, {
          targetWidthPx: targetPx,
          targetHeightPx: targetPx,
          fontsDir,
        });
        doc.image(cmyk.jpegBuffer, cellX + 2, cellY + 4, {
          width: photoSizePt,
          height: photoSizePt,
        });
        textOffsetX = photoSizePt + 6;
      }
    }

    applyResolvedFont(doc, headingFont);
    doc
      .fontSize(12)
      .text(
        `第${entry.generation}世  ${entry.name}`,
        cellX + textOffsetX,
        cellY + 4,
        {
          width: colW - textOffsetX - 4,
          lineBreak: false,
        },
      );

    applyResolvedFont(doc, bodyFont);
    const metaParts = [
      entry.fatherName ? `父：${entry.fatherName}` : "",
      entry.spousesText ? `配：${entry.spousesText}` : "",
      entry.summaryText ?? "",
    ].filter(Boolean);
    if (metaParts.length > 0) {
      doc
        .fontSize(10)
        .text(metaParts.join("  "), cellX + textOffsetX, cellY + 20, {
          width: colW - textOffsetX - 4,
          height: rowH - 24,
          lineGap: 2,
        });
    }

    doc
      .lineWidth(0.4)
      .strokeColor([...PRINT_CMYK_PALETTE.mutedRule])
      .moveTo(cellX, cellY + rowH - 2)
      .lineTo(cellX + colW, cellY + rowH - 2)
      .stroke();
  }
  doc.restore();
}

function drawLineageTreeBody(
  doc: PDFKit.PDFDocument,
  box: { x: number; y: number; w: number; h: number },
  page: PrintCompiledPageInput,
  headingFont: ResolvedPrintFont,
  bodyFont: ResolvedPrintFont,
): void {
  doc.save();
  doc.fillColor([...PRINT_CMYK_PALETTE.inkBlack]);
  doc.strokeColor([...PRINT_CMYK_PALETTE.inkBlack]);

  const persons = page.treePersons ?? [];
  const generations = Array.from(
    new Set(persons.map((p) => p.generation)),
  ).sort((a, b) => a - b);
  const genCount = Math.max(1, generations.length);
  const bandH = box.h / genCount;

  const nodeCoords = new Map<
    string,
    { cx: number; topY: number; botY: number }
  >();

  generations.forEach((gen, gIdx) => {
    const bandY = box.y + gIdx * bandH;
    const genPersons = persons.filter((p) => p.generation === gen);
    const slotW = box.w / Math.max(1, genPersons.length);

    applyResolvedFont(doc, headingFont);
    doc
      .fontSize(9.5)
      .text(`第${gen}世`, box.x, bandY + 4, { lineBreak: false });

    genPersons.forEach((person, pIdx) => {
      const nodeW = Math.min(mmToPtExact(24), slotW - 8);
      const nodeH = mmToPtExact(12);
      const nx = box.x + pIdx * slotW + (slotW - nodeW) / 2;
      const ny = bandY + Math.min(20, (bandH - nodeH) / 2);

      doc.lineWidth(0.6).rect(nx, ny, nodeW, nodeH).stroke();
      applyResolvedFont(doc, bodyFont);
      doc.fontSize(10.5).text(person.name, nx + 2, ny + 3, {
        width: nodeW - 4,
        align: "center",
        lineBreak: false,
      });

      nodeCoords.set(person.id, {
        cx: nx + nodeW / 2,
        topY: ny,
        botY: ny + nodeH,
      });
    });
  });

  // Orthogonal lineage connectors in strict K100
  doc.lineWidth(0.6).strokeColor([...PRINT_CMYK_PALETTE.inkBlack]);
  for (const person of persons) {
    if (!person.fatherId) continue;
    const parent = nodeCoords.get(person.fatherId);
    const child = nodeCoords.get(person.id);
    if (!parent || !child) continue;
    const midY = (parent.botY + child.topY) / 2;
    doc
      .moveTo(parent.cx, parent.botY)
      .lineTo(parent.cx, midY)
      .lineTo(child.cx, midY)
      .lineTo(child.cx, child.topY)
      .stroke();
  }
  doc.restore();
}

function drawIndexBody(
  doc: PDFKit.PDFDocument,
  box: { x: number; y: number; w: number; h: number },
  page: PrintCompiledPageInput,
  headingFont: ResolvedPrintFont,
  bodyFont: ResolvedPrintFont,
): void {
  doc.save();
  doc.fillColor([...PRINT_CMYK_PALETTE.inkBlack]);
  applyResolvedFont(doc, headingFont);
  doc.fontSize(16).text(page.title || "人名索引", box.x, box.y, {
    width: box.w,
    align: "center",
  });

  const rows = page.indexRows ?? [];
  const cols = 3;
  const gap = mmToPtExact(4);
  const colW = (box.w - gap * (cols - 1)) / cols;
  const startY = box.y + 28;
  const lineH = 16;
  const rowsPerCol = Math.max(1, Math.floor((box.h - 28) / lineH));

  applyResolvedFont(doc, bodyFont);
  doc.fontSize(10);
  rows.forEach((row, i) => {
    const colIdx = Math.floor(i / rowsPerCol);
    if (colIdx >= cols) return;
    const rowIdx = i % rowsPerCol;
    const x = box.x + colIdx * (colW + gap);
    const y = startY + rowIdx * lineH;
    const label = row.generation
      ? `${row.name}（${row.generation}世）`
      : row.name;
    doc.text(label, x, y, { width: colW - 24, lineBreak: false });
    if (row.targetPageNo != null) {
      doc.text(String(row.targetPageNo), x + colW - 22, y, {
        width: 22,
        align: "right",
        lineBreak: false,
      });
    }
  });
  doc.restore();
}

/**
 * Renders a Print-Ready PDF/X-4 CMYK vector book PDF (ADR-0152):
 * - PDF 1.6 with embedded Japan Color 2001 Coated OutputIntent
 * - Strict K100 single-black (`0 0 0 1 scn / SCN`) for all text, frames, rules & fishtails
 * - Fixed CMYK recipes for vermilion seals & ochre accents
 * - 300 DPI 4-channel CMYK JPEG conversion for all embedded images (zero `/DeviceRGB`)
 * - 3 mm full-book bleed with explicit `/MediaBox`, `/BleedBox`, `/TrimBox` & optional crop marks
 * - Built-in `<= 0.5 mm` spread alignment & bleed precision self-audit
 */
export async function renderPrintReadyBookPdf(
  input: PrintBookRenderInput,
): Promise<PrintBookRenderResult> {
  const { widthMm, heightMm } = resolvePaperDimensionsMm(
    input.layout.paperSize,
  );
  const boxSpec = resolvePrintPageBoxes({
    trimWidthMm: widthMm,
    trimHeightMm: heightMm,
    bleedMm: input.bleedMm ?? DEFAULT_PRINT_BLEED_MM,
    includeCropMarks: input.includeCropMarks ?? false,
  });

  const mapFontFamilyToRole = (
    family: string | undefined,
    fallback: PrintFontRole,
  ): PrintFontRole => {
    switch (family) {
      case "qijic":
        return "qijic";
      case "song":
        return "song";
      case "hei":
        return "hei";
      case "kai":
        return "kai";
      case "fangsong":
        return "fangsong";
      case "mashanzheng":
      case "calligraphy":
        return "calligraphy";
      default:
        return fallback;
    }
  };

  const bodyRole = mapFontFamilyToRole(input.layout.fontFamily, "song");
  const coverTitleRole = mapFontFamilyToRole(
    input.layout.publishingMeta?.fieldStyles?.["cover.title"]?.fontFamily,
    "qijic",
  );
  const bodyFont = resolvePrintFont(bodyRole, input.fontsDir);
  const headingFont = resolvePrintFont("hei", input.fontsDir);
  const coverTitleFont = resolvePrintFont(coverTitleRole, input.fontsDir);
  const iccProfile = resolveCmykIccProfile(input.fontsDir);

  const doc = new PDFDocument({
    pdfVersion: "1.6",
    autoFirstPage: false,
    compress: true,
    info: {
      Title: input.bookName,
      Creator: "Yunpu Print-Ready Vector Engine (ADR-0152)",
      Producer: "Yunpu Book Engine + PDFKit",
    },
  });

  const chunks: Buffer[] = [];
  doc.on("data", (chunk: Buffer) => chunks.push(chunk));
  const finished = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  attachPdfX4OutputIntent(doc, iccProfile.bytes, input.bookName);

  const openDirection: BookOpenDirection =
    input.layout.openDirection ??
    (input.layout.bindingStyle === "thread" ? "right" : "left");

  const pagesToRender: PrintCompiledPageInput[] =
    input.pages.length > 0
      ? input.pages
      : [{ pageNo: 1, kind: "cover", title: input.bookName }];

  const imageCache = new Map<string, Buffer | null>();
  const safeResolveImageBytes = input.resolveImageBytes
    ? async (url: string): Promise<Buffer | null> => {
        if (imageCache.has(url)) {
          return imageCache.get(url) ?? null;
        }
        try {
          const bytes = await input.resolveImageBytes?.(url);
          const resolved = bytes ?? null;
          imageCache.set(url, resolved);
          return resolved;
        } catch {
          imageCache.set(url, null);
          return null;
        }
      }
    : undefined;

  const snapshots: Array<{
    snap: PageBoxSnapshotMm;
    isTongziCenter: boolean;
  }> = [];

  for (const page of pagesToRender) {
    doc.addPage({
      size: [boxSpec.mediaWidthPt, boxSpec.mediaHeightPt],
      margins: { top: 0, bottom: 0, left: 0, right: 0 },
    });

    // Explicitly initialize DeviceCMYK K100 before any drawing so PDFKit never
    // leaves a default DeviceGray/DeviceRGB graphics state.
    doc.fillColor([...PRINT_CMYK_PALETTE.inkBlack]);
    doc.strokeColor([...PRINT_CMYK_PALETTE.inkBlack]);

    applyPrintPageBoxes(doc, boxSpec);

    if (page.kind === "cover") {
      let coverPhoto: Buffer | null = null;
      if (page.coverImageUrl && safeResolveImageBytes) {
        const raw = await safeResolveImageBytes(page.coverImageUrl);
        if (raw) {
          const cmyk = await convertImageToPrintCmykJpeg(raw, {
            targetWidthPx: Math.round(
              ((boxSpec.trimWidthMm + boxSpec.bleedMm * 2) / 25.4) * 300,
            ),
            targetHeightPx: Math.round(
              ((boxSpec.trimHeightMm + boxSpec.bleedMm * 2) / 25.4) * 300,
            ),
            fontsDir: input.fontsDir,
          });
          coverPhoto = cmyk.jpegBuffer;
        }
      }
      drawCoverPage(doc, boxSpec, input, coverTitleFont, bodyFont, coverPhoto);
      continue;
    }

    if (page.kind === "back_cover") {
      drawBackCoverPage(doc, boxSpec, input, bodyFont);
      continue;
    }

    if (page.kind === "blank") {
      continue;
    }

    const banxinSide = resolveBanxinSideForPage(page.pageNo, openDirection);
    const chrome = resolveVectorChromePt({
      trimWidthMm: widthMm,
      trimHeightMm: heightMm,
      layout: input.layout,
      banxinSide,
      originPt: boxSpec.trimOriginPt,
    });

    snapshots.push({
      snap: toSnapshotMm(
        page.pageNo,
        banxinSide,
        widthMm,
        heightMm,
        chrome,
        boxSpec.trimOriginPt,
      ),
      isTongziCenter: chrome.isTongziCenter,
    });

    drawPageChrome(doc, chrome, page, input, bodyFont, headingFont);

    switch (page.kind) {
      case "toc":
        drawTocBody(doc, chrome.content, page, headingFont, bodyFont);
        break;
      case "article":
        drawArticleBody(doc, chrome.content, page, headingFont, bodyFont);
        break;
      case "lineage_table":
        await drawLineageTableBody(
          doc,
          chrome.content,
          page,
          headingFont,
          bodyFont,
          safeResolveImageBytes,
          input.fontsDir,
        );
        break;
      case "lineage_tree":
        drawLineageTreeBody(doc, chrome.content, page, headingFont, bodyFont);
        break;
      case "lineage_index":
        drawIndexBody(doc, chrome.content, page, headingFont, bodyFont);
        break;
      default:
        drawArticleBody(doc, chrome.content, page, headingFont, bodyFont);
        break;
    }
  }

  doc.end();
  const pdfBuffer = await finished;

  const bleedAudit = auditPrintBoxBleed(
    boxSpec,
    input.bleedMm ?? DEFAULT_PRINT_BLEED_MM,
  );

  // Pair all left/right snapshots across the book into facing spreads for alignment auditing
  const spreadAlignmentAudits: AlignmentAuditReport[] = [];
  const leftSnaps = snapshots.filter((s) => s.snap.side === "left");
  const rightSnaps = snapshots.filter((s) => s.snap.side === "right");
  const pairCount = Math.min(leftSnaps.length, rightSnaps.length);
  for (let i = 0; i < pairCount; i += 1) {
    const leftSnap = leftSnaps[i];
    const rightSnap = rightSnaps[i];
    spreadAlignmentAudits.push(
      auditSpreadBanxinAlignment(leftSnap.snap, rightSnap.snap, {
        isTongziCenter: leftSnap.isTongziCenter || rightSnap.isTongziCenter,
      }),
    );
  }

  const fontsUsed = Array.from(new Set([bodyFont.path, headingFont.path]));

  return {
    pdfBuffer,
    pageCount: pagesToRender.length,
    boxSpec,
    bleedAudit,
    spreadAlignmentAudits,
    fontsUsed,
  };
}
