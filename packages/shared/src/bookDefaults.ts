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
  if (meta.editionRound !== undefined) defaults.editionRound = meta.editionRound;
  if (meta.coverYear !== undefined) defaults.coverYear = meta.coverYear;
  if (meta.volumeTitle !== undefined) defaults.volumeTitle = meta.volumeTitle;
  if (meta.archiveCode !== undefined) defaults.archiveCode = meta.archiveCode;
  if (meta.issueDate !== undefined) defaults.issueDate = meta.issueDate;
  if (meta.bookFormat !== undefined) defaults.bookFormat = meta.bookFormat;
  if (meta.printSheets !== undefined) defaults.printSheets = meta.printSheets;
  if (meta.printRun !== undefined) defaults.printRun = meta.printRun;
  if (meta.showCopyrightQr !== undefined)
    defaults.showCopyrightQr = meta.showCopyrightQr;
  if (meta.copyrightQrImageUrl !== undefined)
    defaults.copyrightQrImageUrl = meta.copyrightQrImageUrl;
  if (meta.customPageBgModes !== undefined)
    defaults.customPageBgModes = meta.customPageBgModes;
  if (meta.customPageImages !== undefined)
    defaults.customPageImages = meta.customPageImages;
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
  const resolvedDefaults =
    frontMatterDefaults ?? extractFrontMatterDefaultsFromMeta(publishingMeta);

  return {
    ...DEFAULT_FAMILY_LAYOUT,
    ...rest,
    ...falseCoverFlags,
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
    showCoverJunwang: familyShowCoverJunwang,
    showCoverHallName: familyShowCoverHallName,
    showCoverVolume: familyShowCoverVolume,
    showCoverEditor: familyShowCoverEditor,
    showCoverCompilationDate: familyShowCoverCompilationDate,
    showBackCoverJunwang: familyShowBackCoverJunwang,
    showBackCoverHallName: familyShowBackCoverHallName,
    showBackCoverSeal: familyShowBackCoverSeal,
    showBackCoverCustodyNote: familyShowBackCoverCustodyNote,
    coverPattern: familyCoverPattern,
    coverTitleSlipStyle: familyCoverTitleSlipStyle,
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
    ...(frontMatterDefaults?.customPageBgModes !== undefined
      ? { customPageBgModes: frontMatterDefaults.customPageBgModes }
      : {}),
    ...(frontMatterDefaults?.customPageImages !== undefined
      ? { customPageImages: frontMatterDefaults.customPageImages }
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
    ...bookMeta,
    // 家族级封面/扉页视觉模板、字段级排版与显隐开关为全族唯一真源（ADR-0155）
    ...(pageTemplates ? { pageTemplates } : {}),
    ...(frontMatterFieldStyles ? { fieldStyles: frontMatterFieldStyles } : {}),
    ...(familyCoverPattern ? { coverPattern: familyCoverPattern } : {}),
    ...(familyCoverTitleSlipStyle
      ? { coverTitleSlipStyle: familyCoverTitleSlipStyle }
      : {}),
    ...(familyShowCoverJunwang !== undefined
      ? { showCoverJunwang: familyShowCoverJunwang }
      : {}),
    ...(familyShowBackCoverJunwang !== undefined
      ? { showBackCoverJunwang: familyShowBackCoverJunwang }
      : {}),
    ...(familyShowBackCoverHallName !== undefined
      ? { showBackCoverHallName: familyShowBackCoverHallName }
      : {}),
    ...(familyShowBackCoverSeal !== undefined
      ? { showBackCoverSeal: familyShowBackCoverSeal }
      : {}),
    ...(familyShowBackCoverCustodyNote !== undefined
      ? { showBackCoverCustodyNote: familyShowBackCoverCustodyNote }
      : {}),
  };
  const coverVisibility = resolveCoverVisibilityFlags(
    {
      showCoverHallName: familyShowCoverHallName,
      showCoverVolume: familyShowCoverVolume,
      showCoverEditor: familyShowCoverEditor,
      showCoverCompilationDate: familyShowCoverCompilationDate,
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
    ...(familyShowCoverJunwang !== undefined
      ? { showCoverJunwang: familyShowCoverJunwang }
      : {}),
    ...(familyShowBackCoverJunwang !== undefined
      ? { showBackCoverJunwang: familyShowBackCoverJunwang }
      : {}),
    ...(familyShowBackCoverHallName !== undefined
      ? { showBackCoverHallName: familyShowBackCoverHallName }
      : {}),
    ...(familyShowBackCoverSeal !== undefined
      ? { showBackCoverSeal: familyShowBackCoverSeal }
      : {}),
    ...(familyShowBackCoverCustodyNote !== undefined
      ? { showBackCoverCustodyNote: familyShowBackCoverCustodyNote }
      : {}),
    ...(familyCoverPattern ? { coverPattern: familyCoverPattern } : {}),
    ...(familyCoverTitleSlipStyle
      ? { coverTitleSlipStyle: familyCoverTitleSlipStyle }
      : {}),
    publishingMeta: meta,
  };
}

/** 规范键深比较：忽略对象键插入顺序与值为 undefined 的缺省键。 */
function canonicalEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) {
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

/** 判断某份已固化谱书版本的版式快照是否已落后于当前家族版式设置（用于温和提示，不篡改历史版本）。 */
export function isEditionLayoutStale(
  editionLayoutSnapshot: BookLayoutConfigInput | null | undefined,
  currentFamilyLayout: FamilyLayoutConfigInput | null | undefined,
): boolean {
  if (!editionLayoutSnapshot || !currentFamilyLayout) return false;
  const a = extractFamilyLayoutConfig(editionLayoutSnapshot);
  const b = extractFamilyLayoutConfig(currentFamilyLayout);
  return !canonicalEqual(a, b);
}
