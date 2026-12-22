import type { BookFontFamily } from "./enums";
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
    // 封面字段默认全部显示（ADR-0100）；显式写入便于快照可读。
    showCoverHallName: true,
    showCoverVolume: true,
    showCoverEditor: true,
    showCoverCompilationDate: true,
  });

export interface CanonicalBookSectionDefinition {
  code: CatalogSectionCode;
  title: string;
  hint: string;
}

/** 固定四段谱书目录骨架（ADR-0108）：卷首 / 正文 / 谱系 / 附录。 */
export const CANONICAL_BOOK_SECTIONS: readonly CanonicalBookSectionDefinition[] =
  [
    { code: "preface", title: "卷首", hint: "显示在目录之前的内容" },
    { code: "body", title: "正文", hint: "建议放源流、字辈、碑文等" },
    { code: "lineage", title: "谱系", hint: "族丁检索表、吊线图、谱系表" },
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

/** 创建空谱书目录结构（固定四段：卷首 / 正文 / 谱系 / 附录，并同步写入 volumes）。 */
export function createEmptyBookSections(): BookSectionsInput {
  return {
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
      label: "谱系",
      hint: "族丁检索表、吊线图、谱系表",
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
    body: Object.freeze({ fontFamily: "song" as BookFontFamily, fontSizePt: 14 }),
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
      fontFamily: pt?.body?.fontFamily ?? layout?.fontFamily ?? DEFAULT_BOOK_PROSE_TYPOGRAPHY.body.fontFamily,
      fontSizePt: pt?.body?.fontSizePt ?? DEFAULT_BOOK_PROSE_TYPOGRAPHY.body.fontSizePt,
    },
    h1: {
      fontFamily: pt?.h1?.fontFamily ?? DEFAULT_BOOK_PROSE_TYPOGRAPHY.h1.fontFamily,
      fontSizePt: pt?.h1?.fontSizePt ?? DEFAULT_BOOK_PROSE_TYPOGRAPHY.h1.fontSizePt,
    },
    h2: {
      fontFamily: pt?.h2?.fontFamily ?? DEFAULT_BOOK_PROSE_TYPOGRAPHY.h2.fontFamily,
      fontSizePt: pt?.h2?.fontSizePt ?? DEFAULT_BOOK_PROSE_TYPOGRAPHY.h2.fontSizePt,
    },
    h3: {
      fontFamily: pt?.h3?.fontFamily ?? DEFAULT_BOOK_PROSE_TYPOGRAPHY.h3.fontFamily,
      fontSizePt: pt?.h3?.fontSizePt ?? DEFAULT_BOOK_PROSE_TYPOGRAPHY.h3.fontSizePt,
    },
    lineHeight: pt?.lineHeight ?? DEFAULT_BOOK_PROSE_TYPOGRAPHY.lineHeight,
  };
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
  });

function extractFrontMatterDefaultsFromMeta(
  meta: BookPublishingMeta | undefined,
): FamilyFrontMatterDefaults | undefined {
  if (!meta) return undefined;
  const defaults: FamilyFrontMatterDefaults = {};
  if (meta.showCoverPage !== undefined)
    defaults.showCoverPage = meta.showCoverPage;
  if (meta.showTitlePage !== undefined)
    defaults.showTitlePage = meta.showTitlePage;
  if (meta.coverSubtitle) defaults.coverSubtitle = meta.coverSubtitle;
  if (meta.responsibleEditor)
    defaults.responsibleEditor = meta.responsibleEditor;
  if (meta.editorialBoard) defaults.editorialBoard = meta.editorialBoard;
  if (meta.publisher) defaults.publisher = meta.publisher;
  if (meta.summary !== undefined) defaults.summary = meta.summary;
  if (meta.hiddenFields && meta.hiddenFields.length > 0) {
    defaults.hiddenFields = meta.hiddenFields;
  }
  return Object.keys(defaults).length > 0 ? defaults : undefined;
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
    showCoverHallName,
    showCoverVolume,
    showCoverEditor,
    showCoverCompilationDate,
    ...rest
  } = source;
  const resolvedPageTemplates = pageTemplates ?? publishingMeta?.pageTemplates;
  const resolvedFieldStyles =
    frontMatterFieldStyles ?? publishingMeta?.fieldStyles;
  const resolvedShowCoverHallName =
    showCoverHallName ?? publishingMeta?.showCoverHallName;
  const resolvedShowCoverVolume =
    showCoverVolume ?? publishingMeta?.showCoverVolume;
  const resolvedShowCoverEditor =
    showCoverEditor ?? publishingMeta?.showCoverEditor;
  const resolvedShowCoverCompilationDate =
    showCoverCompilationDate ?? publishingMeta?.showCoverCompilationDate;
  const resolvedDefaults =
    frontMatterDefaults ?? extractFrontMatterDefaultsFromMeta(publishingMeta);

  return {
    ...DEFAULT_FAMILY_LAYOUT,
    ...rest,
    ...(resolvedShowCoverHallName === false
      ? { showCoverHallName: false }
      : {}),
    ...(resolvedShowCoverVolume === false ? { showCoverVolume: false } : {}),
    ...(resolvedShowCoverEditor === false ? { showCoverEditor: false } : {}),
    ...(resolvedShowCoverCompilationDate === false
      ? { showCoverCompilationDate: false }
      : {}),
    ...(resolvedPageTemplates ? { pageTemplates: resolvedPageTemplates } : {}),
    ...(resolvedFieldStyles
      ? { frontMatterFieldStyles: resolvedFieldStyles }
      : {}),
    ...(resolvedDefaults ? { frontMatterDefaults: resolvedDefaults } : {}),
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
  if (
    baseMeta.showCoverHallName === undefined &&
    fromLayout?.showCoverHallName !== undefined
  ) {
    baseMeta.showCoverHallName = fromLayout.showCoverHallName;
  }
  if (
    baseMeta.showCoverVolume === undefined &&
    fromLayout?.showCoverVolume !== undefined
  ) {
    baseMeta.showCoverVolume = fromLayout.showCoverVolume;
  }
  if (
    baseMeta.showCoverEditor === undefined &&
    fromLayout?.showCoverEditor !== undefined
  ) {
    baseMeta.showCoverEditor = fromLayout.showCoverEditor;
  }
  if (
    baseMeta.showCoverCompilationDate === undefined &&
    fromLayout?.showCoverCompilationDate !== undefined
  ) {
    baseMeta.showCoverCompilationDate = fromLayout.showCoverCompilationDate;
  }
  const rawStart = input.startPageNo ?? fromLayout?.startPageNo ?? 1;
  const startPageNo =
    Number.isInteger(rawStart) && rawStart >= 1 && rawStart <= 99999
      ? rawStart
      : 1;
  return { publishingMeta: baseMeta, startPageNo };
}

/**
 * 将家族唯一版式配置与单本谱书出版元数据/起始页码合成为运行时完整的 BookLayoutConfig（ADR-0154）。
 * 家族版式字段始终以 familyLayout 为唯一真源，单本仅提供 publishingMeta / showCover* / startPageNo。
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
    defaultStartPageNo,
    showCoverHallName: familyShowCoverHallName,
    showCoverVolume: familyShowCoverVolume,
    showCoverEditor: familyShowCoverEditor,
    showCoverCompilationDate: familyShowCoverCompilationDate,
    ...familyFields
  } = base;
  const bookMeta = publishingMeta ?? {};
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
    ...(frontMatterDefaults?.hiddenFields
      ? { hiddenFields: frontMatterDefaults.hiddenFields }
      : {}),
    ...bookMeta,
    // 家族级封面/扉页视觉模板、字段级排版与显隐开关为全族唯一真源（ADR-0155）
    ...(pageTemplates ? { pageTemplates } : {}),
    ...(frontMatterFieldStyles ? { fieldStyles: frontMatterFieldStyles } : {}),
  };
  const showCoverHallName =
    familyShowCoverHallName ?? bookMeta.showCoverHallName ?? true;
  const showCoverVolume =
    familyShowCoverVolume ?? bookMeta.showCoverVolume ?? true;
  const showCoverEditor =
    familyShowCoverEditor ?? bookMeta.showCoverEditor ?? true;
  const showCoverCompilationDate =
    familyShowCoverCompilationDate ?? bookMeta.showCoverCompilationDate ?? true;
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
    showCoverHallName,
    showCoverVolume,
    showCoverEditor,
    showCoverCompilationDate,
    publishingMeta: meta,
  };
}

/** 判断某份已固化谱书版本的版式快照是否已落后于当前家族版式设置（用于温和提示，不篡改历史版本）。 */
export function isEditionLayoutStale(
  editionLayoutSnapshot: BookLayoutConfigInput | null | undefined,
  currentFamilyLayout: FamilyLayoutConfigInput | null | undefined,
): boolean {
  if (!editionLayoutSnapshot || !currentFamilyLayout) return false;
  const a = extractFamilyLayoutConfig(editionLayoutSnapshot);
  const b = extractFamilyLayoutConfig(currentFamilyLayout);
  return JSON.stringify(a) !== JSON.stringify(b);
}
