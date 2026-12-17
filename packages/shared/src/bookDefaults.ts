import type {
  BookLayoutConfigInput,
  BookSectionsInput,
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

export type BookVolumePresetId = "minimal_3" | "classic_8";

export interface BookVolumePresetDefinition {
  id: BookVolumePresetId;
  name: string;
  volumes: ReadonlyArray<{ id: string; title: string }>;
}

/** 内置分卷模板（ADR-0106）：所有卷名均可在套用后自由增删改序。 */
export const BOOK_VOLUME_PRESETS: readonly BookVolumePresetDefinition[] = [
  {
    id: "classic_8",
    name: "传统八卷宗谱",
    volumes: [
      { id: "preface", title: "卷首" },
      { id: "vol-1", title: "卷一 源流与规制" },
      { id: "vol-2", title: "卷二 祠堂・茔墓・大事记" },
      { id: "vol-3", title: "卷三 世系图" },
      { id: "vol-4", title: "卷四 世系行传" },
      { id: "vol-5", title: "卷五 人物志与艺文" },
      { id: "vol-6", title: "卷六 丛录・外编・纪实・余庆" },
      { id: "appendix", title: "卷末 索引" },
    ],
  },
  {
    id: "minimal_3",
    name: "精简三卷本",
    volumes: [
      { id: "preface", title: "卷首" },
      { id: "body", title: "卷一 正文" },
      { id: "appendix", title: "卷末" },
    ],
  },
] as const;

export function createPresetVolumes(
  presetId: BookVolumePresetId,
): CatalogVolume[] {
  const preset =
    BOOK_VOLUME_PRESETS.find((item) => item.id === presetId) ??
    BOOK_VOLUME_PRESETS[BOOK_VOLUME_PRESETS.length - 1];
  return preset.volumes.map((vol) => ({
    id: vol.id,
    title: vol.title,
    collapsed: false,
    items: [],
  }));
}

/** 创建空谱书目录结构（默认精简三卷，保留四段旧键兼容历史快照与接口）。 */
export function createEmptyBookSections(): BookSectionsInput {
  return {
    preface: {
      code: "preface",
      label: "卷首",
      hint: "",
      collapsed: false,
      items: [],
    },
    body: {
      code: "body",
      label: "正文",
      hint: "",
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
      hint: "",
      collapsed: false,
      items: [],
    },
    volumes: createPresetVolumes("minimal_3"),
  };
}
