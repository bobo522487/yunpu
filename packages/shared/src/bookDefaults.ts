import type { BookLayoutConfigInput, BookSectionsInput } from "./schemas";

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

/** 创建空谱书四段目录结构（权威卷末标签统一为「卷末」）。 */
export function createEmptyBookSections(): BookSectionsInput {
  return {
    preface: {
      code: "preface",
      label: "卷首",
      hint: "（源流与规制：谱序、凡例、源流迁徙、字辈派语、家训文化等）",
      collapsed: false,
      items: [],
    },
    body: {
      code: "body",
      label: "正文",
      hint: "（谱系图录：谱系总图、分房谱系图与传记，支持与谱文混排）",
      collapsed: false,
      items: [],
    },
    lineage: {
      code: "lineage",
      label: "谱系",
      hint: "",
      collapsed: false,
      items: [],
    },
    appendix: {
      code: "appendix",
      label: "卷末",
      hint: "（人物、文献与纪实：人物志、艺文录、捐赠名录、编委会、后记、领谱登记等）",
      collapsed: false,
      items: [],
    },
  };
}
