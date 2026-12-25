import { describe, expect, it } from 'vitest';
import type { BookLayoutConfig, BookRecord, CompiledPage } from '../types';
import {
  calcVerticalFontSize,
  computePageContentBox,
  resolvePageChromeGeometry,
  resolvePageChromeSpec,
} from './banxinChromeModel';

const BOOK: BookRecord = {
  id: 'b1',
  projectId: 'p1',
  bookName: '毛台陈氏宗谱',
  headerName: '陈氏宗谱',
  volumeNo: '卷一',
  hallName: '颍川堂',
} as BookRecord;

const MODERN_LAYOUT: BookLayoutConfig = {
  paperSize: 'k16_185x260',
  bindingStyle: 'hardcover',
  lineageStyle: 'modern_double',
  fontFamily: 'song',
  density: 'standard',
  pageNumberStyle: 'arabic',
  headerStyle: 'style_1',
  borderStyle: 'double',
  fishtailStyle: 'black',
  showHeaderName: true,
  showHallName: true,
};

const ARTICLE_PAGE: CompiledPage = {
  pageNo: 7,
  type: 'article',
  sectionCode: 'body',
  headerTitle: '陈氏宗谱',
  hallName: '颍川堂',
  title: '源流考',
  eyebrowTitle: '卷首',
  banxinTitle: '源流考',
};

describe('banxinChromeModel', () => {
  it('resolves modern spread left-macro vs right-detail navigation (ADR-0114)', () => {
    const left = resolvePageChromeSpec({
      page: ARTICLE_PAGE,
      book: BOOK,
      layout: MODERN_LAYOUT,
      banxinSide: 'left',
    });
    expect(left.variant).toBe('modern_banxin');
    expect(left.banxinLayout).toBe('standard');
    expect(left.isSplitTongzi).toBe(false);
    expect(left.railOnLeft).toBe(true);
    expect(left.middleVolumeNo).toBe('卷一');
    expect(left.middleBodyText).toBe('卷首');
    expect(left.pageCode).toBe('7');
    expect(left.headerNameText).toBe('陈氏宗谱');
    expect(left.hallNameText).toBe('颍川堂');

    const right = resolvePageChromeSpec({
      page: ARTICLE_PAGE,
      book: BOOK,
      layout: MODERN_LAYOUT,
      banxinSide: 'right',
    });
    expect(right.railOnLeft).toBe(false);
    expect(right.middleVolumeNo).toBe('');
    expect(right.middleBodyText).toBe('源流考');
  });

  it('shows fine-grained location on spread left page for lineage_table, lineage_tree, and lineage_index (ADR-0114 Rev 2026-12-24)', () => {
    const tableLeft = resolvePageChromeSpec({
      page: {
        pageNo: 21,
        type: 'lineage_table',
        sectionCode: 'lineage',
        headerTitle: '桐梓毛台陈氏家谱',
        eyebrowTitle: '陈国世系',
        banxinTitle: '陈国世系',
        hallName: '聚兴堂',
        title: '陈国世系 · 世系表',
        lineageEntries: [
          { id: '1', name: '跃', generation: 11, summaryText: '', childrenNames: [] },
          { id: '2', name: '湣', generation: 14, summaryText: '', childrenNames: [] },
        ],
      },
      book: { ...BOOK, volumeNo: '' },
      layout: MODERN_LAYOUT,
      banxinSide: 'left',
    });
    expect(tableLeft.middleBodyText).toBe('陈国世系·十一至十四世');

    const treeLeft = resolvePageChromeSpec({
      page: {
        pageNo: 11,
        type: 'lineage_tree',
        sectionCode: 'lineage',
        headerTitle: '桐梓毛台陈氏家谱',
        eyebrowTitle: '陈国世系',
        banxinTitle: '陈国世系',
        hallName: '聚兴堂',
        title: '陈国世系 · 吊线图',
        treePersons: [
          { id: '1', name: '箕', generation: 1, fatherId: null },
          { id: '9', name: '昌', generation: 9, fatherId: '1' },
        ],
      },
      book: { ...BOOK, volumeNo: '' },
      layout: { ...MODERN_LAYOUT, headerStyle: 'style_3' },
      banxinSide: 'left',
    });
    expect(treeLeft.middleCombinedText).toBe('陈国世系·一至九世');

    const indexLeft = resolvePageChromeSpec({
      page: {
        pageNo: 5,
        type: 'lineage_index',
        sectionCode: 'lineage',
        headerTitle: '桐梓毛台陈氏家谱',
        eyebrowTitle: '索引',
        banxinTitle: '索引',
        hallName: '聚兴堂',
        title: '族丁检索表',
        indexRows: [
          { name: '王启元', generation: 5, fatherName: '肖云', pageRef: 6 },
          { name: '陈箕', generation: 1, fatherName: '—', pageRef: 6 },
        ],
      },
      book: { ...BOOK, volumeNo: '' },
      layout: MODERN_LAYOUT,
      banxinSide: 'left',
    });
    expect(indexLeft.middleBodyText).toBe('索引·四画至七画');
  });

  it('resolves classical style_2 double black fishtail and borderless style_3 specs cleanly (ADR-0126)', () => {
    const classical = resolvePageChromeSpec({
      page: ARTICLE_PAGE,
      book: BOOK,
      layout: {
        ...MODERN_LAYOUT,
        bindingStyle: 'thread',
        lineageStyle: 'euler',
        headerStyle: 'style_2',
        pageNumberStyle: 'chinese',
        showHallName: false,
      },
      banxinSide: 'left',
    });
    expect(classical.variant).toBe('classical_banxin');
    expect(classical.banxinLayout).toBe('double_black_fishtail');
    expect(classical.isWhiteFishtail).toBe(false);
    expect(classical.hallNameText).toBe('');
    expect(classical.pageCode).toBe('〇〇七');
    expect(classical.middleCombinedText).toBe('卷一·卷首·源流考');

    const borderless = resolvePageChromeSpec({
      page: ARTICLE_PAGE,
      book: BOOK,
      layout: { ...MODERN_LAYOUT, headerStyle: 'style_3' },
      banxinSide: 'left',
    });
    expect(borderless.variant).toBe('borderless_header');
    expect(borderless.pageNumberLabel).toBe('7');

    const tocPage: CompiledPage = {
      ...ARTICLE_PAGE,
      pageNo: 1,
      type: 'toc',
      sectionCode: 'toc',
      eyebrowTitle: '目录',
      chapterTitle: '总目',
      banxinTitle: '目录',
      title: '谱书总目',
    };
    const tocClassical = resolvePageChromeSpec({
      page: tocPage,
      book: BOOK,
      layout: { ...MODERN_LAYOUT, lineageStyle: 'euler', headerStyle: 'style_1' },
      banxinSide: 'left',
    });
    expect(tocClassical.middleBodyText).toBe('');
    expect(tocClassical.rightNavTitle).toBe('');

    const tocBorderless = resolvePageChromeSpec({
      page: tocPage,
      book: BOOK,
      layout: { ...MODERN_LAYOUT, headerStyle: 'style_3' },
      banxinSide: 'left',
    });
    expect(tocBorderless.middleBodyText).toBe('');
    expect(tocBorderless.rightNavTitle).toBe('');
  });

  it('resolves tongzi outer split and tongzi_center inner-spine split specs (ADR-0126)', () => {
    const tongziLeft = resolvePageChromeSpec({
      page: ARTICLE_PAGE,
      book: BOOK,
      layout: { ...MODERN_LAYOUT, headerStyle: 'tongzi' },
      banxinSide: 'left',
    });
    expect(tongziLeft.banxinLayout).toBe('tongzi_outer');
    expect(tongziLeft.isSplitTongzi).toBe(true);
    expect(tongziLeft.effectiveBanxinSide).toBe('left');
    expect(tongziLeft.railOnLeft).toBe(true);

    const centerLeft = resolvePageChromeSpec({
      page: ARTICLE_PAGE,
      book: BOOK,
      layout: { ...MODERN_LAYOUT, headerStyle: 'tongzi_center' },
      banxinSide: 'left',
    });
    expect(centerLeft.banxinLayout).toBe('tongzi_center');
    expect(centerLeft.isSplitTongzi).toBe(true);
    // 左页中缝在内侧右缘，右页中缝在内侧左缘，拼合为完整版心
    expect(centerLeft.effectiveBanxinSide).toBe('right');
    expect(centerLeft.railOnLeft).toBe(false);
    expect(centerLeft.middleVolumeNo).toBe('卷一');

    const centerRight = resolvePageChromeSpec({
      page: ARTICLE_PAGE,
      book: BOOK,
      layout: { ...MODERN_LAYOUT, headerStyle: 'tongzi_center' },
      banxinSide: 'right',
    });
    expect(centerRight.effectiveBanxinSide).toBe('left');
    expect(centerRight.railOnLeft).toBe(true);
    expect(centerRight.middleBodyText).toBe('源流考');
  });

  it('resolves classical_3 slanted black bar banxin and none header styles (ADR-0132)', () => {
    const c3Right = resolvePageChromeSpec({
      page: ARTICLE_PAGE,
      book: BOOK,
      layout: {
        ...MODERN_LAYOUT,
        bindingStyle: 'thread',
        lineageStyle: 'euler',
        headerStyle: 'classical_3',
        fishtailStyle: 'white',
      },
      banxinSide: 'right',
    });
    expect(c3Right.variant).toBe('classical_banxin');
    expect(c3Right.banxinLayout).toBe('classical_3');
    expect(c3Right.isSplitTongzi).toBe(false);
    expect(c3Right.isWhiteFishtail).toBe(false);
    expect(c3Right.effectiveBanxinSide).toBe('right');
    expect(c3Right.railOnLeft).toBe(false);

    // Even under thread binding, headerStyle: 'none' MUST NOT force banxin chrome
    const noneThread = resolvePageChromeSpec({
      page: ARTICLE_PAGE,
      book: BOOK,
      layout: {
        ...MODERN_LAYOUT,
        bindingStyle: 'thread',
        lineageStyle: 'euler',
        headerStyle: 'none',
        borderStyle: 'none',
      },
      banxinSide: 'left',
    });
    expect(noneThread.variant).toBe('none');
    expect(noneThread.headerStyle).toBe('none');
  });

  it('resolves lightweight article-overlay chrome specs pinned on left without jitter', () => {
    const editorTongziCenter = resolvePageChromeSpec({
      pageNo: 3,
      bookName: '毛台陈氏宗谱',
      volumeNo: '卷一',
      articleTitle: '重修谱序',
      hallName: '颍川堂',
      layout: {
        ...MODERN_LAYOUT,
        headerStyle: 'tongzi_center',
        pageNumberStyle: 'chinese',
      },
      banxinSide: 'left',
      mirrorCenterTongzi: false,
    });
    expect(editorTongziCenter.banxinLayout).toBe('tongzi_center');
    expect(editorTongziCenter.isSplitTongzi).toBe(true);
    expect(editorTongziCenter.railOnLeft).toBe(true);
    expect(editorTongziCenter.pageCode).toBe('〇〇三');
    expect(editorTongziCenter.middleCombinedText).toBe('卷一·重修谱序');
  });

  it('computes unified physical geometry for banxin, style_3, and none matching computePageContentBox', () => {
    const pxPerMm = 96 / 25.4;
    const widthPx = Math.round(210 * pxPerMm);
    const heightPx = Math.round(285 * pxPerMm);

    const style3Geom = resolvePageChromeGeometry({
      layout: { ...MODERN_LAYOUT, headerStyle: 'style_3', borderStyle: 'double' },
      widthPx,
      heightPx,
      pxPerMm,
      banxinSide: 'left',
    });
    expect(style3Geom.railWidthPx).toBe(0);
    expect(style3Geom.style3).not.toBeNull();
    expect(style3Geom.style3!.frameInsetPx).toBe(Math.round(pxPerMm * 4.5));
    expect(style3Geom.contentBox).toEqual(
      computePageContentBox(
        widthPx,
        heightPx,
        { ...MODERN_LAYOUT, headerStyle: 'style_3', borderStyle: 'double' },
        pxPerMm,
        'left',
      ),
    );

    const tongziCenterSpread = resolvePageChromeGeometry({
      layout: { ...MODERN_LAYOUT, headerStyle: 'tongzi_center' },
      widthPx,
      heightPx,
      pxPerMm,
      banxinSide: 'left',
    });
    expect(tongziCenterSpread.railOnLeft).toBe(false);
    expect(tongziCenterSpread.railRect?.x).toBeGreaterThan(widthPx / 2);

    const tongziCenterEditor = resolvePageChromeGeometry({
      layout: { ...MODERN_LAYOUT, headerStyle: 'tongzi_center' },
      widthPx,
      heightPx,
      pxPerMm,
      banxinSide: 'left',
      mirrorCenterTongzi: false,
    });
    expect(tongziCenterEditor.railOnLeft).toBe(true);
    expect(tongziCenterEditor.railRect?.x).toBeLessThan(widthPx / 2);
  });

  it('shrinks vertical font size smoothly within min/max bounds', () => {
    expect(calcVerticalFontSize('陈氏宗谱', 18, 18, 175)).toBe(18);
    expect(calcVerticalFontSize('桐梓毛台陈氏大宗族谱重修总谱', 18, 18, 120, 9)).toBe(9);
  });

  it('shows only windowRangeTitle in banxin middle rail for euler register pages', () => {
    const eulerPage: CompiledPage = {
      pageNo: 51,
      type: 'lineage_table',
      sectionCode: 'lineage',
      headerTitle: '桐梓毛台陈氏家谱',
      eyebrowTitle: '叔达公至元佐公世系',
      hallName: '聚兴堂',
      banxinTitle: '叔达公至元佐公世系',
      title: '叔达公至元佐公世系 · 世系表',
      lineageStyle: 'euler',
      eulerGridPage: {
        windowIndex: 0,
        windowPageIndex: 0,
        startGen: 78,
        endGen: 82,
        tierCount: 5,
        showTierPlaques: true,
        columnsPerPage: 16,
        charsPerColumn: 9,
        windowRangeTitle: '叔达派下七十八至八十二世',
        tiers: [],
      },
    };
    const spec = resolvePageChromeSpec({
      page: eulerPage,
      book: {
        ...BOOK,
        volumeNo: '全卷',
        layoutConfig: {
          ...MODERN_LAYOUT,
          bindingStyle: 'thread',
          lineageStyle: 'euler',
          headerStyle: 'style_1',
        },
      },
      layout: {
        ...MODERN_LAYOUT,
        bindingStyle: 'thread',
        lineageStyle: 'euler',
        headerStyle: 'style_1',
      },
      banxinSide: 'right',
    });
    expect(spec.middleBodyText).toBe('叔达派下七十八至八十二世');
    expect(spec.middleBodyText).not.toContain('叔达公至元佐公世系');
  });
});
