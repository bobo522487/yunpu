import type { JSONContent } from '@tiptap/core';

export interface ArticlePageSummary {
  /** 1-based logical page number */
  pageNumber: number;
  /** Index of the top-level ProseMirror block where this page starts */
  startBlockIndex: number;
  /** Whether this page starts immediately after an explicit pageBreak node */
  startsWithExplicitBreak: boolean;
  /** Preview lines rendered inside the right-rail thumbnail card */
  previewLines: string[];
  /** Approximate character count on this page */
  charCount: number;
  /** Number of figureImage blocks on this page */
  imageCount: number;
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

function collectNodeText(node: JSONContent | undefined): string {
  if (!node) return '';
  if (node.type === 'text' && typeof node.text === 'string') {
    return node.text;
  }
  if (node.type === 'personMention') {
    const label = node.attrs?.label;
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
  if (node.type === 'figureImage') {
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
 * Pure flow-based logical pagination for the right-rail Page navigator.
 * Splits pages at explicit `pageBreak` nodes and automatically wraps long
 * continuous prose using an A4-equivalent character budget.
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
        startsWithExplicitBreak: false,
        previewLines: [],
        charCount: 0,
        imageCount: 0,
      },
    ];
  }

  const pages: ArticlePageSummary[] = [];
  let current: ArticlePageSummary = {
    pageNumber: 1,
    startBlockIndex: 0,
    startsWithExplicitBreak: false,
    previewLines: [],
    charCount: 0,
    imageCount: 0,
  };
  let currentWeight = 0;

  const pushNewPage = (
    startBlockIndex: number,
    startsWithExplicitBreak: boolean,
  ) => {
    pages.push(current);
    current = {
      pageNumber: pages.length + 1,
      startBlockIndex,
      startsWithExplicitBreak,
      previewLines: [],
      charCount: 0,
      imageCount: 0,
    };
    currentWeight = 0;
  };

  blocks.forEach((block, index) => {
    if (block.type === 'pageBreak') {
      pushNewPage(Math.min(index + 1, blocks.length - 1), true);
      return;
    }

    const metrics = estimateBlockWeight(block);
    const hasContentOnCurrentPage =
      current.previewLines.length > 0 ||
      current.charCount > 0 ||
      current.imageCount > 0;

    if (
      hasContentOnCurrentPage &&
      currentWeight + metrics.weight > charsPerPage
    ) {
      pushNewPage(index, false);
    }

    currentWeight += metrics.weight;
    current.charCount += metrics.chars;
    current.imageCount += metrics.imageCount;
    if (metrics.line && current.previewLines.length < 6) {
      current.previewLines.push(metrics.line);
    }
  });

  pages.push(current);
  return pages;
}

/**
 * Extracts deduplicated `figureImage` assetIds referenced inside a TipTap doc.
 */
export function extractArticleAssetIds(doc: JSONContent | undefined): string[] {
  const seen = new Set<string>();
  const walk = (node: JSONContent | undefined) => {
    if (!node) return;
    if (node.type === 'figureImage') {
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
