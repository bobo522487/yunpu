import {
  CHILD_PAGE_TOKEN_CLOSE,
  CHILD_PAGE_TOKEN_OPEN,
} from '../../lineage/domain/biography/facts';
import { formatChildPageSuffix } from '../../lineage/domain/biographyTemplate';
import { computePageContentBox } from './banxinChromeModel';
import type {
  BookLayoutConfig,
  CompiledLineageEntry,
  CompiledPage,
} from '../types';
import {
  normalizeStartPageNo,
  resolveBookLayoutOptions,
} from './bookLayoutPresets';
import { remapEulerGridPageCrossRefs } from './eulerRegisterLayout';
import { getLineageStyleStrategy } from './lineageStyleStrategy';
import { resolveRegisterTypography } from './bookTextMeasurer';
import {
  ptToPx,
  resolveTocTypography,
  resolvePaperDimensionsMm,
} from './bookTypesettingSpec';

/**
 * 谱书页码编排、跨页索引重映射与世系表高度分页器（P3-2A）。
 */

const UNNUMBERED_FRONT_BACK_PAGE_TYPES = new Set<CompiledPage['type']>([
  'cover',
  'cover_inside',
  'title_page',
  'copyright',
  'back_cover_inside',
  'back_cover',
  'blank_spacer',
]);

/** 封面、扉页、版权页、封底与空白补白页不计入内页印刷页码，也不随 startPageNo 偏移。 */
export function isUnnumberedFrontBackPage(
  type: CompiledPage['type'],
): boolean {
  return UNNUMBERED_FRONT_BACK_PAGE_TYPES.has(type);
}

/**
 * 不计入正文印刷页码的全部书页（装帧页 + 空白补白 + 卷首 + 谱书总目）：
 * - 不消耗正文连续页码（正文严格从 startPageNo 起编，默认第 1 页）；
 * - 版心/页脚不印刷页码；
 * - 仍保留正整数物理占位 pageNo 以兼容版本快照与跳页索引。
 */
export function isUnnumberedBookPage(
  page: Pick<CompiledPage, 'type' | 'sectionCode'>,
): boolean {
  if (UNNUMBERED_FRONT_BACK_PAGE_TYPES.has(page.type)) return true;
  if (page.type === 'toc' || page.sectionCode === 'toc') return true;
  if (page.sectionCode === 'preface') return true;
  return false;
}

export interface TocPageCapacity {
  firstPage: number;
  continuationPage: number;
}

/**
 * 按物理正文区尺寸与 `PDF_TYPOGRAPHY_PT.toc` 精确计算总目首页与续页容量，
 * 确保 Web 预览无滚动条且与 PDF `drawTocPage` 每页条目数严格 1:1 一致、不裁丢。
 */
export function computeTocPageCapacity(
  layout: BookLayoutConfig,
  direction: 'vertical' | 'horizontal',
): TocPageCapacity {
  const pxPerMm = 4;
  const { widthMm, heightMm } = resolvePaperDimensionsMm(layout.paperSize);
  const w = Math.round(widthMm * pxPerMm);
  const h = Math.round(heightMm * pxPerMm);
  const box = computePageContentBox(w, h, layout, pxPerMm, 'right');

  const tocTypo = resolveTocTypography(layout);
  const titleFont = ptToPx(tocTypo.title.fontSizePt, pxPerMm);
  const volFont = ptToPx(tocTypo.chapter.fontSizePt, pxPerMm);
  const itemFont = ptToPx(tocTypo.entry.fontSizePt, pxPerMm);

  if (direction === 'vertical') {
    const colStep = Math.round(itemFont * 2.85);
    const titleColW = Math.round(titleFont * 3.1);
    const firstAvailW = box.w - titleColW - itemFont * 1.4;
    const contAvailW = box.w - itemFont * 2.6;
    const firstPage = Math.max(4, Math.floor(firstAvailW / colStep) + 1);
    const continuationPage = Math.max(4, Math.floor(contAvailW / colStep) + 1);
    return { firstPage, continuationPage };
  }

  const rowStep = Math.round(volFont * 1.9);
  const firstStartY = titleFont + Math.round(titleFont * 1.35);
  const contStartY = Math.round(volFont * 1.2);
  const firstPage = Math.max(
    8,
    Math.floor((box.h - firstStartY - 12) / rowStep) + 1,
  );
  const continuationPage = Math.max(
    8,
    Math.floor((box.h - contStartY - 12) / rowStep) + 1,
  );
  return { firstPage, continuationPage };
}

const CHILD_PAGE_TOKEN_RE = new RegExp(
  `${CHILD_PAGE_TOKEN_OPEN}([^${CHILD_PAGE_TOKEN_CLOSE}]+)${CHILD_PAGE_TOKEN_CLOSE}`,
  'g',
);

/** 使用当前 `childrenRefs` 页码精确回填非欧式流式行传 `$page` 占位模板。 */
export function resolveChildPageRunsTemplate(
  template: NonNullable<CompiledLineageEntry['childPageRunsTemplate']>,
  childrenRefs: CompiledLineageEntry['childrenRefs'],
): Array<{ text: string; bold: boolean }> {
  const pageByChildId = new Map<string, number>();
  for (const child of childrenRefs ?? []) {
    if (child.id && child.pageRef !== undefined) {
      pageByChildId.set(child.id, child.pageRef);
    }
  }
  return template.runs.map((run) => ({
    ...run,
    text: run.text.replace(CHILD_PAGE_TOKEN_RE, (_m, childId: string) => {
      return (
        formatChildPageSuffix(
          template.suffixTemplate,
          pageByChildId.get(childId),
        )?.text ?? ''
      );
    }),
  }));
}

/** 同步重映射世系条目上的父/子页码引用及非欧式 `$page` 行传正文。 */
export function remapLineageEntryCrossRefs(
  entry: CompiledLineageEntry,
  remapPageNo: (oldNo: number) => number,
): CompiledLineageEntry {
  const nextFatherPageRef =
    entry.fatherPageRef !== undefined
      ? remapPageNo(entry.fatherPageRef)
      : undefined;
  const nextChartPageRef =
    entry.chartPageRef !== undefined
      ? remapPageNo(entry.chartPageRef)
      : undefined;
  let childRefChanged = false;
  const nextChildrenRefs = entry.childrenRefs
    ? entry.childrenRefs.map((child) => {
        if (child.pageRef === undefined) return child;
        const nextPage = remapPageNo(child.pageRef);
        if (nextPage !== child.pageRef) childRefChanged = true;
        return nextPage === child.pageRef ? child : { ...child, pageRef: nextPage };
      })
    : undefined;
  if (
    nextFatherPageRef === entry.fatherPageRef &&
    nextChartPageRef === entry.chartPageRef &&
    !childRefChanged
  ) {
    return entry;
  }
  const nextEntry: CompiledLineageEntry = {
    ...entry,
    ...(nextFatherPageRef !== undefined
      ? { fatherPageRef: nextFatherPageRef }
      : {}),
    ...(nextChartPageRef !== undefined
      ? { chartPageRef: nextChartPageRef }
      : {}),
    ...(nextChildrenRefs ? { childrenRefs: nextChildrenRefs } : {}),
  };
  if (entry.childPageRunsTemplate && childRefChanged) {
    const resolvedRuns = resolveChildPageRunsTemplate(
      entry.childPageRunsTemplate,
      nextChildrenRefs,
    );
    nextEntry.summaryRuns = resolvedRuns;
    nextEntry.summaryText = resolvedRuns.map((r) => r.text).join('');
  }
  return nextEntry;
}

/**
 * Expand any article pages that overflow real measurer metrics into continuation
 * pages, and remap all page numbers, TOC entries, index refs, and lineage refs.
 * Numbered interior pages start at `startPageNo` (default 1); unnumbered front/back
 * matter pages retain positive physical indices for schema compatibility.
 */
/**
 * 单页级全量跨页互见重映射唯一真相源：
 * 统一重映射索引行、吊线图页码引用（shixi/续页去向/来向）、欧式世系表跨页引用、
 * 非欧式行传父/子页码引用及可选的目录条目与物理页码。
 */
export function remapCompiledPageCrossRefs(
  pg: CompiledPage,
  remapPageNo: (oldNo: number) => number,
  options?: {
    pageNo?: number;
    remapTocEntries?: boolean;
  },
): CompiledPage {
  return {
    ...pg,
    ...(options?.pageNo !== undefined ? { pageNo: options.pageNo } : {}),
    ...(options?.remapTocEntries && pg.tocEntries
      ? {
          tocEntries: pg.tocEntries.map((entry) => ({
            ...entry,
            pageNo: remapPageNo(entry.pageNo),
          })),
        }
      : {}),
    ...(pg.indexRows
      ? {
          indexRows: pg.indexRows.map((row) => ({
            ...row,
            pageRef: remapPageNo(row.pageRef),
          })),
        }
      : {}),
    ...(pg.treePersons
      ? {
          treePersons: pg.treePersons.map((tp) => ({
            ...tp,
            ...(tp.shixiPageRef
              ? { shixiPageRef: remapPageNo(tp.shixiPageRef) }
              : {}),
            ...(tp.continuationPageRef
              ? { continuationPageRef: remapPageNo(tp.continuationPageRef) }
              : {}),
            ...(tp.continuationFromPageRef
              ? {
                  continuationFromPageRef: remapPageNo(
                    tp.continuationFromPageRef,
                  ),
                }
              : {}),
          })),
        }
      : {}),
    ...(pg.eulerGridPage
      ? {
          eulerGridPage: remapEulerGridPageCrossRefs(
            pg.eulerGridPage,
            remapPageNo,
          ),
        }
      : {}),
    ...(pg.lineageEntries
      ? {
          lineageEntries: pg.lineageEntries.map((entry) =>
            remapLineageEntryCrossRefs(entry, remapPageNo),
          ),
        }
      : {}),
  };
}

export function remapBookCrossReferences(
  pages: CompiledPage[],
  oldToNewFirstPageNo: Map<number, number>,
  startPageNo = 1,
): CompiledPage[] {
  const remapPageNo = (oldNo: number): number =>
    oldToNewFirstPageNo.get(oldNo) ?? oldNo;
  let nextInteriorPageNo = normalizeStartPageNo(startPageNo);

  return pages.map((pg, idx) => {
    const resolvedPageNo = isUnnumberedBookPage(pg)
      ? idx + 1
      : nextInteriorPageNo++;
    return remapCompiledPageCrossRefs(pg, remapPageNo, {
      pageNo: resolvedPageNo,
      remapTocEntries: true,
    });
  });
}

/**
 * 将编译后的正文编号内页（正文/检索表/吊线图/世系表/附录）从 `startPageNo`
 * 开始连续编号，并同步重映射目录页码与全书跨页引用（Pxx / ↘ / ↖ / 索引）。
 * 封面、扉页、版权页、卷首、谱书总目、封底与空白补白页不计入印刷页码，仅保留正整数物理占位。
 */
export function applyBookStartPageNumbering(
  pages: CompiledPage[],
  startPageNo?: number,
): CompiledPage[] {
  if (pages.length === 0) return pages;
  const baseStart = normalizeStartPageNo(startPageNo);
  const oldToNew = new Map<number, number>();
  let nextInteriorPageNo = baseStart;

  for (const pg of pages) {
    if (!isUnnumberedBookPage(pg)) {
      oldToNew.set(pg.pageNo, nextInteriorPageNo++);
    }
  }

  return remapBookCrossReferences(pages, oldToNew, baseStart);
}

function estimateWeightedChars(text: string): number {
  let units = 0;
  for (const ch of Array.from(text)) {
    const code = ch.codePointAt(0) ?? 0;
    units += code <= 0x7f ? 0.56 : 1.0;
  }
  return units;
}

function countWrappedBioLines(text: string, charsPerLine: number): number {
  return Math.max(
    1,
    text
      .split('\n')
      .reduce(
        (sum, seg) =>
          sum + Math.max(1, Math.ceil(estimateWeightedChars(seg) / charsPerLine)),
        0,
      ),
  );
}

/**
 * Height-aware pagination for `lineage_table` (世系表) entries so neither PDF
 * Canvas rendering nor fixed-aspect DOM online preview clips overflowing rows.
 * ADR-0230: Calibrated to 0.96 vertical budget using actual `regTypo.lineHeight`
 * and renderer-aligned padding so pages fill cleanly without leaving large
 * bottom whitespace while preserving a 4% cross-engine safety margin.
 */
export function paginateLineageTableEntries(
  entries: readonly CompiledLineageEntry[],
  layout: BookLayoutConfig,
  showBiography: boolean,
  hasPageTitle = true,
): CompiledLineageEntry[][] {
  if (entries.length === 0) return [[]];

  // ADR-0141: 严格保留上游 buildBookLineagePlan 已排定的行传顺序（by_branch 分房 DFS 或 by_generation 世次优先），
  // 不得在分页阶段二次按世次重排。
  const orderedEntries = entries;

  const resolved = resolveBookLayoutOptions(layout);
  const strategy = getLineageStyleStrategy(layout.lineageStyle);
  const registerVariant = strategy.resolveRegisterLayout(
    resolved.registerDirection,
    resolved.headerStyle,
    resolved.registerStyle,
  );
  const isModernTable = registerVariant === 'modern_horizontal_table';
  const isModern =
    registerVariant === 'modern_horizontal_flow' || isModernTable;
  const pxPerMm = 4;
  const { widthMm, heightMm } = resolvePaperDimensionsMm(layout.paperSize);
  const w = Math.round(widthMm * pxPerMm);
  const h = Math.round(heightMm * pxPerMm);
  const box = computePageContentBox(w, h, layout, pxPerMm, 'right');

  const densityFactor =
    layout.density === 'loose' ? 1.15 : layout.density === 'compact' ? 0.9 : 1.0;
  const usableH = Math.max(120, Math.floor(box.h * 0.96));
  const regTypo = resolveRegisterTypography(layout, pxPerMm);

  const titleFont = regTypo.titleFontPx;
  const titleReserveH = hasPageTitle
    ? Math.round(titleFont * (isModernTable ? 1.9 : 1.6))
    : 0;

  // 苏式无横格流式右起竖排分页（ADR-0182 / ADR-0230）：按全高竖列总宽度切页，与 PDF 12px 底部留白同源
  if (registerVariant === 'su_vertical_flow') {
    const nameFont = regTypo.nameFontPx;
    const bodyFont = regTypo.bodyFontPx;
    const colGap = Math.max(2, Math.round(bodyFont * (regTypo.lineHeight - 1)));
    const usableW = Math.max(120, Math.floor(box.w * 0.95));
    const usableColH = Math.max(100, box.h - titleReserveH - 12);
    const charsPerCol = Math.max(1, Math.floor(usableColH / (bodyFont * 1.08)));
    const plaqueColW = Math.round((nameFont + colGap) * 1.65);

    const pages: CompiledLineageEntry[][] = [];
    let current: CompiledLineageEntry[] = [];
    let usedW = 0;
    let prevGen: number | null = null;

    for (const entry of orderedEntries) {
      const needsPlaque = Boolean(entry.branchHeader) || prevGen !== entry.generation;
      const text =
        showBiography && entry.summaryText
          ? entry.summaryText
          : entry.spousesText ?? '';
      const bioCols = text
        ? Math.max(1, Math.ceil(estimateWeightedChars(text) / charsPerCol))
        : 0;
      const entryW = Math.round(
        (nameFont + colGap + bioCols * (bodyFont + colGap) + bodyFont * 1.2) *
          densityFactor,
      );
      const addW = (needsPlaque ? plaqueColW : 0) + entryW;

      if (current.length > 0 && usedW + addW > usableW) {
        pages.push(current);
        current = [entry];
        prevGen = entry.generation;
        usedW = plaqueColW + entryW;
      } else {
        current.push(entry);
        prevGen = entry.generation;
        usedW += addW;
      }
    }
    if (current.length > 0) pages.push(current);
    return pages;
  }

  // 欧式五世横格竖排分页（ADR-0182）：同时约束「每页最多 tierCount 世」与「单世横栏竖列总宽不溢出」
  if (!isModern) {
    const tierCount = Math.min(
      6,
      Math.max(5, resolved.lineageTreeGenerations || 5),
    );
    const badgeW = Math.round(box.w * 0.082);
    const tierTextW = Math.max(80, Math.floor((box.w - badgeW - 18) * 0.92));
    const tierH = Math.max(60, (box.h - titleReserveH) / tierCount);
    const nameFont = regTypo.nameFontPx;
    const bodyFont = regTypo.bodyFontPx;
    const colGap = Math.max(2, Math.round(bodyFont * (regTypo.lineHeight - 1)));
    const charsPerCol = Math.max(1, Math.floor((tierH - 12) / (bodyFont * 1.08)));

    const pages: CompiledLineageEntry[][] = [];
    let current: CompiledLineageEntry[] = [];
    const usedWByGen = new Map<number, number>();
    let minGen = Infinity;
    let maxGen = -Infinity;

    for (const entry of orderedEntries) {
      const text =
        showBiography && entry.summaryText
          ? entry.summaryText
          : entry.spousesText ?? '';
      const bioCols = text
        ? Math.max(1, Math.ceil(estimateWeightedChars(text) / charsPerCol))
        : 0;
      const entryW = Math.round(
        (nameFont + colGap + bioCols * (bodyFont + colGap) + bodyFont * 0.9) *
          densityFactor,
      );
      const nextMin = Math.min(minGen, entry.generation);
      const nextMax = Math.max(maxGen, entry.generation);
      const exceedsTier = current.length > 0 && nextMax - nextMin >= tierCount;
      const prevGenW = usedWByGen.get(entry.generation) ?? 0;
      const exceedsRowWidth = current.length > 0 && prevGenW + entryW > tierTextW;

      if (exceedsTier || exceedsRowWidth) {
        pages.push(current);
        current = [entry];
        usedWByGen.clear();
        usedWByGen.set(entry.generation, entryW);
        minGen = entry.generation;
        maxGen = entry.generation;
      } else {
        current.push(entry);
        usedWByGen.set(entry.generation, prevGenW + entryW);
        minGen = nextMin;
        maxGen = nextMax;
      }
    }
    if (current.length > 0) pages.push(current);
    return pages;
  }

  const headFont = regTypo.headingFontPx;
  const nameFont = regTypo.nameFontPx;
  const bodyFont = regTypo.bodyFontPx;
  const lineStepPx = Math.max(
    bodyFont + 2,
    Math.round(bodyFont * regTypo.lineHeight),
  );
  const padX = Math.max(6, Math.round(bodyFont * 0.65));
  const padY = Math.max(6, Math.round(bodyFont * 0.5));
  const indentPx = Math.round(bodyFont * 2);
  // ADR-0195 v3 & ADR-0230: 现代横排无表头三列表格（12% : 16% : 72%），度量与 pdfLineageRenderer 同源
  const pageTopReserveH = titleReserveH + (isModernTable ? 2 : 4);
  const col1WEst = Math.round(box.w * 0.12);
  const col2WEst = Math.round(box.w * 0.16);
  const col3WEst = box.w - col1WEst - col2WEst;
  const bodyAvailW = isModernTable
    ? Math.max(bodyFont * 10, col3WEst - padX * 2)
    : Math.max(bodyFont * 12, box.w - indentPx - 8);
  const charsPerLine = Math.max(10, Math.floor(bodyAvailW / bodyFont));
  const plaqueTotalH = isModernTable
    ? Math.round(
        (((resolved.generationTitleBorderStyle ?? 'style_1') === 'none'
          ? Math.round(headFont * 1.55)
          : Math.round(headFont * 1.95)) +
          Math.round(padY * 1.3)) *
          densityFactor,
      )
    : Math.round((headFont * 1.95 + bodyFont * 1.2) * densityFactor);
  const branchHeaderH = isModernTable
    ? Math.round(headFont * 1.85 * densityFactor)
    : Math.round(headFont * 1.65 * densityFactor);

  const estimateEntryHeight = (entry: CompiledLineageEntry): number => {
    const hasPortrait = isModernTable && Boolean(entry.avatarUrl);
    const entryCharsPerLine = charsPerLine;
    // 现代三列表格的谱名位于独立列，无需在行传上方额外叠加姓名行高
    let eh = isModernTable ? 0 : Math.round(nameFont * 1.38);
    const hasBio = Boolean(showBiography && entry.summaryText);
    if (hasBio) {
      const bioLines = countWrappedBioLines(entry.summaryText, entryCharsPerLine);
      eh += bioLines * lineStepPx + (isModernTable ? Math.round(bodyFont * 0.25) : 0);
      const hasSecondaryNote = Boolean(
        entry.childrenRefs?.some(
          (c) => c.annotation && !entry.summaryText.includes(c.annotation),
        ),
      );
      if (hasSecondaryNote) {
        eh += lineStepPx;
      }
    } else {
      let fallbackLines = 0;
      if (!entry.isSpouseRow && entry.fatherName) {
        fallbackLines += 1;
      }
      if (!entry.isSpouseRow && entry.spousesText) {
        fallbackLines += 1;
      }
      if (entry.childrenRefs && entry.childrenRefs.length > 0) {
        const childrenText = `子一 ${entry.childrenRefs
          .map(
            (c) =>
              `${c.name}${c.annotation ? `（${c.annotation}）` : ''}${c.pageRef ? ` ${c.pageRef}` : ''}`,
          )
          .join(' ')}`;
        fallbackLines += Math.max(
          1,
          Math.ceil(estimateWeightedChars(childrenText) / charsPerLine),
        );
      }
      eh +=
        Math.max(1, fallbackLines) * lineStepPx +
        (isModernTable ? Math.round(bodyFont * 0.25) : 0);
    }
    if (isModernTable) {
      const portraitWEst = Math.max(
        24,
        Math.min(Math.round(col2WEst * 0.8), Math.round(bodyFont * 5.2)),
      );
      const portraitHEst = Math.round((portraitWEst * 4) / 3);
      const chartRefFont = Math.max(7, Math.round(nameFont * 0.72));
      const col2ContentH =
        (entry.isSpouseRow ? Math.round(bodyFont * 1.25) : 0) +
        Math.round(nameFont * 1.35) +
        (entry.chartPageRef ? Math.round(chartRefFont * 1.3) : 0);
      const minContentH = hasPortrait
        ? Math.max(
            Math.round(nameFont * 2.35),
            col2ContentH + Math.round(bodyFont * 0.45) + portraitHEst,
          )
        : Math.max(Math.round(nameFont * 2.35), col2ContentH);
      eh = Math.max(minContentH, eh) + padY * 2;
    } else {
      eh += Math.round(bodyFont * 0.65);
    }
    return Math.round(eh * densityFactor);
  };

  // ADR-0230: 现代三列表格中将主脉族人及其紧随合并的配偶行作为原子块分页，避免夫妻行跨页裂开；
  // 若单个块超过整页可用高度则降级为逐行排布。
  const entryBlocks: CompiledLineageEntry[][] = [];
  if (isModernTable) {
    let idx = 0;
    while (idx < orderedEntries.length) {
      const head = orderedEntries[idx];
      const block: CompiledLineageEntry[] = [head];
      idx += 1;
      if (!head.isSpouseRow) {
        while (
          idx < orderedEntries.length &&
          orderedEntries[idx].isSpouseRow &&
          orderedEntries[idx].generation === head.generation &&
          !orderedEntries[idx].branchHeader
        ) {
          block.push(orderedEntries[idx]);
          idx += 1;
        }
      }
      const blockTotalH = block.reduce((sum, item) => sum + estimateEntryHeight(item), 0);
      if (block.length > 1 && pageTopReserveH + plaqueTotalH + blockTotalH > usableH) {
        for (const item of block) entryBlocks.push([item]);
      } else {
        entryBlocks.push(block);
      }
    }
  } else {
    for (const entry of orderedEntries) {
      entryBlocks.push([entry]);
    }
  }

  const pages: CompiledLineageEntry[][] = [];
  let current: CompiledLineageEntry[] = [];
  let currentY = pageTopReserveH;
  let prevGen: number | null = null;

  for (const block of entryBlocks) {
    const first = block[0];
    const needsBranch = Boolean(first.branchHeader);
    const needsPlaque = needsBranch || prevGen !== first.generation;
    const blockH = block.reduce((sum, item) => sum + estimateEntryHeight(item), 0);
    const addH =
      (needsBranch ? branchHeaderH : 0) +
      (needsPlaque ? plaqueTotalH : 0) +
      blockH;

    if (current.length > 0 && currentY + addH > usableH) {
      pages.push(current);
      current = [...block];
      prevGen = first.generation;
      currentY =
        pageTopReserveH +
        (needsBranch ? branchHeaderH : 0) +
        plaqueTotalH +
        blockH;
    } else {
      current.push(...block);
      prevGen = first.generation;
      currentY += addH;
    }
  }
  if (current.length > 0) pages.push(current);
  return pages;
}
