import type {
  BookEdition,
  BookLayoutConfig,
  BookRecord,
  CompiledPage,
} from '../types';
import { resolvePageBanxinSide, type BanxinSide } from './bookFlipReaderModel';
import { resolveBookLayoutOptions } from './bookLayoutPresets';
import {
  convertBookRecordScript,
  convertCompiledPageScript,
  loadBookScriptConverter,
} from './bookScriptConverter';
import {
  buildPageRenderScene,
  deriveFallbackTocEntries,
} from './bookPageScene';
import {
  articleBlocksToHtml,
  htmlToArticleBlocks,
  isUnnumberedFrontBackPage,
  PDF_HEADING_FONT_STACK,
  PDF_TYPOGRAPHY_PT,
  resolvePaperDimensionsMm,
  type ArticleBlock as PdfArticleBlock,
} from './bookTypesettingEngine';
import {
  drawArticlePage,
  paginateArticlePagesForPdf,
  preloadArticleImageAspectRatios,
  splitArticleBlocksToFitCanvas,
  warmArticleFonts,
} from './pdfArticleRenderer';
import { drawTocPage } from './pdfTocRenderer';
import {
  buildPdfDocument,
  dataUrlToBytes,
  mmToPt,
  type PdfJpegPageInput,
  type PdfOutlineItem,
} from './pdfBinaryWriter';
import { toChineseGenerationLabel } from './pdfCanvasPrimitives';
import { drawPageChrome } from './pdfChromeRenderer';
import {
  drawBackCoverPage,
  drawCopyrightPage,
  drawCoverPage,
  drawTitlePage,
  warmFrontMatterFonts,
} from './pdfFrontMatterRenderer';
import {
  drawLineageIndexPage,
  drawLineageTablePage,
  drawLineageTreePage,
} from './pdfLineageRenderer';

export {
  articleBlocksToHtml,
  htmlToArticleBlocks,
  PDF_HEADING_FONT_STACK,
  PDF_TYPOGRAPHY_PT,
  resolvePaperDimensionsMm,
  splitArticleBlocksToFitCanvas,
  toChineseGenerationLabel,
  type PdfArticleBlock,
};

export interface BookPdfGenerationOptions {
  mode?: 'proof' | 'print';
  resolvedHall?: string;
  /** 可选覆盖 PDF 元数据标题（独立排印切片场景） */
  documentTitle?: string;
  /** 可选覆盖版式快照（默认取 book.layoutConfig） */
  layoutSnapshot?: BookLayoutConfig;
  /** 可选覆盖纸张尺寸（默认取 layout.paperSize） */
  paperSize?: BookLayoutConfig['paperSize'];
  onProgress?: (current: number, total: number) => void;
  signal?: AbortSignal;
}

export interface BookPdfGenerationResult {
  blob: Blob;
  bytes: Uint8Array;
  pageCount: number;
  widthMm: number;
  heightMm: number;
}

async function renderCompiledPageToCanvas(
  canvas: HTMLCanvasElement,
  page: CompiledPage,
  book: BookRecord,
  layout: BookLayoutConfig,
  resolvedHall: string,
  mode: 'proof' | 'print',
  banxinSide?: BanxinSide,
  allPages: CompiledPage[] = [],
): Promise<void> {
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('当前浏览器不支持 Canvas 2D 渲染，无法生成 PDF');
  }
  const w = canvas.width;
  const h = canvas.height;
  const paperBg = '#ffffff';

  if (
    page.type === 'cover_inside' ||
    page.type === 'back_cover_inside' ||
    page.type === 'blank_spacer'
  ) {
    ctx.fillStyle = paperBg;
    ctx.fillRect(0, 0, w, h);
    return;
  }
  if (page.type === 'cover') {
    drawCoverPage(ctx, w, h, page, book, resolvedHall);
    return;
  }
  if (page.type === 'title_page') {
    await drawTitlePage(ctx, w, h, page, book, resolvedHall);
    return;
  }
  if (page.type === 'copyright') {
    await drawCopyrightPage(ctx, w, h, page, book, resolvedHall);
    return;
  }
  if (page.type === 'back_cover') {
    drawBackCoverPage(ctx, w, h, page, book);
    return;
  }

  const pxPerMm = mode === 'print' ? 7 : 5.5;
  const box = drawPageChrome(
    ctx,
    w,
    h,
    page,
    book,
    layout,
    resolvedHall,
    paperBg,
    pxPerMm,
    banxinSide,
  );
  const scene = buildPageRenderScene({
    page,
    book,
    layout,
    resolvedHall,
    banxinSide,
    allPages,
  });

  switch (scene.body.kind) {
    case 'toc':
      drawTocPage(ctx, box, scene.body, layout, pxPerMm);
      break;
    case 'lineage_index':
      drawLineageIndexPage(ctx, box, scene.body, layout, pxPerMm);
      break;
    case 'lineage_tree':
      drawLineageTreePage(ctx, box, scene.body, layout, pxPerMm);
      break;
    case 'lineage_table':
      drawLineageTablePage(ctx, box, scene.body, layout, pxPerMm);
      break;
    case 'article':
    default:
      await drawArticlePage(ctx, box, scene.body, layout, pxPerMm);
      break;
  }
}

/**
 * 统一排印切片 PDF 出口（ADR-0135）：
 * 封面、谱文、谱系与整本谱书均将 `CompiledPage[]` 传入此函数生成标准多页 `.pdf`。
 */
export async function generateCompiledPagesPdfBlob(
  book: BookRecord,
  inputPages: CompiledPage[],
  options: BookPdfGenerationOptions = {},
): Promise<BookPdfGenerationResult> {
  const mode = options.mode ?? 'proof';
  const layout = options.layoutSnapshot ?? book.layoutConfig;
  const { widthMm, heightMm } = resolvePaperDimensionsMm(
    options.paperSize ?? layout.paperSize,
  );
  const widthPt = mmToPt(widthMm);
  const heightPt = mmToPt(heightMm);
  const pxPerMm = mode === 'print' ? 7 : 5.5;
  const pixelWidth = Math.round(widthMm * pxPerMm);
  const pixelHeight = Math.round(heightMm * pxPerMm);

  const convertScript = await loadBookScriptConverter(layout.scriptConversion);
  const effectiveBook = convertBookRecordScript(book, convertScript);
  const rawPages = (inputPages ?? []).map((p) =>
    convertCompiledPageScript(p, convertScript),
  );
  const pdfPages: PdfJpegPageInput[] = [];

  const canvas = document.createElement('canvas');
  canvas.width = pixelWidth;
  canvas.height = pixelHeight;

  const resolvedHall = convertScript(
    options.resolvedHall ?? effectiveBook.hallName ?? '',
  );
  const openDirection = resolveBookLayoutOptions(layout).openDirection;
  const jpegQuality = mode === 'print' ? 0.94 : 0.88;

  const [, , imageAspectRatios] = await Promise.all([
    warmFrontMatterFonts(effectiveBook, rawPages),
    warmArticleFonts(rawPages, layout),
    preloadArticleImageAspectRatios(rawPages),
  ]);

  const measureCtx = canvas.getContext('2d');
  const pages = measureCtx
    ? paginateArticlePagesForPdf(
        measureCtx,
        rawPages,
        layout,
        pixelWidth,
        pixelHeight,
        pxPerMm,
        imageAspectRatios,
      )
    : rawPages;
  const total = pages.length;

  for (let i = 0; i < total; i++) {
    if (options.signal?.aborted) {
      throw new DOMException('PDF 生成已取消', 'AbortError');
    }
    await renderCompiledPageToCanvas(
      canvas,
      pages[i],
      effectiveBook,
      layout,
      resolvedHall,
      mode,
      resolvePageBanxinSide(i, total, openDirection),
      pages,
    );
    const dataUrl = canvas.toDataURL('image/jpeg', jpegQuality);
    pdfPages.push({
      jpegBytes: dataUrlToBytes(dataUrl),
      pixelWidth,
      pixelHeight,
      widthPt,
      heightPt,
    });
    options.onProgress?.(i + 1, total);

    if (i % 4 === 3) {
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  const outlines: PdfOutlineItem[] = [];
  const pageIndexByNo = new Map<number, number>();
  pages.forEach((pg, idx) => {
    if (!isUnnumberedFrontBackPage(pg.type) || !pageIndexByNo.has(pg.pageNo)) {
      pageIndexByNo.set(pg.pageNo, idx);
    }
  });
  const coverIdx = pages.findIndex((pg) => pg.type === 'cover');
  if (coverIdx >= 0) {
    outlines.push({ title: '封面', pageIndex: coverIdx });
  }
  const firstTocIdx = pages.findIndex((pg) => pg.type === 'toc');
  if (firstTocIdx >= 0) {
    outlines.push({ title: '谱书总目', pageIndex: firstTocIdx });
  }
  const mergedTocEntries = pages
    .filter((pg) => pg.type === 'toc')
    .flatMap((pg) => pg.tocEntries ?? []);
  const outlineEntries =
    mergedTocEntries.length > 0
      ? mergedTocEntries
      : deriveFallbackTocEntries(pages);
  for (const entry of outlineEntries) {
    const idx = pageIndexByNo.get(entry.pageNo);
    if (idx !== undefined) {
      outlines.push({ title: entry.title, pageIndex: idx });
    }
  }

  const bytes = buildPdfDocument(pdfPages, {
    title:
      options.documentTitle ??
      `${book.bookName}${book.volumeNo ? ` ${book.volumeNo}` : ''}`,
    creator: '云谱修谱排版引擎',
    outlines,
  });
  const blob = new Blob([bytes.buffer as ArrayBuffer], {
    type: 'application/pdf',
  });

  return {
    blob,
    bytes,
    pageCount: total,
    widthMm,
    heightMm,
  };
}

/**
 * 根据前两步（目录编排 + 版式设置）编译出的谱书版本，生成标准多页 PDF 文档（ADR-0110 / ADR-0122 / ADR-0135）。
 */
export async function generateBookPdfBlob(
  book: BookRecord,
  edition: BookEdition,
  options: BookPdfGenerationOptions = {},
): Promise<BookPdfGenerationResult> {
  return generateCompiledPagesPdfBlob(book, edition.pages ?? [], {
    ...options,
    layoutSnapshot: options.layoutSnapshot ?? edition.layoutSnapshot,
    paperSize: options.paperSize ?? edition.paperSize,
  });
}
