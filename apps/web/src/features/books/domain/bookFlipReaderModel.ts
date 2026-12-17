import type { CompiledPage } from '../types';

export type BookOpenDirection = 'left' | 'right';

export interface FlipSpread {
  /** 该页签包含的逻辑页索引（1 页或 2 页），按阅读顺序排列 */
  indices: number[];
  isCover?: boolean;
  isBackCover?: boolean;
}

export interface SpreadVisualSlots {
  singleIndex?: number;
  leftIndex?: number;
  rightIndex?: number;
}

export interface FlipTocItem {
  label: string;
  pageIndex: number;
  pageNo: number;
  kind: 'front' | 'chapter' | 'back';
}

/**
 * 将页序列组织为翻书视图的页组（Spread）：
 * - 单页模式：每页独立成组；
 * - 双页对开模式：封面（索引 0）单独居中，内页两两对开，末页落单时独立居中（通常为封底）。
 */
export function buildFlipSpreads(
  totalPages: number,
  spreadMode: boolean,
): FlipSpread[] {
  if (totalPages <= 0) return [];
  if (!spreadMode) {
    return Array.from({ length: totalPages }, (_, i) => ({
      indices: [i],
      isCover: i === 0,
      isBackCover: i === totalPages - 1 && totalPages > 1,
    }));
  }

  const spreads: FlipSpread[] = [{ indices: [0], isCover: true }];
  for (let i = 1; i < totalPages; i += 2) {
    if (i + 1 < totalPages) {
      spreads.push({ indices: [i, i + 1] });
    } else {
      spreads.push({ indices: [i], isBackCover: true });
    }
  }
  return spreads;
}

/**
 * 根据逻辑页索引找到对应的 Spread 索引。
 */
export function findSpreadIndexForPage(
  spreads: FlipSpread[],
  pageIndex: number,
): number {
  if (spreads.length === 0) return 0;
  const clamped = Math.max(0, pageIndex);
  const found = spreads.findIndex((s) => s.indices.includes(clamped));
  return found >= 0 ? found : spreads.length - 1;
}

/**
 * 按左开/右开装订方向解析双页在屏幕上的左右槽位：
 * - 右开（仿古线装）：先读右页、再读左页（右侧放较小页码，左侧放较大页码）；
 * - 左开（现代精装）：先读左页、再读右页（左侧放较小页码，右侧放较大页码）。
 */
export function resolveSpreadVisualSlots(
  spread: FlipSpread,
  openDirection: BookOpenDirection,
): SpreadVisualSlots {
  if (spread.indices.length <= 1) {
    return { singleIndex: spread.indices[0] ?? 0 };
  }
  const [first, second] = spread.indices;
  if (openDirection === 'right') {
    return { rightIndex: first, leftIndex: second };
  }
  return { leftIndex: first, rightIndex: second };
}

/**
 * 将「点击/按键方向（left / right）」映射为逻辑页组步进（+1 下一页 / -1 上一页）。
 * - 仿古右开：向左翻（ArrowLeft）= 下一页（+1），向右翻（ArrowRight）= 上一页（-1）；
 * - 现代左开：向右翻（ArrowRight）= 下一页（+1），向左翻（ArrowLeft）= 上一页（-1）。
 */
export function resolveDirectionStep(
  side: 'left' | 'right',
  openDirection: BookOpenDirection,
): -1 | 1 {
  if (openDirection === 'right') {
    return side === 'left' ? 1 : -1;
  }
  return side === 'right' ? 1 : -1;
}

/**
 * 从编译后的页面提取翻书阅读器左侧目录大纲。
 */
export function extractFlipReaderToc(pages: CompiledPage[]): FlipTocItem[] {
  const items: FlipTocItem[] = [];
  const seenChapterKeys = new Set<string>();

  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    if (page.type === 'cover') {
      items.push({ label: '封面', pageIndex: i, pageNo: page.pageNo, kind: 'front' });
      continue;
    }
    if (page.type === 'title_page') {
      items.push({ label: '扉页', pageIndex: i, pageNo: page.pageNo, kind: 'front' });
      continue;
    }
    if (page.type === 'copyright') {
      items.push({ label: '版权页', pageIndex: i, pageNo: page.pageNo, kind: 'front' });
      continue;
    }
    if (page.type === 'toc') {
      if (!seenChapterKeys.has('toc')) {
        seenChapterKeys.add('toc');
        items.push({ label: '目录', pageIndex: i, pageNo: page.pageNo, kind: 'front' });
      }
      continue;
    }
    if (page.type === 'back_cover') {
      items.push({ label: '封底', pageIndex: i, pageNo: page.pageNo, kind: 'back' });
      continue;
    }

    const label = (
      page.chapterTitle ||
      page.title ||
      page.eyebrowTitle ||
      ''
    ).trim();
    if (!label) continue;
    const dedupKey = `${page.sectionCode || page.type}::${label}`;
    if (seenChapterKeys.has(dedupKey)) continue;
    seenChapterKeys.add(dedupKey);
    items.push({ label, pageIndex: i, pageNo: page.pageNo, kind: 'chapter' });
  }

  return items;
}
