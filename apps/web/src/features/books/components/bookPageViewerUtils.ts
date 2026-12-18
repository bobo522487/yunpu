import { isUnnumberedFrontBackPage } from '../domain/bookTypesettingEngine';
import type { CompiledPage } from '../types';

export const BOOK_PAGE_BASE_WIDTH_PX = 560;
export const BOOK_PAGE_SPREAD_GAP_PX = 16;
export const BOOK_VIEWER_MIN_ZOOM_PCT = 50;
export const BOOK_VIEWER_MAX_ZOOM_PCT = 160;
export const BOOK_VIEWER_ZOOM_STEP_PCT = 5;

export function clampPageIndex(index: number, totalPages: number): number {
  if (totalPages <= 0) return 0;
  return Math.min(Math.max(0, Math.floor(index)), totalPages - 1);
}

export function clampZoomPct(zoomPct: number): number {
  return Math.min(
    BOOK_VIEWER_MAX_ZOOM_PCT,
    Math.max(BOOK_VIEWER_MIN_ZOOM_PCT, Math.round(zoomPct)),
  );
}

export function getEndPageIndex(
  totalPages: number,
  spreadMode = false,
): number {
  if (totalPages <= 0) return 0;
  if (!spreadMode) return totalPages - 1;
  return totalPages % 2 === 0
    ? Math.max(0, totalPages - 2)
    : totalPages - 1;
}

export function stepPageIndex(
  currentIndex: number,
  direction: -1 | 1,
  totalPages: number,
  spreadMode = false,
): number {
  if (totalPages <= 0) return 0;
  const step = spreadMode ? 2 : 1;
  const maxStart = getEndPageIndex(totalPages, spreadMode);
  const next = currentIndex + direction * step;
  return Math.min(Math.max(0, next), maxStart);
}

export function resolveJumpPageIndex(
  pages: CompiledPage[],
  pageNo: number,
  spreadMode = false,
): number {
  const interiorIdx = pages.findIndex(
    (p) => !isUnnumberedFrontBackPage(p.type) && p.pageNo === pageNo,
  );
  const idx =
    interiorIdx >= 0
      ? interiorIdx
      : pages.findIndex((p) => p.pageNo === pageNo);
  if (idx < 0) return -1;
  return spreadMode && idx % 2 === 1 ? idx - 1 : idx;
}

export function computeStageWidthPx(
  zoomPct: number,
  visiblePageCount: number,
): number {
  const count = Math.max(1, visiblePageCount);
  const baseWidth =
    BOOK_PAGE_BASE_WIDTH_PX * count + BOOK_PAGE_SPREAD_GAP_PX * (count - 1);
  return Math.round((baseWidth * clampZoomPct(zoomPct)) / 100);
}
