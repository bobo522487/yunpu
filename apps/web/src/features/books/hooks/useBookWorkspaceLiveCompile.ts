import { useCallback, useMemo } from 'react';
import { toast } from 'sonner';
import type { TreeItem } from '../../../components/common/Tree/types';
import type { ArticleDocument } from '../../articles/types';
import type { PersonDto } from '../../lineage/api';
import type { LineageGraphIndex } from '../../lineage/domain/lineageGraphIndex';
import {
  compileBookEdition,
  computeCatalogPageRanges,
} from '../bookCompiler';
import { auditBookArticles } from '../domain/bookArticleAudit';
import { buildAutoAssembledBookSections } from '../domain/bookAutoAssemble';
import type { GenerateEditionOptions } from '../editions';
import type { ResolvedBookQrCode, useBookActions } from '../queries';
import type { BookEdition, BookRecord } from '../types';
import { usePdfAlignedLiveEdition } from './usePdfAlignedLiveEdition';

type BookActionsHandle = ReturnType<typeof useBookActions>;

export interface UseBookWorkspaceLiveCompileParams {
  activeProjectId: string;
  activeBook: BookRecord | null;
  projectSurname?: string;
  resolvedHall: string;
  generationWords?: string[];
  bookQrCode?: ResolvedBookQrCode;
  articleTree: TreeItem[];
  articlesByKey: Record<string, ArticleDocument>;
  lineageTree: TreeItem[];
  personsByChart: Record<string, PersonDto[]>;
  graphIndexByChart: Record<string, LineageGraphIndex>;
  generateEdition: BookActionsHandle['generateEdition'];
  replaceBookSections: BookActionsHandle['replaceBookSections'];
}

/**
 * 谱书工作台实时编译、页码区间映射、断链审计与快照/全族同步封装。
 */
export function useBookWorkspaceLiveCompile({
  activeProjectId,
  activeBook,
  projectSurname,
  resolvedHall,
  generationWords,
  bookQrCode,
  articleTree,
  articlesByKey,
  lineageTree,
  personsByChart,
  graphIndexByChart,
  generateEdition,
  replaceBookSections,
}: UseBookWorkspaceLiveCompileParams) {
  const catalogAuditIssues = useMemo(
    () =>
      activeBook
        ? auditBookArticles(activeProjectId, activeBook, articlesByKey)
        : [],
    [activeProjectId, activeBook, articlesByKey],
  );

  const baseLiveEdition = useMemo(() => {
    if (!activeBook) return null;
    return compileBookEdition({
      projectId: activeProjectId,
      book: activeBook,
      articlesByKey,
      lineageTree,
      personsByChart,
      graphIndexByChart,
      projectSurname: projectSurname || undefined,
      resolvedHall: resolvedHall || undefined,
      generationWords,
      qrImageDataUrl: bookQrCode?.resolvedDataUrl,
      qrUrl: bookQrCode?.qrUrl,
    });
  }, [
    activeProjectId,
    activeBook,
    articlesByKey,
    lineageTree,
    personsByChart,
    graphIndexByChart,
    projectSurname,
    resolvedHall,
    generationWords,
    bookQrCode?.resolvedDataUrl,
    bookQrCode?.qrUrl,
  ]);

  const liveEdition = usePdfAlignedLiveEdition(
    baseLiveEdition,
    activeBook?.layoutConfig,
  );

  const pageRanges = useMemo(
    () =>
      activeBook && liveEdition
        ? computeCatalogPageRanges(liveEdition.pages, activeBook.sections)
        : {},
    [activeBook, liveEdition],
  );

  const physicalPageRanges = useMemo(() => {
    const pages = liveEdition?.pages ?? [];
    const map: Record<string, { start: number; end: number }> = {};
    pages.forEach((page, idx) => {
      if (!page.sourceNodeId) return;
      const physicalNo = idx + 1;
      const prev = map[page.sourceNodeId];
      if (!prev) map[page.sourceNodeId] = { start: physicalNo, end: physicalNo };
      else {
        prev.start = Math.min(prev.start, physicalNo);
        prev.end = Math.max(prev.end, physicalNo);
      }
    });
    return map;
  }, [liveEdition]);

  const handleGenerateEdition = useCallback(
    async (options: GenerateEditionOptions): Promise<BookEdition | null> => {
      if (!activeBook) return null;
      const result = await generateEdition(
        activeBook.id,
        {
          articlesByKey,
          lineageTree,
          personsByChart,
          graphIndexByChart,
          projectSurname: projectSurname || undefined,
          resolvedHall: resolvedHall || undefined,
          generationWords,
          qrImageDataUrl: bookQrCode?.resolvedDataUrl,
          qrUrl: bookQrCode?.qrUrl,
          liveEditionSnapshot: liveEdition
            ? { book: activeBook, edition: liveEdition }
            : undefined,
        },
        options,
      );
      if (!result.ok) {
        toast.error(result.message);
        return null;
      }
      return result.edition;
    },
    [
      activeBook,
      generateEdition,
      articlesByKey,
      lineageTree,
      personsByChart,
      graphIndexByChart,
      projectSurname,
      resolvedHall,
      generationWords,
      bookQrCode?.resolvedDataUrl,
      bookQrCode?.qrUrl,
      liveEdition,
    ],
  );

  const handleSyncAllFamilyContent = useCallback(() => {
    if (!activeBook) return;
    const res = buildAutoAssembledBookSections({
      projectId: activeProjectId,
      articleTree,
      articlesByKey,
      lineageTree,
      personsByChart,
      graphIndexByChart,
      existingSections: activeBook.sections,
    });
    if (res.totalAdded === 0) {
      toast.info('当前谱书已包含家族全部谱文与世系');
      return;
    }
    replaceBookSections(activeBook.id, res.sections);
    toast.success(
      `已同步新增 ${res.addedArticlesCount} 篇谱文、${res.addedLineagesCount} 个世系`,
    );
  }, [
    activeBook,
    activeProjectId,
    articleTree,
    articlesByKey,
    lineageTree,
    personsByChart,
    graphIndexByChart,
    replaceBookSections,
  ]);

  return {
    catalogAuditIssues,
    liveEdition,
    pageRanges,
    physicalPageRanges,
    handleGenerateEdition,
    handleSyncAllFamilyContent,
  };
}
