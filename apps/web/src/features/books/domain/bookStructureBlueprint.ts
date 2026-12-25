import type { CompiledPage } from '../types';

export type BookSlotId =
  | 'cover'
  | 'title_page'
  | 'preface'
  | 'toc'
  | 'body'
  | 'index'
  | 'lineage'
  | 'appendix'
  | 'back_cover';

export type BookSlotLayer = 'binding' | 'content' | 'navigation';

export interface BookStructureSlotSpec {
  readonly id: BookSlotId;
  readonly label: string;
  readonly layer: BookSlotLayer;
  readonly numbered: boolean;
  readonly inToc: boolean;
  readonly pageTypes: readonly CompiledPage['type'][];
}

/**
 * 谱书九段标准结构蓝图（ADR-0186 唯一真相源）：
 * 封面（封一、封二） → 扉页（正面、反面） → 卷首 → 目录 → 正文 → 索引 → 世系（世系图、世系表） → 附录 → 封底
 */
export const CANONICAL_BOOK_SLOTS: readonly BookStructureSlotSpec[] = [
  {
    id: 'cover',
    label: '封面',
    layer: 'binding',
    numbered: false,
    inToc: false,
    pageTypes: ['cover', 'cover_inside'],
  },
  {
    id: 'title_page',
    label: '扉页',
    layer: 'binding',
    numbered: false,
    inToc: false,
    pageTypes: ['title_page', 'copyright'],
  },
  {
    id: 'preface',
    label: '卷首',
    layer: 'content',
    numbered: false,
    inToc: false,
    pageTypes: ['article'],
  },
  {
    id: 'toc',
    label: '目录',
    layer: 'navigation',
    numbered: false,
    inToc: false,
    pageTypes: ['toc'],
  },
  {
    id: 'body',
    label: '正文',
    layer: 'content',
    numbered: true,
    inToc: true,
    pageTypes: ['article'],
  },
  {
    id: 'index',
    label: '索引',
    layer: 'navigation',
    numbered: true,
    inToc: true,
    pageTypes: ['lineage_index'],
  },
  {
    id: 'lineage',
    label: '世系',
    layer: 'content',
    numbered: true,
    inToc: true,
    pageTypes: ['lineage_tree', 'lineage_table'],
  },
  {
    id: 'appendix',
    label: '附录',
    layer: 'content',
    numbered: true,
    inToc: true,
    pageTypes: ['article'],
  },
  {
    id: 'back_cover',
    label: '封底',
    layer: 'binding',
    numbered: false,
    inToc: false,
    pageTypes: ['blank_spacer', 'back_cover_inside', 'back_cover'],
  },
] as const;

export interface BindingChecklistItem {
  key: string;
  label: string;
  physicalPage: number;
}

export interface TocChecklistInfo {
  count: number;
  startPhysicalPage: number;
  endPhysicalPage: number;
}

export interface ClassifiedBookFixedParts {
  coverItems: BindingChecklistItem[];
  titlePageItems: BindingChecklistItem[];
  tocInfo: TocChecklistInfo | null;
  backCoverItems: BindingChecklistItem[];
}

const COVER_PAGE_LABELS: Partial<Record<CompiledPage['type'], string>> = {
  cover: '封面（封一）',
  cover_inside: '内页（封二）',
};

const TITLE_PAGE_LABELS: Partial<Record<CompiledPage['type'], string>> = {
  title_page: '扉页（正面）',
  copyright: '扉页（反面）',
};

const BACK_COVER_PAGE_LABELS: Partial<Record<CompiledPage['type'], string>> = {
  back_cover_inside: '内页（封三）',
  back_cover: '封底（封四）',
};

/**
 * 将编译后的页面序列按九段蓝图归类为「封面 / 扉页 / 目录 / 封底」四组固定清单项（ADR-0186）。
 */
export function classifyBookFixedParts(
  compiledPages: readonly CompiledPage[],
): ClassifiedBookFixedParts {
  const coverItems: BindingChecklistItem[] = [];
  const titlePageItems: BindingChecklistItem[] = [];
  const backCoverItems: BindingChecklistItem[] = [];
  const tocPhysicalPages: number[] = [];

  compiledPages.forEach((page, idx) => {
    const physicalPage = idx + 1;
    const coverLabel = COVER_PAGE_LABELS[page.type];
    if (coverLabel) {
      coverItems.push({
        key: `${page.type}-${physicalPage}`,
        label: coverLabel,
        physicalPage,
      });
    }
    const titleLabel = TITLE_PAGE_LABELS[page.type];
    if (titleLabel) {
      titlePageItems.push({
        key: `${page.type}-${physicalPage}`,
        label: titleLabel,
        physicalPage,
      });
    }
    if (page.type === 'toc') {
      tocPhysicalPages.push(physicalPage);
    }
    const backLabel = BACK_COVER_PAGE_LABELS[page.type];
    if (backLabel) {
      backCoverItems.push({
        key: `${page.type}-${physicalPage}`,
        label: backLabel,
        physicalPage,
      });
    }
  });

  const tocInfo: TocChecklistInfo | null =
    tocPhysicalPages.length > 0
      ? {
          count: tocPhysicalPages.length,
          startPhysicalPage: tocPhysicalPages[0]!,
          endPhysicalPage: tocPhysicalPages[tocPhysicalPages.length - 1]!,
        }
      : null;

  return {
    coverItems,
    titlePageItems,
    tocInfo,
    backCoverItems,
  };
}
