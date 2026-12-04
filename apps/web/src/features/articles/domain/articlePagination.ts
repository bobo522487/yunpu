import type { JSONContent } from '@tiptap/core';

/**
 * Single-Source-of-Truth page geometry shared identically between
 * WordArticleEditor (Edit mode) and articleProofHtml (Preview / PDF).
 */
export const ARTICLE_PAGE_SPEC = {
  innerWidthPx: 560,
  innerHeightPx: 860,
  padXPx: 34,
  padYPx: 32,
  pageGapPx: 28,
  /** Approximate space occupied by the Page 1 document title header */
  page1TitleReservePx: 92,
} as const;

export interface ArticlePageSummary {
  /** 1-based logical page number */
  pageNumber: number;
  /** Index of the top-level ProseMirror block where this page starts */
  startBlockIndex: number;
  /** Exclusive end block index (top-level ProseMirror block) */
  endBlockIndex: number;
  /** Whether this page starts immediately after an explicit pageBreak node */
  startsWithExplicitBreak: boolean;
  /** Preview lines rendered inside the right-rail thumbnail card */
  previewLines: string[];
  /** Approximate character count on this page */
  charCount: number;
  /** Number of figureImage blocks on this page */
  imageCount: number;
}

export interface MeasuredBlockInput {
  index: number;
  pos: number;
  type: string;
  sizePx: number;
}

export interface MeasuredPageBreakSpacer {
  /** ProseMirror position right before the first block of the new page */
  beforePos: number;
  /** 1-based page number that just ended */
  endedPageNumber: number;
  /** 1-based page number that is starting */
  nextPageNumber: number;
  /** Remaining whitespace to pad out the bottom of the ended page */
  remainingPx: number;
}

export interface MeasuredPagePlan {
  slices: Array<{
    pageNumber: number;
    startBlockIndex: number;
    endBlockIndex: number;
    startsWithExplicitBreak: boolean;
  }>;
  spacers: MeasuredPageBreakSpacer[];
}

export interface ProjectAssetItem {
  assetId: string;
  name: string;
  uploadedAt: string;
}

const DEFAULT_CHARS_PER_PAGE = 900;
const HEADING_WEIGHT = 90;
const IMAGE_WEIGHT = 320;
const TABLE_WEIGHT = 280;
const PARAGRAPH_OVERHEAD = 45;

/**
 * Pure block-level pagination planner (ADR-0060).
 * Measures real rendered block sizes and inserts page breaks STRICTLY between
 * blocks — never slicing inside a paragraph or line of text.
 */
export function planMeasuredPages(
  blocks: MeasuredBlockInput[],
  page1BudgetPx: number = ARTICLE_PAGE_SPEC.innerHeightPx -
    ARTICLE_PAGE_SPEC.page1TitleReservePx,
  subsequentBudgetPx: number = ARTICLE_PAGE_SPEC.innerHeightPx,
): MeasuredPagePlan {
  if (blocks.length === 0) {
    return {
      slices: [
        {
          pageNumber: 1,
          startBlockIndex: 0,
          endBlockIndex: 0,
          startsWithExplicitBreak: false,
        },
      ],
      spacers: [],
    };
  }

  const slices: MeasuredPagePlan['slices'] = [];
  const spacers: MeasuredPageBreakSpacer[] = [];

  let pageNumber = 1;
  let pageStartIdx = 0;
  let startsWithExplicitBreak = false;
  let usedPx = 0;

  const currentBudget = () =>
    pageNumber === 1 ? page1BudgetPx : subsequentBudgetPx;

  for (let i = 0; i < blocks.length; i += 1) {
    const block = blocks[i];

    if (block.type === 'pageBreak') {
      slices.push({
        pageNumber,
        startBlockIndex: pageStartIdx,
        endBlockIndex: i,
        startsWithExplicitBreak,
      });
      pageNumber += 1;
      pageStartIdx = i + 1;
      startsWithExplicitBreak = true;
      usedPx = 0;
      continue;
    }

    const budget = currentBudget();
    const blockSize = Math.max(1, block.sizePx);

    if (usedPx > 0 && usedPx + blockSize > budget) {
      const remainingPx = Math.max(0, Math.round(budget - usedPx));
      slices.push({
        pageNumber,
        startBlockIndex: pageStartIdx,
        endBlockIndex: i,
        startsWithExplicitBreak,
      });
      spacers.push({
        beforePos: block.pos,
        endedPageNumber: pageNumber,
        nextPageNumber: pageNumber + 1,
        remainingPx,
      });
      pageNumber += 1;
      pageStartIdx = i;
      startsWithExplicitBreak = false;
      usedPx = blockSize;
    } else {
      usedPx += blockSize;
    }
  }

  slices.push({
    pageNumber,
    startBlockIndex: pageStartIdx,
    endBlockIndex: blocks.length,
    startsWithExplicitBreak,
  });

  return { slices, spacers };
}

function collectNodeText(node: JSONContent | undefined): string {
  if (!node) return '';
  if (node.type === 'text' && typeof node.text === 'string') {
    return node.text;
  }
  if (node.type === 'personMention') {
    const label = node.attrs?.label ?? node.attrs?.fallbackName;
    return typeof label === 'string' && label ? `@${label}` : '';
  }
  if (!Array.isArray(node.content)) return '';
  return node.content.map(collectNodeText).join('');
}

function estimateBlockWeight(node: JSONContent): {
  weight: number;
  chars: number;
  imageCount: number;
  line: string;
} {
  if (node.type === 'figureImage' || node.type === 'imagePlus') {
    const caption =
      typeof node.attrs?.caption === 'string' && node.attrs.caption.trim()
        ? `[插图] ${node.attrs.caption.trim()}`
        : '[插图]';
    return {
      weight: IMAGE_WEIGHT,
      chars: 0,
      imageCount: 1,
      line: caption,
    };
  }
  if (node.type === 'table') {
    const text = collectNodeText(node).trim();
    return {
      weight: TABLE_WEIGHT + Math.min(text.length, 400),
      chars: text.length,
      imageCount: 0,
      line: text ? `[表格] ${text.slice(0, 32)}` : '[表格]',
    };
  }
  const text = collectNodeText(node).trim();
  const chars = text.length;
  const overhead =
    node.type === 'heading' ? HEADING_WEIGHT : PARAGRAPH_OVERHEAD;
  return {
    weight: chars + overhead,
    chars,
    imageCount: 0,
    line: text ? text.slice(0, 48) : '',
  };
}

/**
 * Builds rich `ArticlePageSummary[]` from exact DOM-measured page slices so
 * the right-side Page navigator and PDF preview stay 1:1 synchronized with
 * the live editor.
 */
export function buildPageSummariesFromSlices(
  doc: JSONContent | undefined,
  slices: MeasuredPagePlan['slices'],
): ArticlePageSummary[] {
  const blocks = Array.isArray(doc?.content) ? doc.content : [];
  if (slices.length === 0) {
    return [
      {
        pageNumber: 1,
        startBlockIndex: 0,
        endBlockIndex: blocks.length,
        startsWithExplicitBreak: false,
        previewLines: [],
        charCount: 0,
        imageCount: 0,
      },
    ];
  }

  return slices.map((slice) => {
    const previewLines: string[] = [];
    let charCount = 0;
    let imageCount = 0;

    for (
      let i = slice.startBlockIndex;
      i < Math.min(slice.endBlockIndex, blocks.length);
      i += 1
    ) {
      const block = blocks[i];
      if (!block || block.type === 'pageBreak') continue;
      const metrics = estimateBlockWeight(block);
      charCount += metrics.chars;
      imageCount += metrics.imageCount;
      if (metrics.line && previewLines.length < 6) {
        previewLines.push(metrics.line);
      }
    }

    return {
      pageNumber: slice.pageNumber,
      startBlockIndex: slice.startBlockIndex,
      endBlockIndex: slice.endBlockIndex,
      startsWithExplicitBreak: slice.startsWithExplicitBreak,
      previewLines,
      charCount,
      imageCount,
    };
  });
}

/**
 * Fallback character-budget logical pagination when DOM measurements are
 * unavailable (e.g. headless export or SSR).
 */
export function computeArticlePages(
  doc: JSONContent | undefined,
  charsPerPage = DEFAULT_CHARS_PER_PAGE,
): ArticlePageSummary[] {
  const blocks = Array.isArray(doc?.content) ? doc.content : [];
  if (blocks.length === 0) {
    return [
      {
        pageNumber: 1,
        startBlockIndex: 0,
        endBlockIndex: 0,
        startsWithExplicitBreak: false,
        previewLines: [],
        charCount: 0,
        imageCount: 0,
      },
    ];
  }

  const slices: MeasuredPagePlan['slices'] = [];
  let pageNumber = 1;
  let pageStartIdx = 0;
  let startsWithExplicitBreak = false;
  let currentWeight = 0;
  let hasContent = false;

  blocks.forEach((block, index) => {
    if (block.type === 'pageBreak') {
      slices.push({
        pageNumber,
        startBlockIndex: pageStartIdx,
        endBlockIndex: index,
        startsWithExplicitBreak,
      });
      pageNumber += 1;
      pageStartIdx = index + 1;
      startsWithExplicitBreak = true;
      currentWeight = 0;
      hasContent = false;
      return;
    }

    const metrics = estimateBlockWeight(block);
    if (hasContent && currentWeight + metrics.weight > charsPerPage) {
      slices.push({
        pageNumber,
        startBlockIndex: pageStartIdx,
        endBlockIndex: index,
        startsWithExplicitBreak,
      });
      pageNumber += 1;
      pageStartIdx = index;
      startsWithExplicitBreak = false;
      currentWeight = metrics.weight;
      hasContent = true;
      return;
    }

    currentWeight += metrics.weight;
    hasContent = true;
  });

  slices.push({
    pageNumber,
    startBlockIndex: pageStartIdx,
    endBlockIndex: blocks.length,
    startsWithExplicitBreak,
  });

  return buildPageSummariesFromSlices(doc, slices);
}

/**
 * Extracts deduplicated `figureImage` assetIds referenced inside a TipTap doc.
 */
export function extractArticleAssetIds(doc: JSONContent | undefined): string[] {
  const seen = new Set<string>();
  const walk = (node: JSONContent | undefined) => {
    if (!node) return;
    if (node.type === 'figureImage' || node.type === 'imagePlus') {
      const id =
        typeof node.attrs?.assetId === 'string' ? node.attrs.assetId.trim() : '';
      if (id) seen.add(id);
    }
    if (Array.isArray(node.content)) {
      node.content.forEach(walk);
    }
  };
  walk(doc);
  return Array.from(seen);
}

const ASSET_STORAGE_PREFIX = 'yunpu:article-assets:v1:';

export function loadProjectAssetLibrary(projectId: string): ProjectAssetItem[] {
  if (!projectId || typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(`${ASSET_STORAGE_PREFIX}${projectId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is ProjectAssetItem =>
        Boolean(item) &&
        typeof item.assetId === 'string' &&
        typeof item.name === 'string',
    );
  } catch {
    return [];
  }
}

export function saveProjectAssetLibrary(
  projectId: string,
  items: ProjectAssetItem[],
): void {
  if (!projectId || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      `${ASSET_STORAGE_PREFIX}${projectId}`,
      JSON.stringify(items.slice(0, 120)),
    );
  } catch {
    // Ignore storage quota errors silently
  }
}

export function mergeAssetLibraryWithDoc(
  stored: ProjectAssetItem[],
  docAssetIds: string[],
): ProjectAssetItem[] {
  const map = new Map<string, ProjectAssetItem>();
  for (const item of stored) {
    map.set(item.assetId, item);
  }
  for (const assetId of docAssetIds) {
    if (!map.has(assetId)) {
      map.set(assetId, {
        assetId,
        name: '谱文插图',
        uploadedAt: '',
      });
    }
  }
  return Array.from(map.values());
}
