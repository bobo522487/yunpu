import { useRef, useState } from 'react';
import { useEditor } from '@tiptap/react';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-react';
import { WordEditorStage } from './WordEditorStage';
import { createArticleExtensions } from '../extensions/createArticleExtensions';
import { useWordPaginationSync } from './useWordPaginationSync';
import type { ArticleInjectedHeaderState } from '../extensions/ArticleInjectedHeader';
import type { BanxinSide } from '../../books/domain/bookFlipReaderModel';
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
  writingMode = 'horizontal',
  injectedHeader,
  startPageNo,
  initialBanxinSide,
  onReady,
}: {
  content: Record<string, unknown>;
  sheetSpec?: ArticleSheetSpec;
  zoom?: number;
  writingMode?: 'horizontal' | 'vertical';
  injectedHeader?: ArticleInjectedHeaderState | null;
  startPageNo?: number;
  initialBanxinSide?: BanxinSide;
  onReady?: (editor: ReturnType<typeof useEditor>) => void;
}) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [pageCount, setPageCount] = useState(1);
  const [, setCurrentPage] = useState(1);

  const editor = useEditor({
    extensions: createArticleExtensions({
      withPagination: true,
      sheetSpec,
      ...(injectedHeader !== undefined
        ? { getInjectedHeader: () => injectedHeader }
        : {}),
    }),
    content,
    onCreate: ({ editor: ed }) => onReady?.(ed),
    editorProps: {
      attributes: {
        class: 'article-word-prose min-h-[820px]',
      },
    },
  });

  useWordPaginationSync({
    editor,
    articleId: 'pagination-test',
    writingMode,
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
        writingMode={writingMode}
        paginatedPageCount={pageCount}
        isPreview={false}
        readOnly={false}
        bookName="清河张氏族谱"
        hallName="百忍堂"
        articleTitle="序言"
        sheetSpec={sheetSpec}
        startPageNo={startPageNo}
        initialBanxinSide={initialBanxinSide}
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

    const paragraphs = Array.from({ length: 22 }, (_, i) => ({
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

    const stage = container.querySelector('[data-article-paper="true"]') as HTMLElement;
    const stageRect = stage.getBoundingClientRect();
    const prose = container.querySelector('.article-word-prose') as HTMLElement;
    const banxin = Array.from(container.querySelectorAll('[data-banxin-page]')) as HTMLElement[];
    const stableBreakCount = container.querySelectorAll('.rm-page-break').length;
    expect(stableBreakCount).toBeGreaterThanOrEqual(2);
    expect(stableBreakCount).toBeLessThanOrEqual(3);
    expect(banxin.length).toBe(stableBreakCount);
    expect(Math.round(prose.getBoundingClientRect().height / 1.25)).toBeLessThanOrEqual(
      Math.round((banxin[banxin.length - 1].getBoundingClientRect().bottom - stageRect.top) / 1.25) + 2,
    );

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

  describe('BFC blocks beside non-zero Banxin float gutters (hardcover d16_210x285 style_1)', () => {
    const hardcoverSpec = resolveArticleSheetSpec({
      ...DEFAULT_BOOK_LAYOUT,
      bindingStyle: 'hardcover',
      paperSize: 'd16_210x285',
      headerStyle: 'style_1',
    });
    const oddBox = hardcoverSpec.chromeGeometryBySide.left.contentBox;
    const svg = (w: number, h: number) =>
      'data:image/svg+xml,' +
      encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#d6d3d1"/></svg>`,
      );

    for (const [label, zoom, width, src] of [
      ['imagePlus 47.5% at 100% zoom', 1, '47.5155%', svg(800, 600)],
      ['imagePlus 47.5% at 125% zoom', 1.25, '47.5155%', svg(800, 600)],
      ['imagePlus 100% width', 1, '100%', svg(800, 600)],
      ['imagePlus auto width wide image', 1, '', svg(1600, 900)],
      ['imagePlus broken image url', 1, '47.5155%', '/nonexistent-pagination-test.png'],
    ] as const) {
      it(`keeps ${label} inside page 1 Banxin without blank expansion`, async () => {
        const { container, unmount } = await render(
          <EditorStageHarness
            sheetSpec={hardcoverSpec}
            zoom={zoom}
            content={{
              type: 'doc',
              content: [
                { type: 'heading', attrs: { level: 1, textAlign: 'center' }, content: [{ type: 'text', text: '祠  堂' }] },
                { type: 'paragraph', content: [{ type: 'text', text: '图前正文段落。' }] },
                {
                  type: 'imagePlus',
                  attrs: { src, alt: '测试图', caption: '测试图', width, alignment: 'center' },
                },
                { type: 'paragraph', content: [{ type: 'text', text: '图后正文段落。' }] },
                { type: 'paragraph' },
              ],
            }}
          />,
        );
        await waitForPagination();

        const stage = container.querySelector('[data-article-paper="true"]') as HTMLElement;
        const stageRect = stage.getBoundingClientRect();
        const breaks = container.querySelectorAll('.rm-page-break');
        const banxin = Array.from(container.querySelectorAll('[data-banxin-page]')) as HTMLElement[];
        const prose = container.querySelector('.article-word-prose') as HTMLElement;
        const imgWrap = container.querySelector('.image-plus-wrapper') as HTMLElement;
        const imgRect = imgWrap.getBoundingClientRect();

        expect(breaks.length).toBe(1);
        expect(banxin.length).toBe(1);
        expect(Math.round((prose.getBoundingClientRect().bottom - stageRect.top) / zoom)).toBeLessThanOrEqual(
          Math.round((banxin[0].getBoundingClientRect().bottom - stageRect.top) / zoom) + 2,
        );
        expect(Math.round((imgRect.left - stageRect.left) / zoom)).toBe(oddBox.x);
        expect(Math.round(imgRect.width / zoom)).toBe(oddBox.w);

        unmount();
      });
    }

    it('keeps tablePlus with empty cell inside page 1 Banxin at full contentBox width', async () => {
      const { container, unmount } = await render(
        <EditorStageHarness
          sheetSpec={hardcoverSpec}
          zoom={1}
          content={{
            type: 'doc',
            content: [
              { type: 'paragraph', content: [{ type: 'text', text: '表前段落' }] },
              {
                type: 'table',
                content: [
                  {
                    type: 'tableRow',
                    content: [
                      { type: 'tableHeader', content: [{ type: 'paragraph', content: [{ type: 'text', text: '列一' }] }] },
                      { type: 'tableHeader', content: [{ type: 'paragraph', content: [{ type: 'text', text: '列二' }] }] },
                    ],
                  },
                  {
                    type: 'tableRow',
                    content: [
                      { type: 'tableCell', content: [{ type: 'paragraph' }] },
                      { type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: '乙' }] }] },
                    ],
                  },
                ],
              },
              { type: 'paragraph', content: [{ type: 'text', text: '表后段落' }] },
            ],
          }}
        />,
      );
      await waitForPagination();

      const stage = container.querySelector('[data-article-paper="true"]') as HTMLElement;
      const stageRect = stage.getBoundingClientRect();
      const breaks = container.querySelectorAll('.rm-page-break');
      const banxin = Array.from(container.querySelectorAll('[data-banxin-page]')) as HTMLElement[];
      const prose = container.querySelector('.article-word-prose') as HTMLElement;
      const row = container.querySelector('.table-plus tr') as HTMLElement;
      const rowRect = row.getBoundingClientRect();

      expect(breaks.length).toBe(1);
      expect(banxin.length).toBe(1);
      expect(Math.round(prose.getBoundingClientRect().bottom - stageRect.top)).toBeLessThanOrEqual(
        Math.round(banxin[0].getBoundingClientRect().bottom - stageRect.top) + 2,
      );
      expect(Math.round(rowRect.left - stageRect.left)).toBe(oddBox.x);
      expect(Math.round(rowRect.width)).toBe(oddBox.w);

      unmount();
    });
  });

  it('renders ArticleInjectedHeader widget alongside StablePaginationPlus without mutating doc JSON or oscillating (ADR-0189)', async () => {
    const capturedEditor: { current: ReturnType<typeof useEditor> } = { current: null };
    const { container, unmount } = await render(
      <EditorStageHarness
        content={{
          type: 'doc',
          content: [
            { type: 'paragraph', content: [{ type: 'text', text: '盖闻木发千枝，必有其本。' }] },
          ],
        }}
        injectedHeader={{
          title: '重修谱序',
          author: '张公',
          writingMode: 'horizontal',
          isModernCenter: true,
          authorFontPx: 16,
        }}
        startPageNo={12}
        initialBanxinSide="right"
        onReady={(ed) => {
          capturedEditor.current = ed;
        }}
      />,
    );
    await waitForPagination();

    const widget = container.querySelector('[data-puwen-injected-header="true"]') as HTMLElement | null;
    expect(widget).not.toBeNull();
    expect(widget?.textContent).toContain('重修谱序');
    expect(widget?.textContent).toContain('张公');

    const breaks = container.querySelectorAll('.rm-page-break');
    const banxin = container.querySelectorAll('[data-banxin-page]');
    expect(breaks.length).toBe(1);
    expect(banxin.length).toBe(1);
    expect(banxin[0]?.getAttribute('data-banxin-page')).toBe('12');
    expect(banxin[0]?.getAttribute('data-banxin-side')).toBe('right');

    const json = capturedEditor.current?.getJSON();
    expect(json?.content?.[0]?.type).toBe('paragraph');
    expect(JSON.stringify(json)).not.toContain('重修谱序');

    unmount();
  });

  it('aligns vertical first-child h1 marginRight to 0 and disables orphans/widows so Page 1 fills matching Preview', async () => {
    const threadSpec = resolveArticleSheetSpec({
      ...DEFAULT_BOOK_LAYOUT,
      bindingStyle: 'thread',
      paperSize: 'thread_185x290',
      headerStyle: 'style_1',
      articleDirection: 'vertical',
    });
    const filler =
      '凡我族人当敬祖睦族耕读传家孝悌忠信礼义廉耻须臾不可忘本源流世系务必详核毋滥毋漏以昭信史。';
    const { container, unmount } = await render(
      <EditorStageHarness
        sheetSpec={threadSpec}
        writingMode="vertical"
        content={{
          type: 'doc',
          attrs: { writingMode: 'vertical', writingModeOverride: 'vertical' },
          content: [
            {
              type: 'heading',
              attrs: { level: 1, textAlign: 'center', lineHeight: 2 },
              content: [{ type: 'text', text: '凡例' }],
            },
            ...Array.from({ length: 6 }, (_, i) => ({
              type: 'paragraph',
              attrs: { lineHeight: 2 },
              content: [{ type: 'text', text: `第${i + 1}条：${filler.repeat(3)}` }],
            })),
          ],
        }}
      />,
    );
    await waitForPagination();

    const prose = container.querySelector('.article-word-prose.is-vertical') as HTMLElement;
    const h1 = prose.querySelector('h1') as HTMLElement;
    const paragraphs = Array.from(prose.querySelectorAll('p')) as HTMLElement[];
    const h1Style = getComputedStyle(h1);
    const pStyle = getComputedStyle(paragraphs[0]);

    expect(h1Style.marginRight).toBe('0px');
    expect(pStyle.orphans).toBe('1');
    expect(pStyle.widows).toBe('1');

    // 计算第 1 页所有文本矩形的最左边界，确认剩余空隙小于 1 列宽（38px）
    const proseRect = prose.getBoundingClientRect();
    let minLeftOnPage1 = proseRect.right;
    for (const el of [h1, ...paragraphs]) {
      const range = document.createRange();
      range.selectNodeContents(el);
      for (const rect of range.getClientRects()) {
        if (rect.top - proseRect.top < proseRect.height) {
          minLeftOnPage1 = Math.min(minLeftOnPage1, rect.left);
        }
      }
    }
    const leftGapPx = minLeftOnPage1 - proseRect.left;
    expect(leftGapPx).toBeLessThan(38);

    unmount();
  });
});
