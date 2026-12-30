import type { BookFontFamily, BookWritingDirection } from "./enums";
import type {
  BookLayoutConfigInput,
  BookProseTextStyle,
  BookProseTypography,
  BookPublishingMeta,
  BookSectionsInput,
  CatalogSectionCode,
  CatalogVolume,
  FamilyFrontMatterDefaults,
  FamilyLayoutConfigInput,
} from "./schemas";

/** 单本谱书最多允许生成的谱书版本数（API 与 Web 唯一权威上限）。 */
export const MAX_EDITIONS_PER_BOOK = 9;

/** 新建谱书的默认版式配置（API 与 Web 唯一权威默认值，冻结防篡改）。 */
export const DEFAULT_BOOK_LAYOUT: Readonly<BookLayoutConfigInput> =
  Object.freeze({
    bindingStyle: "thread",
    lineageStyle: "euler",
    paperSize: "thread_185x290",
    borderStyle: "double",
    fontFamily: "song",
    density: "standard",
    fishtailStyle: "black",
    showHallName: true,
    showHeaderName: true,
    pageNumberStyle: "chinese",
    articleDirection: "vertical",
    // 封面字段默认全部显示（ADR-0100 / ADR-0162）；封底印章默认关闭。
    showCoverJunwang: true,
    showCoverHallName: true,
    showCoverVolume: true,
    showCoverEditor: true,
    showCoverCompilationDate: true,
    showBackCoverSeal: false,
  });

export interface CanonicalBookSectionDefinition {
  code: CatalogSectionCode;
  title: string;
  hint: string;
}

/** 固定四段谱书目录骨架（ADR-0108）：卷首 / 正文 / 世系 / 附录。 */
export const CANONICAL_BOOK_SECTIONS: readonly CanonicalBookSectionDefinition[] =
  [
    { code: "preface", title: "卷首", hint: "显示在目录之前的内容" },
    { code: "body", title: "正文", hint: "建议放源流、字辈、碑文等" },
    { code: "lineage", title: "世系", hint: "族丁检索表、吊线图、世系表" },
    { code: "appendix", title: "附录", hint: "" },
  ] as const;

export function createDefaultCatalogVolumes(): CatalogVolume[] {
  return CANONICAL_BOOK_SECTIONS.map((sec) => ({
    id: sec.code,
    title: sec.title,
    collapsed: false,
    items: [],
  }));
}

/** 创建空谱书目录结构（固定四段：卷首 / 正文 / 世系 / 附录，并同步写入 volumes）。 */
export function createEmptyBookSections(options?: {
  enabledFixedPages?: BookSectionsInput["enabledFixedPages"];
}): BookSectionsInput {
  return {
    ...(options?.enabledFixedPages !== undefined
      ? { enabledFixedPages: options.enabledFixedPages }
      : {}),
    preface: {
      code: "preface",
      label: "卷首",
      hint: "显示在目录之前的内容",
      collapsed: false,
      items: [],
    },
    body: {
      code: "body",
      label: "正文",
      hint: "建议放源流、字辈、碑文等",
      collapsed: false,
      items: [],
    },
    lineage: {
      code: "lineage",
      label: "世系",
      hint: "族丁检索表、吊线图、世系表",
      collapsed: false,
      items: [],
    },
    appendix: {
      code: "appendix",
      label: "附录",
      hint: "",
      collapsed: false,
      items: [],
    },
    volumes: createDefaultCatalogVolumes(),
  };
}

/** 家族级 1:1 默认版式配置（ADR-0154：纯排版体例，不含单本出版元数据）。 */
export interface ResolvedBookProseTypography {
  body: BookProseTextStyle;
  h1: BookProseTextStyle;
  h2: BookProseTextStyle;
  h3: BookProseTextStyle;
  lineHeight: number;
}

/** 谱文默认排版体例（宋体四号 14pt 正文、黑体二/三/小三标题、1.5 倍行距） */
export const DEFAULT_BOOK_PROSE_TYPOGRAPHY: Readonly<ResolvedBookProseTypography> =
  Object.freeze({
    body: Object.freeze({
      fontFamily: "song" as BookFontFamily,
      fontSizePt: 14,
    }),
    h1: Object.freeze({ fontFamily: "hei" as BookFontFamily, fontSizePt: 22 }),
    h2: Object.freeze({ fontFamily: "hei" as BookFontFamily, fontSizePt: 16 }),
    h3: Object.freeze({ fontFamily: "hei" as BookFontFamily, fontSizePt: 15 }),
    lineHeight: 1.5,
  });

export function resolveBookProseTypography(
  layout?: {
    fontFamily?: BookFontFamily;
    proseTypography?: BookProseTypography;
  } | null,
): ResolvedBookProseTypography {
  const pt = layout?.proseTypography;
  return {
    body: {
      fontFamily:
        pt?.body?.fontFamily ??
        layout?.fontFamily ??
        DEFAULT_BOOK_PROSE_TYPOGRAPHY.body.fontFamily,
      fontSizePt:
        pt?.body?.fontSizePt ?? DEFAULT_BOOK_PROSE_TYPOGRAPHY.body.fontSizePt,
    },
    h1: {
      fontFamily:
        pt?.h1?.fontFamily ?? DEFAULT_BOOK_PROSE_TYPOGRAPHY.h1.fontFamily,
      fontSizePt:
        pt?.h1?.fontSizePt ?? DEFAULT_BOOK_PROSE_TYPOGRAPHY.h1.fontSizePt,
    },
    h2: {
      fontFamily:
        pt?.h2?.fontFamily ?? DEFAULT_BOOK_PROSE_TYPOGRAPHY.h2.fontFamily,
      fontSizePt:
        pt?.h2?.fontSizePt ?? DEFAULT_BOOK_PROSE_TYPOGRAPHY.h2.fontSizePt,
    },
    h3: {
      fontFamily:
        pt?.h3?.fontFamily ?? DEFAULT_BOOK_PROSE_TYPOGRAPHY.h3.fontFamily,
      fontSizePt:
        pt?.h3?.fontSizePt ?? DEFAULT_BOOK_PROSE_TYPOGRAPHY.h3.fontSizePt,
    },
    lineHeight: pt?.lineHeight ?? DEFAULT_BOOK_PROSE_TYPOGRAPHY.lineHeight,
  };
}

/** 单篇谱文排向覆写（ADR-0185）：`null` 表示跟随当前谱书/家族版式 `articleDirection`。 */
export type ArticleWritingModeOverride = BookWritingDirection | null;

/**
 * 从 TipTap `contentJson.attrs` 提取单篇谱文排向覆写（ADR-0185 存量兼容规则）：
 * - 显式 `writingModeOverride` 为 `'horizontal' | 'vertical'` 时原样返回；
 * - 为 `null` 或 `'follow'` 时返回 `null`（跟随版式）；
 * - 缺省（存量旧文档）时：历史 `'vertical'` 保留为单篇竖排覆写，历史 `'horizontal'` 视为未手工覆写（跟随版式）。
 */
export function extractArticleWritingModeOverride(
  contentJson: unknown,
): ArticleWritingModeOverride {
  const attrs = (
    contentJson as { attrs?: Record<string, unknown> } | null | undefined
  )?.attrs;
  if (!attrs) return null;
  const rawOverride = attrs.writingModeOverride;
  if (rawOverride === "horizontal" || rawOverride === "vertical") {
    return rawOverride;
  }
  if (rawOverride === null || rawOverride === "follow") {
    return null;
  }
  return attrs.writingMode === "vertical" ? "vertical" : null;
}

/** 解析版式级默认谱文排向（解耦装订方式，仅在历史快照缺省 `articleDirection` 时回退旧规则）。 */
export function resolveDefaultArticleDirection(
  layout?: Pick<
    BookLayoutConfigInput,
    "articleDirection" | "bindingStyle" | "headerStyle"
  > | null,
): BookWritingDirection {
  if (
    layout?.articleDirection === "horizontal" ||
    layout?.articleDirection === "vertical"
  ) {
    return layout.articleDirection;
  }
  return layout?.bindingStyle === "thread" &&
    layout?.headerStyle !== "style_3" &&
    layout?.headerStyle !== "none"
    ? "vertical"
    : "horizontal";
}

/** 三端唯一谱文排向解析器（单篇覆写优先，其次版式默认）。 */
export function resolveArticleWritingDirection(
  layout?: Pick<
    BookLayoutConfigInput,
    "articleDirection" | "bindingStyle" | "headerStyle"
  > | null,
  override?: ArticleWritingModeOverride,
): BookWritingDirection {
  return override ?? resolveDefaultArticleDirection(layout);
}

export const DEFAULT_FAMILY_LAYOUT: Readonly<FamilyLayoutConfigInput> =
  Object.freeze({
    bindingStyle: "thread",
    lineageStyle: "euler",
    paperSize: "thread_185x290",
    borderStyle: "double",
    fontFamily: "song",
    density: "standard",
    fishtailStyle: "black",
    showHallName: true,
    showHeaderName: true,
    pageNumberStyle: "chinese",
    articleDirection: "vertical",
  });

/** 家族级封面与扉页公共版权默认文案的唯一权威键列表（与 FamilyFrontMatterDefaultsSchema 一一对应）。 */
export const FAMILY_FRONT_MATTER_DEFAULT_KEYS = [
  "showCoverPage",
  "showTitlePage",
  "bookName",
  "coverSubtitle",
  "editionRound",
  "coverYear",
  "compilationDate",
  "editor",
  "responsibleEditor",
  "editorialBoard",
  "publisher",
  "summary",
  "receiptNoMode",
  "archiveCode",
  "issueDate",
  "coverInsideText",
  "backCoverInsideText",
  "bookFormat",
  "printSheets",
  "printRun",
  "volumeTitle",
  "customPageBgModes",
  "customPageImages",
  "customPageBackgroundColors",
  "customPageDirections",
  "customPageWidgets",
  "showCopyrightQr",
  "copyrightQrImageUrl",
  "hiddenFields",
] as const satisfies readonly (keyof FamilyFrontMatterDefaults)[];

export type FamilyFrontMatterDefaultKey =
  (typeof FAMILY_FRONT_MATTER_DEFAULT_KEYS)[number];

const TRUTHY_STRING_FRONT_MATTER_DEFAULT_KEYS: ReadonlySet<FamilyFrontMatterDefaultKey> =
  new Set([
    "coverSubtitle",
    "responsibleEditor",
    "editorialBoard",
    "publisher",
  ]);

function extractFrontMatterDefaultsFromMeta(
  meta: BookPublishingMeta | undefined,
): FamilyFrontMatterDefaults | undefined {
  if (!meta) return undefined;
  const source = meta as Record<string, unknown>;
  const defaults: Record<string, unknown> = {};
  for (const key of FAMILY_FRONT_MATTER_DEFAULT_KEYS) {
    const value = source[key];
    if (value === undefined) continue;
    if (TRUTHY_STRING_FRONT_MATTER_DEFAULT_KEYS.has(key)) {
      if (!value) continue;
    } else if (key === "hiddenFields") {
      if (!Array.isArray(value) || value.length === 0) continue;
    }
    defaults[key] = value;
  }
  return Object.keys(defaults).length > 0
    ? (defaults as FamilyFrontMatterDefaults)
    : undefined;
}

/** 从任意完整或部分 BookLayoutConfig 中剥离单本卷册字段，提取家族级成书体例与封面扉页配置（ADR-0154 / ADR-0155）。 */
export function extractFamilyLayoutConfig(
  raw:
    | (Partial<BookLayoutConfigInput> & {
        pageTemplates?: BookPublishingMeta["pageTemplates"];
        frontMatterFieldStyles?: BookPublishingMeta["fieldStyles"];
        frontMatterDefaults?: FamilyFrontMatterDefaults;
      })
    | null
    | undefined,
): FamilyLayoutConfigInput {
  const source = raw ?? {};
  const {
    startPageNo: _startPageNo,
    publishingMeta,
    pageTemplates,
    frontMatterFieldStyles,
    frontMatterDefaults,
    showCoverBookName,
    showCoverVolumeNo,
    showCoverVolumeTitle,
    showCoverEditionRound,
    showCoverHallName,
    showCoverVolume,
    showCoverEditor,
    showCoverCompilationDate,
    showTitlePageBookName,
    showTitlePageVolumeTitle,
    showTitlePageVolumeNo,
    showTitlePageJunwang,
    showTitlePageHallName,
    ...rest
  } = source;
  const resolvedPageTemplates = pageTemplates ?? publishingMeta?.pageTemplates;
  const resolvedFieldStyles =
    frontMatterFieldStyles ?? publishingMeta?.fieldStyles;
  const coverFlags = {
    showCoverHallName: showCoverHallName ?? publishingMeta?.showCoverHallName,
    showCoverVolume: showCoverVolume ?? publishingMeta?.showCoverVolume,
    showCoverEditor: showCoverEditor ?? publishingMeta?.showCoverEditor,
    showCoverCompilationDate:
      showCoverCompilationDate ?? publishingMeta?.showCoverCompilationDate,
  };
  const falseCoverFlags: Partial<Record<CoverVisibilityKey, false>> = {};
  for (const key of COVER_VISIBILITY_KEYS) {
    if (coverFlags[key] === false) falseCoverFlags[key] = false;
  }
  const titlePageFlags = {
    showTitlePageBookName:
      showTitlePageBookName ?? publishingMeta?.showTitlePageBookName,
    showTitlePageVolumeTitle:
      showTitlePageVolumeTitle ?? publishingMeta?.showTitlePageVolumeTitle,
    showTitlePageVolumeNo:
      showTitlePageVolumeNo ?? publishingMeta?.showTitlePageVolumeNo,
    showTitlePageJunwang:
      showTitlePageJunwang ?? publishingMeta?.showTitlePageJunwang,
    showTitlePageHallName:
      showTitlePageHallName ?? publishingMeta?.showTitlePageHallName,
  };
  const explicitTitlePageFlags: Partial<
    Record<TitlePageVisibilityKey, boolean>
  > = {};
  for (const key of TITLE_PAGE_VISIBILITY_KEYS) {
    if (titlePageFlags[key] !== undefined) {
      explicitTitlePageFlags[key] = titlePageFlags[key];
    }
  }
  const resolvedDefaults =
    frontMatterDefaults ?? extractFrontMatterDefaultsFromMeta(publishingMeta);

  return {
    ...DEFAULT_FAMILY_LAYOUT,
    ...rest,
    ...falseCoverFlags,
    ...((showCoverBookName ?? publishingMeta?.showCoverBookName) !== undefined
      ? {
          showCoverBookName:
            showCoverBookName ?? publishingMeta?.showCoverBookName,
        }
      : {}),
    ...((showCoverVolumeNo ?? publishingMeta?.showCoverVolumeNo) !== undefined
      ? {
          showCoverVolumeNo:
            showCoverVolumeNo ?? publishingMeta?.showCoverVolumeNo,
        }
      : {}),
    ...((showCoverVolumeTitle ?? publishingMeta?.showCoverVolumeTitle) !==
    undefined
      ? {
          showCoverVolumeTitle:
            showCoverVolumeTitle ?? publishingMeta?.showCoverVolumeTitle,
        }
      : {}),
    ...((showCoverEditionRound ?? publishingMeta?.showCoverEditionRound) !==
    undefined
      ? {
          showCoverEditionRound:
            showCoverEditionRound ?? publishingMeta?.showCoverEditionRound,
        }
      : {}),
    ...explicitTitlePageFlags,
    ...(resolvedPageTemplates ? { pageTemplates: resolvedPageTemplates } : {}),
    ...(resolvedFieldStyles
      ? { frontMatterFieldStyles: resolvedFieldStyles }
      : {}),
    ...(resolvedDefaults ? { frontMatterDefaults: resolvedDefaults } : {}),
  };
}

/** 封面 4 个字段显隐开关的唯一权威键列表（家族级 SSOT，ADR-0155）。 */
export const COVER_VISIBILITY_KEYS = [
  "showCoverHallName",
  "showCoverVolume",
  "showCoverEditor",
  "showCoverCompilationDate",
] as const;

export type CoverVisibilityKey = (typeof COVER_VISIBILITY_KEYS)[number];

/** 扉页正面 5 个字段显隐开关的唯一权威键列表（ADR-0164 修订）。 */
export const TITLE_PAGE_VISIBILITY_KEYS = [
  "showTitlePageBookName",
  "showTitlePageVolumeTitle",
  "showTitlePageVolumeNo",
  "showTitlePageJunwang",
  "showTitlePageHallName",
] as const;

export type TitlePageVisibilityKey =
  (typeof TITLE_PAGE_VISIBILITY_KEYS)[number];
export type CoverVisibilityFlags = Record<CoverVisibilityKey, boolean>;

/**
 * 解析封面 4 个显隐开关的运行时取值（唯一权威解析入口）：
 * 家族级 layoutConfig 优先，其次兼容历史快照中的 publishingMeta，默认全开。
 */
export function resolveCoverVisibilityFlags(
  primary?: Partial<Record<CoverVisibilityKey, boolean>> | null,
  legacyMeta?: Partial<Record<CoverVisibilityKey, boolean>> | null,
): CoverVisibilityFlags {
  return {
    showCoverHallName:
      primary?.showCoverHallName ?? legacyMeta?.showCoverHallName ?? true,
    showCoverVolume:
      primary?.showCoverVolume ?? legacyMeta?.showCoverVolume ?? true,
    showCoverEditor:
      primary?.showCoverEditor ?? legacyMeta?.showCoverEditor ?? true,
    showCoverCompilationDate:
      primary?.showCoverCompilationDate ??
      legacyMeta?.showCoverCompilationDate ??
      true,
  };
}

/** 从创建/更新谱书请求中提取单本出版元数据与起始页码（兼容旧版通过 layoutConfig 传入单本字段）。 */
export function extractBookPublishingPayload(input: {
  publishingMeta?: BookPublishingMeta;
  startPageNo?: number;
  layoutConfig?: Partial<BookLayoutConfigInput>;
}): { publishingMeta: BookPublishingMeta; startPageNo: number } {
  const fromLayout = input.layoutConfig;
  const baseMeta: BookPublishingMeta = {
    ...(fromLayout?.publishingMeta ?? {}),
    ...(input.publishingMeta ?? {}),
  };
  for (const key of COVER_VISIBILITY_KEYS) {
    if (baseMeta[key] === undefined && fromLayout?.[key] !== undefined) {
      baseMeta[key] = fromLayout[key];
    }
  }
  const rawStart = input.startPageNo ?? fromLayout?.startPageNo ?? 1;
  const startPageNo =
    Number.isInteger(rawStart) && rawStart >= 1 && rawStart <= 99999
      ? rawStart
      : 1;
  return { publishingMeta: baseMeta, startPageNo };
}

/** 单册封面扉页视觉覆写键列表（ADR-0171）：一键「恢复跟随家族默认」时仅清除这些键，保留单册事实字段。 */
export const FRONT_MATTER_OVERRIDE_KEYS = [
  "pageTemplates",
  "fieldStyles",
  "coverPattern",
  "coverTitleSlipStyle",
  "showCoverJunwang",
  "showCoverHallName",
  "showCoverVolume",
  "showCoverEditor",
  "showCoverBookName",
  "showCoverVolumeNo",
  "showCoverVolumeTitle",
  "showCoverEditionRound",
  "showCoverCompilationDate",
  "showTitlePageBookName",
  "showTitlePageVolumeTitle",
  "showTitlePageVolumeNo",
  "showTitlePageJunwang",
  "showTitlePageHallName",
  "showBackCoverJunwang",
  "showBackCoverHallName",
  "showBackCoverSeal",
  "showBackCoverCustodyNote",
  "customPageBgModes",
  "customPageImages",
  "customPageBackgroundColors",
  "customPageDirections",
  "customPageWidgets",
  "showCopyrightQr",
  "copyrightQrImageUrl",
  "hiddenFields",
  "showCoverPage",
  "showTitlePage",
] as const;

export type FrontMatterOverrideKey =
  (typeof FRONT_MATTER_OVERRIDE_KEYS)[number];

/** 判断单本谱书是否存在封面扉页视觉覆写（不含卷册事实字段与体例覆写）。 */
export function hasBookFrontMatterOverride(
  meta: BookPublishingMeta | null | undefined,
): boolean {
  if (!meta) return false;
  for (const key of FRONT_MATTER_OVERRIDE_KEYS) {
    const val = meta[key];
    if (val === undefined) continue;
    if (Array.isArray(val)) {
      if (val.length > 0) return true;
      continue;
    }
    if (typeof val === "object" && val !== null) {
      if (Object.values(val).some((v) => v !== undefined)) return true;
      continue;
    }
    return true;
  }
  return false;
}

/** 清除单本谱书的封面扉页视觉覆写，保留单册卷名、印张、印数、领谱字号等事实字段（ADR-0171）。 */
export function clearBookFrontMatterOverrides(
  meta: BookPublishingMeta | null | undefined,
): BookPublishingMeta {
  if (!meta) return {};
  const next: BookPublishingMeta = { ...meta };
  for (const key of FRONT_MATTER_OVERRIDE_KEYS) {
    delete next[key];
  }
  return next;
}

function mergeDefinedRecord<T extends Record<string, unknown>>(
  base?: T,
  override?: T,
): T | undefined {
  if (!base && !override) return undefined;
  const merged: Record<string, unknown> = { ...(base ?? {}) };
  if (override) {
    for (const [key, value] of Object.entries(override)) {
      if (value !== undefined) {
        merged[key] = value;
      }
    }
  }
  return Object.keys(merged).length > 0 ? (merged as T) : undefined;
}

/**
 * 将家族默认母版与单本谱书卷册及封面视觉字段合成为运行时完整的 BookLayoutConfig（ADR-0154 / ADR-0194）。
 * 自 ADR-0194 起：
 * - 内页体例与生成参数以家族设置为唯一真相源，忽略单册 layoutOverride 与家族 presetProfiles；
 * - 封面 / 封二 / 扉页（正反面）/ 封三 / 封底的 6 项视觉键归还单本谱书独立维护（单册优先，缺省回退家族）。
 */
export function composeBookLayoutConfig(
  familyLayout: FamilyLayoutConfigInput | null | undefined,
  publishingMeta: BookPublishingMeta | null | undefined,
  startPageNo?: number | null,
): BookLayoutConfigInput {
  const base = extractFamilyLayoutConfig(familyLayout);
  const {
    pageTemplates,
    frontMatterFieldStyles,
    frontMatterDefaults,
    presetProfiles: _ignoredPresetProfiles,
    defaultStartPageNo,
    showCoverBookName: familyShowCoverBookName,
    showCoverVolumeNo: familyShowCoverVolumeNo,
    showCoverVolumeTitle: familyShowCoverVolumeTitle,
    showCoverEditionRound: familyShowCoverEditionRound,
    showCoverJunwang: familyShowCoverJunwang,
    showCoverHallName: familyShowCoverHallName,
    showCoverVolume: familyShowCoverVolume,
    showCoverEditor: familyShowCoverEditor,
    showCoverCompilationDate: familyShowCoverCompilationDate,
    showTitlePageBookName: familyShowTitlePageBookName,
    showTitlePageVolumeTitle: familyShowTitlePageVolumeTitle,
    showTitlePageVolumeNo: familyShowTitlePageVolumeNo,
    showTitlePageJunwang: familyShowTitlePageJunwang,
    showTitlePageHallName: familyShowTitlePageHallName,
    showBackCoverJunwang: familyShowBackCoverJunwang,
    showBackCoverHallName: familyShowBackCoverHallName,
    showBackCoverSeal: familyShowBackCoverSeal,
    showBackCoverCustodyNote: familyShowBackCoverCustodyNote,
    coverPattern: familyCoverPattern,
    coverTitleSlipStyle: familyCoverTitleSlipStyle,
    ...familyFields
  } = base;
  const bookMeta = publishingMeta ?? {};
  // ADR-0194：封面/扉页/封底 6 项视觉键支持单册独立覆写（缺省回退家族）
  const mergedPageTemplates = mergeDefinedRecord(
    pageTemplates,
    bookMeta.pageTemplates,
  );
  const mergedFieldStyles = mergeDefinedRecord(
    frontMatterFieldStyles,
    bookMeta.fieldStyles,
  );
  const mergedCustomPageBgModes = mergeDefinedRecord(
    frontMatterDefaults?.customPageBgModes,
    bookMeta.customPageBgModes,
  );
  const mergedCustomPageImages = mergeDefinedRecord(
    frontMatterDefaults?.customPageImages,
    bookMeta.customPageImages,
  );
  const mergedCustomPageBackgroundColors = mergeDefinedRecord(
    frontMatterDefaults?.customPageBackgroundColors,
    bookMeta.customPageBackgroundColors,
  );
  const mergedCustomPageDirections = mergeDefinedRecord(
    frontMatterDefaults?.customPageDirections,
    bookMeta.customPageDirections,
  );
  const mergedCustomPageWidgets = mergeDefinedRecord(
    frontMatterDefaults?.customPageWidgets,
    bookMeta.customPageWidgets,
  );
  const effectiveCoverPattern = bookMeta.coverPattern ?? familyCoverPattern;
  const effectiveCoverTitleSlipStyle =
    bookMeta.coverTitleSlipStyle ?? familyCoverTitleSlipStyle;
  const effectiveShowCoverBookName =
    bookMeta.showCoverBookName ?? familyShowCoverBookName;
  const effectiveShowCoverVolumeNo =
    bookMeta.showCoverVolumeNo ?? familyShowCoverVolumeNo;
  const effectiveShowCoverVolumeTitle =
    bookMeta.showCoverVolumeTitle ?? familyShowCoverVolumeTitle;
  const effectiveShowCoverEditionRound =
    bookMeta.showCoverEditionRound ?? familyShowCoverEditionRound;
  const effectiveShowCoverJunwang =
    bookMeta.showCoverJunwang ?? familyShowCoverJunwang;
  const effectiveShowTitlePageBookName =
    bookMeta.showTitlePageBookName ?? familyShowTitlePageBookName;
  const effectiveShowTitlePageVolumeTitle =
    bookMeta.showTitlePageVolumeTitle ?? familyShowTitlePageVolumeTitle;
  const effectiveShowTitlePageVolumeNo =
    bookMeta.showTitlePageVolumeNo ?? familyShowTitlePageVolumeNo;
  const effectiveShowTitlePageJunwang =
    bookMeta.showTitlePageJunwang ?? familyShowTitlePageJunwang;
  const effectiveShowTitlePageHallName =
    bookMeta.showTitlePageHallName ?? familyShowTitlePageHallName;
  const effectiveShowBackCoverJunwang =
    bookMeta.showBackCoverJunwang ?? familyShowBackCoverJunwang;
  const effectiveShowBackCoverHallName =
    bookMeta.showBackCoverHallName ?? familyShowBackCoverHallName;
  const effectiveShowBackCoverSeal =
    bookMeta.showBackCoverSeal ?? familyShowBackCoverSeal;
  const effectiveShowBackCoverCustodyNote =
    bookMeta.showBackCoverCustodyNote ?? familyShowBackCoverCustodyNote;

  const {
    customPageBgModes: _ignoredBgModes,
    customPageImages: _ignoredBgImages,
    customPageBackgroundColors: _ignoredBgColors,
    customPageDirections: _ignoredPageDirections,
    customPageWidgets: _ignoredPageWidgets,
    pageTemplates: _ignoredPageTemplates,
    fieldStyles: _ignoredFieldStyles,
    coverPattern: _ignoredCoverPattern,
    coverTitleSlipStyle: _ignoredSlipStyle,
    layoutOverride: _ignoredLayoutOverride,
    ...bookFactMeta
  } = bookMeta;

  const meta: BookPublishingMeta = {
    ...(frontMatterDefaults?.showCoverPage !== undefined
      ? { showCoverPage: frontMatterDefaults.showCoverPage }
      : {}),
    ...(frontMatterDefaults?.showTitlePage !== undefined
      ? { showTitlePage: frontMatterDefaults.showTitlePage }
      : {}),
    ...(frontMatterDefaults?.coverSubtitle
      ? { coverSubtitle: frontMatterDefaults.coverSubtitle }
      : {}),
    ...(frontMatterDefaults?.editionRound
      ? { editionRound: frontMatterDefaults.editionRound }
      : {}),
    ...(frontMatterDefaults?.coverYear !== undefined
      ? { coverYear: frontMatterDefaults.coverYear }
      : {}),
    ...(frontMatterDefaults?.responsibleEditor
      ? { responsibleEditor: frontMatterDefaults.responsibleEditor }
      : {}),
    ...(frontMatterDefaults?.editorialBoard
      ? { editorialBoard: frontMatterDefaults.editorialBoard }
      : {}),
    ...(frontMatterDefaults?.publisher
      ? { publisher: frontMatterDefaults.publisher }
      : {}),
    ...(frontMatterDefaults?.summary !== undefined
      ? { summary: frontMatterDefaults.summary }
      : {}),
    ...(frontMatterDefaults?.receiptNoMode !== undefined
      ? { receiptNoMode: frontMatterDefaults.receiptNoMode }
      : {}),
    ...(frontMatterDefaults?.archiveCode !== undefined
      ? { archiveCode: frontMatterDefaults.archiveCode }
      : {}),
    ...(frontMatterDefaults?.issueDate !== undefined
      ? { issueDate: frontMatterDefaults.issueDate }
      : {}),
    ...(frontMatterDefaults?.coverInsideText !== undefined
      ? { coverInsideText: frontMatterDefaults.coverInsideText }
      : {}),
    ...(frontMatterDefaults?.backCoverInsideText !== undefined
      ? { backCoverInsideText: frontMatterDefaults.backCoverInsideText }
      : {}),
    ...(frontMatterDefaults?.bookFormat !== undefined
      ? { bookFormat: frontMatterDefaults.bookFormat }
      : {}),
    ...(frontMatterDefaults?.printSheets !== undefined
      ? { printSheets: frontMatterDefaults.printSheets }
      : {}),
    ...(frontMatterDefaults?.printRun !== undefined
      ? { printRun: frontMatterDefaults.printRun }
      : {}),
    ...(frontMatterDefaults?.volumeTitle !== undefined
      ? { volumeTitle: frontMatterDefaults.volumeTitle }
      : {}),
    ...(frontMatterDefaults?.showCopyrightQr !== undefined
      ? { showCopyrightQr: frontMatterDefaults.showCopyrightQr }
      : {}),
    ...(frontMatterDefaults?.copyrightQrImageUrl !== undefined
      ? { copyrightQrImageUrl: frontMatterDefaults.copyrightQrImageUrl }
      : {}),
    ...(frontMatterDefaults?.hiddenFields
      ? { hiddenFields: frontMatterDefaults.hiddenFields }
      : {}),
    ...bookFactMeta,
    ...(mergedCustomPageBgModes
      ? { customPageBgModes: mergedCustomPageBgModes }
      : {}),
    ...(mergedCustomPageImages
      ? { customPageImages: mergedCustomPageImages }
      : {}),
    ...(mergedCustomPageBackgroundColors
      ? { customPageBackgroundColors: mergedCustomPageBackgroundColors }
      : {}),
    ...(mergedCustomPageDirections
      ? { customPageDirections: mergedCustomPageDirections }
      : {}),
    ...(mergedCustomPageWidgets
      ? { customPageWidgets: mergedCustomPageWidgets }
      : {}),
    ...(mergedPageTemplates ? { pageTemplates: mergedPageTemplates } : {}),
    ...(mergedFieldStyles ? { fieldStyles: mergedFieldStyles } : {}),
    ...(effectiveCoverPattern ? { coverPattern: effectiveCoverPattern } : {}),
    ...(effectiveCoverTitleSlipStyle
      ? { coverTitleSlipStyle: effectiveCoverTitleSlipStyle }
      : {}),
    ...(effectiveShowCoverBookName !== undefined
      ? { showCoverBookName: effectiveShowCoverBookName }
      : {}),
    ...(effectiveShowCoverVolumeNo !== undefined
      ? { showCoverVolumeNo: effectiveShowCoverVolumeNo }
      : {}),
    ...(effectiveShowCoverVolumeTitle !== undefined
      ? { showCoverVolumeTitle: effectiveShowCoverVolumeTitle }
      : {}),
    ...(effectiveShowCoverEditionRound !== undefined
      ? { showCoverEditionRound: effectiveShowCoverEditionRound }
      : {}),
    ...(effectiveShowCoverJunwang !== undefined
      ? { showCoverJunwang: effectiveShowCoverJunwang }
      : {}),
    ...(effectiveShowTitlePageBookName !== undefined
      ? { showTitlePageBookName: effectiveShowTitlePageBookName }
      : {}),
    ...(effectiveShowTitlePageVolumeTitle !== undefined
      ? { showTitlePageVolumeTitle: effectiveShowTitlePageVolumeTitle }
      : {}),
    ...(effectiveShowTitlePageVolumeNo !== undefined
      ? { showTitlePageVolumeNo: effectiveShowTitlePageVolumeNo }
      : {}),
    ...(effectiveShowTitlePageJunwang !== undefined
      ? { showTitlePageJunwang: effectiveShowTitlePageJunwang }
      : {}),
    ...(effectiveShowTitlePageHallName !== undefined
      ? { showTitlePageHallName: effectiveShowTitlePageHallName }
      : {}),
    ...(effectiveShowBackCoverJunwang !== undefined
      ? { showBackCoverJunwang: effectiveShowBackCoverJunwang }
      : {}),
    ...(effectiveShowBackCoverHallName !== undefined
      ? { showBackCoverHallName: effectiveShowBackCoverHallName }
      : {}),
    ...(effectiveShowBackCoverSeal !== undefined
      ? { showBackCoverSeal: effectiveShowBackCoverSeal }
      : {}),
    ...(effectiveShowBackCoverCustodyNote !== undefined
      ? { showBackCoverCustodyNote: effectiveShowBackCoverCustodyNote }
      : {}),
  };
  // 单册显式封面显隐开关优先于家族默认（ADR-0171）
  const coverVisibility = resolveCoverVisibilityFlags(
    {
      showCoverHallName: bookMeta.showCoverHallName ?? familyShowCoverHallName,
      showCoverVolume: bookMeta.showCoverVolume ?? familyShowCoverVolume,
      showCoverEditor: bookMeta.showCoverEditor ?? familyShowCoverEditor,
      showCoverCompilationDate:
        bookMeta.showCoverCompilationDate ?? familyShowCoverCompilationDate,
    },
    bookMeta,
  );
  const fallbackStart =
    typeof defaultStartPageNo === "number" &&
    Number.isInteger(defaultStartPageNo) &&
    defaultStartPageNo >= 1
      ? defaultStartPageNo
      : 1;
  const effectiveStartPageNo =
    typeof startPageNo === "number" &&
    Number.isInteger(startPageNo) &&
    startPageNo >= 1
      ? startPageNo
      : fallbackStart;

  return {
    ...familyFields,
    startPageNo: effectiveStartPageNo,
    ...coverVisibility,
    ...(effectiveShowCoverBookName !== undefined
      ? { showCoverBookName: effectiveShowCoverBookName }
      : {}),
    ...(effectiveShowCoverVolumeNo !== undefined
      ? { showCoverVolumeNo: effectiveShowCoverVolumeNo }
      : {}),
    ...(effectiveShowCoverVolumeTitle !== undefined
      ? { showCoverVolumeTitle: effectiveShowCoverVolumeTitle }
      : {}),
    ...(effectiveShowCoverEditionRound !== undefined
      ? { showCoverEditionRound: effectiveShowCoverEditionRound }
      : {}),
    ...(effectiveShowCoverJunwang !== undefined
      ? { showCoverJunwang: effectiveShowCoverJunwang }
      : {}),
    ...(effectiveShowTitlePageBookName !== undefined
      ? { showTitlePageBookName: effectiveShowTitlePageBookName }
      : {}),
    ...(effectiveShowTitlePageVolumeTitle !== undefined
      ? { showTitlePageVolumeTitle: effectiveShowTitlePageVolumeTitle }
      : {}),
    ...(effectiveShowTitlePageVolumeNo !== undefined
      ? { showTitlePageVolumeNo: effectiveShowTitlePageVolumeNo }
      : {}),
    ...(effectiveShowTitlePageJunwang !== undefined
      ? { showTitlePageJunwang: effectiveShowTitlePageJunwang }
      : {}),
    ...(effectiveShowTitlePageHallName !== undefined
      ? { showTitlePageHallName: effectiveShowTitlePageHallName }
      : {}),
    ...(effectiveShowBackCoverJunwang !== undefined
      ? { showBackCoverJunwang: effectiveShowBackCoverJunwang }
      : {}),
    ...(effectiveShowBackCoverHallName !== undefined
      ? { showBackCoverHallName: effectiveShowBackCoverHallName }
      : {}),
    ...(effectiveShowBackCoverSeal !== undefined
      ? { showBackCoverSeal: effectiveShowBackCoverSeal }
      : {}),
    ...(effectiveShowBackCoverCustodyNote !== undefined
      ? { showBackCoverCustodyNote: effectiveShowBackCoverCustodyNote }
      : {}),
    ...(effectiveCoverPattern ? { coverPattern: effectiveCoverPattern } : {}),
    ...(effectiveCoverTitleSlipStyle
      ? { coverTitleSlipStyle: effectiveCoverTitleSlipStyle }
      : {}),
    publishingMeta: meta,
  };
}

/** 规范键深比较：忽略对象键插入顺序与值为 undefined 的缺省键。 */
function canonicalEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (
    typeof a !== "object" ||
    typeof b !== "object" ||
    a === null ||
    b === null
  ) {
    return false;
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) {
      return false;
    }
    for (let i = 0; i < a.length; i += 1) {
      if (!canonicalEqual(a[i], b[i])) return false;
    }
    return true;
  }
  const objA = a as Record<string, unknown>;
  const objB = b as Record<string, unknown>;
  const keysA = Object.keys(objA).filter((k) => objA[k] !== undefined);
  const keysB = Object.keys(objB).filter((k) => objB[k] !== undefined);
  if (keysA.length !== keysB.length) return false;
  for (const key of keysA) {
    if (objB[key] === undefined && objA[key] !== undefined) return false;
    if (!canonicalEqual(objA[key], objB[key])) return false;
  }
  return true;
}

/** 判断某份已固化谱书版本的版式快照是否已落后于当前生效版式（忽略不对等的家族默认起始页码/卷号字段）。 */
export function isEditionLayoutStale(
  editionLayoutSnapshot: BookLayoutConfigInput | null | undefined,
  currentLayout:
    | BookLayoutConfigInput
    | FamilyLayoutConfigInput
    | null
    | undefined,
): boolean {
  if (!editionLayoutSnapshot || !currentLayout) return false;
  const {
    defaultStartPageNo: _aStart,
    defaultVolumeNo: _aVol,
    presetProfiles: _aPresets,
    ...comparableA
  } = extractFamilyLayoutConfig(editionLayoutSnapshot);
  const {
    defaultStartPageNo: _bStart,
    defaultVolumeNo: _bVol,
    presetProfiles: _bPresets,
    ...comparableB
  } = extractFamilyLayoutConfig(currentLayout);
  return !canonicalEqual(comparableA, comparableB);
}
