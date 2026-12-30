import {
  clearBookFrontMatterOverrides,
  composeBookLayoutConfig,
  createEmptyBookSections,
  DEFAULT_FAMILY_LAYOUT,
  extractFamilyLayoutConfig,
  hasBookFrontMatterOverride,
  type BookBindingStyle,
  type BookFrontMatterStyle,
  type BookLayoutOverride,
  type BookPaperSize,
  type BookPublishingMeta,
  type BookWritingDirection,
  type FamilyFrontMatterDefaults,
  type FamilyLayoutConfigInput,
  type FrontMatterBgPageKey,
} from '@yunpu/shared';
import type { BookStylePreset } from '../domain/bookLayoutPresets';
import type { BookLayoutConfig, BookRecord } from '../types';
import type { LayoutSettingsTab } from '../components/BookLayoutSettingsPanel';
import {
  COVER_VISIBILITY_OPTIONS,
  FRONT_MATTER_CUSTODY_NOTE,
  TITLE_PAGE_VISIBILITY_OPTIONS,
} from '../domain/bookFrontMatter';
import {
  normalizeCoverStyle,
  normalizeTitleStyle,
  type CoverPatternId,
  type CoverTitleSlipStyle,
} from '../domain/bookCover';

/**
 * 谱书版式工作台（BookStyleWorkbench）纯域模型与状态转移器：
 * 统一家族默认版式母版（FamilyLayoutConfigInput）与单册谱书覆写（BookPublishingMeta + layoutOverride）
 * 的装订尺寸约束、正交版式切换、背景图按页浅合并、开本文案格式化与预览对页联动。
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

export interface BindingOptionMeta {
  id: BookBindingStyle;
  label: string;
  subtitle: string;
  defaultPaperSize: BookPaperSize;
  allowedPaperSizes: readonly PaperSizeOptionMeta[];
}

export interface PaperSizeOptionMeta {
  id: BookPaperSize;
  label: string;
  caption: string;
}

export const THREAD_PAPER_SIZES: readonly PaperSizeOptionMeta[] = [
  {
    id: 'thread_185x290',
    label: '185×290mm',
    caption: '古籍标准线装开本',
  },
] as const;

export const HARDCOVER_PAPER_SIZES: readonly PaperSizeOptionMeta[] = [
  {
    id: 'd16_210x285',
    label: '210×285mm',
    caption: '大 16 开',
  },
  {
    id: 'k16_185x260',
    label: '185×260mm',
    caption: '小 16 开',
  },
] as const;

export const BINDING_OPTIONS: readonly BindingOptionMeta[] = [
  {
    id: 'thread',
    label: '古籍线装',
    subtitle: '传统右开 · 185×290mm',
    defaultPaperSize: 'thread_185x290',
    allowedPaperSizes: THREAD_PAPER_SIZES,
  },
  {
    id: 'hardcover',
    label: '硬壳精装',
    subtitle: '现代左开 · 210×285 / 185×260mm',
    defaultPaperSize: 'd16_210x285',
    allowedPaperSizes: HARDCOVER_PAPER_SIZES,
  },
] as const;

/** 根据装订方式返回合法装订尺寸列表（ADR-0181）。 */
export function getAllowedPaperSizesForBinding(
  bindingStyle: BookBindingStyle,
): readonly PaperSizeOptionMeta[] {
  return bindingStyle === 'hardcover'
    ? HARDCOVER_PAPER_SIZES
    : THREAD_PAPER_SIZES;
}

/** 规范化装订方式与尺寸组合：古籍线装强制锁定 185×290mm，硬壳精装仅允许 210×285mm 或 185×260mm（不覆写体例的 openDirection，ADR-0193）。 */
export function resolveBindingChangePatch(
  nextBinding: BookBindingStyle,
  currentPaperSize?: BookPaperSize | null,
): {
  bindingStyle: BookBindingStyle;
  paperSize: BookPaperSize;
} {
  if (nextBinding === 'thread') {
    return {
      bindingStyle: 'thread',
      paperSize: 'thread_185x290',
    };
  }
  const validHardcoverSize: BookPaperSize =
    currentPaperSize === 'd16_210x285' || currentPaperSize === 'k16_185x260'
      ? currentPaperSize
      : 'd16_210x285';
  return {
    bindingStyle: 'hardcover',
    paperSize: validHardcoverSize,
  };
}

const BOOK_FORMAT_LABEL_BY_PAPER_SIZE: Readonly<Record<BookPaperSize, string>> =
  {
    thread_185x290: '线装（185×290mm）',
    d16_210x285: '大16开（210×285mm）',
    k16_185x260: '小16开（185×260mm）',
  };

/** 规范开本尺寸到默认牌记开本文案映射（家族与谱书双侧唯一真相源）。 */
export function formatDefaultBookFormatLabel(
  paperSize: string | null | undefined,
): string {
  if (paperSize && paperSize in BOOK_FORMAT_LABEL_BY_PAPER_SIZE) {
    return BOOK_FORMAT_LABEL_BY_PAPER_SIZE[paperSize as BookPaperSize];
  }
  return '线装（185×290mm）';
}

// ── 家族母版纯状态转移 ──────────────────────────────────────────────────────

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

export function applyPageBgColor(
  current: FamilyLayoutConfigInput,
  pageKey: FrontMatterBgPageKey,
  color: string | undefined,
): FamilyLayoutConfigInput {
  const latestDefaults = current.frontMatterDefaults ?? {};
  const nextColors = { ...(latestDefaults.customPageBackgroundColors ?? {}) };
  const trimmed = color?.trim();
  if (trimmed) {
    nextColors[pageKey] = trimmed;
  } else {
    delete nextColors[pageKey];
  }
  return applyFrontMatterDefaultsPatch(current, {
    customPageBackgroundColors: nextColors,
  });
}

export function applyPageDirection(
  current: FamilyLayoutConfigInput,
  pageKey: FrontMatterBgPageKey,
  direction: BookWritingDirection | undefined,
): FamilyLayoutConfigInput {
  const latestDefaults = current.frontMatterDefaults ?? {};
  const nextDirs = { ...(latestDefaults.customPageDirections ?? {}) };
  if (direction) {
    nextDirs[pageKey] = direction;
  } else {
    delete nextDirs[pageKey];
  }
  return applyFrontMatterDefaultsPatch(current, {
    customPageDirections: nextDirs,
  });
}

/**
 * 两步正交解耦应用版式预设（ADR-0181）：
 * 仅切换内页版式（欧式 / 苏式 / 现代式）及其配套排版规则，严格保留用户第一步已选的封面装订方式与尺寸。
 */
export function applyLineageStyleOrthogonal(
  current: FamilyLayoutConfigInput,
  preset: BookStylePreset,
  defaultCustodyNote: string = FRONT_MATTER_CUSTODY_NOTE,
): FamilyLayoutConfigInput {
  const keepCustomBio = current.biographyTemplate?.customized === true;
  const isModernPreset = preset.lineageStyle === 'modern_double';
  const nextDefaults: FamilyFrontMatterDefaults = {
    ...(current.frontMatterDefaults ?? {}),
    ...(isModernPreset && current.frontMatterDefaults?.summary === undefined
      ? { summary: defaultCustodyNote }
      : {}),
  };
  const {
    bindingStyle: _ignoredBinding,
    openDirection: _ignoredOpenDirection,
    paperSize: _ignoredPaperSize,
    ...styleOnlyPatch
  } = preset.layoutPatch;

  return extractFamilyLayoutConfig({
    ...current,
    ...styleOnlyPatch,
    bindingStyle: current.bindingStyle ?? 'thread',
    openDirection: current.openDirection ?? 'right',
    paperSize: current.paperSize ?? 'thread_185x290',
    showBackCoverJunwang: isModernPreset,
    showBackCoverHallName: isModernPreset,
    showBackCoverCustodyNote: isModernPreset,
    frontMatterDefaults: nextDefaults,
    biographyTemplate: keepCustomBio ? current.biographyTemplate : undefined,
  });
}

/** 切换风格预设（保留给兼容调用者）。 */
export function applyBookStylePreset(
  current: FamilyLayoutConfigInput,
  preset: BookStylePreset,
  defaultCustodyNote: string = FRONT_MATTER_CUSTODY_NOTE,
): FamilyLayoutConfigInput {
  const keepCustomBio = current.biographyTemplate?.customized === true;
  const isModernPreset = preset.lineageStyle === 'modern_double';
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

// ── 单册谱书覆写纯状态转移（与家族母版共享 ADR-0181 正交规则） ──────────────

export interface BookWorkbenchDraft {
  bookName: string;
  volumeNo: string;
  editor: string;
  compilationDate: string;
  startPageNo: number;
  publishingMeta: BookPublishingMeta;
}

export function applyBookOverrideLayoutPatch(
  draft: BookWorkbenchDraft,
  patch: Partial<BookLayoutConfig>,
): BookWorkbenchDraft {
  const { startPageNo, ...rest } = patch;
  const nextOverride: BookLayoutOverride = {
    ...(draft.publishingMeta.layoutOverride ?? {}),
    ...(rest as Partial<BookLayoutOverride>),
  };
  return {
    ...draft,
    startPageNo: startPageNo ?? draft.startPageNo,
    publishingMeta: {
      ...draft.publishingMeta,
      layoutOverride: nextOverride,
    },
  };
}

export function applyBookOverridePageBgMode(
  draft: BookWorkbenchDraft,
  pageKey: FrontMatterBgPageKey,
  mode: 'default' | 'custom',
): BookWorkbenchDraft {
  return {
    ...draft,
    publishingMeta: {
      ...draft.publishingMeta,
      customPageBgModes: {
        ...(draft.publishingMeta.customPageBgModes ?? {}),
        [pageKey]: mode,
      },
    },
  };
}

export function applyBookOverridePageBgImage(
  draft: BookWorkbenchDraft,
  pageKey: FrontMatterBgPageKey,
  url: string | undefined,
): BookWorkbenchDraft {
  const nextImages = { ...(draft.publishingMeta.customPageImages ?? {}) };
  const nextModes = { ...(draft.publishingMeta.customPageBgModes ?? {}) };
  if (url) {
    nextImages[pageKey] = url;
    nextModes[pageKey] = 'custom';
  } else {
    delete nextImages[pageKey];
  }
  return {
    ...draft,
    publishingMeta: {
      ...draft.publishingMeta,
      customPageImages: nextImages,
      customPageBgModes: nextModes,
    },
  };
}

export function applyBookOverridePageBgColor(
  draft: BookWorkbenchDraft,
  pageKey: FrontMatterBgPageKey,
  color: string | undefined,
): BookWorkbenchDraft {
  const nextColors = {
    ...(draft.publishingMeta.customPageBackgroundColors ?? {}),
  };
  const trimmed = color?.trim();
  if (trimmed) {
    nextColors[pageKey] = trimmed;
  } else {
    delete nextColors[pageKey];
  }
  return {
    ...draft,
    publishingMeta: {
      ...draft.publishingMeta,
      customPageBackgroundColors: nextColors,
    },
  };
}

export function applyBookOverridePageDirection(
  draft: BookWorkbenchDraft,
  pageKey: FrontMatterBgPageKey,
  direction: BookWritingDirection | undefined,
): BookWorkbenchDraft {
  const nextDirs = {
    ...(draft.publishingMeta.customPageDirections ?? {}),
  };
  if (direction) {
    nextDirs[pageKey] = direction;
  } else {
    delete nextDirs[pageKey];
  }
  return {
    ...draft,
    publishingMeta: {
      ...draft.publishingMeta,
      customPageDirections: nextDirs,
    },
  };
}

/**
 * 单册谱书正交切换内页版式（ADR-0181）：
 * 严格保留第一步已选的 bindingStyle / openDirection / paperSize，
 * 同步更新封底显隐与现代式默认保管语，并保留已定制的行传模板。
 */
export function applyBookOverrideLineageStyle(
  draft: BookWorkbenchDraft,
  familyLayout: FamilyLayoutConfigInput,
  preset: BookStylePreset,
  defaultCustodyNote: string = FRONT_MATTER_CUSTODY_NOTE,
): BookWorkbenchDraft {
  const effective = composeBookLayoutConfig(
    familyLayout,
    draft.publishingMeta,
    draft.startPageNo,
  );
  const keepCustomBio = effective.biographyTemplate?.customized === true;
  const isModernPreset = preset.lineageStyle === 'modern_double';
  const {
    bindingStyle: _ignoredBinding,
    openDirection: _ignoredOpenDirection,
    paperSize: _ignoredPaperSize,
    ...styleOnlyPatch
  } = preset.layoutPatch;

  const currentSummary =
    draft.publishingMeta.summary ?? familyLayout.frontMatterDefaults?.summary;

  const nextOverride: BookLayoutOverride = {
    ...(draft.publishingMeta.layoutOverride ?? {}),
    ...(styleOnlyPatch as Partial<BookLayoutOverride>),
    ...(keepCustomBio ? {} : { biographyTemplate: undefined }),
  };

  return {
    ...draft,
    publishingMeta: {
      ...draft.publishingMeta,
      showBackCoverJunwang: isModernPreset,
      showBackCoverHallName: isModernPreset,
      showBackCoverCustodyNote: isModernPreset,
      ...(isModernPreset && currentSummary === undefined
        ? { summary: defaultCustodyNote }
        : {}),
      layoutOverride: nextOverride,
    },
  };
}

export function resetBookDraftToFamilyDefaults(
  draft: BookWorkbenchDraft,
): BookWorkbenchDraft {
  const cleared = clearBookFrontMatterOverrides(draft.publishingMeta);
  delete cleared.layoutOverride;
  return {
    ...draft,
    publishingMeta: cleared,
  };
}

export function hasBookWorkbenchOverrides(
  publishingMeta: BookPublishingMeta | null | undefined,
): boolean {
  if (!publishingMeta) return false;
  return (
    hasBookFrontMatterOverride(publishingMeta) ||
    Boolean(
      publishingMeta.layoutOverride &&
        Object.keys(publishingMeta.layoutOverride).length > 0,
    )
  );
}

// ── 统一表单展示值投影 ──────────────────────────────────────────────────────

export interface FrontMatterFormValues {
  bookName: string;
  volumeNo: string;
  volumeTitle: string;
  coverYear: string;
  editionRound: string;
  compilationDate: string;
  editor: string;
  issueDate: string;
  bookFormat: string;
  printSheets: string;
  printRun: string;
  summary: string;
  coverStyle: BookFrontMatterStyle;
  coverPattern: CoverPatternId;
  coverTitleSlipStyle: CoverTitleSlipStyle;
  titleStyle: BookFrontMatterStyle;
  coverInsidePreset: 'none' | 'cover_inside';
  backCoverInsidePreset: 'none' | 'back_cover_inside';
  customPageBgModes: Partial<Record<FrontMatterBgPageKey, 'default' | 'custom'>>;
  customPageImages: Partial<Record<FrontMatterBgPageKey, string>>;
  customPageBackgroundColors: Partial<Record<FrontMatterBgPageKey, string>>;
  customPageDirections: Partial<Record<FrontMatterBgPageKey, BookWritingDirection>>;
  showCoverBookName: boolean;
  showCoverVolumeNo: boolean;
  showCoverVolumeTitle: boolean;
  showCoverCompilationDate: boolean;
  showCoverEditionRound: boolean;
  showCoverJunwang: boolean;
  showCoverHallName: boolean;
  showTitlePageBookName: boolean;
  showTitlePageVolumeTitle: boolean;
  showTitlePageVolumeNo: boolean;
  showTitlePageJunwang: boolean;
  showTitlePageHallName: boolean;
  showCopyrightQr: boolean;
  copyrightQrImageUrl?: string;
  showBackCoverJunwang: boolean;
  showBackCoverHallName: boolean;
  showBackCoverSeal: boolean;
  showBackCoverCustodyNote: boolean;
}

export function resolveFamilyFrontMatterFormValues(
  currentLayout: FamilyLayoutConfigInput,
  familyName: string,
  currentYear: number = new Date().getFullYear(),
): FrontMatterFormValues {
  const defaults = currentLayout.frontMatterDefaults ?? {};
  const familyLabel = familyName.trim();
  const isModernPreset = currentLayout.lineageStyle === 'modern_double';
  const uploadedQr = (defaults.copyrightQrImageUrl ?? '').trim() || undefined;

  return {
    bookName:
      defaults.bookName !== undefined
        ? defaults.bookName
        : familyLabel
          ? `${familyLabel}家谱`
          : '',
    volumeNo:
      currentLayout.defaultVolumeNo !== undefined
        ? currentLayout.defaultVolumeNo
        : '卷一',
    volumeTitle:
      defaults.volumeTitle !== undefined ? defaults.volumeTitle : '总谱',
    coverYear: defaults.coverYear ?? '',
    editionRound:
      defaults.editionRound !== undefined ? defaults.editionRound : '初修',
    compilationDate: defaults.compilationDate ?? '',
    editor:
      defaults.editor !== undefined
        ? defaults.editor
        : defaults.publisher !== undefined
          ? defaults.publisher
          : familyLabel
            ? `${familyLabel}编纂委员会`
            : '',
    issueDate:
      defaults.issueDate !== undefined
        ? defaults.issueDate
        : `${currentYear}年`,
    bookFormat:
      defaults.bookFormat !== undefined
        ? defaults.bookFormat
        : formatDefaultBookFormatLabel(currentLayout.paperSize),
    printSheets:
      defaults.printSheets !== undefined ? defaults.printSheets : '162页',
    printRun: defaults.printRun !== undefined ? defaults.printRun : '100本',
    summary:
      defaults.summary !== undefined
        ? defaults.summary
        : FRONT_MATTER_CUSTODY_NOTE,
    coverStyle: normalizeCoverStyle(currentLayout.pageTemplates?.cover),
    coverPattern: (currentLayout.coverPattern ?? 'none') as CoverPatternId,
    coverTitleSlipStyle: (currentLayout.coverTitleSlipStyle ??
      'white') as CoverTitleSlipStyle,
    titleStyle: normalizeTitleStyle(currentLayout.pageTemplates?.title),
    coverInsidePreset: currentLayout.pageTemplates?.cover_inside === 'none' ? 'none' : 'cover_inside',
    backCoverInsidePreset: currentLayout.pageTemplates?.back_cover_inside === 'none' ? 'none' : 'back_cover_inside',
    customPageBgModes: defaults.customPageBgModes ?? {},
    customPageImages: defaults.customPageImages ?? {},
    customPageBackgroundColors: defaults.customPageBackgroundColors ?? {},
    customPageDirections: defaults.customPageDirections ?? {},
    showCoverBookName: currentLayout.showCoverBookName !== false,
    showCoverVolumeNo:
      (currentLayout.showCoverVolumeNo ?? currentLayout.showCoverVolume) !== false,
    showCoverVolumeTitle:
      (currentLayout.showCoverVolumeTitle ?? currentLayout.showCoverVolume) !== false,
    showCoverCompilationDate: currentLayout.showCoverCompilationDate !== false,
    showCoverEditionRound: currentLayout.showCoverEditionRound !== false,
    showCoverJunwang: currentLayout.showCoverJunwang !== false,
    showCoverHallName: currentLayout.showCoverHallName !== false,
    showTitlePageBookName: currentLayout.showTitlePageBookName !== false,
    showTitlePageVolumeTitle: currentLayout.showTitlePageVolumeTitle !== false,
    showTitlePageVolumeNo: currentLayout.showTitlePageVolumeNo !== false,
    showTitlePageJunwang: currentLayout.showTitlePageJunwang !== false,
    showTitlePageHallName: currentLayout.showTitlePageHallName !== false,
    showCopyrightQr: Boolean(uploadedQr),
    copyrightQrImageUrl: uploadedQr,
    showBackCoverJunwang:
      currentLayout.showBackCoverJunwang ?? isModernPreset,
    showBackCoverHallName:
      currentLayout.showBackCoverHallName ?? isModernPreset,
    showBackCoverSeal: currentLayout.showBackCoverSeal === true,
    showBackCoverCustodyNote:
      currentLayout.showBackCoverCustodyNote ?? isModernPreset,
  };
}

export function resolveBookFrontMatterFormValues(
  draft: BookWorkbenchDraft,
  composedLayout: BookLayoutConfig,
  familyLayout: FamilyLayoutConfigInput = DEFAULT_FAMILY_LAYOUT,
  currentYear: number = new Date().getFullYear(),
): FrontMatterFormValues {
  const familyDefaults = familyLayout.frontMatterDefaults ?? {};
  const meta = draft.publishingMeta;
  const effectiveMeta = composedLayout.publishingMeta ?? {};
  const isModernPreset = composedLayout.lineageStyle === 'modern_double';
  const uploadedQr =
    (meta.copyrightQrImageUrl ?? familyDefaults.copyrightQrImageUrl ?? '').trim() ||
    undefined;

  return {
    bookName: draft.bookName,
    volumeNo: draft.volumeNo,
    volumeTitle:
      meta.volumeTitle !== undefined
        ? meta.volumeTitle
        : (familyDefaults.volumeTitle ?? ''),
    coverYear:
      meta.coverYear !== undefined
        ? meta.coverYear
        : (familyDefaults.coverYear ?? ''),
    editionRound:
      meta.editionRound !== undefined
        ? meta.editionRound
        : (familyDefaults.editionRound ?? ''),
    compilationDate: draft.compilationDate,
    editor: draft.editor,
    issueDate:
      meta.issueDate !== undefined
        ? meta.issueDate
        : (familyDefaults.issueDate ?? `${currentYear}年`),
    bookFormat:
      meta.bookFormat !== undefined
        ? meta.bookFormat
        : (familyDefaults.bookFormat ??
          formatDefaultBookFormatLabel(composedLayout.paperSize)),
    printSheets:
      meta.printSheets !== undefined
        ? meta.printSheets
        : (familyDefaults.printSheets ?? ''),
    printRun:
      meta.printRun !== undefined
        ? meta.printRun
        : (familyDefaults.printRun ?? ''),
    summary:
      meta.summary !== undefined
        ? meta.summary
        : (familyDefaults.summary ?? FRONT_MATTER_CUSTODY_NOTE),
    coverStyle: normalizeCoverStyle(effectiveMeta.pageTemplates?.cover ?? familyLayout.pageTemplates?.cover),
    coverPattern: (composedLayout.coverPattern ?? 'none') as CoverPatternId,
    coverTitleSlipStyle: (composedLayout.coverTitleSlipStyle ??
      'white') as CoverTitleSlipStyle,
    titleStyle: normalizeTitleStyle(effectiveMeta.pageTemplates?.title ?? familyLayout.pageTemplates?.title),
    coverInsidePreset: (effectiveMeta.pageTemplates?.cover_inside ?? familyLayout.pageTemplates?.cover_inside) === 'none' ? 'none' : 'cover_inside',
    backCoverInsidePreset: (effectiveMeta.pageTemplates?.back_cover_inside ?? familyLayout.pageTemplates?.back_cover_inside) === 'none' ? 'none' : 'back_cover_inside',
    customPageBgModes: effectiveMeta.customPageBgModes ?? {},
    customPageImages: effectiveMeta.customPageImages ?? {},
    customPageBackgroundColors: effectiveMeta.customPageBackgroundColors ?? {},
    customPageDirections: effectiveMeta.customPageDirections ?? {},
    showCoverBookName: composedLayout.showCoverBookName !== false,
    showCoverVolumeNo:
      (composedLayout.showCoverVolumeNo ?? composedLayout.showCoverVolume) !== false,
    showCoverVolumeTitle:
      (composedLayout.showCoverVolumeTitle ?? composedLayout.showCoverVolume) !== false,
    showCoverCompilationDate: composedLayout.showCoverCompilationDate !== false,
    showCoverEditionRound: composedLayout.showCoverEditionRound !== false,
    showCoverJunwang: composedLayout.showCoverJunwang !== false,
    showCoverHallName: composedLayout.showCoverHallName !== false,
    showTitlePageBookName: composedLayout.showTitlePageBookName !== false,
    showTitlePageVolumeTitle: composedLayout.showTitlePageVolumeTitle !== false,
    showTitlePageVolumeNo: composedLayout.showTitlePageVolumeNo !== false,
    showTitlePageJunwang: composedLayout.showTitlePageJunwang !== false,
    showTitlePageHallName: composedLayout.showTitlePageHallName !== false,
    showCopyrightQr: effectiveMeta.showCopyrightQr !== false,
    copyrightQrImageUrl: uploadedQr,
    showBackCoverJunwang:
      effectiveMeta.showBackCoverJunwang ??
      composedLayout.showBackCoverJunwang ??
      isModernPreset,
    showBackCoverHallName:
      effectiveMeta.showBackCoverHallName ??
      composedLayout.showBackCoverHallName ??
      isModernPreset,
    showBackCoverSeal:
      effectiveMeta.showBackCoverSeal ??
      composedLayout.showBackCoverSeal === true,
    showBackCoverCustodyNote:
      effectiveMeta.showBackCoverCustodyNote ??
      composedLayout.showBackCoverCustodyNote ??
      isModernPreset,
  };
}

// ── 预览对页联动映射 ────────────────────────────────────────────────────────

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

// ── 上下文切片面包屑与单页预览跳转映射（ADR-0191） ─────────────────────────

export type BookContextualSettingsSection =
  | 'global'
  | FrontMatterBgPageKey
  | 'toc'
  | 'index'
  | 'lineage_tree'
  | 'lineage_table';

const CONTEXT_SECTION_BREADCRUMBS: Record<
  Exclude<BookContextualSettingsSection, 'global'>,
  { section: string; title: string }
> = {
  cover: { section: '封面', title: '封面（封一）' },
  cover_inside: { section: '封面', title: '内页（封二）' },
  title_page: { section: '扉页', title: '扉页（正面）' },
  copyright: { section: '扉页', title: '扉页（反面）' },
  toc: { section: '目录', title: '目录样式' },
  index: { section: '索引', title: '检索表样式' },
  lineage_tree: { section: '世系', title: '世系图样式' },
  lineage_table: { section: '世系', title: '世系表样式' },
  back_cover_inside: { section: '封底', title: '内页（封三）' },
  back_cover: { section: '封底', title: '封底（封四）' },
};

export function resolveContextSectionBreadcrumb(
  section: BookContextualSettingsSection,
  scope: 'family' | 'book',
): { section: string; title: string } {
  if (section === 'global') {
    return {
      section: scope === 'family' ? '家族设置' : '谱书设置',
      title: '全局参数',
    };
  }
  return CONTEXT_SECTION_BREADCRUMBS[section];
}

const CONTEXT_SECTION_PAGE_TYPES: Record<
  BookContextualSettingsSection,
  readonly string[]
> = {
  global: ['cover'],
  cover: ['cover'],
  cover_inside: ['cover_inside', 'cover'],
  title_page: ['title_page', 'cover_inside'],
  copyright: ['copyright', 'title_page'],
  toc: ['toc', 'copyright'],
  index: ['lineage_index', 'toc'],
  lineage_tree: ['lineage_tree', 'lineage_table'],
  lineage_table: ['lineage_table', 'lineage_tree'],
  back_cover_inside: ['back_cover_inside', 'back_cover'],
  back_cover: ['back_cover'],
};

/**
 * 将上下文设置节点映射到右侧示例预览的 1-based 物理页码。
 */
export function resolvePreviewPageForContextSection(
  pages: readonly { type: string }[],
  section: BookContextualSettingsSection,
): number | null {
  if (pages.length === 0) return null;
  const preferredTypes = CONTEXT_SECTION_PAGE_TYPES[section];
  for (const pageType of preferredTypes) {
    const idx = pages.findIndex((p) => p.type === pageType);
    if (idx >= 0) return idx + 1;
  }
  return 1;
}


// ── 统一双作用域适配器（家族母版 / 单册覆写） ────────────────────────────────

export const WORKBENCH_TEXT_DEBOUNCE_MS = 600;
export const WORKBENCH_DISCRETE_DEBOUNCE_MS = 220;

export interface FrontMatterTextFieldPatch {
  bookName?: string;
  volumeNo?: string;
  volumeTitle?: string;
  coverYear?: string;
  editionRound?: string;
  compilationDate?: string;
  editor?: string;
  issueDate?: string;
  bookFormat?: string;
  printSheets?: string;
  printRun?: string;
  summary?: string;
  archiveCode?: string;
}

export interface FrontMatterStylePatch {
  coverStyle?: BookFrontMatterStyle;
  titleStyle?: BookFrontMatterStyle;
  coverInsidePreset?: 'none' | 'cover_inside';
  backCoverInsidePreset?: 'none' | 'back_cover_inside';
  coverPattern?: CoverPatternId;
  coverTitleSlipStyle?: CoverTitleSlipStyle;
  showCoverBookName?: boolean;
  showCoverVolumeNo?: boolean;
  showCoverVolumeTitle?: boolean;
  showCoverCompilationDate?: boolean;
  showCoverEditionRound?: boolean;
  showCoverJunwang?: boolean;
  showCoverHallName?: boolean;
  showTitlePageBookName?: boolean;
  showTitlePageVolumeTitle?: boolean;
  showTitlePageVolumeNo?: boolean;
  showTitlePageJunwang?: boolean;
  showTitlePageHallName?: boolean;
  showCopyrightQr?: boolean;
  copyrightQrImageUrl?: string | undefined;
  showBackCoverJunwang?: boolean;
  showBackCoverHallName?: boolean;
  showBackCoverSeal?: boolean;
  showBackCoverCustodyNote?: boolean;
  resetBgModeToDefault?: FrontMatterBgPageKey;
}

export interface FamilyWorkbenchSource {
  scope: 'family';
  entityKey: string;
  projectId: string;
  familyName: string;
  hallName: string;
  junwang: string;
  initialLayout: FamilyLayoutConfigInput;
  persist: (nextLayout: FamilyLayoutConfigInput) => Promise<boolean>;
}

export interface BookWorkbenchSource {
  scope: 'book';
  entityKey: string;
  projectId: string;
  bookId: string;
  familyName: string;
  hallName: string;
  familyLayout: FamilyLayoutConfigInput;
  initialDraft: BookWorkbenchDraft;
  headerName?: string;
  sections?: BookRecord['sections'];
  updatedAt?: string;
  qrImageDataUrl?: string;
  qrUrl?: string;
  persist: (
    nextDraft: BookWorkbenchDraft,
    options?: { replacePublishingMeta?: boolean },
  ) => Promise<boolean>;
  onResetComplete?: () => void;
}

export type BookStyleWorkbenchSource =
  | FamilyWorkbenchSource
  | BookWorkbenchSource;

export type WorkbenchScopeSnapshot =
  | { scope: 'family'; state: FamilyLayoutConfigInput }
  | { scope: 'book'; state: BookWorkbenchDraft };

export interface WorkbenchPersistPayload {
  snapshot: WorkbenchScopeSnapshot;
  replacePublishingMeta?: boolean;
}

export interface WorkbenchMutationResult {
  snapshot: WorkbenchScopeSnapshot;
  delayMs: number;
  replacePublishingMeta?: boolean;
}

export interface WorkbenchScopeAdapter {
  readonly scope: 'family' | 'book';
  readonly entityKey: string;
  getInitialSnapshot(): WorkbenchScopeSnapshot;
  persist(payload: WorkbenchPersistPayload): Promise<boolean>;
  composeLayout(
    snapshot: WorkbenchScopeSnapshot,
    currentYear: number,
  ): BookLayoutConfig;
  resolveFrontMatterValues(
    snapshot: WorkbenchScopeSnapshot,
    composedLayout: BookLayoutConfig,
    currentYear: number,
  ): FrontMatterFormValues;
  getVolumeNo(snapshot: WorkbenchScopeSnapshot): string;
  getArchiveCode(snapshot: WorkbenchScopeSnapshot): string;
  hasOverrides(snapshot: WorkbenchScopeSnapshot): boolean;
  buildPreviewBook(
    snapshot: WorkbenchScopeSnapshot,
    composedLayout: BookLayoutConfig,
    liveHallName: string,
  ): BookRecord;
  resolveQrPreviewInputs(
    composedLayout: BookLayoutConfig,
    frontMatterValues: FrontMatterFormValues,
  ): { qrImageDataUrl?: string; qrUrl?: string };
  selectPreset(
    snapshot: WorkbenchScopeSnapshot,
    preset: BookStylePreset,
  ): WorkbenchMutationResult;
  applyLayoutPatch(
    snapshot: WorkbenchScopeSnapshot,
    normalizedPatch: Partial<BookLayoutConfig>,
  ): WorkbenchMutationResult;
  changeVolumeNo(
    snapshot: WorkbenchScopeSnapshot,
    nextVol: string,
  ): WorkbenchMutationResult;
  changeFrontMatterText(
    snapshot: WorkbenchScopeSnapshot,
    patch: FrontMatterTextFieldPatch,
  ): WorkbenchMutationResult;
  changeFrontMatterStyle(
    snapshot: WorkbenchScopeSnapshot,
    patch: FrontMatterStylePatch,
    immediate?: boolean,
  ): WorkbenchMutationResult;
  changeBgMode(
    snapshot: WorkbenchScopeSnapshot,
    pageKey: FrontMatterBgPageKey,
    mode: 'default' | 'custom',
  ): WorkbenchMutationResult;
  changeBgImage(
    snapshot: WorkbenchScopeSnapshot,
    pageKey: FrontMatterBgPageKey,
    url: string | undefined,
  ): WorkbenchMutationResult;
  changeBgColor(
    snapshot: WorkbenchScopeSnapshot,
    pageKey: FrontMatterBgPageKey,
    color: string | undefined,
  ): WorkbenchMutationResult;
  changePageDirection(
    snapshot: WorkbenchScopeSnapshot,
    pageKey: FrontMatterBgPageKey,
    direction: BookWritingDirection | undefined,
  ): WorkbenchMutationResult;
  resetToFamilyDefaults(
    snapshot: WorkbenchScopeSnapshot,
  ): WorkbenchMutationResult | null;
  notifyResetComplete(): void;
}

function unwrapFamilyState(
  snapshot: WorkbenchScopeSnapshot,
  fallback: FamilyLayoutConfigInput,
): FamilyLayoutConfigInput {
  return snapshot.scope === 'family' ? snapshot.state : fallback;
}

function unwrapBookState(
  snapshot: WorkbenchScopeSnapshot,
  fallback: BookWorkbenchDraft,
): BookWorkbenchDraft {
  return snapshot.scope === 'book' ? snapshot.state : fallback;
}

export function createFamilyWorkbenchAdapter(
  source: FamilyWorkbenchSource,
): WorkbenchScopeAdapter {
  const wrap = (
    state: FamilyLayoutConfigInput,
    delayMs: number,
  ): WorkbenchMutationResult => ({
    snapshot: { scope: 'family', state },
    delayMs,
  });

  return {
    scope: 'family',
    entityKey: source.entityKey,
    getInitialSnapshot: () => ({ scope: 'family', state: source.initialLayout }),
    persist: async (payload) => {
      if (payload.snapshot.scope !== 'family') return true;
      return source.persist(payload.snapshot.state);
    },
    composeLayout: (snapshot, currentYear) => {
      const cur = unwrapFamilyState(snapshot, source.initialLayout);
      const defaults = cur.frontMatterDefaults ?? {};
      const isModernPreset = cur.lineageStyle === 'modern_double';
      const uploadedQr =
        (defaults.copyrightQrImageUrl ?? '').trim() || undefined;
      return composeBookLayoutConfig(
        cur,
        {
          junwang: source.junwang.trim() || undefined,
          showBackCoverJunwang: cur.showBackCoverJunwang ?? isModernPreset,
          showBackCoverHallName: cur.showBackCoverHallName ?? isModernPreset,
          showBackCoverCustodyNote:
            cur.showBackCoverCustodyNote ?? isModernPreset,
          showCopyrightQr: Boolean(uploadedQr),
          copyrightQrImageUrl: uploadedQr,
          ...(defaults.volumeTitle === undefined ? { volumeTitle: '总谱' } : {}),
          ...(defaults.editionRound === undefined
            ? { editionRound: '初修' }
            : {}),
          ...(defaults.issueDate === undefined
            ? { issueDate: `${currentYear}年` }
            : {}),
          ...(defaults.bookFormat === undefined
            ? { bookFormat: formatDefaultBookFormatLabel(cur.paperSize) }
            : {}),
          ...(defaults.printSheets === undefined
            ? { printSheets: '162页' }
            : {}),
          ...(defaults.printRun === undefined ? { printRun: '100本' } : {}),
        },
        cur.defaultStartPageNo ?? 1,
      );
    },
    resolveFrontMatterValues: (snapshot, _composedLayout, currentYear) => {
      const cur = unwrapFamilyState(snapshot, source.initialLayout);
      return resolveFamilyFrontMatterFormValues(
        cur,
        source.familyName,
        currentYear,
      );
    },
    getVolumeNo: (snapshot) => {
      const cur = unwrapFamilyState(snapshot, source.initialLayout);
      return cur.defaultVolumeNo ?? '卷一';
    },
    getArchiveCode: () => '',
    hasOverrides: () => false,
    buildPreviewBook: (snapshot, composedLayout, liveHallName) => {
      const cur = unwrapFamilyState(snapshot, source.initialLayout);
      const familyLabel = source.familyName.trim() || '家族';
      const defaults = cur.frontMatterDefaults ?? {};
      const title =
        defaults.bookName !== undefined
          ? defaults.bookName
          : `${familyLabel}家谱`;
      const editor =
        defaults.editor !== undefined
          ? defaults.editor
          : `${familyLabel}编纂委员会`;
      return {
        id: `family-unified-preview-${source.projectId}`,
        projectId: source.projectId,
        folderId: null,
        bookName: title,
        headerName: title,
        hallName: liveHallName,
        volumeNo: cur.defaultVolumeNo ?? '卷一',
        editor,
        compilationDate: defaults.compilationDate ?? '',
        sections: createEmptyBookSections(),
        publishingMeta: composedLayout.publishingMeta,
        startPageNo: cur.defaultStartPageNo ?? 1,
        layoutConfig: composedLayout,
        seq: 0,
        version: 1,
        createdAt: '',
        updatedAt: '',
      };
    },
    resolveQrPreviewInputs: (_composedLayout, frontMatterValues) => ({
      qrImageDataUrl: frontMatterValues.copyrightQrImageUrl,
      qrUrl: undefined,
    }),
    selectPreset: (snapshot, preset) => {
      const cur = unwrapFamilyState(snapshot, source.initialLayout);
      return wrap(
        applyBookStylePreset(cur, preset, FRONT_MATTER_CUSTODY_NOTE),
        WORKBENCH_DISCRETE_DEBOUNCE_MS,
      );
    },
    applyLayoutPatch: (snapshot, normalizedPatch) => {
      const cur = unwrapFamilyState(snapshot, source.initialLayout);
      const { startPageNo, ...rest } = normalizedPatch;
      return wrap(
        applyFamilyLayoutPatch(cur, {
          ...rest,
          ...(startPageNo !== undefined
            ? { defaultStartPageNo: startPageNo }
            : {}),
        }),
        WORKBENCH_DISCRETE_DEBOUNCE_MS,
      );
    },
    changeVolumeNo: (snapshot, nextVol) => {
      const cur = unwrapFamilyState(snapshot, source.initialLayout);
      return wrap(
        applyFamilyLayoutPatch(cur, { defaultVolumeNo: nextVol }),
        WORKBENCH_DISCRETE_DEBOUNCE_MS,
      );
    },
    changeFrontMatterText: (snapshot, patch) => {
      const { volumeNo, ...defaultPatch } = patch;
      let next = unwrapFamilyState(snapshot, source.initialLayout);
      if (volumeNo !== undefined) {
        next = applyFamilyLayoutPatch(next, { defaultVolumeNo: volumeNo });
      }
      const normalizedDefaultPatch: Partial<FamilyFrontMatterDefaults> = {
        ...(defaultPatch as Partial<FamilyFrontMatterDefaults>),
        ...(defaultPatch.compilationDate !== undefined && defaultPatch.coverYear === undefined
          ? { coverYear: undefined }
          : {}),
      };
      if (Object.keys(normalizedDefaultPatch).length > 0) {
        next = applyFrontMatterDefaultsPatch(next, normalizedDefaultPatch);
      }
      return wrap(next, WORKBENCH_TEXT_DEBOUNCE_MS);
    },
    changeFrontMatterStyle: (snapshot, patch, immediate = false) => {
      const cur = unwrapFamilyState(snapshot, source.initialLayout);
      const curDefaults = cur.frontMatterDefaults ?? {};
      const nextLayoutPatch: Partial<FamilyLayoutConfigInput> = {};
      const nextDefaultsPatch: Partial<FamilyFrontMatterDefaults> = {};

      if (
        patch.coverStyle !== undefined ||
        patch.titleStyle !== undefined ||
        patch.coverInsidePreset !== undefined ||
        patch.backCoverInsidePreset !== undefined
      ) {
        nextLayoutPatch.pageTemplates = {
          ...(cur.pageTemplates ?? {}),
          ...(patch.coverStyle !== undefined ? { cover: patch.coverStyle } : {}),
          ...(patch.titleStyle !== undefined ? { title: patch.titleStyle } : {}),
          ...(patch.coverInsidePreset !== undefined
            ? { cover_inside: patch.coverInsidePreset }
            : {}),
          ...(patch.backCoverInsidePreset !== undefined
            ? { back_cover_inside: patch.backCoverInsidePreset }
            : {}),
        };
      }
      if (patch.coverPattern !== undefined) {
        nextLayoutPatch.coverPattern = patch.coverPattern;
      }
      if (patch.coverTitleSlipStyle !== undefined) {
        nextLayoutPatch.coverTitleSlipStyle = patch.coverTitleSlipStyle;
      }
      if (patch.showCoverJunwang !== undefined) {
        nextLayoutPatch.showCoverJunwang = patch.showCoverJunwang;
      }
      if (patch.showCoverHallName !== undefined) {
        nextLayoutPatch.showCoverHallName = patch.showCoverHallName;
      }
      for (const item of COVER_VISIBILITY_OPTIONS) {
        if (patch[item.key] !== undefined) {
          nextLayoutPatch[item.key] = patch[item.key];
        }
      }
      for (const item of TITLE_PAGE_VISIBILITY_OPTIONS) {
        if (patch[item.key] !== undefined) {
          nextLayoutPatch[item.key] = patch[item.key];
        }
      }
      if (patch.showBackCoverJunwang !== undefined) {
        nextLayoutPatch.showBackCoverJunwang = patch.showBackCoverJunwang;
      }
      if (patch.showBackCoverHallName !== undefined) {
        nextLayoutPatch.showBackCoverHallName = patch.showBackCoverHallName;
      }
      if (patch.showBackCoverSeal !== undefined) {
        nextLayoutPatch.showBackCoverSeal = patch.showBackCoverSeal;
      }
      if (patch.showBackCoverCustodyNote !== undefined) {
        nextLayoutPatch.showBackCoverCustodyNote =
          patch.showBackCoverCustodyNote;
        if (patch.showBackCoverCustodyNote) {
          nextDefaultsPatch.summary = FRONT_MATTER_CUSTODY_NOTE;
        }
      }
      if (patch.showCopyrightQr !== undefined) {
        nextDefaultsPatch.showCopyrightQr = patch.showCopyrightQr;
      }
      if ('copyrightQrImageUrl' in patch) {
        nextDefaultsPatch.copyrightQrImageUrl = patch.copyrightQrImageUrl;
      }
      if (patch.resetBgModeToDefault) {
        const key = patch.resetBgModeToDefault;
        nextDefaultsPatch.customPageBgModes = {
          ...(curDefaults.customPageBgModes ?? {}),
          [key]: 'default',
        };
        const nextImages = { ...(curDefaults.customPageImages ?? {}) };
        delete nextImages[key];
        nextDefaultsPatch.customPageImages = nextImages;
        const nextColors = { ...(curDefaults.customPageBackgroundColors ?? {}) };
        delete nextColors[key];
        nextDefaultsPatch.customPageBackgroundColors = nextColors;
      }

      let next = cur;
      if (Object.keys(nextLayoutPatch).length > 0) {
        next = applyFamilyLayoutPatch(next, nextLayoutPatch);
      }
      if (Object.keys(nextDefaultsPatch).length > 0) {
        next = applyFrontMatterDefaultsPatch(next, nextDefaultsPatch);
      }
      return wrap(next, immediate ? 0 : WORKBENCH_DISCRETE_DEBOUNCE_MS);
    },
    changeBgMode: (snapshot, pageKey, mode) => {
      const cur = unwrapFamilyState(snapshot, source.initialLayout);
      return wrap(applyPageBgMode(cur, pageKey, mode), 0);
    },
    changeBgImage: (snapshot, pageKey, url) => {
      const cur = unwrapFamilyState(snapshot, source.initialLayout);
      return wrap(applyPageBgImage(cur, pageKey, url), 0);
    },
    changeBgColor: (snapshot, pageKey, color) => {
      const cur = unwrapFamilyState(snapshot, source.initialLayout);
      return wrap(applyPageBgColor(cur, pageKey, color), 0);
    },
    changePageDirection: (snapshot, pageKey, direction) => {
      const cur = unwrapFamilyState(snapshot, source.initialLayout);
      return wrap(applyPageDirection(cur, pageKey, direction), 0);
    },
    resetToFamilyDefaults: () => null,
    notifyResetComplete: () => {},
  };
}

export function createBookWorkbenchAdapter(
  source: BookWorkbenchSource,
): WorkbenchScopeAdapter {
  const wrap = (
    state: BookWorkbenchDraft,
    delayMs: number,
    replacePublishingMeta?: boolean,
  ): WorkbenchMutationResult => ({
    snapshot: { scope: 'book', state },
    delayMs,
    replacePublishingMeta,
  });

  return {
    scope: 'book',
    entityKey: source.entityKey,
    getInitialSnapshot: () => ({ scope: 'book', state: source.initialDraft }),
    persist: async (payload) => {
      if (payload.snapshot.scope !== 'book') return true;
      return source.persist(payload.snapshot.state, {
        replacePublishingMeta: payload.replacePublishingMeta,
      });
    },
    composeLayout: (snapshot) => {
      const draft = unwrapBookState(snapshot, source.initialDraft);
      return composeBookLayoutConfig(
        source.familyLayout,
        draft.publishingMeta,
        draft.startPageNo,
      );
    },
    resolveFrontMatterValues: (snapshot, composedLayout, currentYear) => {
      const draft = unwrapBookState(snapshot, source.initialDraft);
      return resolveBookFrontMatterFormValues(
        draft,
        composedLayout,
        source.familyLayout,
        currentYear,
      );
    },
    getVolumeNo: (snapshot) => {
      const draft = unwrapBookState(snapshot, source.initialDraft);
      return draft.volumeNo;
    },
    getArchiveCode: (snapshot) => {
      const draft = unwrapBookState(snapshot, source.initialDraft);
      return draft.publishingMeta?.archiveCode ?? '';
    },
    hasOverrides: (snapshot) => {
      const draft = unwrapBookState(snapshot, source.initialDraft);
      return hasBookWorkbenchOverrides(draft.publishingMeta);
    },
    buildPreviewBook: (snapshot, composedLayout, liveHallName) => {
      const draft = unwrapBookState(snapshot, source.initialDraft);
      const fallbackName = source.familyName
        ? `${source.familyName}家谱`
        : '家族谱书';
      return {
        id: source.bookId,
        bookName: draft.bookName.trim() || fallbackName,
        headerName:
          source.headerName?.trim() || draft.bookName.trim() || fallbackName,
        hallName: liveHallName,
        volumeNo: draft.volumeNo.trim() || '卷一',
        editor: draft.editor.trim(),
        compilationDate: draft.compilationDate.trim(),
        sections: source.sections ?? createEmptyBookSections(),
        publishingMeta: composedLayout.publishingMeta,
        startPageNo: draft.startPageNo,
        layoutConfig: composedLayout,
        updatedAt: source.updatedAt ?? '',
      };
    },
    resolveQrPreviewInputs: (composedLayout) => ({
      qrImageDataUrl:
        composedLayout.publishingMeta?.copyrightQrImageUrl ||
        source.qrImageDataUrl,
      qrUrl: source.qrUrl,
    }),
    selectPreset: (snapshot, preset) => {
      const prev = unwrapBookState(snapshot, source.initialDraft);
      return wrap(
        applyBookOverrideLineageStyle(
          prev,
          source.familyLayout,
          preset,
          FRONT_MATTER_CUSTODY_NOTE,
        ),
        0,
      );
    },
    applyLayoutPatch: (snapshot, normalizedPatch) => {
      const prev = unwrapBookState(snapshot, source.initialDraft);
      return wrap(applyBookOverrideLayoutPatch(prev, normalizedPatch), 0);
    },
    changeVolumeNo: (snapshot, nextVol) => {
      const prev = unwrapBookState(snapshot, source.initialDraft);
      return wrap({ ...prev, volumeNo: nextVol }, 0);
    },
    changeFrontMatterText: (snapshot, patch) => {
      const { bookName, volumeNo, editor, compilationDate, ...metaPatch } =
        patch;
      const prev = unwrapBookState(snapshot, source.initialDraft);
      const effectiveMetaPatch: Partial<BookPublishingMeta> = {
        ...(metaPatch as Partial<BookPublishingMeta>),
        ...(compilationDate !== undefined && metaPatch.coverYear === undefined
          ? { coverYear: undefined }
          : {}),
      };
      const next: BookWorkbenchDraft = {
        ...prev,
        ...(bookName !== undefined ? { bookName } : {}),
        ...(volumeNo !== undefined ? { volumeNo } : {}),
        ...(editor !== undefined ? { editor } : {}),
        ...(compilationDate !== undefined ? { compilationDate } : {}),
        ...(Object.keys(effectiveMetaPatch).length > 0
          ? {
              publishingMeta: {
                ...prev.publishingMeta,
                ...effectiveMetaPatch,
              },
            }
          : {}),
      };
      return wrap(next, WORKBENCH_TEXT_DEBOUNCE_MS);
    },
    changeFrontMatterStyle: (snapshot, patch) => {
      const prev = unwrapBookState(snapshot, source.initialDraft);
      let next = prev;
      const metaPatch: Partial<BookPublishingMeta> = {};

      if (
        patch.coverStyle !== undefined ||
        patch.titleStyle !== undefined ||
        patch.coverInsidePreset !== undefined ||
        patch.backCoverInsidePreset !== undefined
      ) {
        metaPatch.pageTemplates = {
          ...(prev.publishingMeta.pageTemplates ?? {}),
          ...(patch.coverStyle !== undefined ? { cover: patch.coverStyle } : {}),
          ...(patch.titleStyle !== undefined ? { title: patch.titleStyle } : {}),
          ...(patch.coverInsidePreset !== undefined
            ? { cover_inside: patch.coverInsidePreset }
            : {}),
          ...(patch.backCoverInsidePreset !== undefined
            ? { back_cover_inside: patch.backCoverInsidePreset }
            : {}),
        };
      }
      // ADR-0194：封一 4 项视觉/显隐直接落入单册 publishingMeta，禁止写入已废止的 layoutOverride
      if (patch.coverPattern !== undefined) {
        metaPatch.coverPattern = patch.coverPattern;
      }
      if (patch.coverTitleSlipStyle !== undefined) {
        metaPatch.coverTitleSlipStyle = patch.coverTitleSlipStyle;
      }
      if (patch.showCoverJunwang !== undefined) {
        metaPatch.showCoverJunwang = patch.showCoverJunwang;
      }
      if (patch.showCoverHallName !== undefined) {
        metaPatch.showCoverHallName = patch.showCoverHallName;
      }
      for (const item of COVER_VISIBILITY_OPTIONS) {
        if (patch[item.key] !== undefined) {
          metaPatch[item.key] = patch[item.key];
        }
      }
      for (const item of TITLE_PAGE_VISIBILITY_OPTIONS) {
        if (patch[item.key] !== undefined) {
          metaPatch[item.key] = patch[item.key];
        }
      }
      if (patch.showBackCoverJunwang !== undefined) {
        metaPatch.showBackCoverJunwang = patch.showBackCoverJunwang;
      }
      if (patch.showBackCoverHallName !== undefined) {
        metaPatch.showBackCoverHallName = patch.showBackCoverHallName;
      }
      if (patch.showBackCoverSeal !== undefined) {
        metaPatch.showBackCoverSeal = patch.showBackCoverSeal;
      }
      if (patch.showBackCoverCustodyNote !== undefined) {
        metaPatch.showBackCoverCustodyNote = patch.showBackCoverCustodyNote;
        if (
          patch.showBackCoverCustodyNote &&
          prev.publishingMeta.summary === undefined
        ) {
          metaPatch.summary = FRONT_MATTER_CUSTODY_NOTE;
        }
      }
      if (patch.showCopyrightQr !== undefined) {
        metaPatch.showCopyrightQr = patch.showCopyrightQr;
      }
      if ('copyrightQrImageUrl' in patch) {
        metaPatch.copyrightQrImageUrl = patch.copyrightQrImageUrl;
      }
      if (patch.resetBgModeToDefault) {
        const key = patch.resetBgModeToDefault;
        metaPatch.customPageBgModes = {
          ...(prev.publishingMeta.customPageBgModes ?? {}),
          [key]: 'default',
        };
        metaPatch.customPageImages = {
          ...(prev.publishingMeta.customPageImages ?? {}),
          [key]: '',
        };
        metaPatch.customPageBackgroundColors = {
          ...(prev.publishingMeta.customPageBackgroundColors ?? {}),
          [key]: '',
        };
      }

      if (Object.keys(metaPatch).length > 0) {
        next = {
          ...next,
          publishingMeta: {
            ...next.publishingMeta,
            ...metaPatch,
          },
        };
      }
      return wrap(next, 0);
    },
    changeBgMode: (snapshot, pageKey, mode) => {
      const prev = unwrapBookState(snapshot, source.initialDraft);
      return wrap(applyBookOverridePageBgMode(prev, pageKey, mode), 0);
    },
    changeBgImage: (snapshot, pageKey, url) => {
      const prev = unwrapBookState(snapshot, source.initialDraft);
      return wrap(applyBookOverridePageBgImage(prev, pageKey, url), 0);
    },
    changeBgColor: (snapshot, pageKey, color) => {
      const prev = unwrapBookState(snapshot, source.initialDraft);
      return wrap(applyBookOverridePageBgColor(prev, pageKey, color), 0);
    },
    changePageDirection: (snapshot, pageKey, direction) => {
      const prev = unwrapBookState(snapshot, source.initialDraft);
      return wrap(applyBookOverridePageDirection(prev, pageKey, direction), 0);
    },
    resetToFamilyDefaults: (snapshot) => {
      const prev = unwrapBookState(snapshot, source.initialDraft);
      return wrap(resetBookDraftToFamilyDefaults(prev), 0, true);
    },
    notifyResetComplete: () => {
      source.onResetComplete?.();
    },
  };
}

export function createWorkbenchScopeAdapter(
  source: BookStyleWorkbenchSource,
): WorkbenchScopeAdapter {
  return source.scope === 'family'
    ? createFamilyWorkbenchAdapter(source)
    : createBookWorkbenchAdapter(source);
}
