import { useEffect, useMemo, useState } from 'react';
import {
  paginateCompiledPagesWithPdfMetrics,
  PRINT_PDF_PX_PER_MM,
} from '../domain/bookPdfPagination';
import type { BookEdition, BookLayoutConfig, CompiledPage } from '../types';

/**
 * Hydrates a synchronously compiled `BookEdition` with PDF-grade Canvas
 * pagination (font-warmed, image-aspect-aware, 120ms debounced & abort-safe)
 * so BookWorkspace checklist badges, live preview, TOC page numbers, and
 * exported PDF share a single pagination source of truth (ADR-0184).
 */
export function usePdfAlignedLiveEdition(
  baseLiveEdition: BookEdition | null,
  fallbackLayout?: BookLayoutConfig,
): BookEdition | null {
  const [pdfAlignedPagesState, setPdfAlignedPagesState] = useState<{
    editionId: string;
    pages: CompiledPage[];
  } | null>(null);

  useEffect(() => {
    if (!baseLiveEdition) return;
    const layout = baseLiveEdition.layoutSnapshot ?? fallbackLayout;
    if (!layout) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void paginateCompiledPagesWithPdfMetrics({
        pages: baseLiveEdition.pages,
        layout,
        pxPerMm: PRINT_PDF_PX_PER_MM,
        signal: controller.signal,
      })
        .then((paginatedPages) => {
          if (controller.signal.aborted) return;
          setPdfAlignedPagesState({
            editionId: baseLiveEdition.id,
            pages: paginatedPages,
          });
        })
        .catch(() => {
          // Keep synchronous baseline pages on unexpected measurement error
        });
    }, 120);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [baseLiveEdition, fallbackLayout]);

  return useMemo(() => {
    if (!baseLiveEdition) return null;
    if (
      pdfAlignedPagesState &&
      pdfAlignedPagesState.editionId === baseLiveEdition.id
    ) {
      return {
        ...baseLiveEdition,
        pages: pdfAlignedPagesState.pages,
        pageCount: pdfAlignedPagesState.pages.length,
      };
    }
    return baseLiveEdition;
  }, [baseLiveEdition, pdfAlignedPagesState]);
}
