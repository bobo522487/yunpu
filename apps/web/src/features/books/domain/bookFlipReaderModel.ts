import {
  buildFlipSpreads,
  findSpreadIndexForPage,
  resolveDirectionStep,
  resolveSpreadVisualSlots,
  type CoreBookOpenDirection,
  type CoreFlipSpread,
  type CoreSpreadVisualSlots,
} from '@yunpu/genealogy-core';
import type { CompiledPage } from '../types';

// 翻书对开纯模型下沉至共享 core（ADR-0139），Web 与小程序共用同一份装订分组规则。
// re-export 保持所有既有调用点不变；类型别名指向 core 的权威定义。
export type BookOpenDirection = CoreBookOpenDirection;
export type FlipSpread = CoreFlipSpread;
export type SpreadVisualSlots = CoreSpreadVisualSlots;
export {
  buildFlipSpreads,
  findSpreadIndexForPage,
  resolveDirectionStep,
  resolveSpreadVisualSlots,
};

import type { BanxinSide } from '@/lib/banxinTypography';
export type { BanxinSide };

export interface FlipTocItem {
  label: string;
  pageIndex: number;
  pageNo: number;
  kind: 'front' | 'chapter' | 'back';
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
