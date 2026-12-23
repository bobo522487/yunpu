export const BOOK_PREVIEW_PANE_STORAGE_KEY = 'yunpu:book-preview-pane-width';

export const MIN_BOOK_CHECKLIST_WIDTH = 300;
export const MIN_BOOK_PREVIEW_WIDTH = 460;
export const MAX_BOOK_PREVIEW_RATIO = 0.68;

/** 工作台右侧紧凑阅读器顶栏（h-11 = 44px）与上下/左右画布留白 */
export const COMPACT_WORKBENCH_TOPBAR_HEIGHT = 44;
export const COMPACT_WORKBENCH_PADDING_X = 96;
export const COMPACT_WORKBENCH_PADDING_Y = 40;

export interface IdealSpreadPreviewWidthInput {
  containerWidth: number;
  containerHeight: number;
  paperWidthMm: number;
  paperHeightMm: number;
}

/**
 * 计算右侧谱书预览窗允许的最小/最大像素边界：
 * - 预览窗保底 460px；
 * - 上限不超过工作区总宽的 68%，且同时保证左侧谱书内容清单至少留有 300px。
 */
export function resolvePreviewPaneBounds(containerWidth: number): {
  minWidth: number;
  maxWidth: number;
} {
  if (!Number.isFinite(containerWidth) || containerWidth <= 0) {
    return { minWidth: MIN_BOOK_PREVIEW_WIDTH, maxWidth: 960 };
  }
  const byRatio = Math.floor(containerWidth * MAX_BOOK_PREVIEW_RATIO);
  const byChecklistFloor = Math.floor(
    containerWidth - MIN_BOOK_CHECKLIST_WIDTH,
  );
  const maxWidth = Math.max(
    MIN_BOOK_PREVIEW_WIDTH,
    Math.min(byRatio, byChecklistFloor),
  );
  return { minWidth: MIN_BOOK_PREVIEW_WIDTH, maxWidth };
}

/** 将目标预览宽度夹紧在当前工作区允许的合理区间内，并取整避免半像素抖动。 */
export function clampPreviewPaneWidth(
  rawWidth: number,
  containerWidth: number,
): number {
  const { minWidth, maxWidth } = resolvePreviewPaneBounds(containerWidth);
  const rounded = Math.round(rawWidth);
  return Math.min(maxWidth, Math.max(minWidth, rounded));
}

/**
 * 根据工作台视口尺寸与当前谱书纸张比例，计算「刚好包住双页展开 + 左右翻页箭头」的贴合宽度。
 */
export function computeIdealSpreadPreviewWidth({
  containerWidth,
  containerHeight,
  paperWidthMm,
  paperHeightMm,
}: IdealSpreadPreviewWidthInput): number {
  const safePaperW = paperWidthMm > 0 ? paperWidthMm : 185;
  const safePaperH = paperHeightMm > 0 ? paperHeightMm : 290;
  const usableStageHeight = Math.max(
    320,
    containerHeight -
      COMPACT_WORKBENCH_TOPBAR_HEIGHT -
      COMPACT_WORKBENCH_PADDING_Y,
  );
  const spreadAspectRatio = (safePaperW * 2) / safePaperH;
  const idealWidth =
    usableStageHeight * spreadAspectRatio + COMPACT_WORKBENCH_PADDING_X;
  return clampPreviewPaneWidth(idealWidth, containerWidth);
}

export function loadSavedPreviewPaneWidth(): number | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(BOOK_PREVIEW_PANE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed < MIN_BOOK_PREVIEW_WIDTH) {
      return null;
    }
    return Math.round(parsed);
  } catch {
    return null;
  }
}

export function savePreviewPaneWidth(width: number): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(
      BOOK_PREVIEW_PANE_STORAGE_KEY,
      String(Math.round(width)),
    );
  } catch {
    // 隐私模式或存储受限时静默降级
  }
}

export function clearSavedPreviewPaneWidth(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(BOOK_PREVIEW_PANE_STORAGE_KEY);
  } catch {
    // 隐私模式或存储受限时静默降级
  }
}
