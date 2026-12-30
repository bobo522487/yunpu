import { DEFAULT_BOOK_LAYOUT, createEmptyBookSections } from '@yunpu/shared';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import '@/styles/index.css';
import { TITLE_TEMPLATE_VISUALS } from '../domain/bookCover';
import { classifyBookFixedParts } from '../domain/bookStructureBlueprint';
import type { BookLayoutConfig, BookRecord, BookWidgetInstance, CompiledPage } from '../types';
import { BookFocusedCanvasStage } from './BookFocusedCanvasStage';
import { BookPageCommonPropertySections } from './BookPageCommonPropertySections';
import { BookSidebarComponentTree } from './BookSidebarComponentTree';
import { BookStandardWidgetInspector } from './BookCanvasPageInspector';
import { BookSidebarTree } from './BookSidebarTree';
import { BookCanvasDesignOverlay } from './BookCanvasDesignOverlay';
import { FrontMatterCustomWidgetsOverlay } from './CompiledCanvasPageBody';
import { FrontMatterPage } from './FrontMatterPage';

function makeTestBook(overrides?: Partial<BookRecord>): BookRecord {
  return {
    id: 'book-polish-1',
    projectId: 'proj-polish-1',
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
      volumes: [
        {
          id: 'body',
          title: '正文',
          collapsed: false,
          items: [
            {
              id: 'art-node-1',
              nodeType: 'article',
              articleId: 'article-1',
              sourceTitle: '重修族谱序',
              displayTitle: '重修族谱序',
              inToc: true,
              pageBreakBefore: false,
            },
          ],
        },
      ],
    },
    createdAt: '2026-12-29T00:00:00.000Z',
    updatedAt: '2026-12-29T00:00:00.000Z',
    ...overrides,
  } as unknown as BookRecord;
}

describe('Book sidebar, front-matter & TOC polish real-browser tests (ADR-0219)', () => {
  it('highlights selected article row in BookSidebarTree and shows EyeOff icon on TOC when tocHidden=true', async () => {
    const book = makeTestBook();
    const fixedParts = classifyBookFixedParts([]);
    const { container, unmount } = await render(
      <div style={{ width: 280, height: 600 }}>
        <BookSidebarTree
          book={book}
          volumes={book.sections.volumes ?? []}
          fixedParts={fixedParts}
          hasTocFixedPage
          tocHidden
          hasIndexFixedPage
          collapsedFolders={{}}
          onToggleFolderCollapse={vi.fn()}
          onExpandAllFolders={vi.fn()}
          onCollapseAllFolders={vi.fn()}
          activeItemKey="node:art-node-1"
          pageRanges={{}}
          physicalPageRanges={{}}
          articlesByKey={{}}
          lineageNameById={new Map()}
          issueByArticleId={new Map()}
          lineageIssueByNodeId={new Map()}
          onSelectChecklistKey={vi.fn()}
          onDispatchCommand={vi.fn()}
          onOpenAddArticle={vi.fn()}
          onOpenAddLineage={vi.fn()}
          onRequestDeleteNode={vi.fn()}
          onRemoveFixedPage={vi.fn()}
        />
      </div>,
    );

    const articleRow = container.querySelector(
      '[data-testid="book-checklist-item-art-node-1"]',
    ) as HTMLElement | null;
    expect(articleRow).not.toBeNull();
    expect(articleRow!.getAttribute('data-active')).toBe('true');

    const tocHiddenIcon = container.querySelector(
      '[data-testid="book-sidebar-toc-hidden-icon"]',
    );
    expect(tocHiddenIcon).not.toBeNull();

    await unmount();
  });

  it('renders completely empty main canvas when TOC is selected and layout.showToc === false', async () => {
    const book = makeTestBook({
      layoutConfig: {
        ...DEFAULT_BOOK_LAYOUT,
        showToc: false,
      },
    });

    const { container, unmount } = await render(
      <div style={{ width: 960, height: 720, display: 'flex' }}>
        <BookFocusedCanvasStage
          projectId="proj-polish-1"
          book={book}
          readerTitle="毛台陈氏宗谱 卷一"
          layout={book.layoutConfig}
          resolvedHall="颍川堂"
          totalPages={4}
          allPages={[]}
          enabledFixedPages={['cover', 'toc']}
          familyAssetCounts={{ articleCount: 1, chartCount: 1, totalCount: 2 }}
          focusedTargetKind="toc"
          focusedSlice={{
            label: '目录',
            pages: [],
            globalPageNumbers: [],
            isFlowSection: true,
            defaultSubIndex: 0,
            emptyHint: '当前已关闭目录',
          }}
          focusedSubIndex={0}
          onChangeSubIndex={vi.fn()}
          canWrite
          designMode
          stageHandleRef={{ current: null }}
          readerToolbarState={{
            currentPageNumber: 1,
            totalPages: 4,
            zoom: 1,
            canPrev: false,
            canNext: false,
          } as unknown as Parameters<typeof BookFocusedCanvasStage>[0]['readerToolbarState']}
          onToolbarStateChange={vi.fn()}
          onActivePagesChange={vi.fn()}
          onSelectComponent={vi.fn()}
          targetPageNumber={null}
          targetPageSeq={0}
          selectedComponentId={null}
          onCommitComponentText={vi.fn()}
          onHideComponent={vi.fn()}
          onResetComponentStyle={vi.fn()}
          onUpdateComponentBox={vi.fn()}
          onReorderCanvasWidgets={vi.fn()}
          onCopyCanvasWidget={vi.fn()}
          onAddFixedPage={vi.fn()}
          onAddArticle={vi.fn()}
          onAddLineage={vi.fn()}
          onAddCanvasPage={vi.fn()}
          onAutoAssemble={vi.fn()}
          onOpenLaunchPreview={vi.fn()}
        />
      </div>,
    );

    expect(
      container.querySelector('[data-testid="book-toc-hidden-empty-canvas"]'),
    ).not.toBeNull();
    expect(container.querySelector('[data-testid="book-canvas-empty-stage"]')).toBeNull();
    expect(container.textContent).not.toContain('选择谱文页');
    expect(container.textContent).not.toContain('选择世系页');

    await unmount();
  });

  it('allows adding standard widgets in BookSidebarComponentTree on front-matter pages and renders overlay in FrontMatterPage', async () => {
    const onAddFrontMatterWidget = vi.fn();
    const sampleWidget: BookWidgetInstance = {
      id: 'fm-w-1',
      type: 'text',
      title: '题词',
      body: '敬宗收族',
      x: 24,
      y: 28,
      width: 68,
      height: 32,
      fontSize: 16,
    };
    const layoutWithWidget: BookLayoutConfig = {
      ...DEFAULT_BOOK_LAYOUT,
      publishingMeta: {
        ...(DEFAULT_BOOK_LAYOUT.publishingMeta ?? {}),
        customPageWidgets: {
          cover_inside: [sampleWidget],
        },
      },
    };
    const book = makeTestBook({ layoutConfig: layoutWithWidget });

    const page: CompiledPage = {
      pageNo: 2,
      type: 'cover_inside',
      title: '封二',
      sectionCode: 'cover_inside',
      headerTitle: '毛台陈氏宗谱',
      eyebrowTitle: '颍川堂',
      hallName: '颍川堂',
      content: '',
    };

    const { container, unmount } = await render(
      <div style={{ display: 'flex', width: 900, height: 640 }}>
        <div style={{ width: 260, height: 640 }}>
          <BookSidebarComponentTree
            target={{ kind: 'front_matter', pageKey: 'cover_inside' }}
            frontMatterWidgets={[sampleWidget]}
            layout={layoutWithWidget}
            canWrite
            selectedComponentId="widget:fm-w-1"
            onSelectComponent={vi.fn()}
            onRequestAddFrontMatterWidget={onAddFrontMatterWidget}
            onUpdateFrontMatterWidgets={vi.fn()}
          />
        </div>
        <div style={{ width: 520, height: 640, position: 'relative' }}>
          <FrontMatterPage page={page} book={book} resolvedHall="颍川堂" />
        </div>
      </div>,
    );

    const addBtn = container.querySelector(
      '[data-testid="book-sidebar-add-widget-btn"]',
    ) as HTMLButtonElement | null;
    expect(addBtn).not.toBeNull();
    addBtn!.click();
    expect(onAddFrontMatterWidget).toHaveBeenCalledWith('cover_inside');

    expect(
      container.querySelector('[data-testid="book-frontmatter-widget-row-fm-w-1"]'),
    ).not.toBeNull();
    const overlayWidget = container.querySelector(
      '[data-testid="front-matter-widget-fm-w-1"]',
    );
    expect(overlayWidget).not.toBeNull();
    expect(overlayWidget!.getAttribute('data-canvas-widget')).toBe('fm-w-1');
    expect(overlayWidget!.getAttribute('data-canvas-widget-type')).toBe('text');
    expect(overlayWidget!.textContent).toContain('敬宗收族');

    await unmount();
  });

  it('renders real image thumbnails for palace_dragon and song_landscape title presets', async () => {
    const { container, unmount } = await render(
      <div style={{ width: 320 }}>
        <BookPageCommonPropertySections
          pageId="title-test"
          disabled={false}
          presetOptions={[
            { value: 'none', label: '无' },
            { value: 'palace_dragon', label: '双龙戏珠' },
            { value: 'song_landscape', label: '远山云水' },
            { value: 'modern', label: '现代留白' },
          ]}
          presetValue="palace_dragon"
          onChangePreset={vi.fn()}
          onChangeBackgroundColor={vi.fn()}
        />
      </div>,
    );

    const dragonImg = container.querySelector(
      '[data-testid="page-preset-thumb-img-palace_dragon"]',
    ) as HTMLImageElement | null;
    const landscapeImg = container.querySelector(
      '[data-testid="page-preset-thumb-img-song_landscape"]',
    ) as HTMLImageElement | null;

    expect(dragonImg).not.toBeNull();
    expect(dragonImg!.getAttribute('src')).toBe(
      TITLE_TEMPLATE_VISUALS.palace_dragon.bgImageUrl,
    );
    expect(landscapeImg).not.toBeNull();
    expect(landscapeImg!.getAttribute('src')).toBe(
      TITLE_TEMPLATE_VISUALS.song_landscape.bgImageUrl,
    );

    await unmount();
  });

  it('selects and highlights text and image standard widgets inside FrontMatterCustomWidgetsOverlay (ADR-0224)', async () => {
    const book = makeTestBook();
    const onSelectComponent = vi.fn();
    const widgets: BookWidgetInstance[] = [
      {
        id: 'w-text-std',
        type: 'text',
        span: 2,
        body: '文本组件',
        x: 10,
        y: 10,
        width: 50,
      },
      {
        id: 'w-img-std',
        type: 'image',
        span: 2,
        imageFit: 'cover',
        x: 10,
        y: 40,
        width: 50,
        height: 40,
      },
    ];

    const { container, rerender, unmount } = await render(
      <div style={{ width: 600, height: 600, position: 'relative' }}>
        <BookCanvasDesignOverlay
          enabled
          canWrite
          book={book}
          layout={book.layoutConfig}
          resolvedHall="颍川堂"
          selectedComponentId={null}
          onSelectComponent={onSelectComponent}
          onUpdateComponentBox={vi.fn()}
        >
          <FrontMatterCustomWidgetsOverlay widgets={widgets} />
        </BookCanvasDesignOverlay>
      </div>,
    );

    const textEl = container.querySelector(
      '[data-canvas-widget="w-text-std"]',
    ) as HTMLElement | null;
    const imgEl = container.querySelector(
      '[data-canvas-widget="w-img-std"]',
    ) as HTMLElement | null;
    expect(textEl).not.toBeNull();
    expect(imgEl).not.toBeNull();
    expect(textEl!.getAttribute('data-canvas-widget-type')).toBe('text');
    expect(imgEl!.getAttribute('data-canvas-widget-type')).toBe('image');

    textEl!.click();
    expect(onSelectComponent).toHaveBeenCalledWith('widget:w-text-std');

    imgEl!.click();
    expect(onSelectComponent).toHaveBeenCalledWith('widget:w-img-std');

    await rerender(
      <div style={{ width: 600, height: 600, position: 'relative' }}>
        <BookCanvasDesignOverlay
          enabled
          canWrite
          book={book}
          layout={book.layoutConfig}
          resolvedHall="颍川堂"
          selectedComponentId="widget:w-text-std"
          onSelectComponent={onSelectComponent}
          onUpdateComponentBox={vi.fn()}
        >
          <FrontMatterCustomWidgetsOverlay widgets={widgets} />
        </BookCanvasDesignOverlay>
      </div>,
    );

    const selectedFrame = container.querySelector(
      '[data-testid="canvas-selected-frame-widget:w-text-std"]',
    );
    expect(selectedFrame).not.toBeNull();
    expect(
      container.querySelector('[data-testid="canvas-resize-handle-se"]'),
    ).not.toBeNull();

    await unmount();
  });

  it('renders reset button on BookStandardWidgetInspector when text widget styles diverge from default (ADR-0226)', async () => {
    const widget: BookWidgetInstance = {
      id: 'w-reset-1',
      type: 'text',
      span: 2,
      body: '自定义正文',
      fontFamily: 'kai',
      fontSize: 28,
      textAlign: 'center',
      fontWeight: 'bold',
    };
    const onUpdateWidgets = vi.fn();
    const { container, unmount } = await render(
      <div style={{ width: 320, height: 640 }}>
        <BookStandardWidgetInspector
          widgets={[widget]}
          activeWidget={widget}
          canWrite
          onUpdateWidgets={onUpdateWidgets}
          onClearSelection={vi.fn()}
        />
      </div>,
    );

    const resetBtn = container.querySelector('[data-testid="canvas-widget-style-reset-btn"]') as HTMLButtonElement | null;
    expect(resetBtn).not.toBeNull();
    resetBtn?.click();
    expect(onUpdateWidgets).toHaveBeenCalledTimes(1);
    const [updated] = onUpdateWidgets.mock.calls[0][0] as BookWidgetInstance[];
    expect(updated.fontFamily).toBe('song');
    expect(updated.fontSize).toBe(16);
    expect(updated.fontWeight).toBe('normal');
    expect(updated.textAlign).toBe('left');
    expect(updated.body).toBe('自定义正文');
    await unmount();
  });
});
