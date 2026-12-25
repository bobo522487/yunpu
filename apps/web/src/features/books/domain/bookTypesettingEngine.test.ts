import { computePageContentBox, resolvePageChromeSpec } from './banxinChromeModel';
import { describe, expect, it } from 'vitest';
import type { BookLayoutConfig, CompiledPage } from '../types';
import {
  CHILD_PAGE_TOKEN_CLOSE,
  CHILD_PAGE_TOKEN_OPEN,
} from '../../lineage/domain/biography/facts';
import {
  articleBlocksToHtml,
  createDeterministicTextMeasurer,
  escapeBookHtml,
  formatCompactPageNo,
  getBookFontStack,
  DEFAULT_EDITOR_PROSE_WIDTH_PX,
  htmlToArticleBlocks,
  paginateArticlePages,
  paginateLineageTableEntries,
  PDF_HEADING_FONT_STACK,
  PDF_TYPOGRAPHY_PT,
  applyBookStartPageNumbering,
  isUnnumberedBookPage,
  remapBookCrossReferences,
  remapLineageEntryCrossRefs,
  resolveDensityToken,
  resolvePaperDimensionsMm,
  shouldSuppressArticlePageTitle,
  splitArticleHtmlToPages,
} from './bookTypesettingEngine';
import {
  BOOK_SERIF_FONT_STACK,
  DEFAULT_BORDERLESS_PAGE_MARGINS_MM,
  DEFAULT_HARDCOVER_PAGE_MARGINS_MM,
  DEFAULT_THREAD_PAGE_MARGINS_MM,
  resolvePageEdgeMarginsMm,
  resolvePageMarginsMm,
} from './bookTypesettingSpec';
import { drawArticlePage } from './pdfArticleRenderer';

const BASE_LAYOUT: BookLayoutConfig = {
  paperSize: 'k16_185x260',
  bindingStyle: 'hardcover',
  borderStyle: 'double',
  fishtailStyle: 'black',
  lineageStyle: 'modern_double',
  fontFamily: 'song',
  density: 'standard',
  pageNumberStyle: 'arabic',
  showHeaderName: true,
  showHallName: true,
};

describe('bookTypesettingEngine', () => {
  it('resolves exact physical paper dimensions including thread_185x290 and d16_210x285 (ADR-0127)', () => {
    expect(resolvePaperDimensionsMm('k16_185x260')).toEqual({ widthMm: 185, heightMm: 260 });
    expect(resolvePaperDimensionsMm('d16_210x285')).toEqual({ widthMm: 210, heightMm: 285 });
    expect(resolvePaperDimensionsMm('thread_185x290')).toEqual({ widthMm: 185, heightMm: 290 });
    expect(resolvePaperDimensionsMm('unknown_size')).toEqual({ widthMm: 185, heightMm: 260 });
  });

  it('resolves binding-aware physical page margins and spread mirroring (ADR-0127)', () => {
    const threadLayout: BookLayoutConfig = {
      ...BASE_LAYOUT,
      bindingStyle: 'thread',
      paperSize: 'thread_185x290',
      headerStyle: 'style_1',
    };
    expect(resolvePageMarginsMm(threadLayout)).toEqual(DEFAULT_THREAD_PAGE_MARGINS_MM);
    expect(resolvePageEdgeMarginsMm(threadLayout, 'left')).toEqual({
      topMm: 30,
      bottomMm: 38,
      leftMm: 0,
      rightMm: 30,
    });
    expect(resolvePageEdgeMarginsMm(threadLayout, 'right')).toEqual({
      topMm: 30,
      bottomMm: 38,
      leftMm: 30,
      rightMm: 0,
    });

    const hardcoverLayout: BookLayoutConfig = {
      ...BASE_LAYOUT,
      bindingStyle: 'hardcover',
      paperSize: 'd16_210x285',
      headerStyle: 'style_1',
    };
    expect(resolvePageMarginsMm(hardcoverLayout)).toEqual(DEFAULT_HARDCOVER_PAGE_MARGINS_MM);

    const borderlessLayout: BookLayoutConfig = {
      ...hardcoverLayout,
      headerStyle: 'style_3',
    };
    expect(resolvePageMarginsMm(borderlessLayout)).toEqual(DEFAULT_BORDERLESS_PAGE_MARGINS_MM);

    // 筒子页-居中将 0mm 贴边放在中缝内侧，确保双页半版心无缝拼合
    const tongziCenterLayout: BookLayoutConfig = {
      ...threadLayout,
      headerStyle: 'tongzi_center',
    };
    expect(resolvePageEdgeMarginsMm(tongziCenterLayout, 'left')).toEqual({
      topMm: 30,
      bottomMm: 38,
      leftMm: 30,
      rightMm: 0,
    });
    expect(resolvePageEdgeMarginsMm(tongziCenterLayout, 'right')).toEqual({
      topMm: 30,
      bottomMm: 38,
      leftMm: 0,
      rightMm: 30,
    });

    // 自定义 pageMarginsMm 覆盖生效
    const customLayout: BookLayoutConfig = {
      ...threadLayout,
      pageMarginsMm: { topMm: 20, bottomMm: 24, spineMm: 28, foreEdgeMm: 4 },
    };
    expect(resolvePageMarginsMm(customLayout)).toEqual({
      topMm: 20,
      bottomMm: 24,
      spineMm: 28,
      foreEdgeMm: 4,
    });
  });

  it('exposes dual-track density tokens and shared font stacks/escaping', () => {
    const standard = resolveDensityToken('standard');
    expect(standard.bodyPt).toBe(PDF_TYPOGRAPHY_PT.article.bodyStandard);
    expect(standard.lineHeightRatio).toBe(1.5);
    expect(standard.previewFontPx).toBe(13);
    expect(standard.previewLineHeight).toBe(1.75);

    expect(getBookFontStack('hei')).toBe(PDF_HEADING_FONT_STACK);
    expect(getBookFontStack('kai')).toContain('Kaiti SC');
    expect(getBookFontStack('song')).toContain('Noto Serif SC');
    expect(escapeBookHtml(`<a href="x">'&</a>`)).toBe(
      '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&lt;/a&gt;',
    );
    expect(formatCompactPageNo(12, 'arabic')).toBe('12');
    expect(formatCompactPageNo(12, 'chinese')).toBe('十二');
  });

  it('round-trips article blocks preserving data-cont and text-align', () => {
    const html =
      '<h1>源流考</h1><p style="text-align: center">陈氏序</p><p data-cont="1">续行正文。</p><p style="text-indent: 0">无缩进段落。</p><p style="text-indent: 0px">零像素段落。</p>';
    const blocks = htmlToArticleBlocks(html);
    expect(blocks).toEqual([
      { kind: 'h1', text: '源流考' },
      { kind: 'p', text: '陈氏序', align: 'center' },
      { kind: 'p', text: '续行正文。', noIndent: true },
      { kind: 'p', text: '无缩进段落。', noIndent: true },
      { kind: 'p', text: '零像素段落。', noIndent: true },
    ]);
    expect(articleBlocksToHtml(blocks)).toContain('style="text-align: center"');
    expect(articleBlocksToHtml(blocks)).toContain('data-cont="1"');
    expect(htmlToArticleBlocks(articleBlocksToHtml(blocks))).toEqual(blocks);
    expect(shouldSuppressArticlePageTitle('源流考', html)).toBe(true);
  });

  it('splits overflowing article HTML using the deterministic fallback measurer without truncating', () => {
    const longPara = '陈氏自颍川迁居贵州桐梓毛台，世代耕读传家。'.repeat(55);
    const pages = splitArticleHtmlToPages(`<p>${longPara}</p>`, {
      layout: BASE_LAYOUT,
      pageTitle: '源流考',
      suppressPageTitle: false,
      measurer: createDeterministicTextMeasurer(),
    });
    expect(pages.length).toBeGreaterThan(1);
    expect(pages[1]).toContain('data-cont="1"');
    const joined = pages.map((p) => p.replace(/<[^>]+>/g, '').replace(/\s+/g, '')).join('');
    expect(joined).toBe(longPara);
  });

  it('paginates article pages and remaps TOC, index, and lineage cross-references', () => {
    const longArticle = `<p>${'宗族世系渊源流长。'.repeat(200)}</p>`;
    const pages: CompiledPage[] = [
      {
        pageNo: 1,
        type: 'toc',
      sectionCode: 'toc',
      headerTitle: '测试宗谱',
      eyebrowTitle: '目录',
      hallName: '颍川堂',
        title: '目录',
        tocEntries: [{ title: '源流考', sectionLabel: '卷首', pageNo: 2, level: 2 }],
      },
      {
        pageNo: 2,
        type: 'article',
        sectionCode: 'body',
        headerTitle: '测试宗谱',
        eyebrowTitle: '正文',
        hallName: '颍川堂',
        title: '源流考',
        contentHtml: longArticle,
      },
      {
        pageNo: 3,
        type: 'lineage_index',
        sectionCode: 'lineage',
        headerTitle: '测试宗谱',
        eyebrowTitle: '世系',
        hallName: '颍川堂',
        title: '族丁检索表',
        indexRows: [{ name: '陈文祥', generation: 1, fatherName: '', pageRef: 3 }],
      },
    ];
    const w = 185 * 4;
    const h = 260 * 4;
    const result = paginateArticlePages(
      createDeterministicTextMeasurer(),
      pages,
      BASE_LAYOUT,
      w,
      h,
      4,
    );
    expect(result.length).toBeGreaterThan(pages.length);
    const indexPage = result.find((p) => p.type === 'lineage_index');
    expect(indexPage).toBeDefined();
    // TOC at index 0 is unnumbered, so body starts at page 1 and indexPage gets pageNo = result.length - 1
    expect(indexPage!.indexRows![0].pageRef).toBe(result.length - 1);
    expect(result[0].tocEntries![0].pageNo).toBe(1);

    const remapped = remapBookCrossReferences(pages, new Map([[3, 5]]));
    expect(remapped[2].indexRows![0].pageRef).toBe(5);
    expect(computePageContentBox(w, h, BASE_LAYOUT, 4).w).toBeGreaterThan(0);
  });

  it('paginates lineage_table entries by physical height so long biographies are never truncated', () => {
    const longBio = '字子敬，号松涛，生于1938年5月12日，出生地贵州省遵义市桐梓县，本科，县中学高级教师，晚年移居贵阳。殁于2016年10月8日，享年78岁，葬桐梓毛台青山祖茔。配李秀兰，生于1940年8月20日，殁于2018年4月3日，与夫合葬。生二子：志强、志明；一女：静雅。';
    const entries = Array.from({ length: 8 }, (_, idx) => ({
      id: `p-${idx + 1}`,
      name: `陈文${idx + 1}`,
      generation: idx < 4 ? 19 : 20,
      fatherName: '陈德明',
      rank: '长子',
      summaryText: longBio,
      childrenNames: ['志强', '志明'],
      childrenRefs: [
        { name: '志强', pageRef: 12 },
        { name: '志明', pageRef: 13 },
      ],
    }));

    const chunks = paginateLineageTableEntries(entries, BASE_LAYOUT, true, true);
    expect(chunks.length).toBeGreaterThan(2);
    expect(chunks.flat().map((e) => e.id)).toEqual(entries.map((e) => e.id));

    const compactBio = '字子敬，生于1938年，配李氏，生一子志强。';
    const fitEntries = Array.from({ length: 12 }, (_, idx) => ({
      id: `fit-${idx + 1}`,
      name: `族人${idx + 1}`,
      generation: 19,
      fatherName: '陈德明',
      rank: '长子',
      summaryText: compactBio,
      childrenNames: ['志强'],
    }));
    const withTitleChunks = paginateLineageTableEntries(fitEntries, BASE_LAYOUT, true, true);
    const withoutTitleChunks = paginateLineageTableEntries(fitEntries, BASE_LAYOUT, true, false);
    expect(withoutTitleChunks[0]!.length).toBeGreaterThanOrEqual(withTitleChunks[0]!.length);
    expect(withoutTitleChunks.length).toBeLessThanOrEqual(withTitleChunks.length);
  });

  it('preserves incoming by_branch DFS order without re-sorting by generation (ADR-0141)', () => {
    const bio = '字子敬，生于1938年，配李氏，生子若干。';
    // Simulate by_branch DFS order: 15世兴恕 -> 长房 16世洪 -> 17世洪之子 -> 二房 16世劲 -> 17世劲之子 -> 三房 16世波 -> 17世波之子
    const dfsEntries = [
      { id: 'xingshu', name: '兴恕', generation: 15, summaryText: bio, childrenNames: ['洪', '劲', '波'] },
      { id: 'hong', name: '洪', generation: 16, branchHeader: '长房 · 洪支', fatherName: '兴恕', summaryText: bio, childrenNames: ['洪长子', '洪次子'] },
      { id: 'hong-son-1', name: '洪长子', generation: 17, fatherName: '洪', summaryText: bio, childrenNames: [] },
      { id: 'hong-son-2', name: '洪次子', generation: 17, fatherName: '洪', summaryText: bio, childrenNames: [] },
      { id: 'jin', name: '劲', generation: 16, branchHeader: '二房 · 劲支', fatherName: '兴恕', summaryText: bio, childrenNames: ['劲长子'] },
      { id: 'jin-son-1', name: '劲长子', generation: 17, fatherName: '劲', summaryText: bio, childrenNames: [] },
      { id: 'bo', name: '波', generation: 16, branchHeader: '三房 · 波支', fatherName: '兴恕', summaryText: bio, childrenNames: ['波长子'] },
      { id: 'bo-son-1', name: '波长子', generation: 17, fatherName: '波', summaryText: bio, childrenNames: [] },
    ];

    const chunks = paginateLineageTableEntries(dfsEntries, BASE_LAYOUT, true, true);
    const orderedIds = chunks.flat().map((e) => e.id);
    expect(orderedIds).toEqual(dfsEntries.map((e) => e.id));
  });

  it('offsets numbered interior pages, TOC entries, and cross-references by startPageNo while leaving front/back matter unnumbered', () => {
    const pages: CompiledPage[] = [
      {
        pageNo: 1,
        type: 'cover',
        sectionCode: 'cover',
        headerTitle: '桐梓毛台陈氏宗谱',
        eyebrowTitle: '封面',
        hallName: '聚兴堂',
      },
      {
        pageNo: 2,
        type: 'title_page',
        sectionCode: 'title_page',
        headerTitle: '桐梓毛台陈氏宗谱',
        eyebrowTitle: '扉页',
        hallName: '聚兴堂',
      },
      {
        pageNo: 3,
        type: 'toc',
        sectionCode: 'toc',
        headerTitle: '桐梓毛台陈氏宗谱',
        eyebrowTitle: '目录',
        hallName: '聚兴堂',
        tocEntries: [
          { title: '源流考', sectionLabel: '正文', pageNo: 4, level: 2 },
          { title: '世系表', sectionLabel: '世系', pageNo: 5, level: 2 },
        ],
      },
      {
        pageNo: 4,
        type: 'article',
        sectionCode: 'body',
        headerTitle: '桐梓毛台陈氏宗谱',
        eyebrowTitle: '正文',
        hallName: '聚兴堂',
        title: '源流考',
        contentHtml: '<p>源流</p>',
      },
      {
        pageNo: 5,
        type: 'lineage_index',
        sectionCode: 'lineage',
        headerTitle: '桐梓毛台陈氏宗谱',
        eyebrowTitle: '世系',
        hallName: '聚兴堂',
        indexRows: [{ name: '陈文祥', generation: 1, fatherName: '', pageRef: 5 }],
      },
      {
        pageNo: 6,
        type: 'back_cover',
        sectionCode: 'back_cover',
        headerTitle: '桐梓毛台陈氏宗谱',
        eyebrowTitle: '封底',
        hallName: '聚兴堂',
      },
    ];

    const shifted = applyBookStartPageNumbering(pages, 121);
    // Cover(1), Title(2), TOC(3) are unnumbered; body starts cleanly at 121
    expect(shifted.map((p) => p.pageNo)).toEqual([1, 2, 3, 121, 122, 6]);
    expect(shifted[2].tocEntries!.map((e) => e.pageNo)).toEqual([121, 122]);
    expect(shifted[4].indexRows![0].pageRef).toBe(122);
  });

  it('excludes preface (卷首) and toc (谱书总目) from printed page numbering and omits chrome page codes', () => {
    const pages: CompiledPage[] = [
      {
        pageNo: 1,
        type: 'cover',
        sectionCode: 'cover',
        headerTitle: '测试宗谱',
        eyebrowTitle: '封面',
        hallName: '聚兴堂',
      },
      {
        pageNo: 2,
        type: 'article',
        sectionCode: 'preface',
        headerTitle: '测试宗谱',
        eyebrowTitle: '卷首',
        hallName: '聚兴堂',
        title: '重修序',
        contentHtml: '<p>序言正文</p>',
      },
      {
        pageNo: 3,
        type: 'toc',
        sectionCode: 'toc',
        headerTitle: '测试宗谱',
        eyebrowTitle: '目录',
        hallName: '聚兴堂',
        tocEntries: [{ title: '源流考', sectionLabel: '正文', pageNo: 4, level: 2 }],
      },
      {
        pageNo: 4,
        type: 'article',
        sectionCode: 'body',
        headerTitle: '测试宗谱',
        eyebrowTitle: '正文',
        hallName: '聚兴堂',
        title: '源流考',
        contentHtml: '<p>正文首篇</p>',
      },
    ];

    const numbered = applyBookStartPageNumbering(pages, 1);
    expect(isUnnumberedBookPage(numbered[1])).toBe(true);
    expect(isUnnumberedBookPage(numbered[2])).toBe(true);
    expect(isUnnumberedBookPage(numbered[3])).toBe(false);
    // Body starts cleanly at page 1, TOC points to 1
    expect(numbered[3].pageNo).toBe(1);
    expect(numbered[2].tocEntries![0].pageNo).toBe(1);

    const mockBook = {
      id: 'b1',
      bookName: '测试宗谱',
      headerName: '测试宗谱',
      hallName: '聚兴堂',
    } as never;
    const prefaceChrome = resolvePageChromeSpec({
      page: numbered[1],
      book: mockBook,
      layout: BASE_LAYOUT,
    });
    const tocChrome = resolvePageChromeSpec({
      page: numbered[2],
      book: mockBook,
      layout: BASE_LAYOUT,
    });
    const bodyChrome = resolvePageChromeSpec({
      page: numbered[3],
      book: mockBook,
      layout: BASE_LAYOUT,
    });
    expect(prefaceChrome.pageCode).toBe('');
    expect(prefaceChrome.pageNumberLabel).toBe('');
    expect(tocChrome.pageCode).toBe('');
    expect(tocChrome.pageNumberLabel).toBe('');
    expect(bodyChrome.pageCode).not.toBe('');
    expect(bodyChrome.pageNumberLabel).not.toBe('');
  });
});

describe('bookTypesettingEngine rich blocks (tables, images, lists, hr)', () => {
  it('preserves tables, figures/images, lists, and hr across htmlToArticleBlocks and articleBlocksToHtml round-trip', () => {
    const html = [
      '<h2>家族大事记</h2>',
      '<p>前文说明。</p>',
      '<table><tbody><tr><th>年代</th><th>事件</th></tr><tr><td>清乾隆</td><td>迁居桐梓毛台</td></tr><tr><td>民国十年</td><td>重修宗祠</td></tr></tbody></table>',
      '<figure class="puwen-figure" data-width-pct="75" data-align="center"><img src="/api/v1/projects/p1/article-assets/ancestral.jpg" alt="祖祠旧照" /><figcaption>祖祠旧照</figcaption></figure>',
      '<ul><li>第一条家规</li><li>第二条家规</li></ul>',
      '<hr />',
      '<p>后记。</p>',
    ].join('');

    const blocks = htmlToArticleBlocks(html);
    expect(blocks.map((b) => b.kind)).toEqual([
      'h2',
      'p',
      'table',
      'image',
      'p',
      'p',
      'hr',
      'p',
    ]);

    const tableBlock = blocks[2];
    expect(tableBlock.kind).toBe('table');
    if (tableBlock.kind === 'table') {
      expect(tableBlock.rows).toHaveLength(3);
      expect(tableBlock.rows[0].cells[0]).toMatchObject({ text: '年代', isHeader: true });
      expect(tableBlock.rows[1].cells[1]).toMatchObject({ text: '迁居桐梓毛台' });
    }

    const imageBlock = blocks[3];
    expect(imageBlock.kind).toBe('image');
    if (imageBlock.kind === 'image') {
      expect(imageBlock.src).toBe('/api/v1/projects/p1/article-assets/ancestral.jpg');
      expect(imageBlock.caption).toBe('祖祠旧照');
      expect(imageBlock.widthPct).toBe(75);
    }

    const roundTripped = htmlToArticleBlocks(articleBlocksToHtml(blocks));
    expect(roundTripped).toEqual(blocks);
  });

  it('splits tall tables across pages while repeating the header row and keeps images intact', () => {
    const rowsHtml = [
      '<tr><th>世次</th><th>讳名</th><th>事略</th></tr>',
      ...Array.from({ length: 45 }, (_, i) =>
        `<tr><td>第${i + 1}世</td><td>陈公${i + 1}</td><td>迁居桐梓毛台立业兴家</td></tr>`,
      ),
    ].join('');
    const html = `<h2>世系简表</h2><table><tbody>${rowsHtml}</tbody></table><figure data-width-pct="80"><img src="/api/v1/projects/p1/article-assets/photo.png" alt="合影" /><figcaption>族人合影</figcaption></figure>`;

    const chunks = splitArticleHtmlToPages(html, {
      layout: {
        paperSize: 'k16_185x260',
        bindingStyle: 'hardcover',
        lineageStyle: 'modern_double',
        borderStyle: 'double',
        fishtailStyle: 'black',
        fontFamily: 'song',
        density: 'standard',
        pageNumberStyle: 'arabic',
        showHeaderName: true,
        showHallName: true,
      },
      pageTitle: '世系简表',
      suppressPageTitle: true,
      measurer: createDeterministicTextMeasurer(),
    });

    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks[0]).toContain('<table');
    expect(chunks[1]).toContain('<th>世次</th>');
    expect(chunks.some((c) => c.includes('/api/v1/projects/p1/article-assets/photo.png'))).toBe(true);
  });

  it('preserves percentage, pixel, and small image widths without confusing max-width or caption text', () => {
    const html = [
      '<img src="/api/v1/projects/p1/article-assets/a.png" width="46.0481%" alt="图A" />',
      '<img src="/api/v1/projects/p1/article-assets/b.png" style="max-width: 100%; width: 291px;" alt="图B" />',
      '<img src="/api/v1/projects/p1/article-assets/c.png" width="12%" data-caption="width: 90%" alt="图C" />',
      '<img src="/api/v1/projects/p1/article-assets/d.png" width="175" alt="图D" />',
    ].join('');

    // Default reference prose width is derived from 96dpi DEFAULT_BOOK_LAYOUT (497px)
    expect(DEFAULT_EDITOR_PROSE_WIDTH_PX).toBe(497);
    const blocks = htmlToArticleBlocks(html);
    expect(blocks.map((b) => (b.kind === 'image' ? b.widthPct : undefined))).toEqual([
      46,
      59,
      12,
      35,
    ]);

    const roundTripped = htmlToArticleBlocks(articleBlocksToHtml(blocks));
    expect(roundTripped.map((b) => (b.kind === 'image' ? b.widthPct : undefined))).toEqual([
      46,
      59,
      12,
      35,
    ]);

    // Callers can also inject a custom active-book prose width for legacy px attributes
    const customBlocks = htmlToArticleBlocks(html, { referenceProseWidthPx: 582 });
    expect(customBlocks.map((b) => (b.kind === 'image' ? b.widthPct : undefined))).toEqual([
      46,
      50,
      12,
      30,
    ]);
  });

  it('uses Heiti heading font for inline H1-H3 and structural page titles while keeping body on Songti (ADR-0130)', async () => {
    const fontsUsedByMeasurer: string[] = [];
    const baseMeasurer = createDeterministicTextMeasurer();
    const spyMeasurer = {
      setFont: (font: string) => {
        fontsUsedByMeasurer.push(font);
        baseMeasurer.setFont(font);
      },
      measureWidth: (text: string) => baseMeasurer.measureWidth(text),
    };

    const html = '<h1>一、序言</h1><h2>二、源流</h2><h3 style="font-family: FangSong">三、凡例</h3><p>正文内容。</p>';
    splitArticleHtmlToPages(html, {
      layout: BASE_LAYOUT,
      pageTitle: '重修谱序',
      suppressPageTitle: false,
      measurer: spyMeasurer,
    });

    const headingFonts = fontsUsedByMeasurer.filter((f) => f.startsWith('700 '));
    expect(headingFonts.some((f) => f.includes(PDF_HEADING_FONT_STACK))).toBe(true);
    expect(headingFonts.some((f) => f.includes('FangSong'))).toBe(true);

    const makeMockCtx = () => {
      const draws: Array<{ text: string; font: string }> = [];
      let currentFont = '';
      const ctx = {
        get font() {
          return currentFont;
        },
        set font(val: string) {
          currentFont = val;
        },
        fillStyle: '',
        strokeStyle: '',
        lineWidth: 1,
        textAlign: 'left',
        textBaseline: 'alphabetic',
        save() {},
        restore() {},
        beginPath() {},
        moveTo() {},
        lineTo() {},
        stroke() {},
        fillText(text: string) {
          draws.push({ text, font: currentFont });
        },
        measureText: (text: string) => ({ width: text.length * 14 }),
      } as unknown as CanvasRenderingContext2D;
      return { ctx, draws };
    };

    const sampleScene = {
      kind: 'article' as const,
      normalizedHtml: '<h1>一、序言</h1><p>正文。</p>',
      rawTitle: '重修谱序',
      visibleTitle: '重修谱序',
      visibleAuthor: '',
      rawAuthor: '',
      suppressTitle: false,
      isModernCenter: false,
      writingDirection: 'horizontal' as const,
    };

    // Horizontal mode: page title and inline H1 use PDF_HEADING_FONT_STACK, body uses BOOK_SERIF_FONT_STACK
    const horiz = makeMockCtx();
    await drawArticlePage(
      horiz.ctx,
      { x: 0, y: 0, w: 500, h: 700 },
      sampleScene,
      BASE_LAYOUT,
      4,
    );
    expect(
      horiz.draws.find((d) => d.text.includes('重修谱序'))?.font,
    ).toContain(PDF_HEADING_FONT_STACK);
    expect(
      horiz.draws.find((d) => d.text.includes('序言') || d.text.includes('一'))?.font,
    ).toContain(PDF_HEADING_FONT_STACK);
    expect(
      horiz.draws.find((d) => d.text.includes('正文'))?.font,
    ).toContain(BOOK_SERIF_FONT_STACK);

    // Vertical mode: page title and inline H1 use PDF_HEADING_FONT_STACK, body uses BOOK_SERIF_FONT_STACK
    const vert = makeMockCtx();
    await drawArticlePage(
      vert.ctx,
      { x: 0, y: 0, w: 500, h: 700 },
      { ...sampleScene, writingDirection: 'vertical' as const },
      { ...BASE_LAYOUT, bindingStyle: 'thread', headerStyle: 'style_1' },
      4,
    );
    expect(vert.draws.find((d) => d.text === '重')?.font).toContain(
      PDF_HEADING_FONT_STACK,
    );
    expect(vert.draws.find((d) => d.text === '言')?.font).toContain(
      PDF_HEADING_FONT_STACK,
    );
    expect(vert.draws.find((d) => d.text === '正')?.font).toContain(
      BOOK_SERIF_FONT_STACK,
    );
  });

  it('remaps non-Euler $page tokens in summaryText/summaryRuns without corrupting year digits', () => {
    const token = `${CHILD_PAGE_TOKEN_OPEN}c1${CHILD_PAGE_TOKEN_CLOSE}`;
    const entry = {
      id: 'p1',
      name: '晓文',
      generation: 15,
      summaryText: '1966年生，一子瑾秋[页6]。',
      summaryRuns: [{ text: '1966年生，一子瑾秋[页6]。', bold: false }],
      childrenNames: ['瑾秋'],
      childrenRefs: [{ id: 'c1', name: '瑾秋', sex: 'male' as const, pageRef: 6 }],
      childPageRunsTemplate: {
        suffixTemplate: '[页$page]',
        runs: [{ text: `1966年生，一子瑾秋${token}。`, bold: false }],
      },
    };
    const remapped = remapLineageEntryCrossRefs(entry, (n) => n + 10);
    expect(remapped.childrenRefs?.[0].pageRef).toBe(16);
    expect(remapped.summaryText).toBe('1966年生，一子瑾秋[页16]。');
    expect(remapped.summaryRuns?.[0].text).toBe('1966年生，一子瑾秋[页16]。');
  });
});
