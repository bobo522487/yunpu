import type { BookLayoutConfig, CompiledPage } from '../types';
import { resolvePaperDimensionsMm } from './bookTypesettingSpec';
import {
  paginateArticlePagesForPdf,
  preloadArticleImageAspectRatios,
  warmArticleFonts,
} from './pdfArticleRenderer';

/** Canonical print-grade Canvas pagination scale shared by BookWorkspace & PDF export (ADR-0184). */
export const PRINT_PDF_PX_PER_MM = 7;

export interface PaginateCompiledPagesWithPdfMetricsOptions {
  pages: CompiledPage[];
  layout: BookLayoutConfig;
  paperSize?: BookLayoutConfig['paperSize'];
  pxPerMm?: number;
  signal?: AbortSignal;
}

/**
 * Runs the exact same font-warmed, image-aspect-aware Canvas pagination pipeline
 * used during PDF export so BookWorkspace checklist badges, live preview, TOC
 * page numbers, and exported PDF stay 1:1 aligned (ADR-0184).
 *
 * Gracefully returns `pages` unchanged in non-DOM/SSR environments or when aborted.
 */
export async function paginateCompiledPagesWithPdfMetrics(
  options: PaginateCompiledPagesWithPdfMetricsOptions,
): Promise<CompiledPage[]> {
  const { pages, layout, signal } = options;
  if (pages.length === 0 || signal?.aborted) return pages;
  if (typeof document === 'undefined') return pages;

  const canvas = document.createElement('canvas');
  const pxPerMm = options.pxPerMm ?? PRINT_PDF_PX_PER_MM;
  const { widthMm, heightMm } = resolvePaperDimensionsMm(
    options.paperSize ?? layout.paperSize,
  );
  const pixelWidth = Math.round(widthMm * pxPerMm);
  const pixelHeight = Math.round(heightMm * pxPerMm);
  canvas.width = pixelWidth;
  canvas.height = pixelHeight;

  const measureCtx = canvas.getContext('2d');
  if (!measureCtx) return pages;

  const [, imageAspectRatios] = await Promise.all([
    warmArticleFonts(pages, layout),
    preloadArticleImageAspectRatios(pages),
  ]);
  if (signal?.aborted) return pages;

  return paginateArticlePagesForPdf(
    measureCtx,
    pages,
    layout,
    pixelWidth,
    pixelHeight,
    pxPerMm,
    imageAspectRatios,
  );
}
