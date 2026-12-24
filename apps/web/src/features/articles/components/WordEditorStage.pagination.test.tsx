import { useRef, useState } from 'react';
import { useEditor } from '@tiptap/react';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-react';
import { WordEditorStage } from './WordEditorStage';
import { createArticleExtensions } from '../extensions/createArticleExtensions';
import { useWordPaginationSync } from './useWordPaginationSync';
import { DEFAULT_BOOK_LAYOUT } from '@yunpu/shared';
import {
  DEFAULT_ARTICLE_SHEET_SPEC,
  resolveArticleSheetSpec,
  type ArticleSheetSpec,
} from '../domain/articleBookLayout';
import '../styles/puwen-prose.css';
import '@/styles/index.css';

function EditorStageHarness({
  content,
  sheetSpec,
  zoom = 1,
}: {
  content: Record<string, unknown>;
  sheetSpec?: ArticleSheetSpec;
  zoom?: number;
}) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [pageCount, setPageCount] = useState(1);
  const [, setCurrentPage] = useState(1);

  const editor = useEditor({
    extensions: createArticleExtensions({ withPagination: true, sheetSpec }),
    content,
    editorProps: {
      attributes: {
        class: 'article-word-prose min-h-[820px]',
      },
    },
  });

  useWordPaginationSync({
    editor,
    articleId: 'pagination-test',
    writingMode: 'horizontal',
    setPaginatedPageCount: setPageCount,
    setCurrentPage,
    sheetSpec,
  });

  return (
    <div style={{ width: 960, height: 1400, display: 'flex', flexDirection: 'column' }}>
      <WordEditorStage
        editor={editor}
        scrollContainerRef={scrollRef}
        stageRef={stageRef}
        zoom={zoom}
        writingMode="horizontal"
        paginatedPageCount={pageCount}
        isPreview={false}
        readOnly={false}
        bookName="清河张氏族谱"
        hallName="百忍堂"
        articleTitle="序言"
        sheetSpec={sheetSpec}
        contextMenu={null}
        onDismissContextMenu={() => {}}
        onOpenContextMenu={() => {}}
        onCanvasScroll={() => {}}
      />
    </div>
  );
}

async function waitForPagination() {
  await new Promise((r) => setTimeout(r, 400));
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
}

describe('WordEditorStage horizontal pagination trailing chrome', () => {
  it('hides the trailing pagination gap and white header strip on the last page of a multi-page article', async () => {
    const paragraphs = Array.from({ length: 28 }, (_, i) => ({
      type: 'paragraph',
      content: [
        {
          type: 'text',
          text: `第 ${i + 1} 段：清河张氏，源自黄帝第五子挥公，观弧制矢，赐姓张氏。世居河北清河，枝叶繁茂，播迁四海。`,
        },
      ],
    }));

    const { container, unmount } = await render(
      <EditorStageHarness content={{ type: 'doc', content: paragraphs }} />,
    );
    await waitForPagination();

    const stage = container.querySelector('[data-article-paper="true"]') as HTMLElement;
    const stageRect = stage.getBoundingClientRect();
    const prose = container.querySelector('.article-word-prose') as HTMLElement;
    const breaks = Array.from(container.querySelectorAll('.rm-page-break')) as HTMLElement[];
    const banxin = Array.from(container.querySelectorAll('[data-banxin-page]')) as HTMLElement[];

    expect(breaks.length).toBeGreaterThanOrEqual(2);
    expect(banxin.length).toBe(breaks.length);
    expect(Math.round(prose.getBoundingClientRect().width)).toBe(DEFAULT_ARTICLE_SHEET_SPEC.pageWidth);
    expect(parseFloat(getComputedStyle(prose).paddingLeft)).toBe(DEFAULT_ARTICLE_SHEET_SPEC.marginLeft);
    expect((breaks[0].querySelector('.rm-page-footer-right') as HTMLElement)?.textContent?.trim()).toBe('');

    // Non-last breaks keep gap + header visible to maintain exact 1048px stride.
    for (const br of breaks.slice(0, -1)) {
      const gap = br.querySelector('.rm-pagination-gap') as HTMLElement;
      const header = br.querySelector('.rm-page-header') as HTMLElement;
      expect(getComputedStyle(gap).display).toBe('block');
      expect(getComputedStyle(header).display).toBe('flex');
      expect(Math.round(gap.getBoundingClientRect().height)).toBe(DEFAULT_ARTICLE_SHEET_SPEC.pageGap);
      expect(Math.round(header.getBoundingClientRect().height)).toBe(
        DEFAULT_ARTICLE_SHEET_SPEC.marginTop + DEFAULT_ARTICLE_SHEET_SPEC.contentMarginTop,
      );
    }

    // Last break must hide its trailing gap and header so no bare white strip appears under the final sheet.
    const lastBreak = breaks[breaks.length - 1];
    const lastGap = lastBreak.querySelector('.rm-pagination-gap') as HTMLElement;
    const lastHeader = lastBreak.querySelector('.rm-page-header') as HTMLElement;
    expect(getComputedStyle(lastGap).display).toBe('none');
    expect(getComputedStyle(lastHeader).display).toBe('none');

    const lastBanxinBottom = Math.round(
      banxin[banxin.length - 1].getBoundingClientRect().bottom - stageRect.top,
    );
    const proseHeight = Math.round(prose.getBoundingClientRect().height);
    expect(proseHeight).toBeLessThanOrEqual(lastBanxinBottom + 2);

    unmount();
  });

  it('does not render a trailing gap or white header strip below a single-page article', async () => {
    const { container, unmount } = await render(
      <EditorStageHarness
        content={{
          type: 'doc',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: '短文测试' }] }],
        }}
      />,
    );
    await waitForPagination();

    const prose = container.querySelector('.article-word-prose') as HTMLElement;
    const lastBreak = container.querySelector('.rm-page-break:last-child') as HTMLElement;
    expect(lastBreak).not.toBeNull();
    expect(getComputedStyle(lastBreak.querySelector('.rm-pagination-gap') as HTMLElement).display).toBe(
      'none',
    );
    expect(getComputedStyle(lastBreak.querySelector('.rm-page-header') as HTMLElement).display).toBe(
      'none',
    );
    expect(Math.round(prose.getBoundingClientRect().height)).toBeLessThanOrEqual(
      DEFAULT_ARTICLE_SHEET_SPEC.pageHeight + 2,
    );

    unmount();
  });

  it('applies book physical page margins and header style from sheetSpec to pagination and overlay', async () => {
    const hardcoverSpec = resolveArticleSheetSpec({
      ...DEFAULT_BOOK_LAYOUT,
      bindingStyle: 'hardcover',
      paperSize: 'd16_210x285',
      headerStyle: 'style_2',
    });

    const { container, unmount } = await render(
      <EditorStageHarness
        sheetSpec={hardcoverSpec}
        content={{
          type: 'doc',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: '精装版式测试' }] }],
        }}
      />,
    );
    await waitForPagination();

    const banxinPage = container.querySelector('[data-banxin-page="1"]') as HTMLElement;
    expect(banxinPage).not.toBeNull();
    expect(banxinPage.getAttribute('data-header-style')).toBe('style_2');
    expect(banxinPage.getAttribute('data-page-margins')).toBe('30/30/25/0');
    expect(Math.round(banxinPage.getBoundingClientRect().height)).toBe(
      hardcoverSpec.pageHeight,
    );

    unmount();
  });

  it('converges cleanly with zero pagination oscillation when rendering a portrait image at 125% zoom', async () => {
    const portraitSvg =
      'data:image/svg+xml,' +
      encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="900"><rect width="600" height="900" fill="#d6d3d1"/></svg>',
      );

    const paragraphs = Array.from({ length: 14 }, (_, i) => ({
      type: 'paragraph',
      content: [
        {
          type: 'text',
          text: `第 ${i + 1} 段：宗谱世系源远流长，图文并茂以记先祖遗风。`,
        },
      ],
    }));

    const { container, unmount } = await render(
      <EditorStageHarness
        zoom={1.25}
        content={{
          type: 'doc',
          content: [
            ...paragraphs,
            {
              type: 'imagePlus',
              attrs: {
                src: portraitSvg,
                alt: '测试竖图',
                caption: '',
                width: '60%',
                alignment: 'center',
              },
            },
            { type: 'paragraph', content: [{ type: 'text', text: '图后正文段落。' }] },
          ],
        }}
      />,
    );
    await waitForPagination();

    const prose = container.querySelector('.article-word-prose') as HTMLElement;
    const stableBreakCount = container.querySelectorAll('.rm-page-break').length;
    expect(stableBreakCount).toBeGreaterThanOrEqual(2);

    // Watch for any pagination DOM rebuilds over 350ms after settling
    let paginationMutations = 0;
    const observer = new MutationObserver((records) => {
      for (const rec of records) {
        for (const node of [...Array.from(rec.addedNodes), ...Array.from(rec.removedNodes)]) {
          if (
            node instanceof HTMLElement &&
            (node.hasAttribute('data-rm-pagination') ||
              node.classList.contains('rm-page-break'))
          ) {
            paginationMutations += 1;
          }
        }
      }
    });
    observer.observe(prose, { childList: true, subtree: true });

    // Simulate clicking inside the editor (selection-only transaction)
    prose.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    prose.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    prose.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    await new Promise((r) => setTimeout(r, 350));
    observer.disconnect();

    expect(paginationMutations).toBe(0);
    expect(container.querySelectorAll('.rm-page-break').length).toBe(stableBreakCount);

    unmount();
  });

  for (const [label, zoom, content] of [
    ['blank article at 100% zoom', 1, { type: 'doc', content: [{ type: 'paragraph' }] }],
    ['blank article at 125% zoom', 1.25, { type: 'doc', content: [{ type: 'paragraph' }] }],
    [
      'empty heading, blank paragraphs, and hardBreak',
      1,
      {
        type: 'doc',
        content: [
          { type: 'heading', attrs: { level: 2 } },
          { type: 'paragraph' },
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: '第一行' },
              { type: 'hardBreak' },
              { type: 'text', text: '第二行' },
            ],
          },
          { type: 'paragraph' },
        ],
      },
    ],
  ] as const) {
    it(`keeps ${label} on a single page`, async () => {
      const { container, unmount } = await render(
        <EditorStageHarness zoom={zoom} content={content} />,
      );
      await waitForPagination();

      const breaks = container.querySelectorAll('.rm-page-break');
      const prose = container.querySelector('.article-word-prose') as HTMLElement;
      const firstBlock = prose.querySelector(':scope > p, :scope > h2') as HTMLElement;
      const firstBreaker = breaks[0]?.querySelector('.breaker') as HTMLElement;

      expect(breaks.length).toBe(1);
      expect(firstBlock.getBoundingClientRect().top).toBeLessThan(
        firstBreaker.getBoundingClientRect().top,
      );

      unmount();
    });
  }
});
