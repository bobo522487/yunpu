import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createEmptyBookSections, DEFAULT_BOOK_LAYOUT } from '@yunpu/shared';
import { makeArticleStorageKey } from '../../articles/articleData';
import type { ArticleDocument } from '../../articles/types';
import type { BookLayoutConfig, BookRecord, CompiledPage } from '../types';
import {
  findCatalogNode,
  matchesChecklistItemKey,
  resolveArticleFromStorageMap,
  resolveChecklistKeyFromTarget,
  resolveInitialWorkspaceTarget,
  resolveLineageNodeOutputState,
  resolveTargetBreadcrumb,
  resolveTargetFromChecklistKey,
  resolveTargetFromCompiledPage,
  resolveWorkspaceTargetFromNodeId,
  serializeWorkspaceNodeParam,
  serializeWorkspaceTargetParam,
} from './bookWorkspaceSelection';
import {
  parseBookWorkspaceSearch,
  resolveBookWorkspaceViewMode,
} from './bookWorkspaceStep';

function makeBook(id: string, articleId = 'art-1'): BookRecord {
  const sections = createEmptyBookSections();
  const volumes = sections.volumes ?? [];
  const body = volumes.find((v) => v.id === 'body')!;
  body.items.push({
    id: `node-${id}-art`,
    nodeType: 'article',
    sourceArticleId: articleId,
    sourceTitle: '修谱序',
    displayTitle: '修谱序',
  });
  const lineage = volumes.find((v) => v.id === 'lineage')!;
  lineage.items.push({
    id: `node-${id}-lin`,
    nodeType: 'lineage',
    chartId: 'chart-1',
    chartName: '陈氏主支',
    eyebrowTitle: '陈氏主支',
    totalTitle: '陈氏总系',
    startMemberId: 'p-1',
    startMemberName: '始祖',
    descendantScope: 'all',
    indexConfig: { enabled: true, inToc: true, tocTitle: '索引' },
    diaoxianConfig: { enabled: true, inToc: true, tocTitle: '世系图' },
    shixiConfig: { enabled: true, inToc: true, tocTitle: '世系表' },
  });
  return {
    id,
    projectId: 'p1',
    folderId: null,
    seq: 1,
    bookName: `谱书-${id}`,
    headerName: '陈氏宗谱',
    hallName: '聚兴堂',
    volumeNo: '卷一',
    editor: '',
    compilationDate: '2026',
    sections,
    layoutConfig: { ...DEFAULT_BOOK_LAYOUT },
    version: 1,
    createdAt: '',
    updatedAt: '',
  };
}

describe('bookWorkspaceSelection & view mode (ADR-0188)', () => {
  it('defaults to preview mode and keeps legacy ?panel=cover|layout opening in edit mode', () => {
    expect(resolveBookWorkspaceViewMode({})).toBe('preview');
    expect(resolveBookWorkspaceViewMode({ mode: 'edit' })).toBe('edit');
    expect(resolveBookWorkspaceViewMode({ mode: 'preview' })).toBe('preview');
    expect(resolveBookWorkspaceViewMode({ panel: 'cover' })).toBe('edit');
    expect(resolveBookWorkspaceViewMode({ panel: 'layout' })).toBe('edit');

    expect(parseBookWorkspaceSearch({ mode: 'edit', target: 'global' })).toEqual({
      mode: 'edit',
      target: 'global',
    });
    expect(parseBookWorkspaceSearch({ mode: 'invalid', target: 'invalid' })).toEqual({});
    expect(matchesChecklistItemKey('binding:cover-1', 'binding:cover')).toBe(true);
    expect(matchesChecklistItemKey('binding:cover_inside-2', 'binding:cover_inside')).toBe(true);
    expect(matchesChecklistItemKey('binding:cover_inside-2', 'binding:cover')).toBe(false);
    expect(matchesChecklistItemKey('binding:toc', 'binding:toc')).toBe(true);
    const sample = makeBook('lookup');
    expect(findCatalogNode(sample, 'node-lookup-lin')?.leaf?.nodeType).toBe('lineage');
  });

  it('resolves initial workspace target and serializes fixed targets cleanly', () => {
    expect(resolveInitialWorkspaceTarget({ panel: 'layout' })).toEqual({
      kind: 'global',
    });
    expect(resolveInitialWorkspaceTarget({ panel: 'cover' })).toEqual({
      kind: 'front_matter',
      pageKey: 'cover',
    });
    expect(resolveInitialWorkspaceTarget({ target: 'index' })).toEqual({
      kind: 'index',
    });
    expect(resolveInitialWorkspaceTarget({ target: 'copyright' })).toEqual({
      kind: 'front_matter',
      pageKey: 'copyright',
    });
    expect(serializeWorkspaceTargetParam({ kind: 'global' })).toBe('global');
    expect(
      serializeWorkspaceTargetParam({ kind: 'front_matter', pageKey: 'title_page' }),
    ).toBe('title_page');
    expect(
      serializeWorkspaceTargetParam({ kind: 'article', nodeId: 'n1', articleId: 'a1' }),
    ).toBeUndefined();
  });

  it('maps checklist keys to exact contextual targets and builds scoped breadcrumbs', () => {
    const book = makeBook('b1', 'art-1');
    expect(resolveTargetFromChecklistKey('binding:cover-1', book)).toEqual({
      kind: 'front_matter',
      pageKey: 'cover',
    });
    expect(resolveTargetFromChecklistKey('binding:cover_inside-2', book)).toEqual({
      kind: 'front_matter',
      pageKey: 'cover_inside',
    });
    expect(resolveTargetFromChecklistKey('binding:toc', book)).toEqual({
      kind: 'toc',
    });
    expect(resolveTargetFromChecklistKey('binding:index', book)).toEqual({
      kind: 'index',
    });
    expect(resolveTargetFromChecklistKey('node:node-b1-art', book)).toEqual({
      kind: 'article',
      nodeId: 'node-b1-art',
      articleId: 'art-1',
    });
    expect(resolveTargetFromChecklistKey('node:node-b1-lin', book)).toEqual({
      kind: 'lineage_node',
      nodeId: 'node-b1-lin',
    });
    expect(resolveTargetFromChecklistKey('node:node-b1-lin:tree', book)).toEqual({
      kind: 'lineage_tree',
      nodeId: 'node-b1-lin',
    });
    expect(resolveTargetFromChecklistKey('node:node-b1-lin:table', book)).toEqual({
      kind: 'lineage_table',
      nodeId: 'node-b1-lin',
    });
    expect(
      resolveChecklistKeyFromTarget({ kind: 'front_matter', pageKey: 'copyright' }),
    ).toBe('binding:copyright');

    expect(
      resolveTargetBreadcrumb({ kind: 'lineage_tree' }, book, {}).scopeBadge,
    ).toBe('作用于全书世系图');
    expect(
      resolveTargetBreadcrumb({ kind: 'lineage_table' }, book, {}).scopeBadge,
    ).toBe('作用于全书世系表');
  });

  it('removes redundant shared-article banner and ADR-0105 instructional copy', () => {
    const editPaneSrc = readFileSync(
      resolve(__dirname, '../components/BookContextualEditPane.tsx'),
      'utf-8',
    );
    expect(editPaneSrc).not.toContain('book-context-article-shared-banner');
    expect(editPaneSrc).not.toContain('部谱书共用');

    const checklistSrc = readFileSync(
      resolve(__dirname, '../components/BookContentChecklist.tsx'),
      'utf-8',
    );
    expect(checklistSrc).not.toContain('提示：点击条目跳转对应书页');

    const checklistVolumeSrc = readFileSync(
      resolve(__dirname, '../components/BookContentChecklistVolume.tsx'),
      'utf-8',
    );
    expect(checklistVolumeSrc).not.toContain('拖拽谱文至此');
    expect(checklistVolumeSrc).not.toContain('点击右上角「添加」收录');

    const extensionsSrc = readFileSync(
      resolve(__dirname, '../../articles/extensions/createArticleExtensions.ts'),
      'utf-8',
    );
    expect(extensionsSrc).not.toContain('在此撰写谱文正文');
  });

  it('resolves article documents using makeArticleStorageKey in articlesByKey', () => {
    const book = makeBook('b1', 'art-1');
    const mockDoc = {
      id: 'art-1',
      title: '最新修谱序',
    } as ArticleDocument;
    const articlesByKey: Record<string, ArticleDocument> = {
      [makeArticleStorageKey('p1', 'art-1')]: mockDoc,
    };
    expect(resolveArticleFromStorageMap('p1', 'art-1', articlesByKey)).toBe(mockDoc);
    expect(resolveArticleFromStorageMap('p1', 'missing', articlesByKey)).toBeUndefined();
    expect(
      resolveTargetBreadcrumb(
        { kind: 'article', nodeId: 'node-b1-art', articleId: 'art-1' },
        book,
        articlesByKey,
      ).title,
    ).toBe('最新修谱序');
  });

  it('resolves lineage node output state and detects layout showDiaoxian/showShixi deadlocks', () => {
    const node = {
      diaoxianConfig: { enabled: true, inToc: true, tocTitle: '世系图' },
      shixiConfig: { enabled: true, inToc: true, tocTitle: '世系表' },
    };

    // 欧式支持世系图但整书关闭了 showDiaoxian -> 需同步补开 layoutOverride.showDiaoxian
    const blockedState = resolveLineageNodeOutputState(node, {
      ...DEFAULT_BOOK_LAYOUT,
      lineageStyle: 'euler',
      showDiaoxian: false,
      showShixi: false,
    });
    expect(blockedState.styleHasChart).toBe(true);
    expect(blockedState.effectiveDiaoxianEnabled).toBe(false);
    expect(blockedState.effectiveShixiEnabled).toBe(false);
    expect(blockedState.needsEnableLayoutDiaoxian).toBe(true);
    expect(blockedState.needsEnableLayoutShixi).toBe(true);

    // 历史谍记体本身不支持世系图 -> styleHasChart=false 且不尝试补开 showDiaoxian
    const diejiState = resolveLineageNodeOutputState(node, {
      ...DEFAULT_BOOK_LAYOUT,
      lineageStyle: 'dieji' as BookLayoutConfig['lineageStyle'],
      showDiaoxian: true,
      showShixi: true,
    });
    expect(diejiState.styleHasChart).toBe(false);
    expect(diejiState.effectiveDiaoxianEnabled).toBe(false);
    expect(diejiState.needsEnableLayoutDiaoxian).toBe(false);
    expect(diejiState.effectiveShixiEnabled).toBe(true);

    // 正常启用
    const okState = resolveLineageNodeOutputState(node, {
      ...DEFAULT_BOOK_LAYOUT,
      lineageStyle: 'euler',
      showDiaoxian: true,
      showShixi: true,
    });
    expect(okState.effectiveDiaoxianEnabled).toBe(true);
    expect(okState.effectiveShixiEnabled).toBe(true);
    expect(okState.needsEnableLayoutDiaoxian).toBe(false);
    expect(okState.needsEnableLayoutShixi).toBe(false);
  });

  it('removes cancelled tocTitle inputs from InlineLineageNodeSettings and hides duplicate toggles in contextual slice', () => {
    const editPaneSrc = readFileSync(
      resolve(__dirname, '../components/BookContextualEditPane.tsx'),
      'utf-8',
    );
    expect(editPaneSrc).not.toContain('目录标题');
    expect(editPaneSrc).not.toContain('inline-lin-title-');
    expect(editPaneSrc).toContain("tocTitle: '世系图'");
    expect(editPaneSrc).toContain("tocTitle: '世系表'");
    expect(editPaneSrc).toContain("tocTitle: '检索表'");
    expect(editPaneSrc).toContain('onEnsureLayoutFlags');

    const workbenchSrc = readFileSync(
      resolve(__dirname, '../workbench/BookStyleWorkbench.tsx'),
      'utf-8',
    );
    expect(workbenchSrc).toContain('hideLineageOutputToggles={!isFamily}');
  });

  it('resolves workspace target from compiled page for bidirectional canvas-to-inspector sync (ADR-0196)', () => {
    const book = makeBook('b1', 'art-1');
    const makePage = (
      partial: Partial<CompiledPage> & Pick<CompiledPage, 'type' | 'pageNo'>,
    ): CompiledPage => ({
      sectionCode: 'body',
      headerTitle: '陈氏宗谱',
      eyebrowTitle: '正文',
      hallName: '聚兴堂',
      ...partial,
    });

    expect(
      resolveTargetFromCompiledPage(makePage({ type: 'cover', pageNo: 0 }), book),
    ).toEqual({ kind: 'front_matter', pageKey: 'cover' });

    expect(
      resolveTargetFromCompiledPage(
        makePage({ type: 'cover_inside', pageNo: 0 }),
        book,
      ),
    ).toEqual({ kind: 'front_matter', pageKey: 'cover_inside' });

    expect(
      resolveTargetFromCompiledPage(makePage({ type: 'toc', pageNo: 0 }), book),
    ).toEqual({ kind: 'toc' });

    expect(
      resolveTargetFromCompiledPage(
        makePage({ type: 'lineage_index', pageNo: 1 }),
        book,
      ),
    ).toEqual({ kind: 'index' });

    expect(
      resolveTargetFromCompiledPage(
        makePage({ type: 'article', pageNo: 3, sourceNodeId: 'node-b1-art' }),
        book,
      ),
    ).toEqual({ kind: 'article', nodeId: 'node-b1-art', articleId: 'art-1' });

    expect(
      resolveTargetFromCompiledPage(
        makePage({
          type: 'lineage_tree',
          pageNo: 5,
          sourceNodeId: 'node-b1-lin',
        }),
        book,
      ),
    ).toEqual({ kind: 'lineage_tree', nodeId: 'node-b1-lin' });

    expect(
      resolveTargetFromCompiledPage(
        makePage({
          type: 'lineage_table',
          pageNo: 8,
          sourceNodeId: 'node-b1-lin',
        }),
        book,
      ),
    ).toEqual({ kind: 'lineage_table', nodeId: 'node-b1-lin' });

    expect(
      resolveTargetFromCompiledPage(
        makePage({ type: 'blank_spacer', pageNo: 9 }),
        book,
      ),
    ).toEqual({ kind: 'blank_spacer' });
  });

  it('decouples WordArticleEditor from BookContextualEditPane and wires round-trip return strip in ArticlesPage (ADR-0196)', () => {
    const editPaneSrc = readFileSync(
      resolve(__dirname, '../components/BookContextualEditPane.tsx'),
      'utf-8',
    );
    expect(editPaneSrc).not.toContain('WordArticleEditor');
    expect(editPaneSrc).not.toContain('ArticleConflictDialog');
    expect(editPaneSrc).toContain('book-context-article-inspector');
    expect(editPaneSrc).toContain('book-article-edit-link');
    expect(editPaneSrc).toContain('前往谱文库编辑');

    const articlesPageSrc = readFileSync(
      resolve(__dirname, '../../articles/pages/ArticlesPage.tsx'),
      'utf-8',
    );
    expect(articlesPageSrc).toContain('articles-return-to-book-bar');
    expect(articlesPageSrc).toContain('fromBook');

    const addModalSrc = readFileSync(
      resolve(__dirname, '../components/AddArticleModal.tsx'),
      'utf-8',
    );
    expect(addModalSrc).toContain('add-article-create-link');
    expect(articlesPageSrc).toContain('routeSearch.fromNode');
  });

  it('round-trips article nodeId via ?node= search param and restores all three panes (ADR-0196)', () => {
    const book = makeBook('b1', 'art-42');
    expect(parseBookWorkspaceSearch({ book: 'b1', node: ' node-b1-art ' })).toEqual({
      book: 'b1',
      node: 'node-b1-art',
    });
    expect(parseBookWorkspaceSearch({ book: 'b1', node: '   ' })).toEqual({
      book: 'b1',
    });

    expect(
      serializeWorkspaceNodeParam({
        kind: 'article',
        nodeId: 'node-b1-art',
        articleId: 'art-42',
      }),
    ).toBe('node-b1-art');
    expect(serializeWorkspaceNodeParam({ kind: 'toc' })).toBeUndefined();

    expect(resolveWorkspaceTargetFromNodeId(book, 'node-b1-art')).toEqual({
      kind: 'article',
      nodeId: 'node-b1-art',
      articleId: 'art-42',
    });
    expect(resolveWorkspaceTargetFromNodeId(book, 'non-existent-node')).toBeNull();
    expect(resolveWorkspaceTargetFromNodeId(book, undefined)).toBeNull();

    const workspaceSrc = readFileSync(
      resolve(__dirname, '../components/BookWorkspace.tsx'),
      'utf-8',
    );
    expect(workspaceSrc).toContain('resolveWorkspaceTargetFromNodeId');
    expect(workspaceSrc).toContain('serializeWorkspaceNodeParam');
    expect(workspaceSrc).toContain('lastRestoredNodeKeyRef');
  });
});
