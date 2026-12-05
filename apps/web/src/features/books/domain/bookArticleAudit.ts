import { makeArticleStorageKey } from '../../articles/articleData';
import type { ArticleDocument } from '../../articles/types';
import type { BookRecord, CatalogNode } from '../types';

export interface BookArticleAuditIssue {
  sourceArticleId: string;
  displayTitle: string;
  reason: 'missing';
}

export interface ArticleBookReference {
  bookId: string;
  bookName: string;
  volumeNo: string;
}

function walkArticleNodes(nodes: CatalogNode[], visit: (node: { sourceArticleId: string; displayTitle: string }) => void) {
  for (const node of nodes) {
    if (node.nodeType === 'chapter') walkArticleNodes(node.children, visit);
    if (node.nodeType === 'article') visit(node);
  }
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
  for (const section of Object.values(book.sections)) {
    walkArticleNodes(section.items, (node) => {
      if (!node.sourceArticleId.trim()) return;
      const doc = articlesByKey[makeArticleStorageKey(projectId, node.sourceArticleId)];
      if (!doc) {
        issues.push({
          sourceArticleId: node.sourceArticleId,
          displayTitle: node.displayTitle,
          reason: 'missing',
        });
      }
    });
  }
  return issues;
}

export function findBooksReferencingArticle(articleId: string, books: BookRecord[]): ArticleBookReference[] {
  return books.filter((book) => {
    let found = false;
    for (const section of Object.values(book.sections)) {
      walkArticleNodes(section.items, (node) => {
        if (node.sourceArticleId === articleId) found = true;
      });
    }
    return found;
  }).map((book) => ({ bookId: book.id, bookName: book.bookName, volumeNo: book.volumeNo }));
}

export function findArticlesReferencingPerson(
  personId: string,
  articlesByKey: Record<string, ArticleDocument>,
): Array<{ id: string; title: string }> {
  return Object.values(articlesByKey)
    .filter((doc) => doc.linkedPersonIds.includes(personId))
    .map((doc) => ({ id: doc.id, title: doc.title }));
}
