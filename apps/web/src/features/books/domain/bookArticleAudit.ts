import type { TreeItem } from '../../../components/common/Tree/types';
import { makeArticleStorageKey } from '../../articles/articleData';
import type { ArticleDocument } from '../../articles/types';
import type { PersonDto } from '../../lineage/api';
import type { BookRecord } from '../types';
import { iterCatalogLeaves } from './bookCatalog';

export interface BookArticleAuditIssue {
  sourceArticleId: string;
  displayTitle: string;
  reason: 'missing';
}

export interface BookLineageAuditIssue {
  nodeId: string;
  chartId: string;
  displayTitle: string;
  reason: 'lineage_missing' | 'start_member_missing' | 'end_member_missing';
}

export interface ArticleBookReference {
  bookId: string;
  bookName: string;
  volumeNo: string;
}

/**
 * 谱书引用谱文巡检（遵循 ADR-0057：谱文已退役草稿/待校/定稿状态流，仅校验原谱文是否已删除断链）。
 */
export function auditBookArticles(
  projectId: string,
  book: BookRecord,
  articlesByKey: Record<string, ArticleDocument>,
): BookArticleAuditIssue[] {
  const issues: BookArticleAuditIssue[] = [];
  iterCatalogLeaves(book.sections, (leaf) => {
    if (leaf.nodeType !== 'article' || !leaf.sourceArticleId.trim()) return;
    const doc = articlesByKey[makeArticleStorageKey(projectId, leaf.sourceArticleId)];
    if (!doc) {
      issues.push({
        sourceArticleId: leaf.sourceArticleId,
        displayTitle: leaf.displayTitle,
        reason: 'missing',
      });
    }
  });
  return issues;
}

export function collectExistingChartIds(
  lineageTree: readonly TreeItem[],
): Set<string> {
  const ids = new Set<string>();
  const walk = (nodes: readonly TreeItem[]) => {
    for (const node of nodes) {
      if (node.type === 'chart') {
        ids.add(String(node.id));
      } else if (Array.isArray(node.children)) {
        walk(node.children);
      }
    }
  };
  walk(lineageTree);
  return ids;
}

/**
 * 谱书引用谱系巡检：检测原谱系已删、起始族人已删、结束族人已删三类断链，避免静默跳过或错编。
 */
export function auditBookLineages(
  projectId: string,
  book: BookRecord,
  existingChartIds: ReadonlySet<string>,
  personsByChart: Record<string, PersonDto[]>,
): BookLineageAuditIssue[] {
  const issues: BookLineageAuditIssue[] = [];
  iterCatalogLeaves(book.sections, (leaf) => {
    if (leaf.nodeType !== 'lineage' || !leaf.chartId.trim()) return;
    const displayTitle =
      leaf.totalTitle || leaf.eyebrowTitle || leaf.chartName || '未命名谱系';
    if (!existingChartIds.has(leaf.chartId)) {
      issues.push({
        nodeId: leaf.id,
        chartId: leaf.chartId,
        displayTitle,
        reason: 'lineage_missing',
      });
      return;
    }
    const persons =
      personsByChart[`${projectId}::${leaf.chartId}`] ??
      personsByChart[leaf.chartId] ??
      [];
    if (persons.length === 0) return;
    const personIds = new Set(persons.map((p) => p.id));
    if (leaf.startMemberId && !personIds.has(leaf.startMemberId)) {
      issues.push({
        nodeId: leaf.id,
        chartId: leaf.chartId,
        displayTitle,
        reason: 'start_member_missing',
      });
    } else if (
      (leaf.descendantScope === 'member' ||
        leaf.descendantScope === 'member_inclusive') &&
      leaf.endMemberId &&
      !personIds.has(leaf.endMemberId)
    ) {
      issues.push({
        nodeId: leaf.id,
        chartId: leaf.chartId,
        displayTitle,
        reason: 'end_member_missing',
      });
    }
  });
  return issues;
}

export function findBooksReferencingArticle(
  articleId: string,
  books: BookRecord[],
): ArticleBookReference[] {
  return books
    .filter((book) => {
      let found = false;
      iterCatalogLeaves(book.sections, (leaf) => {
        if (leaf.nodeType === 'article' && leaf.sourceArticleId === articleId) {
          found = true;
        }
      });
      return found;
    })
    .map((book) => ({
      bookId: book.id,
      bookName: book.bookName,
      volumeNo: book.volumeNo,
    }));
}

export function findBooksReferencingLineage(
  lineageId: string,
  books: BookRecord[],
): ArticleBookReference[] {
  return books
    .filter((book) => {
      let found = false;
      iterCatalogLeaves(book.sections, (leaf) => {
        if (leaf.nodeType === 'lineage' && leaf.chartId === lineageId) {
          found = true;
        }
      });
      return found;
    })
    .map((book) => ({
      bookId: book.id,
      bookName: book.bookName,
      volumeNo: book.volumeNo,
    }));
}

export function formatBookReferenceWarning(
  refs: ArticleBookReference[],
): string {
  if (refs.length === 0) return '';
  const names = refs
    .slice(0, 3)
    .map((r) => `《${r.bookName}》`)
    .join('、');
  const suffix = refs.length > 3 ? ` 等 ${refs.length} 本谱书` : '';
  return `正被 ${names}${suffix}引用，删除后将同步移出。`;
}

export function findArticlesReferencingPerson(
  personId: string,
  articlesByKey: Record<string, ArticleDocument>,
): Array<{ id: string; title: string }> {
  return Object.values(articlesByKey)
    .filter((doc) => doc.linkedPersonIds.includes(personId))
    .map((doc) => ({ id: doc.id, title: doc.title }));
}
