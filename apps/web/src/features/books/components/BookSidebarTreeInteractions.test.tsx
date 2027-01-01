import { DEFAULT_BOOK_LAYOUT, createEmptyBookSections } from '@yunpu/shared';
import { describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import '@/styles/index.css';
import { applyBookCatalogCommand, type BookCatalogCommand } from '../domain/bookCatalog';
import type { ClassifiedBookFixedParts } from '../domain/bookStructureBlueprint';
import { useBookSidebarSlotStore } from '../store/useBookSidebarSlotStore';
import type { BookRecord } from '../types';
import { BookSidebarTree } from './BookSidebarTree';

function makeInteractiveBook(overrides?: Partial<BookRecord['sections']>): BookRecord {
  return {
    id: 'book-int-1',
    projectId: 'proj-int-1',
    bookName: '毛台陈氏宗谱',
    headerName: '陈氏宗谱',
    hallName: '颍川堂',
    volumeNo: '卷一',
    editor: '编委会',
    compilationDate: '2026年',
    status: 'draft',
    layoutConfig: DEFAULT_BOOK_LAYOUT,
    sections: {
      ...createEmptyBookSections(),
      freeformCatalog: true,
      enabledFixedPages: ['cover', 'title_page', 'toc', 'index', 'back_cover'],
      volumes: [
        {
          id: 'body',
          title: '正文',
          collapsed: false,
          inToc: true,
          items: [
            {
              id: 'art-node-1',
              nodeType: 'article',
              sourceArticleId: 'article-1',
              sourceTitle: '重修族谱序',
              displayTitle: '重修族谱序',
              inToc: true,
              pageBreakBefore: false,
            },
            {
              id: 'art-node-2',
              nodeType: 'article',
              sourceArticleId: 'article-2',
              sourceTitle: '附记',
              displayTitle: '附记',
              inToc: false,
              pageBreakBefore: false,
            },
          ],
        },
      ],
      ...overrides,
    },
    createdAt: '2026-12-29T00:00:00.000Z',
    updatedAt: '2026-12-29T00:00:00.000Z',
  } as unknown as BookRecord;
}

function makeFixedParts(options?: { omitCoverInside?: boolean }): ClassifiedBookFixedParts {
  return {
    coverItems: [
      { key: 'cover', label: '封面（封一）', physicalPage: 1 },
      ...(options?.omitCoverInside
        ? []
        : [{ key: 'cover_inside', label: '内页（封二）', physicalPage: 2 }]),
    ],
    titlePageItems: [
      { key: 'title_page', label: '扉页（正面）', physicalPage: 3 },
      { key: 'copyright', label: '扉页（反面）', physicalPage: 4 },
    ],
    backCoverItems: [
      { key: 'back_cover_inside', label: '内页（封三）', physicalPage: 9 },
      { key: 'back_cover', label: '封底（封四）', physicalPage: 10 },
    ],
    tocInfo: { startPhysicalPage: 5, endPhysicalPage: 5, count: 1 },
    indexInfo: { startPhysicalPage: 8, endPhysicalPage: 8, count: 1 },
  };
}

async function hoverAndClick(button: HTMLElement) {
  const row = button.closest('.group') as HTMLElement | null;
  if (row) {
    await userEvent.hover(row);
  }
  await userEvent.click(button);
}

describe('BookSidebarTree real-browser interactions (rename, direct remove, fixed page restore, ListX/ListCheck inToc)', () => {
  it('enters inline edit mode with real input focus and saves renamed fixed folder, fixed sub-page, volume folder, and article leaf', async () => {
    const book = makeInteractiveBook();
    const onDispatchCommand = vi.fn<(cmd: BookCatalogCommand) => void>();

    const { container, unmount } = await render(
      <div style={{ width: 320, height: 640 }}>
        <BookSidebarTree
          book={book}
          volumes={book.sections.volumes ?? []}
          fixedParts={makeFixedParts()}
          hasTocFixedPage
          hasIndexFixedPage
          collapsedFolders={{}}
          onToggleFolderCollapse={vi.fn()}
          onExpandAllFolders={vi.fn()}
          onCollapseAllFolders={vi.fn()}
          activeItemKey={null}
          pageRanges={{}}
          physicalPageRanges={{}}
          articlesByKey={{}}
          lineageNameById={new Map()}
          issueByArticleId={new Map()}
          lineageIssueByNodeId={new Map()}
          onSelectChecklistKey={vi.fn()}
          onDispatchCommand={onDispatchCommand}
          onOpenAddArticle={vi.fn()}
          onOpenAddLineage={vi.fn()}
          onRequestDeleteNode={vi.fn()}
          onRemoveFixedPage={vi.fn()}
        />
      </div>,
    );

    const renameViaMenu = async (itemId: string, nextTitle: string) => {
      const moreBtn = container.querySelector(
        `[data-testid="book-sidebar-more-${itemId}"]`,
      ) as HTMLButtonElement | null;
      expect(moreBtn).not.toBeNull();
      await hoverAndClick(moreBtn!);

      const renameItem = Array.from(
        document.querySelectorAll('[role="menuitem"]'),
      ).find((el) => el.textContent?.includes('重命名')) as HTMLElement | undefined;
      expect(renameItem).toBeDefined();
      await userEvent.click(renameItem!);

      // Wait for Radix onCloseAutoFocus -> startEditing -> input focus
      await vi.waitFor(() => {
        const input = container.querySelector('input') as HTMLInputElement | null;
        expect(input).not.toBeNull();
        expect(document.activeElement).toBe(input);
      });

      const input = container.querySelector('input') as HTMLInputElement;
      await userEvent.clear(input);
      await userEvent.type(input, `${nextTitle}{Enter}`);
    };

    await renameViaMenu('folder:front_cover', '总封面');
    expect(onDispatchCommand).toHaveBeenLastCalledWith({
      type: 'rename_fixed_node',
      key: 'folder:front_cover',
      label: '总封面',
    });

    await renameViaMenu('binding:cover_inside', '题字内页');
    expect(onDispatchCommand).toHaveBeenLastCalledWith({
      type: 'rename_fixed_node',
      key: 'cover_inside',
      label: '题字内页',
    });

    await renameViaMenu('vol:body', '谱文总卷');
    expect(onDispatchCommand).toHaveBeenLastCalledWith({
      type: 'rename_volume',
      volumeId: 'body',
      title: '谱文总卷',
    });

    await renameViaMenu('node:art-node-1', '宗谱总序');
    expect(onDispatchCommand).toHaveBeenLastCalledWith({
      type: 'update_article_ref',
      nodeId: 'art-node-1',
      updates: { displayTitle: '宗谱总序' },
    });

    await unmount();
  });

  it('exposes direct outside remove buttons on every row type and dispatches remove actions on click', async () => {
    const book = makeInteractiveBook();
    const onDispatchCommand = vi.fn();
    const onRequestDeleteNode = vi.fn();
    const onRemoveFixedPage = vi.fn();

    const { container, unmount } = await render(
      <div style={{ width: 320, height: 640 }}>
        <BookSidebarTree
          book={book}
          volumes={book.sections.volumes ?? []}
          fixedParts={makeFixedParts()}
          hasTocFixedPage
          hasIndexFixedPage
          collapsedFolders={{}}
          onToggleFolderCollapse={vi.fn()}
          onExpandAllFolders={vi.fn()}
          onCollapseAllFolders={vi.fn()}
          activeItemKey={null}
          pageRanges={{}}
          physicalPageRanges={{}}
          articlesByKey={{}}
          lineageNameById={new Map()}
          issueByArticleId={new Map()}
          lineageIssueByNodeId={new Map()}
          onSelectChecklistKey={vi.fn()}
          onDispatchCommand={onDispatchCommand}
          onOpenAddArticle={vi.fn()}
          onOpenAddLineage={vi.fn()}
          onRequestDeleteNode={onRequestDeleteNode}
          onRemoveFixedPage={onRemoveFixedPage}
        />
      </div>,
    );

    const removeCover = container.querySelector(
      '[data-testid="book-sidebar-remove-folder:front_cover"]',
    ) as HTMLButtonElement | null;
    expect(removeCover).not.toBeNull();
    await hoverAndClick(removeCover!);
    expect(onRemoveFixedPage).toHaveBeenCalledWith('cover');

    const removeCoverInside = container.querySelector(
      '[data-testid="book-sidebar-remove-binding:cover_inside"]',
    ) as HTMLButtonElement | null;
    expect(removeCoverInside).not.toBeNull();
    await hoverAndClick(removeCoverInside!);
    expect(onDispatchCommand).toHaveBeenCalledWith({
      type: 'remove_fixed_sub_page',
      subPageKey: 'cover_inside',
    });

    const removeVol = container.querySelector(
      '[data-testid="book-sidebar-remove-vol:body"]',
    ) as HTMLButtonElement | null;
    expect(removeVol).not.toBeNull();
    await hoverAndClick(removeVol!);
    expect(onRequestDeleteNode).toHaveBeenCalledWith({
      id: 'body',
      title: '正文',
      isVolume: true,
    });

    const removeArticle = container.querySelector(
      '[data-testid="book-sidebar-remove-node:art-node-1"]',
    ) as HTMLButtonElement | null;
    expect(removeArticle).not.toBeNull();
    await hoverAndClick(removeArticle!);
    expect(onRequestDeleteNode).toHaveBeenCalledWith({
      id: 'art-node-1',
      title: '重修族谱序',
    });

    await unmount();
  });

  it('restores a missing fixed sub-page via the fixed folder + menu and uses ListX/ListCheck icons for inToc', async () => {
    const book = makeInteractiveBook({
      disabledFixedSubPages: ['cover_inside'],
    });
    const onDispatchCommand = vi.fn();

    const { container, unmount } = await render(
      <div style={{ width: 320, height: 640 }}>
        <BookSidebarTree
          book={book}
          volumes={book.sections.volumes ?? []}
          fixedParts={makeFixedParts({ omitCoverInside: true })}
          hasTocFixedPage
          hasIndexFixedPage
          collapsedFolders={{}}
          onToggleFolderCollapse={vi.fn()}
          onExpandAllFolders={vi.fn()}
          onCollapseAllFolders={vi.fn()}
          activeItemKey={null}
          pageRanges={{}}
          physicalPageRanges={{}}
          articlesByKey={{}}
          lineageNameById={new Map()}
          issueByArticleId={new Map()}
          lineageIssueByNodeId={new Map()}
          onSelectChecklistKey={vi.fn()}
          onDispatchCommand={onDispatchCommand}
          onOpenAddArticle={vi.fn()}
          onOpenAddLineage={vi.fn()}
          onRequestDeleteNode={vi.fn()}
          onRemoveFixedPage={vi.fn()}
        />
      </div>,
    );

    // 1. Restore missing cover_inside via + button on folder:front_cover
    const addCoverBtn = container.querySelector(
      '[data-testid="book-sidebar-add-folder:front_cover"]',
    ) as HTMLButtonElement | null;
    expect(addCoverBtn).not.toBeNull();
    await hoverAndClick(addCoverBtn!);

    const restoreItem = Array.from(
      document.querySelectorAll('[role="menuitem"]'),
    ).find((el) => el.textContent?.includes('恢复 内页（封二）')) as HTMLElement | undefined;
    expect(restoreItem).toBeDefined();
    await userEvent.click(restoreItem!);
    expect(onDispatchCommand).toHaveBeenCalledWith({
      type: 'add_fixed_sub_page',
      subPageKey: 'cover_inside',
    });

    // 2. Trailing badge for inToc=false uses ListX (not EyeOff)
    const notInTocBadge = container.querySelector(
      '[data-testid="book-sidebar-not-in-toc-node:art-node-2"]',
    );
    expect(notInTocBadge).not.toBeNull();
    const badgeSvg = notInTocBadge!.querySelector('svg');
    expect(badgeSvg?.classList.contains('lucide-list-x')).toBe(true);
    expect(badgeSvg?.classList.contains('lucide-eye-off')).toBe(false);

    // 3. Toggle inToc via ... menu uses ListX / ListCheck
    const moreArt1 = container.querySelector(
      '[data-testid="book-sidebar-more-node:art-node-1"]',
    ) as HTMLButtonElement;
    await hoverAndClick(moreArt1);
    const toggleItem = Array.from(
      document.querySelectorAll('[role="menuitem"]'),
    ).find((el) => el.textContent?.includes('不计入目录')) as HTMLElement | undefined;
    expect(toggleItem).toBeDefined();
    expect(toggleItem!.querySelector('svg')?.classList.contains('lucide-list-x')).toBe(true);
    await userEvent.click(toggleItem!);
    expect(onDispatchCommand).toHaveBeenCalledWith({
      type: 'update_article_ref',
      nodeId: 'art-node-1',
      updates: { inToc: false },
    });

    await unmount();
  });

  it('preserves fixedPageKey in useBookSidebarSlotStore.dispatchBookAction and re-inserts cover at front of topLevelOrder', () => {
    useBookSidebarSlotStore.getState().dispatchBookAction('book-1', 'add_fixed_page', 'cover');
    const pending = useBookSidebarSlotStore.getState().pendingAction;
    expect(pending?.type).toBe('add_fixed_page');
    expect(pending?.fixedPageKey).toBe('cover');
    if (pending) {
      useBookSidebarSlotStore.getState().clearPendingAction(pending.id);
    }

    const base = createEmptyBookSections();
    const withOrder = {
      ...base,
      freeformCatalog: true,
      enabledFixedPages: ['cover', 'title_page', 'toc', 'index', 'back_cover'] as const,
      topLevelOrder: [
        'folder:front_cover',
        'folder:title_page',
        'vol:preface',
        'binding:toc',
        'vol:body',
        'folder:back_cover',
      ],
    };
    const removed = applyBookCatalogCommand(withOrder as unknown as BookRecord['sections'], {
      type: 'remove_fixed_page',
      pageKey: 'cover',
    });
    expect(removed.sections.topLevelOrder).not.toContain('folder:front_cover');

    const readded = applyBookCatalogCommand(removed.sections, {
      type: 'add_fixed_page',
      pageKey: 'cover',
    });
    expect(readded.sections.enabledFixedPages).toContain('cover');
    expect(readded.sections.topLevelOrder?.[0]).toBe('folder:front_cover');
  });
});
