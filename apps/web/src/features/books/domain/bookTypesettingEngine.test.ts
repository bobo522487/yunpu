import { describe, expect, it } from 'vitest';
import type { BookLayoutConfig, CompiledPage } from '../types';
import {
  articleBlocksToHtml,
  computePageContentBox,
  createDeterministicTextMeasurer,
  escapeBookHtml,
  formatCompactPageNo,
  getBookFontStack,
  htmlToArticleBlocks,
  paginateArticlePages,
  paginateLineageTableEntries,
  PDF_HEADING_FONT_STACK,
  PDF_TYPOGRAPHY_PT,
  applyBookStartPageNumbering,
  remapBookCrossReferences,
  resolveDensityToken,
  resolvePaperDimensionsMm,
  shouldSuppressArticlePageTitle,
  splitArticleHtmlToPages,
} from './bookTypesettingEngine';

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
  it('resolves exact physical paper dimensions including thread_185x290', () => {
    expect(resolvePaperDimensionsMm('k16_185x260')).toEqual({ widthMm: 185, heightMm: 260 });
    expect(resolvePaperDimensionsMm('a4_210x297')).toEqual({ widthMm: 210, heightMm: 297 });
    expect(resolvePaperDimensionsMm('thread_185x290')).toEqual({ widthMm: 185, heightMm: 290 });
    expect(resolvePaperDimensionsMm('unknown_size')).toEqual({ widthMm: 185, heightMm: 260 });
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
      '<h1>源流考</h1><p style="text-align: center">陈氏序</p><p data-cont="1">续行正文。</p>';
    const blocks = htmlToArticleBlocks(html);
    expect(blocks).toEqual([
      { kind: 'h1', text: '源流考' },
      { kind: 'p', text: '陈氏序', align: 'center' },
      { kind: 'p', text: '续行正文。', noIndent: true },
    ]);
    expect(articleBlocksToHtml(blocks)).toContain('style="text-align: center"');
    expect(articleBlocksToHtml(blocks)).toContain('data-cont="1"');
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
    expect(indexPage!.indexRows![0].pageRef).toBe(result.length);
    expect(result[0].tocEntries![0].pageNo).toBe(2);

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
          { title: '谱系表', sectionLabel: '谱系', pageNo: 5, level: 2 },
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
        eyebrowTitle: '谱系',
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
    expect(shifted.map((p) => p.pageNo)).toEqual([1, 2, 121, 122, 123, 6]);
    expect(shifted[2].tocEntries!.map((e) => e.pageNo)).toEqual([122, 123]);
    expect(shifted[4].indexRows![0].pageRef).toBe(123);
  });
});
