import { resolveArticleEffectiveLayout } from './bookArticleLayoutOverride';
import {
  BOOK_DISPLAY_LIST_VERSION,
  type BookDisplayList,
  type DisplayListPage,
} from '@yunpu/book-engine';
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
  isUnnumberedBookPage,
  PDF_HEADING_FONT_STACK,
  PDF_TYPOGRAPHY_PT,
  resolvePaperDimensionsMm,
  type ArticleBlock as PdfArticleBlock,
} from './bookTypesettingEngine';
import { PRINT_PDF_PX_PER_MM } from './bookPdfPagination';
import {
  drawArticlePage,
  paginateArticlePagesForPdf,
  preloadArticleImageAspectRatios,
  splitArticleBlocksToFitCanvas,
  warmArticleFonts,
} from './pdfArticleRenderer';
import { drawCanvasPage } from './pdfCanvasPageRenderer';
import { drawTocPage } from './pdfTocRenderer';
import {
  compressDisplayListToBase64,
  RecordingDrawContext,
  type WebBookDrawContext,
} from './recordingDrawContext';
import {
  buildPdfDocument,
  dataUrlToBytes,
  mmToPt,
  type PdfJpegPageInput,
  type PdfOutlineItem,
} from './pdfBinaryWriter';
import { toChineseGenerationLabel } from './pdfCanvasPrimitives';
import { loadCachedGenerationPlaqueImage } from './pdfGenerationPlaque';
import { resolveBookCustomPageMarginTransform } from './bookTypesettingSpec';
import { drawPageChrome } from './pdfChromeRenderer';
import {
  isFrontMatterScenePageType,
  resolveFrontMatterScene,
} from './frontMatterScene';
import {
  renderFrontMatterPageToCanvas,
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

export async function renderCompiledPageToContext(
  ctx: WebBookDrawContext,
  w: number,
  h: number,
  page: CompiledPage,
  book: BookRecord,
  layout: BookLayoutConfig,
  resolvedHall: string,
  mode: 'proof' | 'print',
  banxinSide?: BanxinSide,
  allPages: CompiledPage[] = [],
): Promise<void> {
  const paperBg = '#ffffff';

  if (page.type === 'blank_spacer') {
    ctx.fillStyle = paperBg;
    ctx.fillRect(0, 0, w, h);
    return;
  }
  if (isFrontMatterScenePageType(page.type)) {
    const frontMatterScene = resolveFrontMatterScene({
      page,
      book,
      resolvedHall,
    });
    await renderFrontMatterPageToCanvas(ctx, w, h, frontMatterScene, { mode });
    return;
  }

  const pxPerMm = mode === 'print' ? PRINT_PDF_PX_PER_MM : 5.5;
  const marginTransform = resolveBookCustomPageMarginTransform(
    layout,
    banxinSide,
  );
  if (marginTransform) {
    ctx.fillStyle = paperBg;
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.translate?.(
      marginTransform.translateXMm * pxPerMm,
      marginTransform.translateYMm * pxPerMm,
    );
    ctx.scale?.(marginTransform.scale, marginTransform.scale);
  }
  try {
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
      pxPerMm,
    });

    switch (scene.body.kind) {
      case 'canvas_page':
        drawCanvasPage(ctx, box, scene.body, layout, pxPerMm);
        break;
      case 'toc':
        drawTocPage(ctx, box, scene.body, layout, pxPerMm);
        break;
      case 'lineage_index':
        drawLineageIndexPage(ctx, box, scene.body, layout, pxPerMm);
        break;
      case 'lineage_tree': {
        const plaqueBorderImage = await loadCachedGenerationPlaqueImage(
          scene.body.generationTitleBorderStyle,
        );
        drawLineageTreePage(
          ctx,
          box,
          scene.body,
          layout,
          pxPerMm,
          plaqueBorderImage,
        );
        break;
      }
      case 'lineage_table':
        await drawLineageTablePage(ctx, box, scene.body, layout, pxPerMm);
        break;
      case 'article':
      default:
        await drawArticlePage(
          ctx,
          box,
          scene.body,
          resolveArticleEffectiveLayout(layout, page.articleLayoutOverride),
          pxPerMm,
        );
        break;
    }
  } finally {
    if (marginTransform) {
      ctx.restore();
    }
  }
}

interface CompileAndRenderParams {
  book: BookRecord;
  inputPages: CompiledPage[];
  layout: BookLayoutConfig;
  paperSize?: BookLayoutConfig['paperSize'];
  mode: 'proof' | 'print';
  resolvedHall?: string;
  onProgress?: (current: number, total: number) => void;
  signal?: AbortSignal;
  abortMessage: string;
  canvasErrorMessage: string;
  yieldEvery: number;
  renderPage: (ctx: {
    canvas: HTMLCanvasElement;
    measureCtx: CanvasRenderingContext2D;
    page: CompiledPage;
    pageIndex: number;
    pixelWidth: number;
    pixelHeight: number;
    widthPt: number;
    draw: (targetCtx: WebBookDrawContext) => Promise<void>;
  }) => Promise<void>;
}

/**
 * Shared front-end compilation & render loop parameterized by page sink
 * (Canvas2D JPEG pages for local PDFs vs `RecordingDrawContext` for server CMYK replay).
 */
async function compileAndRenderBookPages(
  params: CompileAndRenderParams,
): Promise<{
  pages: CompiledPage[];
  widthMm: number;
  heightMm: number;
  widthPt: number;
  heightPt: number;
  pixelWidth: number;
  pixelHeight: number;
}> {
  const { layout, mode } = params;
  const { widthMm, heightMm } = resolvePaperDimensionsMm(
    params.paperSize ?? layout.paperSize,
  );
  const widthPt = mmToPt(widthMm);
  const heightPt = mmToPt(heightMm);
  const pxPerMm = mode === 'print' ? PRINT_PDF_PX_PER_MM : 5.5;
  const pixelWidth = Math.round(widthMm * pxPerMm);
  const pixelHeight = Math.round(heightMm * pxPerMm);

  const convertScript = await loadBookScriptConverter(layout.scriptConversion);
  const effectiveBook = convertBookRecordScript(params.book, convertScript);
  const rawPages = (params.inputPages ?? []).map((p) =>
    convertCompiledPageScript(p, convertScript),
  );

  const canvas = document.createElement('canvas');
  canvas.width = pixelWidth;
  canvas.height = pixelHeight;
  const measureCtx = canvas.getContext('2d');
  if (!measureCtx) {
    throw new Error(params.canvasErrorMessage);
  }

  const resolvedHall = convertScript(
    params.resolvedHall ?? effectiveBook.hallName ?? '',
  );
  const openDirection = resolveBookLayoutOptions(layout).openDirection;

  const [, , imageAspectRatios] = await Promise.all([
    warmFrontMatterFonts(effectiveBook, rawPages),
    warmArticleFonts(rawPages, layout),
    preloadArticleImageAspectRatios(rawPages),
  ]);

  const pages = paginateArticlePagesForPdf(
    measureCtx,
    rawPages,
    layout,
    pixelWidth,
    pixelHeight,
    pxPerMm,
    imageAspectRatios,
  );
  const total = pages.length;

  for (let i = 0; i < total; i += 1) {
    if (params.signal?.aborted) {
      throw new DOMException(params.abortMessage, 'AbortError');
    }
    const page = pages[i];
    const banxinSide = resolvePageBanxinSide(i, total, openDirection, pages);
    await params.renderPage({
      canvas,
      measureCtx,
      page,
      pageIndex: i,
      pixelWidth,
      pixelHeight,
      widthPt,
      draw: (targetCtx) =>
        renderCompiledPageToContext(
          targetCtx,
          pixelWidth,
          pixelHeight,
          page,
          effectiveBook,
          layout,
          resolvedHall,
          mode,
          banxinSide,
          pages,
        ),
    });
    params.onProgress?.(i + 1, total);
    if ((i + 1) % params.yieldEvery === 0) {
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  return {
    pages,
    widthMm,
    heightMm,
    widthPt,
    heightPt,
    pixelWidth,
    pixelHeight,
  };
}

/**
 * 统一排印切片 PDF 出口（ADR-0135）：
 * 封面、谱文、世系与整本谱书均将 `CompiledPage[]` 传入此函数生成标准多页 `.pdf`。
 */
export async function generateCompiledPagesPdfBlob(
  book: BookRecord,
  inputPages: CompiledPage[],
  options: BookPdfGenerationOptions = {},
): Promise<BookPdfGenerationResult> {
  const mode = options.mode ?? 'proof';
  const layout = options.layoutSnapshot ?? book.layoutConfig;
  const jpegQuality = mode === 'print' ? 0.94 : 0.88;
  const pdfPages: PdfJpegPageInput[] = [];
  let cachedWidthPt = 0;
  let cachedHeightPt = 0;

  const compiled = await compileAndRenderBookPages({
    book,
    inputPages,
    layout,
    paperSize: options.paperSize,
    mode,
    resolvedHall: options.resolvedHall,
    onProgress: options.onProgress,
    signal: options.signal,
    abortMessage: 'PDF 生成已取消',
    canvasErrorMessage: '当前浏览器不支持 Canvas 2D 渲染，无法生成 PDF',
    yieldEvery: 4,
    renderPage: async ({ canvas, pixelWidth, pixelHeight, widthPt, draw }) => {
      if (cachedWidthPt === 0) {
        const { heightMm } = resolvePaperDimensionsMm(
          options.paperSize ?? layout.paperSize,
        );
        cachedWidthPt = widthPt;
        cachedHeightPt = mmToPt(heightMm);
      }
      const pageCtx = canvas.getContext('2d');
      if (!pageCtx) {
        throw new Error('当前浏览器不支持 Canvas 2D 渲染，无法生成 PDF');
      }
      await draw(pageCtx);
      const dataUrl = canvas.toDataURL('image/jpeg', jpegQuality);
      pdfPages.push({
        jpegBytes: dataUrlToBytes(dataUrl),
        pixelWidth,
        pixelHeight,
        widthPt: cachedWidthPt,
        heightPt: cachedHeightPt,
      });
    },
  });

  const { pages, widthMm, heightMm } = compiled;
  const outlines: PdfOutlineItem[] = [];
  const pageIndexByNo = new Map<number, number>();
  pages.forEach((pg, idx) => {
    if (!isUnnumberedBookPage(pg) || !pageIndexByNo.has(pg.pageNo)) {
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
    pageCount: pages.length,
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

/**
 * 使用与在线预览和校样 PDF 完全一致的前端排版管线，逐页录制物理 pt 坐标
 * 矢量绘制指令流（BookDisplayList），供服务端确定性 CMYK/K100 重放（ADR-0152 Slice B）。
 */
export async function recordCompiledBookDisplayList(
  book: BookRecord,
  edition: BookEdition,
  options: Pick<
    BookPdfGenerationOptions,
    'resolvedHall' | 'onProgress' | 'signal'
  > = {},
): Promise<BookDisplayList> {
  const layout = edition.layoutSnapshot ?? book.layoutConfig;
  const recordedPages: DisplayListPage[] = [];

  const { widthMm, heightMm } = await compileAndRenderBookPages({
    book,
    inputPages: edition.pages ?? [],
    layout,
    paperSize: edition.paperSize,
    mode: 'print',
    resolvedHall: options.resolvedHall,
    onProgress: options.onProgress,
    signal: options.signal,
    abortMessage: '印刷指令录制已取消',
    canvasErrorMessage: '当前浏览器不支持 Canvas 2D 度量上下文，无法录制印刷指令',
    yieldEvery: 8,
    renderPage: async ({
      measureCtx,
      page,
      pageIndex,
      pixelWidth,
      pixelHeight,
      widthPt,
      draw,
    }) => {
      const allowFullBleed =
        page.type === 'cover' || page.type === 'back_cover';
      const recorder = new RecordingDrawContext(
        measureCtx,
        pixelWidth,
        pixelHeight,
        widthPt,
        allowFullBleed,
      );
      await draw(recorder);
      recordedPages.push({
        pageNo: page.pageNo ?? pageIndex + 1,
        kind: page.type ?? 'article',
        ops: recorder.getOps(),
      });
    },
  });

  return {
    version: BOOK_DISPLAY_LIST_VERSION,
    trimWidthMm: widthMm,
    trimHeightMm: heightMm,
    pages: recordedPages,
  };
}

export async function recordBookEditionDisplayListGzipBase64(
  book: BookRecord,
  edition: BookEdition,
  options: Pick<
    BookPdfGenerationOptions,
    'resolvedHall' | 'onProgress' | 'signal'
  > = {},
): Promise<string> {
  const displayList = await recordCompiledBookDisplayList(
    book,
    edition,
    options,
  );
  return compressDisplayListToBase64(displayList);
}
