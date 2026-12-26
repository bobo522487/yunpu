import { describe, expect, it } from 'vitest';
import { DEFAULT_BOOK_LAYOUT } from '@yunpu/shared';
import type {
  BookLayoutConfig,
  CompiledLineageEntry,
  CompiledPage,
} from '../types';
import { ptToPx } from './bookTypesettingSpec';
import { reconcileSpreadTierPlaques } from './bookFlipReaderModel';
import { EULER_CHILDREN_SLOT_TOKEN } from '../../lineage/domain/biography/facts';
import {
  buildEulerRegisterPages,
  buildFallbackEulerGridPage,
  computeEulerPageMetrics,
  computeEulerTypographyPx,
  formatEulerGenerationLabel,
  isReadingStartPageInSpread,
  remapEulerGridPageCrossRefs,
  resolveEulerPageSpreadSide,
} from './eulerRegisterLayout';
import { convertCompiledPageScript } from './bookScriptConverter';
import {
  createDeterministicTextMeasurer,
  mapVerticalRegisterPunctuation,
  REGISTER_FIXED_FONT_SIZE_PT,
  tokenizeVerticalRegisterText,
  VERTICAL_ASCII_HEIGHT_WEIGHT,
  VERTICAL_ASCII_SPACE_WEIGHT,
} from './bookTextMeasurer';
import { paginateArticlePages } from './bookTypesettingEngine';

function makeEulerLayout(
  overrides?: Partial<BookLayoutConfig>,
): BookLayoutConfig {
  return {
    ...DEFAULT_BOOK_LAYOUT,
    lineageStyle: 'euler',
    bindingStyle: 'thread',
    openDirection: 'right',
    paperSize: 'thread_185x290',
    headerStyle: 'style_1',
    lineageTreeGenerations: 5,
    density: 'standard',
    showBiography: true,
    photoDisplayMode: 'inline_euler',
    ...overrides,
  };
}

function makeEntry(
  id: string,
  name: string,
  generation: number,
  summaryText = '',
  extra?: Partial<CompiledLineageEntry>,
): CompiledLineageEntry {
  return {
    id,
    name,
    generation,
    summaryText,
    childrenNames: [],
    ...extra,
  };
}

function collectPersonBodyText(
  pages: ReturnType<typeof buildEulerRegisterPages>['pages'],
  personId: string,
  options?: { excludeOverlapAnchor?: boolean },
): string {
  let out = '';
  for (const p of pages) {
    for (const t of p.eulerGridPage.tiers) {
      for (const f of t.fragments) {
        if (f.personId !== personId) continue;
        if (options?.excludeOverlapAnchor && f.isOverlapAnchor) continue;
        for (const c of f.columns) {
          if (c.isNameColumn || c.isCrossRefColumn) continue;
          out += c.spans.map((s) => s.text).join('');
        }
      }
    }
  }
  return out;
}

describe('eulerRegisterLayout', () => {
  it('formats pure Chinese generation labels without 第', () => {
    expect(formatEulerGenerationLabel(1)).toBe('一世');
    expect(formatEulerGenerationLabel(5)).toBe('五世');
    expect(formatEulerGenerationLabel(10)).toBe('十世');
    expect(formatEulerGenerationLabel(13)).toBe('十三世');
    expect(formatEulerGenerationLabel(17)).toBe('十七世');
    expect(formatEulerGenerationLabel(21)).toBe('二十一世');
  });

  it('resolves spread sides matching buildFlipSpreads parity', () => {
    expect(resolveEulerPageSpreadSide(1, true, 'right')).toBe('right');
    expect(resolveEulerPageSpreadSide(2, true, 'right')).toBe('left');
    expect(resolveEulerPageSpreadSide(3, true, 'right')).toBe('right');
    // Legacy books without cover_inside insert virtual [null, 1], flipping parity
    expect(resolveEulerPageSpreadSide(1, true, 'right', false)).toBe('left');
    expect(resolveEulerPageSpreadSide(2, true, 'right', false)).toBe('right');
    expect(resolveEulerPageSpreadSide(0, false, 'right')).toBe('right');
    expect(resolveEulerPageSpreadSide(1, false, 'right')).toBe('left');
    expect(resolveEulerPageSpreadSide(0, false, 'left')).toBe('left');
    expect(resolveEulerPageSpreadSide(1, false, 'left')).toBe('right');
  });

  it('always renders fixed 5 equal tiers even for a 3-generation family', () => {
    const entries = [
      makeEntry('g1', '聚元', 13, '字怀德，生于光绪二年。'),
      makeEntry('g2', '裕丰', 14, '聚元长子。'),
      makeEntry('g3', '浩文', 15, '裕丰长子。'),
    ];
    const parents = new Map<string, string | null>([
      ['g1', null],
      ['g2', 'g1'],
      ['g3', 'g2'],
    ]);

    const res = buildEulerRegisterPages({
      entries,
      parentByPersonId: parents,
      layout: makeEulerLayout(),
      showBiography: true,
      photoDisplayMode: 'none',
      firstPageNo: 2,
      firstPageIndex: 1,
      startsWithCover: true,
      hasPageTitle: false,
      rootAncestorName: '聚元',
    });

    expect(res.pages).toHaveLength(1);
    const grid = res.pages[0].eulerGridPage;
    expect(grid.tierCount).toBe(5);
    expect(grid.tiers.map((t) => t.chineseLabel)).toEqual([
      '十三世',
      '十四世',
      '十五世',
      '十六世',
      '十七世',
    ]);
    expect(grid.tiers[3].fragments).toHaveLength(0);
    expect(grid.tiers[4].fragments).toHaveLength(0);
    expect(grid.windowRangeTitle).toBe('聚元派下十三至十七世');
  });

  it('aligns father → first child → first grandchild vertically and places sibling branch left of widest descendant', () => {
    const entries = [
      makeEntry('root', '聚元', 13, '始祖生平较短。'),
      makeEntry('c1', '裕丰', 14, '长子生平。'),
      makeEntry(
        'gc1',
        '浩文',
        15,
        '长孙生平非常长长长长长长长长长长长长长长长长长长长长长长长长。',
      ),
      makeEntry('c2', '杰文', 14, '次子生平。'),
    ];
    const parents = new Map<string, string | null>([
      ['root', null],
      ['c1', 'root'],
      ['gc1', 'c1'],
      ['c2', 'root'],
    ]);

    const res = buildEulerRegisterPages({
      entries,
      parentByPersonId: parents,
      layout: makeEulerLayout(),
      showBiography: true,
      photoDisplayMode: 'none',
      firstPageNo: 1,
      firstPageIndex: 0,
      startsWithCover: false,
      hasPageTitle: false,
    });

    expect(res.pages).toHaveLength(1);
    const grid = res.pages[0].eulerGridPage;
    const findFrag = (id: string) =>
      grid.tiers.flatMap((t) => t.fragments).find((f) => f.personId === id)!;

    const rootFrag = findFrag('root');
    const c1Frag = findFrag('c1');
    const gc1Frag = findFrag('gc1');
    const c2Frag = findFrag('c2');

    expect(rootFrag.startCol).toBe(0);
    expect(c1Frag.startCol).toBe(0);
    expect(gc1Frag.startCol).toBe(0);
    expect(c2Frag.startCol).toBeGreaterThanOrEqual(
      Math.max(
        c1Frag.startCol + c1Frag.colSpan,
        gc1Frag.startCol + gc1Frag.colSpan,
      ) + 1,
    );
  });

  it('continues ultra-long biography across 3+ pages with 续 micro-badge, Q7-A plaque omission on left page, and zero text loss', () => {
    const sentence =
      '聚元公生于光绪二年四月初一巳时，历任楼地小学首任校长，为人乐善好施，乡里称贤。';
    const longBio = sentence.repeat(18);
    const entries = [makeEntry('g1', '聚元', 13, longBio)];
    const parents = new Map<string, string | null>([['g1', null]]);
    const layout = makeEulerLayout();

    const res = buildEulerRegisterPages({
      entries,
      parentByPersonId: parents,
      layout,
      showBiography: true,
      photoDisplayMode: 'none',
      firstPageNo: 2,
      firstPageIndex: 1, // right page of spread [1, 2]
      startsWithCover: true,
      hasPageTitle: false,
    });

    expect(res.pages.length).toBeGreaterThanOrEqual(3);
    // Page 0 (spread right, window page 0) shows plaques
    expect(res.pages[0].eulerGridPage.showTierPlaques).toBe(true);
    // Page 1 (spread left continuation) omits plaques and gains wider column budget
    expect(res.pages[1].eulerGridPage.showTierPlaques).toBe(false);
    expect(res.pages[1].eulerGridPage.columnsPerPage).toBeGreaterThan(
      res.pages[0].eulerGridPage.columnsPerPage,
    );
    // Page 2 (next spread right) restores plaques
    expect(res.pages[2].eulerGridPage.showTierPlaques).toBe(true);

    // First column of continuation page carries 续 badge and reduces capacity by 1
    const contFrag = res.pages[1].eulerGridPage.tiers[0].fragments[0];
    expect(contFrag.isContinuation).toBe(true);
    expect(contFrag.columns[0].isContinuationStart).toBe(true);
    const firstContChars = contFrag.columns[0].spans
      .map((s) => s.text)
      .join('').length;
    expect(firstContChars).toBeLessThanOrEqual(
      res.pages[1].eulerGridPage.charsPerColumn - 1,
    );

    // Zero text loss across all pages
    expect(collectPersonBodyText(res.pages, 'g1')).toBe(longBio);
  });

  it('never splits inline_euler avatar across page boundaries and keeps vertical spine aligned', () => {
    const layout = makeEulerLayout({ photoDisplayMode: 'inline_euler' });
    const metrics = computeEulerPageMetrics(layout, false);
    const bioFiller = '甲'.repeat(
      metrics.charsPerColumn * (metrics.colsWithPlaque - 3),
    );
    const entries = [
      makeEntry('r', '始祖', 1, '首代简介。'),
      makeEntry('b1', '长房', 2, bioFiller),
      makeEntry('b2', '二房', 2, '二房带头像。', {
        avatarUrl: 'https://example.com/b2.jpg',
      }),
      makeEntry('b2c', '二房长子', 3, '二房长子随父齐头。'),
    ];
    const parents = new Map<string, string | null>([
      ['r', null],
      ['b1', 'r'],
      ['b2', 'r'],
      ['b2c', 'b2'],
    ]);

    const res = buildEulerRegisterPages({
      entries,
      parentByPersonId: parents,
      layout,
      showBiography: true,
      photoDisplayMode: 'inline_euler',
      firstPageNo: 1,
      firstPageIndex: 0,
      startsWithCover: false,
      hasPageTitle: false,
    });

    const b2Pages = res.pages
      .map((p, idx) => ({
        idx,
        frag: p.eulerGridPage.tiers
          .flatMap((t) => t.fragments)
          .find((f) => f.personId === 'b2'),
      }))
      .filter((x) => Boolean(x.frag));

    expect(b2Pages.length).toBeGreaterThan(0);
    // Avatar stays intact on b2's first page
    const firstB2 = b2Pages[0].frag!;
    expect(firstB2.avatar).toBeDefined();
    expect(firstB2.avatar?.colSpan).toBe(metrics.avatarColSpan);
    // First child aligns with father b2 on that exact page
    const b2cFrag = res.pages[b2Pages[0].idx].eulerGridPage.tiers
      .flatMap((t) => t.fragments)
      .find((f) => f.personId === 'b2c');
    expect(b2cFrag?.startCol).toBe(firstB2.startCol);
  });

  it('creates overlap window (五世一提) for >5 generations with bidirectional 上承/下接 and remaps refs', () => {
    const entries = [
      makeEntry('g1', '一祖', 1, '一世传。'),
      makeEntry('g2', '二祖', 2, '二世传。'),
      makeEntry('g3', '三祖', 3, '三世传。'),
      makeEntry('g4', '四祖', 4, '四世传。'),
      makeEntry('g5', '五祖', 5, '五世完整传记。'),
      makeEntry('g6', '六祖', 6, '六世传。'),
    ];
    const parents = new Map<string, string | null>([
      ['g1', null],
      ['g2', 'g1'],
      ['g3', 'g2'],
      ['g4', 'g3'],
      ['g5', 'g4'],
      ['g6', 'g5'],
    ]);

    const res = buildEulerRegisterPages({
      entries,
      parentByPersonId: parents,
      layout: makeEulerLayout(),
      showBiography: true,
      photoDisplayMode: 'none',
      firstPageNo: 10,
      firstPageIndex: 0,
      startsWithCover: false,
      hasPageTitle: false,
    });

    expect(res.pages).toHaveLength(2);
    expect(res.pages[0].eulerGridPage.startGen).toBe(1);
    expect(res.pages[0].eulerGridPage.endGen).toBe(5);
    expect(res.pages[1].eulerGridPage.startGen).toBe(5);
    expect(res.pages[1].eulerGridPage.endGen).toBe(9);

    // Primary page of g5 is window 0 page (10), NOT overlap window page (11)
    expect(res.primaryPageByPersonId.get('g5')).toBe(10);

    const w0g5 = res.pages[0].eulerGridPage.tiers[4].fragments[0];
    expect(w0g5.continuationToPageRef).toBe(11);
    expect(w0g5.columns.some((c) => c.spans.some((s) => s.text === '下接第11页'))).toBe(true);

    const w1g5 = res.pages[1].eulerGridPage.tiers[0].fragments[0];
    expect(w1g5.isOverlapAnchor).toBe(true);
    expect(w1g5.continuationFromPageRef).toBe(10);
    expect(w1g5.columns.some((c) => c.spans.some((s) => s.text === '上承第10页'))).toBe(true);
    // Overlap anchor does NOT duplicate full biography
    expect(
      w1g5.columns
        .filter((c) => !c.isNameColumn && !c.isCrossRefColumn)
        .length,
    ).toBe(0);

    // Remap cross-references
    const remappedW0 = remapEulerGridPageCrossRefs(
      res.pages[0].eulerGridPage,
      (n) => n + 5,
    );
    const remappedW1 = remapEulerGridPageCrossRefs(
      res.pages[1].eulerGridPage,
      (n) => n + 5,
    );
    expect(remappedW0.tiers[4].fragments[0].continuationToPageRef).toBe(16);
    expect(
      remappedW0.tiers[4].fragments[0].columns.some((c) =>
        c.spans.some((s) => s.text === '下接第16页'),
      ),
    ).toBe(true);
    expect(remappedW1.tiers[0].fragments[0].continuationFromPageRef).toBe(15);
    expect(
      remappedW1.tiers[0].fragments[0].columns.some((c) =>
        c.spans.some((s) => s.text === '上承第15页'),
      ),
    ).toBe(true);
  });

  it('preserves BiographyTemplate punctuation, newlines, and bold spans verbatim', () => {
    const entries = [
      makeEntry('g1', '聚元', 1, '字怀德，生于光绪二年。\n配招氏。', {
        summaryRuns: [
          { text: '字怀德，生于光绪二年。\n配', bold: false },
          { text: '招氏', bold: true },
          { text: '。', bold: false },
        ],
        highlightNames: ['招氏'],
      }),
    ];
    const res = buildEulerRegisterPages({
      entries,
      parentByPersonId: new Map([['g1', null]]),
      layout: makeEulerLayout(),
      showBiography: true,
      photoDisplayMode: 'none',
      firstPageNo: 1,
      firstPageIndex: 0,
      startsWithCover: false,
      hasPageTitle: false,
    });

    const bodyCols = res.pages[0].eulerGridPage.tiers[0].fragments[0].columns.filter(
      (c) => !c.isNameColumn && !c.isCrossRefColumn,
    );
    expect(bodyCols.length).toBeGreaterThanOrEqual(2);
    // Punctuation preserved verbatim
    expect(bodyCols[0].spans.map((s) => s.text).join('')).toContain('，');
    // Line break started a fresh column for 配招氏。
    const lastCol = bodyCols[bodyCols.length - 1];
    const spouseColText = lastCol.spans.map((s) => s.text).join('');
    expect(spouseColText).toBe('配招氏。');
    expect(lastCol.spans.find((s) => s.text === '招氏')?.bold).toBe(true);
  });

  it('builds fallback eulerGridPage for legacy snapshots without eulerGridPage', () => {
    const layout = makeEulerLayout();
    const fallback = buildFallbackEulerGridPage(
      [
        {
          id: 'legacy-1',
          name: '始祖',
          generation: 13,
          hasRenderedBio: true,
          bioSpans: [{ text: '旧版快照生平。', bold: false }],
          spouseFallback: null,
        },
      ],
      13,
      5,
      layout,
      false,
    );
    expect(fallback.tierCount).toBe(5);
    expect(fallback.continuationBadgeLabel).toBe('续');
    expect(fallback.tiers.map((t) => t.chineseLabel)).toEqual([
      '十三世',
      '十四世',
      '十五世',
      '十六世',
      '十七世',
    ]);
    const text = fallback.tiers[0].fragments[0].columns
      .filter((c) => !c.isNameColumn)
      .flatMap((c) => c.spans.map((s) => s.text))
      .join('');
    expect(text).toBe('旧版快照生平。');
  });

  it('converts eulerGridPage text including continuationBadgeLabel via convertCompiledPageScript', () => {
    const res = buildEulerRegisterPages({
      entries: [makeEntry('g1', '聚元', 13, '历任校长。')],
      parentByPersonId: new Map([['g1', null]]),
      layout: makeEulerLayout(),
      showBiography: true,
      photoDisplayMode: 'none',
      firstPageNo: 1,
      firstPageIndex: 0,
      startsWithCover: false,
      hasPageTitle: false,
      rootAncestorName: '聚元',
    });
    const page: CompiledPage = {
      pageNo: 1,
      type: 'lineage_table',
      sectionCode: 'lineage',
      headerTitle: '宗谱',
      eyebrowTitle: '世系',
      hallName: '百忍堂',
      lineageEntries: res.pages[0].entries,
      eulerGridPage: res.pages[0].eulerGridPage,
      lineageStyle: 'euler',
    };
    const converted = convertCompiledPageScript(page, (s) =>
      s
        .replaceAll('续', '續')
        .replaceAll('历', '歷')
        .replaceAll('聚元', '聚圓'),
    );
    expect(converted.eulerGridPage?.continuationBadgeLabel).toBe('續');
    expect(converted.eulerGridPage?.windowRangeTitle).toContain('聚圓');
    const bodyText = converted.eulerGridPage?.tiers[0].fragments[0].columns
      .filter((c) => !c.isNameColumn)
      .flatMap((c) => c.spans.map((sp) => sp.text))
      .join('');
    expect(bodyText).toContain('歷任');
  });

  it('does not re-slice lineage_table pages that already carry eulerGridPage in paginateArticlePages', () => {
    const layout = makeEulerLayout();
    const res = buildEulerRegisterPages({
      entries: [
        makeEntry('g1', '聚元', 13, '长传。'.repeat(20)),
        makeEntry('g2', '裕丰', 14, '次传。'.repeat(20)),
      ],
      parentByPersonId: new Map([
        ['g1', null],
        ['g2', 'g1'],
      ]),
      layout,
      showBiography: true,
      photoDisplayMode: 'none',
      firstPageNo: 1,
      firstPageIndex: 0,
      startsWithCover: false,
      hasPageTitle: false,
    });
    const inputPages: CompiledPage[] = res.pages.map((p, idx) => ({
      pageNo: idx + 1,
      type: 'lineage_table',
      sectionCode: 'lineage',
      headerTitle: '宗谱',
      eyebrowTitle: '世系',
      hallName: '百忍堂',
      lineageEntries: p.entries,
      eulerGridPage: p.eulerGridPage,
      lineageStyle: 'euler',
    }));
    const out = paginateArticlePages(
      createDeterministicTextMeasurer(),
      inputPages,
      layout,
      740,
      1160,
      4,
    );
    expect(out).toHaveLength(inputPages.length);
    expect(out[0].eulerGridPage).toBe(inputPages[0].eulerGridPage);
  });

  it('fixes register body, name, heading, and plaque sizes to 12pt (小四) while inheriting fontFamily and lineHeight', () => {
    for (const pt of [10.5, 14, 18]) {
      const layout = makeEulerLayout({
        proseTypography: {
          body: { fontFamily: 'kai', fontSizePt: pt },
          h1: { fontFamily: 'zhaohua', fontSizePt: 22 },
          h2: { fontFamily: 'zhaohua', fontSizePt: 16 },
          h3: { fontFamily: 'kinghwa', fontSizePt: 15 },
          lineHeight: 1.5,
        },
      });
      const expectedPx = ptToPx(REGISTER_FIXED_FONT_SIZE_PT, 4);
      const typo = computeEulerTypographyPx(layout, 4);
      expect(REGISTER_FIXED_FONT_SIZE_PT).toBe(12);
      expect(typo.bioFontPx).toBe(expectedPx);
      expect(typo.refFontPx).toBe(expectedPx);
      expect(typo.nameFontPx).toBe(expectedPx);
      expect(typo.bodyFontFamily).toContain('LXGW WenKai');
      expect(typo.nameFontFamily).toContain('KingHwa');

      const metrics = computeEulerPageMetrics(layout, false, 4);
      expect(metrics.bioFontPx).toBe(expectedPx);
      const usedH = metrics.charsPerColumn * typo.stepY + typo.tierVertPadPx * 2;
      expect(usedH).toBeLessThanOrEqual(metrics.tierH);
    }
  });

  it('rotates ASCII digits, letters, and symbols 90deg clockwise with 0.56 height weight (GB/T 15835)', () => {
    expect(tokenizeVerticalRegisterText('享年70岁')).toEqual([
      { text: '享', sideways: false, weight: 1 },
      { text: '年', sideways: false, weight: 1 },
      { text: '7', sideways: true, weight: VERTICAL_ASCII_HEIGHT_WEIGHT },
      { text: '0', sideways: true, weight: VERTICAL_ASCII_HEIGHT_WEIGHT },
      { text: '岁', sideways: false, weight: 1 },
    ]);
    expect(tokenizeVerticalRegisterText('(1189) ')).toEqual([
      { text: '(', sideways: true, weight: VERTICAL_ASCII_HEIGHT_WEIGHT },
      { text: '1', sideways: true, weight: VERTICAL_ASCII_HEIGHT_WEIGHT },
      { text: '1', sideways: true, weight: VERTICAL_ASCII_HEIGHT_WEIGHT },
      { text: '8', sideways: true, weight: VERTICAL_ASCII_HEIGHT_WEIGHT },
      { text: '9', sideways: true, weight: VERTICAL_ASCII_HEIGHT_WEIGHT },
      { text: ')', sideways: true, weight: VERTICAL_ASCII_HEIGHT_WEIGHT },
      { text: ' ', sideways: true, weight: VERTICAL_ASCII_SPACE_WEIGHT },
    ]);
    expect(mapVerticalRegisterPunctuation('宋淳熙(1189)《谱》')).toBe(
      '宋淳熙(1189)︽谱︾',
    );
    expect(mapVerticalRegisterPunctuation('（注）')).toBe('︵注︶');

    const res = buildEulerRegisterPages({
      entries: [makeEntry('g1', '聚元', 1, '宋淳熙(1189)享年70岁。')],
      parentByPersonId: new Map([['g1', null]]),
      layout: makeEulerLayout(),
      showBiography: true,
      photoDisplayMode: 'none',
      firstPageNo: 1,
      firstPageIndex: 0,
      startsWithCover: false,
      hasPageTitle: false,
    });
    const bodyText = res.pages[0].eulerGridPage.tiers[0].fragments[0].columns
      .filter((c) => !c.isNameColumn && !c.isCrossRefColumn)
      .flatMap((c) => c.spans.map((s) => s.text))
      .join('');
    expect(bodyText).toContain('(1189)');
    expect(bodyText).toContain('70');
  });

  it('preserves ASCII parentheses while mapping CJK brackets and packs rotated ASCII tightly', () => {
    const layout = makeEulerLayout();
    const res = buildEulerRegisterPages({
      entries: [makeEntry('g1', '聚元', 1, '宋淳熙(1189) 丁未六月廿四殁。')],
      parentByPersonId: new Map([['g1', null]]),
      layout,
      showBiography: true,
      photoDisplayMode: 'none',
      firstPageNo: 1,
      firstPageIndex: 0,
      startsWithCover: false,
      hasPageTitle: false,
    });
    const bodyCols = res.pages[0].eulerGridPage.tiers[0].fragments[0].columns.filter(
      (c) => !c.isNameColumn && !c.isCrossRefColumn,
    );
    const allBodyText = bodyCols
      .flatMap((c) => c.spans.map((s) => s.text))
      .join('');
    expect(allBodyText).toContain('(1189)');
    // Verify 0.56 ASCII height weight packs more raw chars than plain charsPerColumn
    const metrics = computeEulerPageMetrics(layout, false, 4);
    const col0Text = bodyCols[0].spans.map((s) => s.text).join('');
    expect(col0Text.length).toBeGreaterThan(metrics.charsPerColumn);
  });

  it('omits tier plaques on second-read page for modern left-opening spreads as well (ADR-0186 Rev 2026-12-25)', () => {
    expect(isReadingStartPageInSpread(1, true, true)).toBe(true);
    expect(isReadingStartPageInSpread(2, true, true)).toBe(false);
    expect(resolveEulerPageSpreadSide(1, true, 'left', true)).toBe('left');
    expect(resolveEulerPageSpreadSide(2, true, 'left', true)).toBe('right');

    const sentence =
      '聚元公生于光绪二年四月初一巳时，历任楼地小学首任校长，为人乐善好施，乡里称贤。';
    const res = buildEulerRegisterPages({
      entries: [makeEntry('g1', '聚元', 13, sentence.repeat(18))],
      parentByPersonId: new Map([['g1', null]]),
      layout: makeEulerLayout({ openDirection: 'left' }),
      showBiography: true,
      photoDisplayMode: 'none',
      firstPageNo: 2,
      firstPageIndex: 1, // left (reading-start) page of spread [1, 2]
      startsWithCover: true,
      hasPageTitle: false,
    });

    expect(res.pages.length).toBeGreaterThanOrEqual(3);
    // Page 0 (spread left, reading-start) shows plaques
    expect(res.pages[0].eulerGridPage.showTierPlaques).toBe(true);
    // Page 1 (spread right, second-read continuation) omits plaques
    expect(res.pages[1].eulerGridPage.showTierPlaques).toBe(false);
    // Page 2 (next spread left, reading-start) restores plaques
    expect(res.pages[2].eulerGridPage.showTierPlaques).toBe(true);
  });

  it('reconcileSpreadTierPlaques enforces reading-start-only plaques on same-generation spreads and keeps both when generations differ', () => {
    const pages = [
      { pageNo: 1, type: 'cover', title: '封面' },
      { pageNo: 2, type: 'cover_inside', title: '封二' },
      { pageNo: 3, type: 'title_page', title: '扉页' },
      // Spread [3, 4]: same generations [1,2,3,4,5] -> index 3 (reading-start) true, index 4 (second-read) false
      {
        pageNo: 4,
        type: 'lineage_tree',
        title: '世系图',
        treeGenerations: [1, 2, 3, 4, 5],
        showTierPlaques: false, // deliberately wrong before reconciliation
      },
      {
        pageNo: 5,
        type: 'lineage_tree',
        title: '世系图',
        treeGenerations: [1, 2, 3, 4, 5],
        showTierPlaques: true, // deliberately wrong before reconciliation
      },
      // Spread [5, 6]: different generations [1..5] vs [5..9] -> both true
      {
        pageNo: 6,
        type: 'lineage_tree',
        title: '世系图',
        treeGenerations: [1, 2, 3, 4, 5],
        showTierPlaques: true,
      },
      {
        pageNo: 7,
        type: 'lineage_tree',
        title: '世系图',
        treeGenerations: [5, 6, 7, 8, 9],
        showTierPlaques: false,
      },
    ] as unknown as CompiledPage[];

    const fixed = reconcileSpreadTierPlaques(pages);
    expect(fixed[3]?.showTierPlaques).toBe(true);
    expect(fixed[4]?.showTierPlaques).toBe(false);
    expect(fixed[5]?.showTierPlaques).toBe(true);
    expect(fixed[6]?.showTierPlaques).toBe(true);
  });

  it('lays out Euler multi-child dedicated columns with group headers, aligned bottom reserve, page badges, and remap support', () => {
    const layout = makeEulerLayout();
    const entries: CompiledLineageEntry[] = [
      {
        id: 'f1',
        name: '晓文',
        generation: 15,
        summaryText: `高中毕业\n${EULER_CHILDREN_SLOT_TOKEN}`,
        childrenNames: ['瑾秋', '瑾明', '瑾良', '瑾英'],
        childrenRefs: [
          { id: 'c1', name: '瑾秋', sex: 'male' },
          { id: 'c2', name: '瑾明', sex: 'male' },
          { id: 'c3', name: '瑾良', sex: 'male' },
          { id: 'c4', name: '瑾英', sex: 'female' },
        ],
        eulerChildrenConfig: { leadPrefix: '生', suffixTemplate: '[页$page]' },
      },
      makeEntry('c1', '瑾秋', 16, '长子简传。'),
      makeEntry('c2', '瑾明', 16, '次子简传。'),
      makeEntry('c3', '瑾良', 16, '三子简传。'),
      makeEntry('c4', '瑾英', 16, '长女简传。'),
    ];
    const parents = new Map<string, string | null>([
      ['f1', null],
      ['c1', 'f1'],
      ['c2', 'f1'],
      ['c3', 'f1'],
      ['c4', 'f1'],
    ]);
    const res = buildEulerRegisterPages({
      entries,
      parentByPersonId: parents,
      layout,
      showBiography: true,
      photoDisplayMode: 'none',
      firstPageNo: 6,
      firstPageIndex: 1,
      startsWithCover: true,
      hasPageTitle: false,
    });
    const allCols = res.pages.flatMap((p) =>
      p.eulerGridPage.tiers.flatMap((t) =>
        t.fragments
          .filter((f) => f.personId === 'f1')
          .flatMap((f) => f.columns),
      ),
    );
    const childCols = allCols.filter((c) => c.childColumn);
    expect(childCols).toHaveLength(4);
    expect(childCols[0]?.childColumn?.groupHeader).toBe('生子三');
    expect(childCols[1]?.childColumn?.groupHeader).toBeUndefined();
    expect(childCols[2]?.childColumn?.groupHeader).toBeUndefined();
    expect(childCols[3]?.childColumn?.groupHeader).toBe('生女一');
    const sharedReserve = childCols[0]?.childColumn?.reserveBottomUnits;
    expect(childCols.every((c) => c.childColumn?.reserveBottomUnits === sharedReserve)).toBe(true);
    expect(childCols[0]?.childColumn?.pageBadgeText).toBe('页6');

    const remapped = remapEulerGridPageCrossRefs(
      res.pages[0].eulerGridPage,
      (oldNo) => oldNo + 10,
    );
    const remappedChild = remapped.tiers
      .flatMap((t) => t.fragments)
      .flatMap((f) => f.columns)
      .find((c) => c.childColumn?.childPersonId === 'c1');
    expect(remappedChild?.childColumn?.childPageRef).toBe(16);
    expect(remappedChild?.childColumn?.pageBadgeText).toBe('页16');

    // 恒等映射不克隆 fragment
    const identityRemapped = remapEulerGridPageCrossRefs(
      res.pages[0].eulerGridPage,
      (oldNo) => oldNo,
    );
    expect(identityRemapped.tiers[0].fragments[0]).toBe(
      res.pages[0].eulerGridPage.tiers[0].fragments[0],
    );

    // 无模板预置徽章在重排时不丢失
    const manualGrid = structuredClone(res.pages[0].eulerGridPage);
    const manualCol = manualGrid.tiers
      .flatMap((t) => t.fragments)
      .flatMap((f) => f.columns)
      .find((c) => c.childColumn?.childPersonId === 'c1')!;
    delete manualCol.childColumn!.pageSuffixTemplate;
    manualCol.childColumn!.pageBadgeText = '旧6';
    const manualRemapped = remapEulerGridPageCrossRefs(manualGrid, (n) => n + 2);
    const afterManual = manualRemapped.tiers
      .flatMap((t) => t.fragments)
      .flatMap((f) => f.columns)
      .find((c) => c.childColumn?.childPersonId === 'c1')!;
    expect(afterManual.childColumn?.pageBadgeText).toBe('旧6');
    expect(afterManual.childColumn?.childPageRef).toBe(8);

    // convertCompiledPageScript 覆盖 childColumn 全部可见字段
    const childPage: CompiledPage = {
      pageNo: 6,
      type: 'lineage_table',
      sectionCode: 'lineage',
      headerTitle: '宗谱',
      eyebrowTitle: '世系',
      hallName: '百忍堂',
      lineageEntries: res.pages[0].entries,
      eulerGridPage: res.pages[0].eulerGridPage,
      lineageStyle: 'euler',
    };
    const converted = convertCompiledPageScript(childPage, (s) =>
      s.replaceAll('页', '頁').replaceAll('瑾', '瑜'),
    );
    const convertedChild = converted.eulerGridPage?.tiers
      .flatMap((t) => t.fragments)
      .flatMap((f) => f.columns)
      .find((c) => c.childColumn?.childPersonId === 'c1')?.childColumn;
    expect(convertedChild?.childName).toBe('瑜秋');
    expect(convertedChild?.pageBadgeText).toBe('頁6');
  });

  it('reserves multi-char height for unbracketed $page suffix and strips dangling punct on empty childrenRefs', () => {
    const layout = makeEulerLayout();
    const res = buildEulerRegisterPages({
      entries: [
        {
          id: 'f1',
          name: '晓文',
          generation: 15,
          summaryText: `生于民国，${EULER_CHILDREN_SLOT_TOKEN}`,
          childrenNames: [],
          childrenRefs: [],
        },
        {
          id: 'f2',
          name: '晓武',
          generation: 15,
          summaryText: `高中毕业\n${EULER_CHILDREN_SLOT_TOKEN}`,
          childrenNames: ['瑾秋'],
          childrenRefs: [{ id: 'c1', name: '瑾秋', sex: 'male' }],
          eulerChildrenConfig: { leadPrefix: '生', suffixTemplate: '（见$page页）' },
        },
        makeEntry('c1', '瑾秋', 16, '长子。'),
      ],
      parentByPersonId: new Map([
        ['f1', null],
        ['f2', null],
        ['c1', 'f2'],
      ]),
      layout,
      showBiography: true,
      photoDisplayMode: 'none',
      firstPageNo: 6,
      firstPageIndex: 1,
      startsWithCover: true,
      hasPageTitle: false,
    });
    const f1Text = res.pages
      .flatMap((p) => p.eulerGridPage.tiers)
      .flatMap((t) => t.fragments)
      .filter((f) => f.personId === 'f1')
      .flatMap((f) => f.columns)
      .filter((c) => !c.isNameColumn)
      .flatMap((c) => c.spans.map((s) => s.text))
      .join('');
    expect(f1Text).toBe('生于民国');
    const f2Child = res.pages
      .flatMap((p) => p.eulerGridPage.tiers)
      .flatMap((t) => t.fragments)
      .filter((f) => f.personId === 'f2')
      .flatMap((f) => f.columns)
      .find((c) => c.childColumn)?.childColumn;
    expect(f2Child?.reserveBottomUnits).toBe(2 + 6);
    expect(f2Child?.pageSuffixText).toBe('（见6页）');
  });

  it('builds horizontal 5-tier Euler register grids with left-to-right cells, continuation badges, and cross-window refs (ADR-0192)', () => {
    const layout = makeEulerLayout({
      lineageStyle: 'modern_double',
      registerStyle: 'euler_grid',
      registerDirection: 'horizontal',
      lineageTreeGenerations: 5,
    });
    const entries = [
      makeEntry('g1', '明远', 1, '第一世始迁祖，生于明洪武年间，性情温厚，勤于耕读，传家有法。'.repeat(4)),
      makeEntry('g2', '建国', 2, '明远长子，承父业，兴修水利，惠及乡里。'),
      makeEntry('g3', '文博', 3, '建国长子。'),
      makeEntry('g4', '致远', 4, '文博长子。'),
      makeEntry('g5', '天赐', 5, '致远长子，有后。'),
      makeEntry('g6', '承德', 6, '天赐长子，开启下一五世窗。'),
    ];
    const parents = new Map<string, string | null>([
      ['g1', null],
      ['g2', 'g1'],
      ['g3', 'g2'],
      ['g4', 'g3'],
      ['g5', 'g4'],
      ['g6', 'g5'],
    ]);
    const res = buildEulerRegisterPages({
      entries,
      parentByPersonId: parents,
      layout,
      showBiography: true,
      photoDisplayMode: 'none',
      firstPageNo: 5,
      firstPageIndex: 1,
      startsWithCover: true,
      hasPageTitle: false,
      direction: 'horizontal',
    });
    expect(res.pages.length).toBeGreaterThanOrEqual(2);
    expect(res.pages[0].eulerGridPage.direction).toBe('horizontal');
    expect(res.pages[0].eulerGridPage.tiers).toHaveLength(5);

    const g1Frag = res.pages[0].eulerGridPage.tiers[0].fragments.find(
      (f) => f.personId === 'g1',
    )!;
    const g2Frag = res.pages[0].eulerGridPage.tiers[1].fragments.find(
      (f) => f.personId === 'g2',
    )!;
    expect(g1Frag.startCol).toBe(0);
    expect(g2Frag.startCol).toBe(0);
    expect(g1Frag.columns[0].horizontalLines?.[0]?.isNameLine).toBe(true);
    expect(g1Frag.columns[0].horizontalLines?.[0]?.spans[0]?.text).toBe('明远');

    // 第 5 世 g5 应有「下接第X页」，第 2 窗首世 g5 应有「上承第Y页」
    const g5FirstText = res.pages
      .flatMap((p) => p.eulerGridPage.tiers)
      .flatMap((t) => t.fragments)
      .filter((f) => f.personId === 'g5' && !f.isOverlapAnchor)
      .flatMap((f) => f.columns)
      .flatMap((c) => c.horizontalLines ?? [])
      .map((l) => l.spans.map((s) => s.text).join(''))
      .join('|');
    expect(g5FirstText).toMatch(/下接第\d+页/);

    const g5OverlapText = res.pages
      .flatMap((p) => p.eulerGridPage.tiers)
      .flatMap((t) => t.fragments)
      .filter((f) => f.personId === 'g5' && f.isOverlapAnchor)
      .flatMap((f) => f.columns)
      .flatMap((c) => c.horizontalLines ?? [])
      .map((l) => l.spans.map((s) => s.text).join(''))
      .join('|');
    expect(g5OverlapText).toMatch(/上承第\d+页/);
  });
});
