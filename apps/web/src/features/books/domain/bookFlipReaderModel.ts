import type { CompiledPage } from '../types';

export type BookOpenDirection = 'left' | 'right';

import type { BanxinSide } from '@/lib/banxinTypography';
export type { BanxinSide };

export interface FlipSpread {
  /**
   * 该页签包含的逻辑页索引（1 页或 2 页），按阅读顺序排列；
   * 双页对开中的 `null` 表示真实纸书的素白衬页（如封二、封三）。
   */
  indices: Array<number | null>;
  isCover?: boolean;
  isBackCover?: boolean;
}

export interface SpreadVisualSlots {
  singleIndex?: number;
  /** 双页对开左侧槽位：number 为真实页索引，null 为素白衬页 */
  leftIndex?: number | null;
  /** 双页对开右侧槽位：number 为真实页索引，null 为素白衬页 */
  rightIndex?: number | null;
}

export interface FlipTocItem {
  label: string;
  pageIndex: number;
  pageNo: number;
  kind: 'front' | 'chapter' | 'back';
}

/**
 * 将谱书页序列组织为符合物理装订规律的翻书页组（Spread）：
 * - 单页模式：每页独立成组；
 * - 双页对开模式：
 *   1. 封面（索引 0）单独居中；
 *   2. 翻开封面后，第 1 组对开为「封二衬页 (null) + 第 2 页（扉页正面，索引 1）」；
 *   3. 翻过扉页后，第 2 组对开为「扉页背面/版权页（索引 2）+ 下一页（目录，索引 3）」；
 *   4. 后续内页两两对开，末页前若落单则补封三衬页 (null)；
 *   5. 末页（通常为封底）单独居中。
 */
export function buildFlipSpreads(
  totalPages: number,
  spreadMode: boolean,
  pages?: readonly CompiledPage[],
): FlipSpread[] {
  if (totalPages <= 0) return [];
  const hasPagesHint = Array.isArray(pages) && pages.length > 0;
  const hasExactPages = hasPagesHint && pages.length === totalPages;
  const startsWithCover = hasPagesHint ? pages[0]?.type === 'cover' : true;
  const endsWithBackCover = hasExactPages
    ? pages[totalPages - 1]?.type === 'back_cover'
    : hasPagesHint
      ? pages[pages.length - 1]?.type === 'back_cover'
      : totalPages > 1;

  if (!spreadMode) {
    return Array.from({ length: totalPages }, (_, i) => ({
      indices: [i],
      isCover: i === 0 && startsWithCover,
      isBackCover: i === totalPages - 1 && endsWithBackCover,
    }));
  }

  // 无封面独立切片（如谱文、世系预览）：直接从索引 0 开始两两对开
  if (hasPagesHint && !startsWithCover) {
    const spreads: FlipSpread[] = [];
    for (let i = 0; i < totalPages; i += 2) {
      if (i + 1 < totalPages) {
        spreads.push({ indices: [i, i + 1] });
      } else {
        spreads.push({ indices: [i, null] });
      }
    }
    return spreads;
  }

  if (totalPages === 1) {
    return [{ indices: [0], isCover: startsWithCover }];
  }

  if (totalPages === 2) {
    return [
      { indices: [0], isCover: startsWithCover },
      { indices: [1], isBackCover: endsWithBackCover },
    ];
  }

  // 新版编译结果已包含真实封面内页（cover_inside，索引 1）：封面单页居中，[1,2]、[3,4]... 直接物理对开
  const hasRealInsideCover =
    hasPagesHint && pages[1]?.type === 'cover_inside';

  const spreads: FlipSpread[] = [{ indices: [0], isCover: true }];
  const innerEnd = endsWithBackCover ? totalPages - 1 : totalPages;

  if (hasRealInsideCover) {
    for (let i = 1; i < innerEnd; i += 2) {
      if (i + 1 < innerEnd) {
        spreads.push({ indices: [i, i + 1] });
      } else {
        spreads.push({ indices: [i, null] });
      }
    }
  } else {
    // 兼容历史已保存版本（不含 cover_inside）：翻开封面补虚拟封二衬页 (null)
    spreads.push({ indices: [null, 1] });
    for (let i = 2; i < innerEnd; i += 2) {
      if (i + 1 < innerEnd) {
        spreads.push({ indices: [i, i + 1] });
      } else {
        spreads.push({ indices: [i, null] });
      }
    }
  }

  if (endsWithBackCover) {
    spreads.push({ indices: [totalPages - 1], isBackCover: true });
  }
  return spreads;
}

/**
 * 将模板示例图序列两两配对为翻书页组（无封面/封底，直接按双页对开展示；仅 1 张时单页居中）。
 */
export function buildSampleFlipSpreads(totalSamples: number): FlipSpread[] {
  if (totalSamples <= 0) return [];
  if (totalSamples === 1) return [{ indices: [0] }];
  const spreads: FlipSpread[] = [];
  for (let i = 0; i < totalSamples; i += 2) {
    if (i + 1 < totalSamples) {
      spreads.push({ indices: [i, i + 1] });
    } else {
      spreads.push({ indices: [i] });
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
 * - 右开（仿古线装）：先读右页、再读左页（右侧放逻辑靠前的页/封二衬页，左侧放逻辑靠后的页）；
 * - 左开（现代精装）：先读左页、再读右页（左侧放逻辑靠前的页/封二衬页，右侧放逻辑靠后的页）。
 */
export function resolveSpreadVisualSlots(
  spread: FlipSpread,
  openDirection: BookOpenDirection,
): SpreadVisualSlots {
  if (spread.indices.length <= 1) {
    const only = spread.indices[0];
    return { singleIndex: typeof only === 'number' ? only : 0 };
  }
  const [first, second] = spread.indices;
  if (openDirection === 'right') {
    return { rightIndex: first, leftIndex: second };
  }
  return { leftIndex: first, rightIndex: second };
}

/**
 * 在双页对开模式下，封面与封底虽然单独成页，但仍按物理装订方向预留另一页的空位，
 * 让用户一眼确认当前处于双页对开预览状态：
 * - 现代左开（left）：封面居右（左留空），封底居左（右留空）；
 * - 古籍右开（right）：封面居左（右留空），封底居右（左留空）。
 */
export function resolveSingleBookPageReservedSide(params: {
  spreadMode: boolean;
  isCover?: boolean;
  isBackCover?: boolean;
  openDirection: BookOpenDirection;
}): 'left' | 'right' | null {
  if (!params.spreadMode) return null;
  if (!params.isCover && !params.isBackCover) return null;
  if (params.openDirection === 'left') {
    return params.isCover ? 'left' : 'right';
  }
  return params.isCover ? 'right' : 'left';
}

/**
 * 将「点击/按键方向（left / right）」映射为逻辑页组步进（+1 下一页 / -1 上一页）。
 * - 古籍右开：按 ← / 左侧箭头 = 下一页（+1），按 → / 右侧箭头 = 上一页（-1）；
 * - 现代左开：按 → / 右侧箭头 = 下一页（+1），按 ← / 左侧箭头 = 上一页（-1）。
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
      items.push({ label: '扉页（反面）', pageIndex: i, pageNo: page.pageNo, kind: 'front' });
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

/**
 * 解析某页在物理对开跨页中版心（谱眉）应位于书页的最左侧还是最右侧：
 * - 左页版心置于最左侧（书口在外侧）；
 * - 右页版心置于最右侧（书口在外侧）；
 * - 单页模式或页数不足 3 页时，按开本方向回退到默认外侧。
 */
export function resolvePageBanxinSide(
  pageIndex: number,
  totalPages: number,
  openDirection: BookOpenDirection,
  pages?: readonly CompiledPage[],
): BanxinSide {
  if (totalPages > 2 && pageIndex >= 0) {
    const spreads = buildFlipSpreads(totalPages, true, pages);
    const spread = spreads.find((s) => s.indices.includes(pageIndex));
    if (spread && spread.indices.length === 2) {
      const slots = resolveSpreadVisualSlots(spread, openDirection);
      if (slots.leftIndex === pageIndex) return 'left';
      if (slots.rightIndex === pageIndex) return 'right';
    }
  }
  return openDirection === 'left' ? 'right' : 'left';
}

function extractSpreadGenerationSignature(page: CompiledPage): string | null {
  if (page.type === 'lineage_table' && page.eulerGridPage) {
    const gens = page.eulerGridPage.tiers.map((t) => t.generation);
    return gens.length > 0 ? gens.join(',') : null;
  }
  if (page.type === 'lineage_tree') {
    if (page.treeGenerations && page.treeGenerations.length > 0) {
      return page.treeGenerations.join(',');
    }
    if (page.treePersons && page.treePersons.length > 0) {
      const gens = Array.from(
        new Set(page.treePersons.map((p) => p.generation)),
      ).sort((a, b) => a - b);
      return gens.length > 0 ? gens.join(',') : null;
    }
  }
  return null;
}

function applyPageShowTierPlaques(
  page: CompiledPage,
  show: boolean,
): CompiledPage {
  if (page.type === 'lineage_table' && page.eulerGridPage) {
    if (page.eulerGridPage.showTierPlaques === show) return page;
    return {
      ...page,
      eulerGridPage: {
        ...page.eulerGridPage,
        showTierPlaques: show,
      },
    };
  }
  if (page.type === 'lineage_tree') {
    if (page.showTierPlaques === show) return page;
    return {
      ...page,
      showTierPlaques: show,
    };
  }
  return page;
}

/**
 * 统一对开世数标签校对（ADR-0186 修订）：
 * 以最终物理对开（`buildFlipSpreads`）为准，同一对开中阅读起手页（古籍右开为右页、现代左开为左页）
 * 始终保留世数标签；次读页若与起手页同类型且世数范围完全一致，则省去世数标签，否则各自保留。
 */
export function reconcileSpreadTierPlaques(
  pages: CompiledPage[],
): CompiledPage[] {
  if (pages.length === 0) return pages;
  const spreads = buildFlipSpreads(pages.length, true, pages);
  let out: CompiledPage[] | null = null;

  const setAt = (idx: number, nextPage: CompiledPage) => {
    const cur = out ? out[idx] : pages[idx];
    if (nextPage === cur) return;
    if (!out) out = pages.slice();
    out[idx] = nextPage;
  };

  for (const spread of spreads) {
    if (spread.indices.length === 1) {
      const onlyIdx = spread.indices[0];
      if (typeof onlyIdx === 'number' && pages[onlyIdx]) {
        setAt(onlyIdx, applyPageShowTierPlaques(pages[onlyIdx]!, true));
      }
      continue;
    }
    const [firstIdx, secondIdx] = spread.indices;
    const firstPage = typeof firstIdx === 'number' ? pages[firstIdx] : undefined;
    const secondPage =
      typeof secondIdx === 'number' ? pages[secondIdx] : undefined;

    if (typeof firstIdx === 'number' && firstPage) {
      setAt(firstIdx, applyPageShowTierPlaques(firstPage, true));
    }
    if (typeof secondIdx === 'number' && secondPage) {
      const firstSig = firstPage
        ? extractSpreadGenerationSignature(firstPage)
        : null;
      const secondSig = extractSpreadGenerationSignature(secondPage);
      const sameTypeAndGens = Boolean(
        firstPage &&
          firstPage.type === secondPage.type &&
          firstSig !== null &&
          firstSig === secondSig,
      );
      setAt(secondIdx, applyPageShowTierPlaques(secondPage, !sameTypeAndGens));
    }
  }

  return out ?? pages;
}
