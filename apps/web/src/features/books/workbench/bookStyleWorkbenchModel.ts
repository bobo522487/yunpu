import {
  clearBookFrontMatterOverrides,
  composeBookLayoutConfig,
  DEFAULT_FAMILY_LAYOUT,
  extractFamilyLayoutConfig,
  hasBookFrontMatterOverride,
  type BookBindingStyle,
  type BookFrontMatterStyle,
  type BookLayoutOverride,
  type BookPaperSize,
  type BookPublishingMeta,
  type FamilyFrontMatterDefaults,
  type FamilyLayoutConfigInput,
  type FrontMatterBgPageKey,
} from '@yunpu/shared';
import type { BookStylePreset } from '../domain/bookLayoutPresets';
import type { BookLayoutConfig } from '../types';
import type { LayoutSettingsTab } from '../components/BookLayoutSettingsPanel';
import { FRONT_MATTER_CUSTODY_NOTE } from '../domain/bookFrontMatter';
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

/** 规范化装订方式与尺寸组合：古籍线装强制锁定 185×290mm，硬壳精装仅允许 210×285mm 或 185×260mm。 */
export function resolveBindingChangePatch(
  nextBinding: BookBindingStyle,
  currentPaperSize?: BookPaperSize | null,
): {
  bindingStyle: BookBindingStyle;
  openDirection: 'right' | 'left';
  paperSize: BookPaperSize;
} {
  if (nextBinding === 'thread') {
    return {
      bindingStyle: 'thread',
      openDirection: 'right',
      paperSize: 'thread_185x290',
    };
  }
  const validHardcoverSize: BookPaperSize =
    currentPaperSize === 'd16_210x285' || currentPaperSize === 'k16_185x260'
      ? currentPaperSize
      : 'd16_210x285';
  return {
    bindingStyle: 'hardcover',
    openDirection: 'left',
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
  const isModernPreset = preset.id === 'modern_double';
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
  const isModernPreset = preset.id === 'modern_double';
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
  customPageBgModes: Partial<Record<FrontMatterBgPageKey, 'default' | 'custom'>>;
  customPageImages: Partial<Record<FrontMatterBgPageKey, string>>;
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
    customPageBgModes: defaults.customPageBgModes ?? {},
    customPageImages: defaults.customPageImages ?? {},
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
    customPageBgModes: effectiveMeta.customPageBgModes ?? {},
    customPageImages: effectiveMeta.customPageImages ?? {},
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
