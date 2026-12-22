import type {
  BookLayoutConfigInput,
  BookPublishingMeta,
  BookSectionsInput,
  CatalogSectionCode,
  CatalogVolume,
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

/** 从任意完整或部分 BookLayoutConfig 中剥离单本字段，提取纯家族版式配置（ADR-0154）。 */
export function extractFamilyLayoutConfig(
  raw:
    | (Partial<BookLayoutConfigInput> & {
        pageTemplates?: BookPublishingMeta["pageTemplates"];
      })
    | null
    | undefined,
): FamilyLayoutConfigInput {
  const source = raw ?? {};
  const {
    startPageNo: _startPageNo,
    showCoverHallName: _showCoverHallName,
    showCoverVolume: _showCoverVolume,
    showCoverEditor: _showCoverEditor,
    showCoverCompilationDate: _showCoverCompilationDate,
    publishingMeta,
    pageTemplates,
    ...rest
  } = source;
  const resolvedPageTemplates = pageTemplates ?? publishingMeta?.pageTemplates;
  return {
    ...DEFAULT_FAMILY_LAYOUT,
    ...rest,
    ...(resolvedPageTemplates ? { pageTemplates: resolvedPageTemplates } : {}),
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
  const { pageTemplates, ...familyFields } = base;
  const meta: BookPublishingMeta = {
    ...(publishingMeta ?? {}),
    ...(pageTemplates ? { pageTemplates } : {}),
  };
  const showCoverHallName = meta.showCoverHallName ?? true;
  const showCoverVolume = meta.showCoverVolume ?? true;
  const showCoverEditor = meta.showCoverEditor ?? true;
  const showCoverCompilationDate = meta.showCoverCompilationDate ?? true;
  const effectiveStartPageNo =
    typeof startPageNo === "number" &&
    Number.isInteger(startPageNo) &&
    startPageNo >= 1
      ? startPageNo
      : 1;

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
