import {
  extractFamilyLayoutConfig,
  type BookPaperSize,
  type FamilyFrontMatterDefaults,
  type FamilyLayoutConfigInput,
  type FrontMatterBgPageKey,
} from '@yunpu/shared';
import type { BookStylePreset } from '../../books/domain/bookLayoutPresets';
import type { LayoutSettingsTab } from '../../books/components/BookLayoutSettingsPanel';

/**
 * 家族设置工作台纯状态与转移控制器（Candidate 08 / ADR-0154 / ADR-0155）：
 * 零 React / DOM 强耦合，支持进程内单元测试。
 */

export type UnifiedPreviewSpreadId =
  | 'cover'
  | 'cover_inside_title'
  | 'copyright_toc'
  | 'lineage_tree'
  | 'lineage_table'
  | 'back_cover_inside'
  | 'back_cover';

export const PREVIEW_SPREAD_IDS: readonly UnifiedPreviewSpreadId[] = [
  'cover',
  'cover_inside_title',
  'copyright_toc',
  'lineage_tree',
  'lineage_table',
  'back_cover_inside',
  'back_cover',
];

export const SPLIT_RATIO_STORAGE_KEY = 'yunpu:unified-settings-split-ratio';
export const DEFAULT_SPLIT_PERCENT = 50;
export const MIN_SPLIT_PERCENT = 30;
export const MAX_SPLIT_PERCENT = 70;

export function clampSplitPercent(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_SPLIT_PERCENT;
  return Math.min(MAX_SPLIT_PERCENT, Math.max(MIN_SPLIT_PERCENT, value));
}

export function readSavedSplitPercent(): number {
  if (typeof window === 'undefined') return DEFAULT_SPLIT_PERCENT;
  try {
    const raw = window.localStorage.getItem(SPLIT_RATIO_STORAGE_KEY);
    if (!raw) return DEFAULT_SPLIT_PERCENT;
    return clampSplitPercent(Number(raw));
  } catch {
    return DEFAULT_SPLIT_PERCENT;
  }
}

export function writeSavedSplitPercent(value: number): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      SPLIT_RATIO_STORAGE_KEY,
      String(Math.round(clampSplitPercent(value))),
    );
  } catch {
    // 忽略隐私模式或配额限制
  }
}

const BOOK_FORMAT_LABEL_BY_PAPER_SIZE: Readonly<Record<BookPaperSize, string>> =
  {
    thread_185x290: '线装（185×290mm）',
    d16_210x285: '大16开（210×285mm）',
    k16_185x260: '小16开（185×260mm）',
  };

/** 规范开本尺寸到默认牌记开本文案映射（修复旧 a4/b5 死表恒返回 '16开' 的缺陷）。 */
export function formatDefaultBookFormatLabel(
  paperSize: string | null | undefined,
): string {
  if (paperSize && paperSize in BOOK_FORMAT_LABEL_BY_PAPER_SIZE) {
    return BOOK_FORMAT_LABEL_BY_PAPER_SIZE[paperSize as BookPaperSize];
  }
  return '16开';
}

export function applyFamilyLayoutPatch(
  current: FamilyLayoutConfigInput,
  patch: Partial<FamilyLayoutConfigInput>,
): FamilyLayoutConfigInput {
  return extractFamilyLayoutConfig({
    ...current,
    ...patch,
  });
}

export function applyFrontMatterDefaultsPatch(
  current: FamilyLayoutConfigInput,
  patch: Partial<FamilyFrontMatterDefaults>,
): FamilyLayoutConfigInput {
  const nextDefaults: FamilyFrontMatterDefaults = {
    ...(current.frontMatterDefaults ?? {}),
    ...patch,
  };
  return applyFamilyLayoutPatch(current, {
    frontMatterDefaults: nextDefaults,
  });
}

export function applyPageBgMode(
  current: FamilyLayoutConfigInput,
  pageKey: FrontMatterBgPageKey,
  mode: 'default' | 'custom',
): FamilyLayoutConfigInput {
  const latestDefaults = current.frontMatterDefaults ?? {};
  return applyFrontMatterDefaultsPatch(current, {
    customPageBgModes: {
      ...(latestDefaults.customPageBgModes ?? {}),
      [pageKey]: mode,
    },
  });
}

export function applyPageBgImage(
  current: FamilyLayoutConfigInput,
  pageKey: FrontMatterBgPageKey,
  url: string | undefined,
): FamilyLayoutConfigInput {
  const latestDefaults = current.frontMatterDefaults ?? {};
  const nextImages = { ...(latestDefaults.customPageImages ?? {}) };
  const nextModes = { ...(latestDefaults.customPageBgModes ?? {}) };
  if (url) {
    nextImages[pageKey] = url;
    nextModes[pageKey] = 'custom';
  } else {
    delete nextImages[pageKey];
  }
  return applyFrontMatterDefaultsPatch(current, {
    customPageImages: nextImages,
    customPageBgModes: nextModes,
  });
}

/** 切换风格预设：保留人工自定义行传模板与既有封底保管说明，绝不覆写自定义 summary。 */
export function applyBookStylePreset(
  current: FamilyLayoutConfigInput,
  preset: BookStylePreset,
  defaultCustodyNote: string,
): FamilyLayoutConfigInput {
  const keepCustomBio = current.biographyTemplate?.customized === true;
  const isModernPreset = preset.id === 'modern_double';
  const nextDefaults: FamilyFrontMatterDefaults = {
    ...(current.frontMatterDefaults ?? {}),
    ...(isModernPreset && current.frontMatterDefaults?.summary === undefined
      ? { summary: defaultCustodyNote }
      : {}),
  };
  return applyFamilyLayoutPatch(current, {
    ...preset.layoutPatch,
    showBackCoverJunwang: isModernPreset,
    showBackCoverHallName: isModernPreset,
    showBackCoverCustodyNote: isModernPreset,
    frontMatterDefaults: nextDefaults,
    biographyTemplate: keepCustomBio ? current.biographyTemplate : undefined,
  });
}

export function resolveTopTabChangeSpread(
  nextTab: 'front_matter' | 'layout',
  activeSpreadId: UnifiedPreviewSpreadId,
): UnifiedPreviewSpreadId {
  if (nextTab === 'front_matter') return 'cover';
  if (activeSpreadId === 'cover' || activeSpreadId === 'cover_inside_title') {
    return 'lineage_tree';
  }
  return activeSpreadId;
}

export function resolveLayoutSectionInteractSpread(
  section: LayoutSettingsTab,
  activeSpreadId: UnifiedPreviewSpreadId,
): UnifiedPreviewSpreadId {
  if (section === 'general') return 'copyright_toc';
  if (section === 'style') {
    return activeSpreadId === 'cover' || activeSpreadId === 'cover_inside_title'
      ? 'copyright_toc'
      : activeSpreadId;
  }
  if (section === 'header' || section === 'lineage') return 'lineage_tree';
  if (section === 'biography') return 'lineage_table';
  return activeSpreadId;
}
