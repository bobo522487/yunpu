import { useEditor } from '@tiptap/react';
import { DEFAULT_BOOK_LAYOUT } from '@yunpu/shared';
import { describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import '@/styles/index.css';
import '../../articles/styles/puwen-prose.css';
import { FlowArticleStage } from '../../articles/components/FlowArticleStage';
import { createArticleExtensions } from '../../articles/extensions/createArticleExtensions';
import { resolveArticleSheetSpec } from '../../articles/domain/articleBookLayout';
import type {
  PagelessBackgroundId,
  PagelessWidthId,
} from '../../articles/domain/pagelessPrefs';
import type { ArticleDocument } from '../../articles/types';
import type { BookLayoutConfig, BookRecord } from '../types';
import { BookInlineArticleEditor } from './BookInlineArticleEditor';

vi.mock('../../lineage/queries', () => ({
  useProjectLineageSnapshot: () => ({
    personsByChart: {},
    graphIndexByChart: {},
  }),
}));

vi.mock('../../articles/queries', () => ({
  useArticleActions: () => ({
    noteArticleEdit: vi.fn(),
    flushArticleEdit: vi.fn(),
    hasPendingArticleEdit: () => false,
    updateArticleContent: vi.fn(),
  }),
}));

const SAMPLE_PARAGRAPHS = Array.from({ length: 12 }, (_, idx) => ({
  type: 'paragraph',
  content: [
    {
      type: 'text',
      text: `第 ${idx + 1} 段：桐梓毛台陈氏，世居黔北，敬宗收族，绵延百代，谱牒昭明。`,
    },
  ],
}));

const BASE_ARTICLE: ArticleDocument = {
  id: 'art-browser-test-1',
  projectId: 'proj-browser-test',
  title: '重修族谱序',
  subtitle: '',
  author: '编委会',
  category: 'preface',
  status: 'published',
  sortOrder: 1,
  contentJson: {
    type: 'doc',
    content: SAMPLE_PARAGRAPHS,
  },
  citations: [],
  createdAt: '2026-12-29T00:00:00.000Z',
  updatedAt: '2026-12-29T00:00:00.000Z',
};

const BASE_BOOK: BookRecord = {
  id: 'book-browser-test-1',
  projectId: 'proj-browser-test',
  bookName: '毛台陈氏宗谱',
  volumeNo: '卷一',
  hallName: '颍川堂',
  status: 'draft',
  layoutConfig: DEFAULT_BOOK_LAYOUT,
  tocConfig: {},
  fixedPages: [],
  chapters: [],
  createdAt: '2026-12-29T00:00:00.000Z',
  updatedAt: '2026-12-29T00:00:00.000Z',
} as unknown as BookRecord;

async function waitForLayout() {
  await new Promise((r) => setTimeout(r, 400));
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
}

function FlowStageHarness({
  pagelessBackground,
  pagelessWidth,
}: {
  pagelessBackground: PagelessBackgroundId;
  pagelessWidth: PagelessWidthId;
}) {
  const editor = useEditor({
    extensions: createArticleExtensions({ withPagination: false }),
    content: {
      type: 'doc',
      content: SAMPLE_PARAGRAPHS.slice(0, 2),
    },
    editorProps: {
      attributes: {
        class: 'min-h-[52vh] outline-none',
      },
    },
  });

  return (
    <div style={{ width: 1280, height: 800, display: 'flex', flexDirection: 'column' }}>
      <FlowArticleStage
        editor={editor}
        title="重修族谱序"
        updatedByName="家族编委会"
        updatedAt="2026-12-29 10:00"
        readOnly={false}
        isPreview={false}
        fullWidth={pagelessWidth === 'full'}
        pagelessWidth={pagelessWidth}
        pagelessBackground={pagelessBackground}
        fontPreset="default"
        contextMenu={null}
        onDismissContextMenu={() => {}}
        onOpenContextMenu={() => {}}
      />
    </div>
  );
}

describe('BookInlineArticleEditor real-browser pagination & mode switching (ADR-0219)', () => {
  it('renders horizontal paginated prose with .article-word-prose strictly inside the paper sheet', async () => {
    const horizontalLayout: BookLayoutConfig = {
      ...DEFAULT_BOOK_LAYOUT,
      bindingStyle: 'hardcover',
      articleDirection: 'horizontal',
    };

    const { container, unmount } = await render(
      <div style={{ width: 1120, height: 900, display: 'flex', flexDirection: 'column' }}>
        <BookInlineArticleEditor
          projectId="proj-browser-test"
          article={BASE_ARTICLE}
          book={BASE_BOOK}
          layout={horizontalLayout}
          resolvedHall="颍川堂"
          startPageNo={3}
          initialBanxinSide="left"
          onOpenLaunchPreview={() => {}}
        />
      </div>,
    );
    await waitForLayout();

    const paper = container.querySelector('[data-article-paper="true"]') as HTMLElement | null;
    const prose = container.querySelector('.ProseMirror') as HTMLElement | null;
    expect(paper).not.toBeNull();
    expect(prose).not.toBeNull();
    expect(prose!.classList.contains('article-word-prose')).toBe(true);
    expect(prose!.classList.contains('rm-with-pagination')).toBe(true);
    expect(getComputedStyle(prose!).backgroundColor).toBe('rgb(255, 255, 255)');
    expect(container.querySelector('[data-puwen-injected-header="true"]')).toBeNull();
    expect(container.querySelector('.puwen-injected-header-author')).toBeNull();
    expect(prose!.textContent).not.toContain('重修族谱序');
    expect(prose!.textContent).not.toContain('编委会');

    const paperRect = paper!.getBoundingClientRect();
    const paragraphs = Array.from(prose!.querySelectorAll('p')) as HTMLElement[];
    expect(paragraphs.length).toBeGreaterThanOrEqual(SAMPLE_PARAGRAPHS.length);
    for (const p of paragraphs) {
      const rect = p.getBoundingClientRect();
      expect(rect.width).toBeGreaterThan(0);
      expect(rect.height).toBeGreaterThan(0);
      expect(rect.left).toBeGreaterThanOrEqual(paperRect.left - 2);
      expect(rect.right).toBeLessThanOrEqual(paperRect.right + 2);
      expect(rect.top).toBeGreaterThanOrEqual(paperRect.top - 2);
      expect(rect.bottom).toBeLessThanOrEqual(paperRect.bottom + 4);
    }

    await unmount();
  });

  it('renders vertical paginated prose in vertical-rl strictly inside the paper sheet', async () => {
    const verticalLayout: BookLayoutConfig = {
      ...DEFAULT_BOOK_LAYOUT,
      bindingStyle: 'thread',
      articleDirection: 'vertical',
    };

    const { container, unmount } = await render(
      <div style={{ width: 1120, height: 900, display: 'flex', flexDirection: 'column' }}>
        <BookInlineArticleEditor
          projectId="proj-browser-test"
          article={BASE_ARTICLE}
          book={BASE_BOOK}
          layout={verticalLayout}
          resolvedHall="颍川堂"
          startPageNo={5}
          initialBanxinSide="right"
          onOpenLaunchPreview={() => {}}
        />
      </div>,
    );
    await waitForLayout();

    const paper = container.querySelector('[data-article-paper="true"]') as HTMLElement | null;
    const prose = container.querySelector('.ProseMirror') as HTMLElement | null;
    const firstSheet = container.querySelector('[data-vertical-sheet="1"]') as HTMLElement | null;
    expect(paper).not.toBeNull();
    expect(prose).not.toBeNull();
    expect(firstSheet).not.toBeNull();
    expect(prose!.classList.contains('article-word-prose')).toBe(true);
    expect(prose!.classList.contains('is-vertical')).toBe(true);
    expect(getComputedStyle(prose!).writingMode).toBe('vertical-rl');

    const paperRect = paper!.getBoundingClientRect();
    const firstParagraph = prose!.querySelector('p') as HTMLElement;
    const pRect = firstParagraph.getBoundingClientRect();
    expect(pRect.width).toBeGreaterThan(0);
    expect(pRect.height).toBeGreaterThan(0);
    expect(pRect.left).toBeGreaterThanOrEqual(paperRect.left - 2);
    expect(pRect.right).toBeLessThanOrEqual(paperRect.right + 2);

    await unmount();
  });

  it('removes top page-info/zoom bar, mounts always-on toolbar with right outline drawer and bottom-right zoom pill (ADR-0220)', async () => {
    const horizontalLayout: BookLayoutConfig = {
      ...DEFAULT_BOOK_LAYOUT,
      bindingStyle: 'hardcover',
      articleDirection: 'horizontal',
    };

    const articleWithHeadings: ArticleDocument = {
      ...BASE_ARTICLE,
      contentJson: {
        type: 'doc',
        content: [
          { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: '第一章 源流考' }] },
          ...SAMPLE_PARAGRAPHS.slice(0, 4),
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: '第一节 迁徙路线' }] },
          ...SAMPLE_PARAGRAPHS.slice(4, 8),
        ],
      },
    };

    const { container, unmount } = await render(
      <div style={{ width: 1120, height: 900, display: 'flex', flexDirection: 'column' }}>
        <BookInlineArticleEditor
          projectId="proj-browser-test"
          article={articleWithHeadings}
          book={BASE_BOOK}
          layout={horizontalLayout}
          resolvedHall="颍川堂"
          startPageNo={6}
          initialBanxinSide="left"
          onOpenLaunchPreview={() => {}}
        />
      </div>,
    );
    await waitForLayout();

    // Top info/zoom bar is completely removed
    expect(container.querySelector('[data-testid="book-inline-article-bar"]')).toBeNull();
    expect(container.querySelector('[data-testid="book-article-page-indicator"]')).toBeNull();
    expect(container.querySelector('[data-testid="book-article-toolbar-toggle-btn"]')).toBeNull();

    // Always-visible white toolbar with code block, clear formatting, save status, and outline toggle
    expect(container.querySelector('[data-testid="word-editor-toolbar"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="word-toolbar-code-block-btn"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="word-toolbar-clear-format-btn"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="book-article-save-status"]')).not.toBeNull();

    // Right drawer outline starts collapsed; clicking outline button opens it on the right and shifts zoom pill
    const zoomPill = container.querySelector('[data-testid="article-pages-zoom-pill"]') as HTMLElement;
    expect(zoomPill).not.toBeNull();
    expect(zoomPill.className).toContain('right-4');
    expect(container.querySelector('[data-testid="article-outline-sidebar"]')).toBeNull();

    const outlineBtn = container.querySelector('[data-testid="word-toolbar-outline-btn"]') as HTMLElement;
    expect(outlineBtn).not.toBeNull();
    await userEvent.click(outlineBtn);
    await waitForLayout();

    const sidebar = container.querySelector('[data-testid="article-outline-sidebar"]') as HTMLElement;
    expect(sidebar).not.toBeNull();
    expect(sidebar.getAttribute('data-drawer-side')).toBe('right');
    expect(zoomPill.className).toContain('right-[256px]');
    const outlineItems = container.querySelectorAll('[data-testid^="article-outline-item-"]');
    expect(outlineItems.length).toBe(2);
    expect(outlineItems[0].textContent).toContain('第一章 源流考');
    expect(outlineItems[1].textContent).toContain('第一节 迁徙路线');

    await unmount();
  });

  it('aligns horizontal paginated prose 1:1 with flipped initialBanxinSide on even-start pages', async () => {
    const horizontalLayout: BookLayoutConfig = {
      ...DEFAULT_BOOK_LAYOUT,
      bindingStyle: 'hardcover',
      articleDirection: 'horizontal',
      headerStyle: 'style_2',
    };
    const expectedSpec = resolveArticleSheetSpec(horizontalLayout, 'right');

    const { container, unmount } = await render(
      <div style={{ width: 1120, height: 900, display: 'flex', flexDirection: 'column' }}>
        <BookInlineArticleEditor
          projectId="proj-browser-test"
          article={BASE_ARTICLE}
          book={BASE_BOOK}
          layout={horizontalLayout}
          resolvedHall="颍川堂"
          startPageNo={4}
          initialBanxinSide="right"
          onOpenLaunchPreview={() => {}}
        />
      </div>,
    );
    await waitForLayout();

    const paper = container.querySelector('[data-article-paper="true"]') as HTMLElement;
    const prose = container.querySelector('.ProseMirror') as HTMLElement;
    const firstBreak = prose.querySelector('.rm-page-break') as HTMLElement;
    expect(firstBreak).not.toBeNull();
    expect(firstBreak.dataset.gutterLeft).toBe(String(expectedSpec.oddExtraMarginLeft));
    expect(firstBreak.dataset.gutterRight).toBe(String(expectedSpec.oddExtraMarginRight));

    const paperRect = paper.getBoundingClientRect();
    const scale = paperRect.width / expectedSpec.pageWidth;
    const box = expectedSpec.chromeGeometryBySide.right.contentBox;
    const firstP = prose.querySelector('p') as HTMLElement;
    const range = document.createRange();
    range.selectNodeContents(firstP);
    const textRect = range.getBoundingClientRect();

    expect(container.querySelector('[data-puwen-injected-header="true"]')).toBeNull();
    expect(Math.abs(textRect.left - (paperRect.left + box.x * scale))).toBeLessThanOrEqual(3);
    expect(textRect.right).toBeLessThanOrEqual(
      paperRect.left + (box.x + box.w) * scale + 3,
    );
    expect(Math.abs(firstP.getBoundingClientRect().top - (paperRect.top + box.y * scale))).toBeLessThanOrEqual(4);

    await unmount();
  });
});

describe('FlowArticleStage real-browser pageless background & width presets (ADR-0219)', () => {
  it.each<{
    bg: PagelessBackgroundId;
    expectedBg: string[];
    width: PagelessWidthId;
    expectedMaxWidth: string;
  }>([
    { bg: 'rice', expectedBg: ['rgb(251, 248, 241)'], width: 'standard', expectedMaxWidth: '772px' },
    { bg: 'mist', expectedBg: ['rgb(243, 245, 247)'], width: 'wide', expectedMaxWidth: '960px' },
    { bg: 'white', expectedBg: ['rgb(255, 255, 255)', 'oklch(1 0 0)'], width: 'full', expectedMaxWidth: 'none' },
  ])(
    'applies computed background ($bg) and container max-width ($width)',
    async ({ bg, expectedBg, width, expectedMaxWidth }) => {
      const { container, unmount } = await render(
        <FlowStageHarness pagelessBackground={bg} pagelessWidth={width} />,
      );
      await waitForLayout();

      const stage = container.querySelector('[data-testid="article-flow-stage"]') as HTMLElement;
      const flowContainer = container.querySelector(
        '[data-testid="article-flow-container"]',
      ) as HTMLElement;

      expect(expectedBg).toContain(getComputedStyle(stage).backgroundColor);
      expect(getComputedStyle(flowContainer).maxWidth).toBe(expectedMaxWidth);
      expect(container.querySelector('[data-testid="article-inline-title-input"]')).toBeNull();
      expect(container.querySelector('[data-testid="article-updater-meta"]')).toBeNull();
      expect(stage.textContent).not.toContain('重修族谱序');
      expect(stage.textContent).not.toContain('2026-12-29');
      expect(stage.textContent).not.toContain('更新者');
      expect(stage.textContent).not.toContain('家族编委会');

      await unmount();
    },
  );
});
