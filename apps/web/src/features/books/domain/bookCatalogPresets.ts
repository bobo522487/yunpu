import { createEntityId } from '../../../lib/id';
import type {
  BookRecord,
  CatalogArticleNode,
  CatalogChapterNode,
  CatalogLeafNode,
  CatalogNode,
  CatalogSectionCode,
  CatalogSystemNode,
  SystemBookNodeKind,
} from '../types';

export interface SystemNodeMeta {
  kind: SystemBookNodeKind;
  defaultTitle: string;
  badgeLabel: string;
  description: string;
  defaultInToc: boolean;
}

export const SYSTEM_NODE_META: Record<SystemBookNodeKind, SystemNodeMeta> = {
  title_page: {
    kind: 'title_page',
    defaultTitle: '扉页与编委',
    badgeLabel: '扉页编委',
    description: '自动同步谱书名号、堂号、郡望、续修届次与编委会名单',
    defaultInToc: false,
  },
  zibei: {
    kind: 'zibei',
    defaultTitle: '字辈谱',
    badgeLabel: '字辈活数据',
    description: '实时同步家族字辈表与世代对照，无需重复录入',
    defaultInToc: true,
  },
  colophon: {
    kind: 'colophon',
    defaultTitle: '付印事项登记',
    badgeLabel: '付印登记',
    description: '自动同步印行单位、存档编号、主编与颁谱日期',
    defaultInToc: false,
  },
};

export interface BookCatalogPreset {
  id: 'ou_full' | 'modern_concise';
  name: string;
  description: string;
  summary: string;
}

export const BOOK_CATALOG_PRESETS: readonly BookCatalogPreset[] = [
  {
    id: 'ou_full',
    name: '欧式全谱体例（参考文祥房宗谱）',
    description:
      '完整传统宗谱结构：扉页与编委、凡例、源流考证、字辈谱、谱系表、人物志、艺文录、祠墓志、附录与付印事项登记。',
    summary: '含 4 编章 + 11 篇占位槽 + 3 活数据块',
  },
  {
    id: 'modern_concise',
    name: '简明现代家谱',
    description:
      '轻量修谱结构：扉页、序言与凡例、姓氏源流、字辈谱、家训族规、谱系、人物传记、后记与付印登记。',
    summary: '含 6 篇占位槽 + 3 活数据块',
  },
];

function placeholderArticle(
  displayTitle: string,
  templateId: string,
  opts?: { inToc?: boolean; pageBreakBefore?: boolean },
): CatalogArticleNode {
  return {
    id: createEntityId('cat-art'),
    nodeType: 'article',
    sourceArticleId: '',
    sourceTitle: '',
    displayTitle,
    templateId,
    inToc: opts?.inToc ?? true,
    pageBreakBefore: opts?.pageBreakBefore ?? false,
  };
}

function systemLeaf(
  kind: SystemBookNodeKind,
  displayTitle?: string,
): CatalogSystemNode {
  const meta = SYSTEM_NODE_META[kind];
  return {
    id: createEntityId('cat-sys'),
    nodeType: 'system',
    kind,
    displayTitle: displayTitle || meta.defaultTitle,
    inToc: meta.defaultInToc,
    pageBreakBefore: true,
  };
}

function chapterNode(
  title: string,
  children: CatalogLeafNode[],
): CatalogChapterNode {
  return {
    id: createEntityId('cat-ch'),
    nodeType: 'chapter',
    title,
    collapsed: false,
    inToc: true,
    pageBreakBefore: true,
    children,
  };
}

export function isPlaceholderArticleNode(node: CatalogArticleNode): boolean {
  return !node.sourceArticleId.trim();
}

export function hasAnyCatalogItems(sections: BookRecord['sections']): boolean {
  const codes: CatalogSectionCode[] = ['preface', 'body', 'lineage', 'appendix'];
  return codes.some((code) => sections[code].items.length > 0);
}

/**
 * 构建标准宗谱目录骨架（零污染谱文库，仅在谱书目录生成占位槽与活数据块；
 * 若当前谱书已有谱系节点，自动保留在「谱系目录」中以免误丢配置）。
 */
export function buildPresetBookSections(
  presetId: BookCatalogPreset['id'],
  existingSections: BookRecord['sections'],
): BookRecord['sections'] {
  const preservedLineageItems: CatalogNode[] = existingSections.lineage.items;

  if (presetId === 'modern_concise') {
    return {
      preface: {
        ...existingSections.preface,
        collapsed: false,
        items: [
          systemLeaf('title_page'),
          placeholderArticle('重修谱序', 'preface'),
          placeholderArticle('修谱凡例', 'rules'),
        ],
      },
      body: {
        ...existingSections.body,
        collapsed: false,
        items: [
          placeholderArticle('姓氏源流', 'origin'),
          systemLeaf('zibei'),
          placeholderArticle('祖训家规', 'motto'),
        ],
      },
      lineage: {
        ...existingSections.lineage,
        collapsed: false,
        items: preservedLineageItems,
      },
      appendix: {
        ...existingSections.appendix,
        collapsed: false,
        items: [
          placeholderArticle('人物传记', 'biography'),
          placeholderArticle('后记', 'postscript'),
          systemLeaf('colophon'),
        ],
      },
    };
  }

  // ou_full: 欧式全谱体例（参考《文祥房宗谱》总目）
  return {
    preface: {
      ...existingSections.preface,
      collapsed: false,
      items: [
        systemLeaf('title_page'),
        placeholderArticle('重修谱序', 'preface'),
        placeholderArticle('凡例', 'ou_rules'),
      ],
    },
    body: {
      ...existingSections.body,
      collapsed: false,
      items: [
        chapterNode('源流考证', [
          placeholderArticle('始迁祖考与迁徙路线', 'origin_migration'),
          placeholderArticle('郡望与堂号', 'origin'),
          systemLeaf('zibei', '字辈来源与字辈谱'),
        ]),
        chapterNode('人物志', [
          placeholderArticle('人物传记与行述', 'biography'),
        ]),
        chapterNode('艺文录', [
          placeholderArticle('家训族规', 'motto'),
          placeholderArticle('诗文辑存与旧谱序跋', 'inscription'),
        ]),
        chapterNode('祠墓志', [
          placeholderArticle('祠堂志与墓志', 'ancestral_hall_tomb'),
        ]),
      ],
    },
    lineage: {
      ...existingSections.lineage,
      collapsed: false,
      items: preservedLineageItems,
    },
    appendix: {
      ...existingSections.appendix,
      collapsed: false,
      items: [
        placeholderArticle('照片图版与迁徙路线图', 'blank'),
        placeholderArticle('捐赠名录', 'donation_roll'),
        placeholderArticle('后记与编后记', 'postscript'),
        systemLeaf('colophon'),
      ],
    },
  };
}
