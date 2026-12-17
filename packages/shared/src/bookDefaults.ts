import type {
  BookLayoutConfigInput,
  BookSectionsInput,
  CatalogSectionCode,
  CatalogVolume,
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
