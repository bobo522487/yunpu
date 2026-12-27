import { createEmptyBookSections } from '@yunpu/shared';
import type { TreeItem } from '../../../components/common/Tree/types';
import type { ArticleDocument } from '../../articles/types';
import type { PersonDto } from '../../lineage/api';
import {
  resolveAttachedSpouseAnchorId,
  type LineageGraphIndex,
} from '../../lineage/domain/lineageGraphIndex';
import { getPersonGeneration } from '../../lineage/utils/personDisplay';
import type {
  CatalogArticleNode,
  CatalogLineageNode,
  CatalogNode,
  CatalogSectionCode,
} from '../types';
import {
  ALL_FIXED_BOOK_PAGE_KEYS,
  collectReferencedArticleIds,
  normalizeBookCatalogSections,
  type BookCatalogSections,
} from './bookCatalogNormalize';

/** 标题命中常见卷首体例关键词时自动归入「卷首」，其余谱文归入「正文」。 */
const PREFACE_TITLE_PATTERN =
  /(?:序言?|前言|凡例|编纂说明|编委会|谱序|总序|重修序|源流|堂号|家规|家训|族规|祖训|字辈|派语|迁徙|祠堂)/;

export interface AutoAssembleInput {
  projectId: string;
  articleTree: TreeItem[];
  articlesByKey: Record<string, ArticleDocument>;
  lineageTree: TreeItem[];
  personsByChart: Record<string, PersonDto[]>;
  graphIndexByChart?: Record<string, LineageGraphIndex>;
  /** 传入现有目录时执行增量同步（跳过已收录的谱文与世系）；省略时从空目录构建 */
  existingSections?: BookCatalogSections;
}

export interface AutoAssembleResult {
  sections: BookCatalogSections;
  addedArticlesCount: number;
  addedLineagesCount: number;
  totalAdded: number;
}

interface FlatArticleCandidate {
  id: string;
  title: string;
}

interface FlatChartCandidate {
  id: string;
  name: string;
}

function collectArticleCandidates(
  items: TreeItem[],
  projectId: string,
  articlesByKey: Record<string, ArticleDocument>,
  acc: FlatArticleCandidate[] = [],
): FlatArticleCandidate[] {
  for (const item of items) {
    if (item.type !== 'folder') {
      const id = String(item.id);
      const doc = articlesByKey[`${projectId}::${id}`] ?? articlesByKey[id];
      const title =
        doc?.title?.trim() ||
        String(item.data?.title ?? item.data?.name ?? '').trim() ||
        '未命名谱文';
      acc.push({ id, title });
    }
    if (item.children?.length) {
      collectArticleCandidates(item.children, projectId, articlesByKey, acc);
    }
  }
  return acc;
}

function collectChartCandidates(
  items: TreeItem[],
  acc: FlatChartCandidate[] = [],
): FlatChartCandidate[] {
  for (const item of items) {
    if (item.type === 'chart') {
      acc.push({
        id: String(item.id),
        name: String(item.data?.name ?? '').trim() || '未命名世系',
      });
    }
    if (item.children?.length) {
      collectChartCandidates(item.children, acc);
    }
  }
  return acc;
}

function collectReferencedChartIds(sections: BookCatalogSections): Set<string> {
  const result = new Set<string>();
  const walk = (nodes: CatalogNode[]) => {
    for (const node of nodes) {
      if (node.nodeType === 'lineage' && node.chartId) {
        result.add(node.chartId);
      } else if (node.nodeType === 'chapter') {
        walk(node.children);
      }
    }
  };
  for (const volume of sections.volumes ?? []) {
    walk(volume.items);
  }
  return result;
}

function pickDefaultStartPerson(
  persons: PersonDto[],
  graphIndex?: LineageGraphIndex,
): PersonDto | null {
  if (persons.length === 0) return null;
  const candidates = graphIndex
    ? persons.filter((p) => !resolveAttachedSpouseAnchorId(graphIndex, p.id))
    : persons;
  const pool = candidates.length > 0 ? candidates : persons;
  const sorted = [...pool].sort((a, b) => {
    const genA = graphIndex ? getPersonGeneration(a.id, graphIndex) : 1;
    const genB = graphIndex ? getPersonGeneration(b.id, graphIndex) : 1;
    if (genA !== genB) return genA - genB;
    return (a.displayName || '').localeCompare(b.displayName || '', 'zh-CN');
  });
  return sorted[0] ?? null;
}

export function classifyArticleSection(title: string): CatalogSectionCode {
  return PREFACE_TITLE_PATTERN.test(title.trim()) ? 'preface' : 'body';
}

export function countFamilyBookableAssets(input: {
  articleTree: TreeItem[];
  lineageTree: TreeItem[];
}): { articleCount: number; chartCount: number; totalCount: number } {
  const countByType = (items: TreeItem[], target: string): number => {
    let n = 0;
    for (const item of items) {
      if (item.type === target) n += 1;
      if (item.children?.length) n += countByType(item.children, target);
    }
    return n;
  };
  const countNonFolders = (items: TreeItem[]): number => items.reduce((n, item) => n + (item.type === 'folder' ? countNonFolders(item.children ?? []) : 1), 0);
  const articleCount = countNonFolders(input.articleTree);
  const chartCount = countByType(input.lineageTree, 'chart');
  return {
    articleCount,
    chartCount,
    totalCount: articleCount + chartCount,
  };
}

/**
 * 自动装配/增量同步家族已有谱文与世系至谱书目录（ADR-0173）：
 * - 谱文按标题特征自动归入「卷首」或「正文」；
 * - 世系按树序自动收入「世系」，默认取最浅世代族人为起始族人、全部后代范围；
 * - 增量同步时自动跳过已收录的谱文与世系表，保留用户已有的自定义排序与裁剪设置。
 */
export function buildAutoAssembledBookSections(
  input: AutoAssembleInput,
): AutoAssembleResult {
  const base = normalizeBookCatalogSections(
    input.existingSections ?? createEmptyBookSections(),
  );
  const existingArticleIds = collectReferencedArticleIds(base);
  const existingChartIds = collectReferencedChartIds(base);

  const articles = collectArticleCandidates(
    input.articleTree,
    input.projectId,
    input.articlesByKey,
  );
  const charts = collectChartCandidates(input.lineageTree);

  const prefaceAdditions: CatalogArticleNode[] = [];
  const bodyAdditions: CatalogArticleNode[] = [];
  const lineageAdditions: CatalogLineageNode[] = [];

  let seq = 0;
  const nextId = (prefix: string, rawId: string) => {
    seq += 1;
    const clean = rawId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16) || 'item';
    return `${prefix}_auto_${clean}_${Date.now().toString(36)}_${seq}`;
  };

  for (const article of articles) {
    if (existingArticleIds.has(article.id)) continue;
    const node: CatalogArticleNode = {
      id: nextId('art', article.id),
      nodeType: 'article',
      sourceArticleId: article.id,
      sourceTitle: article.title,
      displayTitle: article.title,
      inToc: true,
    };
    if (classifyArticleSection(article.title) === 'preface') {
      prefaceAdditions.push(node);
    } else {
      bodyAdditions.push(node);
    }
  }

  for (const chart of charts) {
    if (existingChartIds.has(chart.id)) continue;
    const chartKey = `${input.projectId}::${chart.id}`;
    const persons =
      input.personsByChart[chartKey] ?? input.personsByChart[chart.id] ?? [];
    const graphIndex =
      input.graphIndexByChart?.[chartKey] ?? input.graphIndexByChart?.[chart.id];
    const startPerson = pickDefaultStartPerson(persons, graphIndex);

    if (!startPerson?.id) continue;
    const startMemberName = startPerson.displayName?.trim() || '始祖';
    lineageAdditions.push({
      id: nextId('lin', chart.id),
      nodeType: 'lineage',
      totalTitle: chart.name,
      eyebrowTitle: chart.name,
      chartId: chart.id,
      chartName: chart.name,
      startMemberId: startPerson.id,
      startMemberName,
      descendantScope: 'all',
      indexConfig: { enabled: true, inToc: true, tocTitle: '检索表' },
      diaoxianConfig: { enabled: true, inToc: true, tocTitle: '世系图' },
      shixiConfig: { enabled: true, inToc: true, tocTitle: '世系表' },
    });
  }

  const addedArticlesCount = prefaceAdditions.length + bodyAdditions.length;
  const addedLineagesCount = lineageAdditions.length;
  const totalAdded = addedArticlesCount + addedLineagesCount;

  if (totalAdded === 0) {
    return {
      sections: base,
      addedArticlesCount: 0,
      addedLineagesCount: 0,
      totalAdded: 0,
    };
  }

  const nextVolumes = (base.volumes ?? []).map((vol) => {
    if (vol.id === 'preface' && prefaceAdditions.length > 0) {
      return { ...vol, items: [...vol.items, ...prefaceAdditions] };
    }
    if (vol.id === 'body' && bodyAdditions.length > 0) {
      return { ...vol, items: [...vol.items, ...bodyAdditions] };
    }
    if (vol.id === 'lineage' && lineageAdditions.length > 0) {
      return { ...vol, items: [...vol.items, ...lineageAdditions] };
    }
    return vol;
  });

  const nextFixedPages =
    base.enabledFixedPages && base.enabledFixedPages.length > 0
      ? base.enabledFixedPages
      : [...ALL_FIXED_BOOK_PAGE_KEYS];

  return {
    sections: normalizeBookCatalogSections({
      ...base,
      enabledFixedPages: nextFixedPages,
      volumes: nextVolumes,
    }),
    addedArticlesCount,
    addedLineagesCount,
    totalAdded,
  };
}
