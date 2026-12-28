import type {
  BookLayoutConfig,
  BookMetaInput,
  BookPublishingMeta,
  BookRecord,
  FrontMatterFieldTypography,
} from '../types';
import { getFrontMatterPageDescriptor } from './bookFrontMatterDescriptor';
import type { BookWorkspaceTarget } from './bookWorkspaceSelection';

export type CanvasComponentCategory = 'front_matter_field' | 'interior_block';

export type CanvasTextBinding =
  | {
      target: 'book';
      key: 'bookName' | 'hallName' | 'volumeNo' | 'editor' | 'compilationDate';
    }
  | {
      target: 'publishingMeta';
      key:
        | 'junwang'
        | 'coverSubtitle'
        | 'responsibleEditor'
        | 'publisher'
        | 'archiveCode'
        | 'bookFormat'
        | 'printRun'
        | 'issueDate'
        | 'editorialBoard';
    };

export type CanvasVisibilityKey =
  | 'showCoverJunwang'
  | 'showCoverHallName'
  | 'showCoverVolume'
  | 'showCoverEditor'
  | 'showCoverCompilationDate'
  | 'showTitlePageBookName'
  | 'showTitlePageVolumeTitle'
  | 'showTitlePageVolumeNo'
  | 'showTitlePageJunwang'
  | 'showTitlePageHallName'
  | 'showBackCoverJunwang'
  | 'showBackCoverHallName'
  | 'showBackCoverSeal'
  | 'showBackCoverCustodyNote'
  | 'showCopyrightQr';

export type BookComponentGroup = 'basic' | 'genealogy';

export interface CanvasComponentSpec {
  id: string;
  label: string;
  pageLabel: string;
  category: CanvasComponentCategory;
  /** ADR-0207：组件分类（标准组件 / 族谱组件），默认族谱组件 */
  componentGroup?: BookComponentGroup;
  /** ADR-0207：是否支持文本样式区（默认有 textBinding 或非纯图形元素为 true） */
  supportsTextStyle?: boolean;
  /** 若存在，支持画布双击就地编辑与右侧文本编辑 */
  textBinding?: CanvasTextBinding;
  /** 若存在，支持字形样式覆盖（layout.publishingMeta.fieldStyles[fieldStyleKey]） */
  fieldStyleKey?: string;
  /** 若存在，支持显隐开关 */
  visibilityKey?: CanvasVisibilityKey;
  /** 支持通过 hiddenFields 数组隐藏 */
  hiddenFieldKey?: string;
  /** 内文语义区块对应的工作台检查器路由 */
  targetKind?: 'global' | 'toc' | 'index' | 'article' | 'lineage_tree' | 'lineage_table';
  /** 就地编辑提示文案 */
  placeholder?: string;
  /** 是否多行输入 */
  multiline?: boolean;
}

const CANVAS_COMPONENT_SPECS: readonly CanvasComponentSpec[] = [
  // 封面（Cover）
  {
    id: 'cover.title',
    label: '书名',
    pageLabel: '封面',
    category: 'front_matter_field',
    textBinding: { target: 'book', key: 'bookName' },
    fieldStyleKey: 'cover.title',
    placeholder: '请输入谱书名',
  },
  {
    id: 'cover.subtitle',
    label: '封面副标题',
    pageLabel: '封面',
    category: 'front_matter_field',
    textBinding: { target: 'publishingMeta', key: 'coverSubtitle' },
    fieldStyleKey: 'cover.subtitle',
    placeholder: '例如：丙午三修 · 箕公支系',
  },
  {
    id: 'cover.junwang',
    label: '郡望',
    pageLabel: '封面',
    category: 'front_matter_field',
    textBinding: { target: 'publishingMeta', key: 'junwang' },
    fieldStyleKey: 'cover.junwang',
    visibilityKey: 'showCoverJunwang',
    placeholder: '例如：颍川郡',
  },
  {
    id: 'cover.hall',
    label: '堂号',
    pageLabel: '封面',
    category: 'front_matter_field',
    textBinding: { target: 'book', key: 'hallName' },
    fieldStyleKey: 'cover.hall',
    visibilityKey: 'showCoverHallName',
    placeholder: '例如：聚兴堂',
  },
  {
    id: 'cover.eyebrow',
    label: '郡望与堂号',
    pageLabel: '封面',
    category: 'front_matter_field',
    textBinding: { target: 'book', key: 'hallName' },
    fieldStyleKey: 'cover.hall',
    visibilityKey: 'showCoverHallName',
    placeholder: '例如：聚兴堂',
  },
  {
    id: 'cover.volume',
    label: '卷次',
    pageLabel: '封面',
    category: 'front_matter_field',
    textBinding: { target: 'book', key: 'volumeNo' },
    fieldStyleKey: 'cover.volume',
    visibilityKey: 'showCoverVolume',
    placeholder: '例如：卷一',
  },

  // 扉页（Title Page）
  {
    id: 'title.title',
    label: '扉页书名',
    pageLabel: '扉页',
    category: 'front_matter_field',
    textBinding: { target: 'book', key: 'bookName' },
    fieldStyleKey: 'title.title',
    visibilityKey: 'showTitlePageBookName',
    placeholder: '请输入谱书名',
  },
  {
    id: 'title.subtitle',
    label: '扉页副标题',
    pageLabel: '扉页',
    category: 'front_matter_field',
    textBinding: { target: 'publishingMeta', key: 'coverSubtitle' },
    fieldStyleKey: 'title.subtitle',
    placeholder: '例如：丙午三修',
  },
  {
    id: 'title.junwang',
    label: '扉页郡望',
    pageLabel: '扉页',
    category: 'front_matter_field',
    textBinding: { target: 'publishingMeta', key: 'junwang' },
    fieldStyleKey: 'title.junwang',
    visibilityKey: 'showTitlePageJunwang',
    placeholder: '例如：颍川郡',
  },
  {
    id: 'title.hall',
    label: '扉页堂号',
    pageLabel: '扉页',
    category: 'front_matter_field',
    textBinding: { target: 'book', key: 'hallName' },
    fieldStyleKey: 'title.hall',
    visibilityKey: 'showTitlePageHallName',
    placeholder: '例如：聚兴堂',
  },
  {
    id: 'title.volume',
    label: '扉页卷次',
    pageLabel: '扉页',
    category: 'front_matter_field',
    textBinding: { target: 'book', key: 'volumeNo' },
    fieldStyleKey: 'title.volume',
    visibilityKey: 'showTitlePageVolumeNo',
    placeholder: '例如：卷一',
  },
  {
    id: 'title.compilationDate',
    label: '编修日期',
    pageLabel: '扉页',
    category: 'front_matter_field',
    textBinding: { target: 'book', key: 'compilationDate' },
    fieldStyleKey: 'title.compilationDate',
    placeholder: '例如：2026年秋',
  },
  {
    id: 'title.archiveCode',
    label: '典藏档号',
    pageLabel: '扉页',
    category: 'front_matter_field',
    textBinding: { target: 'publishingMeta', key: 'archiveCode' },
    fieldStyleKey: 'title.archiveCode',
    placeholder: '例如：YP-2026-001',
  },

  // 版权页（Copyright Page）
  {
    id: 'copyright.title',
    label: '版权书名',
    pageLabel: '版权页',
    category: 'front_matter_field',
    textBinding: { target: 'book', key: 'bookName' },
    fieldStyleKey: 'title.title',
    placeholder: '请输入谱书名',
  },
  {
    id: 'copyright.editor',
    label: '主修 / 编委会',
    pageLabel: '版权页',
    category: 'front_matter_field',
    textBinding: { target: 'book', key: 'editor' },
    hiddenFieldKey: 'copyright.editor',
    placeholder: '例如：陈氏宗谱编纂委员会',
  },
  {
    id: 'copyright.responsibleEditor',
    label: '责任编辑',
    pageLabel: '版权页',
    category: 'front_matter_field',
    textBinding: { target: 'publishingMeta', key: 'responsibleEditor' },
    hiddenFieldKey: 'copyright.responsibleEditor',
    placeholder: '请输入责任编辑',
  },
  {
    id: 'copyright.publisher',
    label: '承印 / 发行',
    pageLabel: '版权页',
    category: 'front_matter_field',
    textBinding: { target: 'publishingMeta', key: 'publisher' },
    hiddenFieldKey: 'copyright.publisher',
    placeholder: '例如：宗亲理事会内部印制',
  },
  {
    id: 'copyright.compilationDate',
    label: '编修日期',
    pageLabel: '版权页',
    category: 'front_matter_field',
    textBinding: { target: 'book', key: 'compilationDate' },
    hiddenFieldKey: 'copyright.compilationDate',
    placeholder: '例如：2026年10月',
  },
  {
    id: 'copyright.issueDate',
    label: '颁谱日期',
    pageLabel: '版权页',
    category: 'front_matter_field',
    textBinding: { target: 'publishingMeta', key: 'issueDate' },
    hiddenFieldKey: 'copyright.issueDate',
    placeholder: '例如：2026年冬月',
  },
  {
    id: 'copyright.bookFormat',
    label: '开本规格',
    pageLabel: '版权页',
    category: 'front_matter_field',
    textBinding: { target: 'publishingMeta', key: 'bookFormat' },
    hiddenFieldKey: 'copyright.bookFormat',
    placeholder: '例如：16开精装',
  },
  {
    id: 'copyright.printRun',
    label: '印数',
    pageLabel: '版权页',
    category: 'front_matter_field',
    textBinding: { target: 'publishingMeta', key: 'printRun' },
    hiddenFieldKey: 'copyright.printRun',
    placeholder: '例如：200册',
  },
  {
    id: 'copyright.archiveCode',
    label: '典藏档号',
    pageLabel: '版权页',
    category: 'front_matter_field',
    textBinding: { target: 'publishingMeta', key: 'archiveCode' },
    hiddenFieldKey: 'copyright.archiveCode',
    placeholder: '例如：YP-2026-001',
  },
  {
    id: 'copyright.qr',
    label: '扫码阅谱二维码',
    pageLabel: '版权页',
    category: 'front_matter_field',
    supportsTextStyle: false,
    fieldStyleKey: 'copyright.qr',
    visibilityKey: 'showCopyrightQr',
  },

  // 封底（Back Cover）
  {
    id: 'back.eyebrow',
    label: '封底郡望堂号',
    pageLabel: '封底',
    category: 'front_matter_field',
    textBinding: { target: 'book', key: 'hallName' },
    visibilityKey: 'showBackCoverHallName',
    placeholder: '例如：聚兴堂',
  },
  {
    id: 'back.seal',
    label: '封底印章',
    pageLabel: '封底',
    category: 'front_matter_field',
    supportsTextStyle: false,
    fieldStyleKey: 'back.seal',
    visibilityKey: 'showBackCoverSeal',
  },
  {
    id: 'back.custodyNote',
    label: '藏书注记',
    pageLabel: '封底',
    category: 'front_matter_field',
    visibilityKey: 'showBackCoverCustodyNote',
  },

  // 内文语义区块（Interior Blocks）
  {
    id: 'block.banxin',
    label: '版心与页眉页脚',
    pageLabel: '内文页',
    category: 'interior_block',
    targetKind: 'global',
  },
  {
    id: 'block.toc',
    label: '目录区块',
    pageLabel: '目录页',
    category: 'interior_block',
    targetKind: 'toc',
  },
  {
    id: 'block.article',
    label: '谱文正文',
    pageLabel: '谱文页',
    category: 'interior_block',
    targetKind: 'article',
  },
  {
    id: 'block.lineage_tree',
    label: '世系吊线图',
    pageLabel: '世系图页',
    category: 'interior_block',
    targetKind: 'lineage_tree',
  },
  {
    id: 'block.lineage_table',
    label: '行传表',
    pageLabel: '行传页',
    category: 'interior_block',
    targetKind: 'lineage_table',
  },
  {
    id: 'block.index',
    label: '人名索引',
    pageLabel: '索引页',
    category: 'interior_block',
    targetKind: 'index',
  },
];

const SPEC_MAP = new Map<string, CanvasComponentSpec>(
  CANVAS_COMPONENT_SPECS.map((spec) => [spec.id, spec]),
);

export function listCanvasComponentSpecs(): readonly CanvasComponentSpec[] {
  return CANVAS_COMPONENT_SPECS;
}

export function resolveCanvasComponentSpec(
  id: string | null | undefined,
): CanvasComponentSpec | null {
  if (!id) return null;
  const exact = SPEC_MAP.get(id);
  if (exact) return exact;
  // 版权页动态行字段兜底（如 copyright.customRow）
  if (id.startsWith('copyright.')) {
    return {
      id,
      label: '版权条目',
      pageLabel: '版权页',
      category: 'front_matter_field',
      hiddenFieldKey: id,
    };
  }
  return null;
}

export function buildBaseBookMetaInput(book: BookRecord): BookMetaInput {
  return {
    bookName: book.bookName,
    headerName: book.headerName,
    hallName: book.hallName,
    volumeNo: book.volumeNo,
    editor: book.editor,
    compilationDate: book.compilationDate,
    publishingMeta: book.layoutConfig.publishingMeta
      ? { ...book.layoutConfig.publishingMeta }
      : undefined,
  };
}

export function readCanvasComponentText(
  spec: CanvasComponentSpec,
  book: BookRecord,
  layout: BookLayoutConfig,
  resolvedHall?: string,
): string {
  const binding = spec.textBinding;
  if (!binding) return '';
  if (binding.target === 'book') {
    if (binding.key === 'hallName') {
      return book.hallName || resolvedHall || '';
    }
    return book[binding.key] ?? '';
  }
  const pub = layout.publishingMeta;
  const val = pub?.[binding.key];
  return typeof val === 'string' ? val : '';
}

export function buildCanvasComponentTextPatch(
  spec: CanvasComponentSpec,
  book: BookRecord,
  nextValue: string,
): BookMetaInput | null {
  const binding = spec.textBinding;
  if (!binding) return null;
  const base = buildBaseBookMetaInput(book);
  if (binding.target === 'book') {
    return {
      ...base,
      [binding.key]: nextValue,
    };
  }
  return {
    ...base,
    publishingMeta: {
      ...(base.publishingMeta ?? {}),
      [binding.key]: nextValue,
    },
  };
}

export function resolveCanvasComponentStyleKey(
  spec: CanvasComponentSpec,
): string {
  return spec.fieldStyleKey ?? spec.id;
}

export function isCanvasComponentTextStyled(spec: CanvasComponentSpec): boolean {
  if (spec.supportsTextStyle === false) return false;
  if (spec.category !== 'front_matter_field') return false;
  return Boolean(spec.textBinding || spec.fieldStyleKey || spec.supportsTextStyle);
}

function resolveEffectiveHiddenFieldKey(
  spec: CanvasComponentSpec,
): string | undefined {
  if (spec.hiddenFieldKey) return spec.hiddenFieldKey;
  if (!spec.visibilityKey && spec.category === 'front_matter_field') {
    return spec.id;
  }
  return undefined;
}

export function isCanvasComponentHideable(spec: CanvasComponentSpec): boolean {
  return Boolean(spec.visibilityKey || resolveEffectiveHiddenFieldKey(spec));
}

export function isCanvasComponentHidden(
  spec: CanvasComponentSpec,
  layout: BookLayoutConfig,
): boolean {
  const pub = layout.publishingMeta;
  if (spec.visibilityKey) {
    if (pub?.[spec.visibilityKey] === false) return true;
    const layoutVal = (layout as Record<string, unknown>)[spec.visibilityKey];
    if (layoutVal === false) return true;
  }
  const hiddenKey = resolveEffectiveHiddenFieldKey(spec);
  if (hiddenKey) {
    return Boolean(pub?.hiddenFields?.includes(hiddenKey));
  }
  return false;
}

export function buildCanvasComponentVisibilityPatch(
  spec: CanvasComponentSpec,
  book: BookRecord,
  layout: BookLayoutConfig,
  visible: boolean,
): BookMetaInput | null {
  if (!isCanvasComponentHideable(spec)) return null;
  const base = buildBaseBookMetaInput(book);
  const nextPub: BookPublishingMeta = {
    ...(layout.publishingMeta ?? {}),
    ...(base.publishingMeta ?? {}),
  };

  if (spec.visibilityKey) {
    nextPub[spec.visibilityKey] = visible;
  }
  const hiddenKey = resolveEffectiveHiddenFieldKey(spec);
  if (hiddenKey) {
    const prev = new Set(nextPub.hiddenFields ?? []);
    if (visible) {
      prev.delete(hiddenKey);
    } else {
      prev.add(hiddenKey);
    }
    nextPub.hiddenFields = Array.from(prev);
  }

  return {
    ...base,
    publishingMeta: nextPub,
    replacePublishingMeta: true,
  };
}

export function hasCanvasComponentStyleOverride(
  spec: CanvasComponentSpec,
  layout: BookLayoutConfig,
): boolean {
  const styleKey = resolveCanvasComponentStyleKey(spec);
  const entry = layout.publishingMeta?.fieldStyles?.[styleKey];
  if (!entry) return false;
  return Object.values(entry).some((v) => v !== undefined && v !== '');
}

export function buildCanvasComponentStylePatch(
  spec: CanvasComponentSpec,
  book: BookRecord,
  layout: BookLayoutConfig,
  patch: Partial<FrontMatterFieldTypography> | null,
): BookMetaInput | null {
  const styleKey = resolveCanvasComponentStyleKey(spec);
  const base = buildBaseBookMetaInput(book);
  const prevPub: BookPublishingMeta = {
    ...(layout.publishingMeta ?? {}),
    ...(base.publishingMeta ?? {}),
  };
  const prevFieldStyles = { ...(prevPub.fieldStyles ?? {}) };

  if (patch === null) {
    delete prevFieldStyles[styleKey];
  } else {
    const merged: Record<string, unknown> = {
      ...(prevFieldStyles[styleKey] ?? {}),
      ...patch,
    };
    for (const [k, v] of Object.entries(merged)) {
      if (v === undefined || v === '') {
        delete merged[k];
      }
    }
    if (Object.keys(merged).length === 0) {
      delete prevFieldStyles[styleKey];
    } else {
      prevFieldStyles[styleKey] = merged as FrontMatterFieldTypography;
    }
  }

  const nextPub: BookPublishingMeta = {
    ...prevPub,
    fieldStyles:
      Object.keys(prevFieldStyles).length > 0 ? prevFieldStyles : undefined,
  };

  return {
    ...base,
    publishingMeta: nextPub,
    replacePublishingMeta: true,
  };
}

/**
 * 解析指定页面节点上的画布可点击组件列表（单一事实源，ADR-0206）：
 * - 装帧页的可点击前缀统一从 `bookFrontMatterDescriptor` 读取；
 * - 无画布可点击组件的页面返回空数组，驱动右侧检查器下半区自动隐藏。
 */
export function resolveClickableCanvasSpecsForTarget(
  target: BookWorkspaceTarget,
): CanvasComponentSpec[] {
  if (target.kind !== 'front_matter') return [];
  const { clickableSpecPrefixes } = getFrontMatterPageDescriptor(target.pageKey);
  if (clickableSpecPrefixes.length === 0) return [];
  return CANVAS_COMPONENT_SPECS.filter(
    (spec) =>
      spec.category === 'front_matter_field' &&
      clickableSpecPrefixes.some((prefix) => spec.id.startsWith(prefix)),
  );
}
