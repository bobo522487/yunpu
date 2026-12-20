import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_BOOK_LAYOUT, createEmptyBookSections } from '@yunpu/shared';
import type { BookRecord } from '../types';
import { BookLayoutStep } from './BookLayoutStep';
import { BookLayoutSettingsPanel } from './BookLayoutSettingsPanel';
import { CompiledPageRenderer } from './CompiledPageRenderer';
import { generatePersonBiography } from '../../lineage/domain/personBiographyGenerator';
import { buildLineageGraphIndex } from '../../lineage/domain/lineageGraphIndex';
import type { PersonDto } from '../../lineage/api';
import {
  BOOK_STYLE_PRESETS,
  resolveBookLayoutOptions,
  resolveGenerationsForTreeStyle,
} from '../domain/bookLayoutPresets';
import {
  BOOK_TEMPLATE_SAMPLES,
  getTemplateSamplesForStyle,
} from '../domain/bookTemplateSamples';

function makeBook(overrides?: Partial<BookRecord>): BookRecord {
  return {
    id: 'book-1',
    projectId: 'proj-1',
    folderId: null,
    seq: 1,
    bookName: '毛台陈氏宗谱',
    headerName: '陈氏宗谱',
    hallName: '颍川堂',
    volumeNo: '卷一',
    editor: '陈主编',
    compilationDate: '2026年',
    sections: createEmptyBookSections(),
    layoutConfig: { ...DEFAULT_BOOK_LAYOUT },
    version: 1,
    createdAt: '2026-12-17T00:00:00Z',
    updatedAt: '2026-12-17T00:00:00Z',
    ...overrides,
  };
}

describe('BookLayoutStep (ADR-0109 / ADR-0110)', () => {
  it('renders 3-column workbench: presets on left, 5-tab detail settings in middle, and light dual-page book spread on right (ADR-0124 / ADR-0125)', () => {
    const html = renderToStaticMarkup(
      React.createElement(BookLayoutStep, {
        book: makeBook(),
        onLayoutPatch: vi.fn(),
        onUpdateHeaderName: vi.fn(),
      }),
    );

    // Left: 3 presets
    expect(html).toContain('data-testid="book-layout-preset-column"');
    expect(html).toContain('版式选择');
    expect(html).toContain('欧式');
    expect(html).toContain('苏式');
    expect(html).toContain('现代书籍');

    // Middle: 5-tab detail settings ordered as 通用 / 页眉 / 检索表 / 谱系 / 行传 (ADR-0126)
    expect(html).toContain('data-testid="book-layout-detail-column"');
    expect(html).toContain('data-testid="book-layout-minimal-settings"');
    const tabGeneralIdx = html.indexOf('data-testid="layout-detail-tab-general"');
    const tabHeaderIdx = html.indexOf('data-testid="layout-detail-tab-header"');
    const tabIndexIdx = html.indexOf('data-testid="layout-detail-tab-index"');
    const tabLineageIdx = html.indexOf('data-testid="layout-detail-tab-lineage"');
    const tabBioIdx = html.indexOf('data-testid="layout-detail-tab-biography"');
    expect(tabGeneralIdx).toBeGreaterThan(-1);
    expect(tabHeaderIdx).toBeGreaterThan(tabGeneralIdx);
    expect(tabIndexIdx).toBeGreaterThan(tabHeaderIdx);
    expect(tabLineageIdx).toBeGreaterThan(tabIndexIdx);
    expect(tabBioIdx).toBeGreaterThan(tabLineageIdx);
    expect(html).toContain('>页眉<');
    expect(html).not.toContain('>谱眉<');
    expect(html).not.toContain('aria-label="装订方式"');
    expect(html).not.toContain('aria-label="开本方向"');
    expect(html).not.toContain('aria-label="装订尺寸"');

    // Tab labels renamed: 谱系 -> 吊线图, 行传 -> 谱系表
    expect(html).toContain('>吊线图<');
    expect(html).toContain('>谱系表<');
    expect(html).not.toContain('>行传<');

    // Default active tab is「吊线图」with direction + variant dropdown + 5-8 gen options (no 谱系表/照片)
    expect(html).toContain('显示吊线图');
    expect(html).toContain('吊线图样式');
    expect(html).toContain('data-testid="lineage-tree-direction-group"');
    expect(html).toContain('data-testid="lineage-tree-variant-select"');
    expect(html).toContain('吊线图世数');
    expect(html).toContain('五世');
    expect(html).toContain('六世');
    expect(html).not.toContain('显示谱系表');
    expect(html).not.toContain('显示照片');

    // Right: minimal「版式范例」dual-page spread with floating flip arrows & single-line preset description (ADR-0126)
    expect(html).toContain('data-testid="book-layout-preview-column"');
    expect(html).toContain('data-testid="book-layout-dual-spread"');
    expect(html).toContain('版式范例');
    expect(html).toContain('data-testid="preview-spread-prev-left"');
    expect(html).toContain('data-testid="preview-spread-next-right"');
    expect(html).toContain('data-testid="preview-preset-description"');
    expect(html).not.toContain('data-testid="preview-spread-tab-toc_index"');
    expect(html).not.toContain('aria-label="放大双页预览"');
  });

  it('renders 页眉 tab with all 7 header styles including 古典三 and 无样式 in approved order (ADR-0126 / ADR-0132)', () => {
    const headerHtml = renderToStaticMarkup(
      React.createElement(BookLayoutSettingsPanel, {
        book: makeBook(),
        activeTab: 'header',
        onTabChange: vi.fn(),
        onLayoutPatch: vi.fn(),
      }),
    );
    expect(headerHtml).toContain('data-testid="layout-panel-header"');
    expect(headerHtml).toContain('页眉样式');
    const orderedIds = [
      'header-style-opt-style_1',
      'header-style-opt-style_2',
      'header-style-opt-classical_3',
      'header-style-opt-tongzi',
      'header-style-opt-tongzi_center',
      'header-style-opt-style_3',
      'header-style-opt-none',
    ];
    let prevPos = -1;
    for (const id of orderedIds) {
      const pos = headerHtml.indexOf(`data-testid="${id}"`);
      expect(pos, `missing ${id}`).toBeGreaterThan(prevPos);
      prevPos = pos;
    }
    expect(headerHtml).toContain('古典一');
    expect(headerHtml).toContain('古典二');
    expect(headerHtml).toContain('古典三');
    expect(headerHtml).toContain('筒子页');
    expect(headerHtml).toContain('筒子页-居中');
    expect(headerHtml).toContain('现代单线');
    expect(headerHtml).toContain('无样式');
  });

  it('renders 通用 and 检索表 detail tabs with script conversion, 9-style generation border picker, and 3/4/5 index columns (ADR-0125)', () => {
    const generalHtml = renderToStaticMarkup(
      React.createElement(BookLayoutSettingsPanel, {
        book: makeBook(),
        activeTab: 'general',
        onTabChange: vi.fn(),
        onLayoutPatch: vi.fn(),
      }),
    );
    expect(generalHtml).toContain('data-testid="layout-panel-general"');
    expect(generalHtml).toContain('简繁转换');
    expect(generalHtml).toContain('不转换');
    expect(generalHtml).toContain('全部简体');
    expect(generalHtml).toContain('全部繁体');
    expect(generalHtml).toContain('data-testid="generation-title-border-picker"');
    expect(generalHtml).toContain('data-testid="page-border-style-group"');
    expect(generalHtml).toContain('目录样式');
    expect(generalHtml).toContain('页码样式');

    const indexHtml = renderToStaticMarkup(
      React.createElement(BookLayoutSettingsPanel, {
        book: makeBook(),
        activeTab: 'index',
        onTabChange: vi.fn(),
        onLayoutPatch: vi.fn(),
      }),
    );
    expect(indexHtml).toContain('data-testid="layout-panel-index"');
    expect(indexHtml).toContain('显示检索表');
    expect(indexHtml).toContain('检索表样式');
    expect(indexHtml).toContain('三列');
    expect(indexHtml).toContain('四列');
    expect(indexHtml).toContain('五列');
  });

  it('maps template sample images for euler (6), su (1), and modern_double (3)', () => {
    expect(BOOK_TEMPLATE_SAMPLES.euler).toHaveLength(6);
    expect(getTemplateSamplesForStyle('su')[0]?.src).toBe(
      '/images/book-samples/su-01.svg',
    );
    const modernSamples = getTemplateSamplesForStyle('modern_double');
    expect(modernSamples).toHaveLength(3);
    expect(modernSamples.map((s) => s.src)).toEqual([
      '/images/book-samples/modern-01.svg',
      '/images/book-samples/modern-02.svg',
      '/images/book-samples/modern-03.svg',
    ]);
  });
});

describe('bookLayoutPresets & biography formatting (ADR-0109)', () => {
  it('provides distinct defaults for euler, su, and modern_double presets', () => {
    expect(BOOK_STYLE_PRESETS.map((p) => p.id)).toEqual([
      'euler',
      'su',
      'modern_double',
    ]);
    const modern = resolveBookLayoutOptions({
      ...DEFAULT_BOOK_LAYOUT,
      ...BOOK_STYLE_PRESETS[2].layoutPatch,
    });
    expect(modern.openDirection).toBe('left');
    expect(modern.tocStyle).toBe('horizontal');
    expect(modern.headerStyle).toBe('style_1');
    expect(modern.indexTableColumns).toBe(4);
    expect(modern.lineageTreeStyle).toBe('horizontal');
    expect(modern.lineageTreeVariant).toBe('style_1');
    expect(modern.lineageTreeGenerations).toBe(6);
    expect(modern.photoDisplayMode).toBe('standalone');
  });

  it('enforces 5-8 generation bounds per diaoxian direction and variant (ADR-0124)', () => {
    expect(resolveGenerationsForTreeStyle('vertical', 'style_1', 8)).toBe(5);
    expect(resolveGenerationsForTreeStyle('vertical', 'style_2', 6)).toBe(6);
    expect(resolveGenerationsForTreeStyle('horizontal', 'style_1', 8)).toBe(8);
    expect(resolveGenerationsForTreeStyle('horizontal', 'style_3', 8)).toBe(5);
    expect(resolveGenerationsForTreeStyle('horizontal', 'style_3', 6)).toBe(6);
  });


  it('applies birthDateFormat, deathDateFormat, and punctuation rules in generatePersonBiography', () => {
    const p1 = {
      id: 'p-1',
      projectId: 'proj-1',
      lineageId: 'lin-1',
      displayName: '陈文祥',
      sex: 'male',
      surname: '陈',
      birthYear: 1900,
      deathYear: 1970,
      isLiving: false,
      relationTitle: null,
      biography: null,
      avatarKey: null,
      avatarAssetId: null,
      extras: {},
      events: [],
      attributes: [],
      version: 1,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    } as unknown as PersonDto;
    const graphIndex = buildLineageGraphIndex({ persons: [p1], relations: [] });

    const bio1 = generatePersonBiography(p1, [p1], graphIndex, {
      clanSurname: '陈',
      format: {
        birthDateFormat: 'date_born',
        deathDateFormat: 'zu_date',
        biographyPunctuation: 'punctuation_no_period',
      },
    });
    expect(bio1).toContain('清光绪二十六年（1900）庚子生');
    expect(bio1).toContain('卒1970年');
    expect(bio1.endsWith('。')).toBe(false);

    const bioSpace = generatePersonBiography(p1, [p1], graphIndex, {
      clanSurname: '陈',
      format: {
        birthDateFormat: 'born_date',
        deathDateFormat: 'date_died',
        biographyPunctuation: 'space',
      },
    });
    expect(bioSpace).toContain('生清光绪二十六年（1900）庚子');
    expect(bioSpace).toContain('1970年殁');
    expect(bioSpace).not.toContain('。');
  });
});

describe('CompiledPageRenderer modern book layout (ADR-0112)', () => {
  const modernLayout = {
    ...DEFAULT_BOOK_LAYOUT,
    ...BOOK_STYLE_PRESETS[2].layoutPatch,
  };
  const modernBook = makeBook({
    bookName: '陈氏家谱',
    headerName: '陈氏家谱',
    hallName: '聚兴堂',
    layoutConfig: {
      ...modernLayout,
      publishingMeta: { coverSubtitle: '箕公支系 · 丙午三修' },
    },
  });

  it('renders left-macro / right-detail Songti banxin: left page shows volume+chapter, right page shows article title or generation range', () => {
    const leftHtml = renderToStaticMarkup(
      React.createElement(CompiledPageRenderer, {
        book: modernBook,
        layout: modernBook.layoutConfig,
        banxinSide: 'left',
        page: {
          pageNo: 4,
          type: 'article',
          sectionCode: 'body',
          headerTitle: '陈氏家谱',
          eyebrowTitle: '序言',
          banxinTitle: '清河张氏云岭支系谱序',
          hallName: '聚兴堂',
          contentHtml: '<p>正文内容</p>',
        },
      }),
    );
    expect(leftHtml).toContain('data-banxin-side="left"');
    expect(leftHtml).toContain('卷一');
    expect(leftHtml).toContain('序言');
    expect(leftHtml).not.toContain('箕公支系 · 丙午三修');

    const rightHtml = renderToStaticMarkup(
      React.createElement(CompiledPageRenderer, {
        book: modernBook,
        layout: modernBook.layoutConfig,
        banxinSide: 'right',
        page: {
          pageNo: 5,
          type: 'article',
          sectionCode: 'body',
          headerTitle: '陈氏家谱',
          eyebrowTitle: '序言',
          banxinTitle: '清河张氏云岭支系谱序',
          hallName: '聚兴堂',
          contentHtml: '<p>正文内容</p>',
        },
      }),
    );
    expect(rightHtml).toContain('data-banxin-side="right"');
    expect(rightHtml).toContain('清河张氏云岭支系谱序');
    expect(rightHtml).not.toContain('箕公支系 · 丙午三修');
    expect(rightHtml).toContain('聚兴堂');
  });

  it('renders 4-column stroke+pinyin index, horizontal 6-gen tree, and full-width biography with PN cross-refs', () => {
    const indexHtml = renderToStaticMarkup(
      React.createElement(CompiledPageRenderer, {
        book: modernBook,
        layout: modernBook.layoutConfig,
        banxinSide: 'right',
        page: {
          pageNo: 1,
          type: 'lineage_index',
          sectionCode: 'lineage',
          headerTitle: '陈氏家谱',
          eyebrowTitle: '索引',
          hallName: '聚兴堂',
          title: '索引',
          indexRows: [
            { name: '王启元', generation: 5, fatherName: '肖云', pageRef: 6 },
            { name: '陈箕', generation: 1, fatherName: '—', pageRef: 6 },
          ],
        },
      }),
    );
    expect(indexHtml).toContain('四画');
    expect(indexHtml).toContain('【 W 】');
    expect(indexHtml).toContain('王启元');

    const treeHtml = renderToStaticMarkup(
      React.createElement(CompiledPageRenderer, {
        book: modernBook,
        layout: modernBook.layoutConfig,
        banxinSide: 'right',
        page: {
          pageNo: 5,
          type: 'lineage_tree',
          sectionCode: 'lineage',
          headerTitle: '陈氏家谱',
          eyebrowTitle: '谱系',
          hallName: '聚兴堂',
          title: '陈氏家谱源流',
          treePersons: [
            { id: 'p1', name: '箕', generation: 1, fatherId: null, shixiPageRef: 6 },
            { id: 'p2', name: '法清', generation: 2, fatherId: 'p1', shixiPageRef: 6 },
          ],
        },
      }),
    );
    expect(treeHtml).toContain('一世');
    expect(treeHtml).toContain('六世');
    expect(treeHtml).toContain('data-diaoxian-direction="horizontal"');
    expect(treeHtml).toContain('data-diaoxian-variant="style_1"');
    expect(treeHtml).not.toContain('图6');

    const bioHtml = renderToStaticMarkup(
      React.createElement(CompiledPageRenderer, {
        book: modernBook,
        layout: modernBook.layoutConfig,
        banxinSide: 'left',
        page: {
          pageNo: 6,
          type: 'lineage_table',
          sectionCode: 'lineage',
          headerTitle: '陈氏家谱',
          eyebrowTitle: '谱系',
          hallName: '聚兴堂',
          title: '陈氏家谱源流',
          lineageStyle: 'modern_double',
          lineageEntries: [
            {
              id: 'p1',
              name: '箕',
              generation: 1,
              spousesText: '金氏',
              summaryText: '',
              childrenNames: ['法清'],
              childrenRefs: [{ name: '法清', pageRef: 6 }],
            },
            {
              id: 'p2',
              name: '法清',
              generation: 2,
              fatherName: '箕',
              fatherPageRef: 6,
              summaryText: '',
              childrenNames: [],
            },
          ],
        },
      }),
    );
    expect(bioHtml).toContain('第一世');
    expect(bioHtml).toContain('第二世');
    expect(bioHtml).toContain('金氏');
    expect(bioHtml).toContain('子一');
    expect(bioHtml).toContain('<strong class="font-bold">箕</strong>之子');
    expect(bioHtml).toContain('P6');
  });

  it('renders inline below-name spouse captions without extra lines in horizontal and vertical diaoxian, and renders dynamic spouse fallback in lineage tables (ADR-0118 / ADR-0123 v2)', () => {
    const horizontalTreePage = {
      pageNo: 4,
      type: 'lineage_tree' as const,
      sectionCode: 'lineage' as const,
      headerTitle: '陈氏家谱',
      eyebrowTitle: '谱系',
      hallName: '聚兴堂',
      title: '吊线图',
      treePersons: [
        {
          id: 'p1',
          name: '箕',
          sex: 'male' as const,
          generation: 1,
          fatherId: null,
          spousesText: '李氏、王氏',
          spouses: [
            { prefix: '配', name: '李氏' },
            { prefix: '继配', name: '王氏' },
          ],
        },
        {
          id: 'c1',
          name: '法清',
          sex: 'male' as const,
          generation: 2,
          fatherId: 'p1',
        },
      ],
    };

    const horizontalHtml = renderToStaticMarkup(
      React.createElement(CompiledPageRenderer, {
        book: modernBook,
        layout: { ...modernBook.layoutConfig, showTreeSpouse: true },
        banxinSide: 'right',
        page: horizontalTreePage,
      }),
    );
    expect(horizontalHtml).toContain('data-testid="diaoxian-spouse-caption"');
    expect(horizontalHtml).toContain('font-normal text-[#6b635b]">配</span>');
    expect(horizontalHtml).toContain('font-bold text-[#3a332d]">李氏</span>');
    expect(horizontalHtml).toContain('font-normal text-[#6b635b]">继配</span>');
    expect(horizontalHtml).toContain('font-bold text-[#3a332d]">王氏</span>');
    expect(horizontalHtml).not.toContain('data-testid="diaoxian-spouse-bus"');
    expect(horizontalHtml).not.toContain('data-diaoxian-spouse="true"');

    const verticalTreePage = {
      ...horizontalTreePage,
      treePersons: [
        {
          id: 'p1',
          name: '箕',
          generation: 1,
          fatherId: null,
          spousesText: '王氏',
        },
      ],
    };
    const verticalHiddenHtml = renderToStaticMarkup(
      React.createElement(CompiledPageRenderer, {
        book: modernBook,
        layout: {
          ...modernBook.layoutConfig,
          lineageStyle: 'euler',
          lineageTreeStyle: 'vertical',
          showTreeSpouse: false,
        },
        banxinSide: 'right',
        page: verticalTreePage,
      }),
    );
    expect(verticalHiddenHtml).not.toContain('data-testid="diaoxian-spouse-caption"');
    expect(verticalHiddenHtml).not.toContain('王氏');

    const verticalShownHtml = renderToStaticMarkup(
      React.createElement(CompiledPageRenderer, {
        book: modernBook,
        layout: {
          ...modernBook.layoutConfig,
          lineageStyle: 'euler',
          lineageTreeStyle: 'vertical',
          showTreeSpouse: true,
        },
        banxinSide: 'right',
        page: verticalTreePage,
      }),
    );
    expect(verticalShownHtml).toContain('data-testid="diaoxian-spouse-caption"');
    expect(verticalShownHtml).toContain('>配<');
    expect(verticalShownHtml).toContain('>王氏<');

    const classicalTableHtml = renderToStaticMarkup(
      React.createElement(CompiledPageRenderer, {
        book: modernBook,
        layout: {
          ...modernBook.layoutConfig,
          lineageStyle: 'euler',
          showBiography: false,
        },
        banxinSide: 'left',
        page: {
          pageNo: 7,
          type: 'lineage_table',
          sectionCode: 'lineage',
          headerTitle: '陈氏家谱',
          eyebrowTitle: '谱系',
          hallName: '聚兴堂',
          title: '谱系表',
          lineageStyle: 'euler',
          lineageEntries: [
            {
              id: 'p1',
              name: '箕',
              generation: 1,
              spousesText: '王氏',
              spouseFallbackPrefix: '妻',
              summaryText: '',
              childrenNames: [],
            },
          ],
        },
      }),
    );
    expect(classicalTableHtml).toContain('妻');
    expect(classicalTableHtml).toContain('王氏');
  });

  it('uses hollow red circle only for female nodes, removes duplicate father/children rows when biography exists, bolds names in biography, and splits sons/daughters in fallback (ADR-0119)', () => {
    const genderTreeHtml = renderToStaticMarkup(
      React.createElement(CompiledPageRenderer, {
        book: modernBook,
        layout: modernBook.layoutConfig,
        banxinSide: 'right',
        page: {
          pageNo: 4,
          type: 'lineage_tree',
          sectionCode: 'lineage',
          headerTitle: '陈氏家谱',
          eyebrowTitle: '谱系',
          hallName: '聚兴堂',
          title: '吊线图',
          treePersons: [
            { id: 'p1', name: '世松', sex: 'male', generation: 1, fatherId: null, shixiPageRef: 25 },
            { id: 'p2', name: '兴兰', sex: 'female', generation: 2, fatherId: 'p1', shixiPageRef: 28 },
          ],
        },
      }),
    );
    expect(genderTreeHtml).not.toContain('图25');
    expect(genderTreeHtml).toContain('bg-[#c81e1e]');
    expect(genderTreeHtml).toContain('bg-white border-[1.5px] border-[#c81e1e]');

    const bioDedupHtml = renderToStaticMarkup(
      React.createElement(CompiledPageRenderer, {
        book: modernBook,
        layout: { ...modernBook.layoutConfig, showBiography: true },
        banxinSide: 'left',
        page: {
          pageNo: 25,
          type: 'lineage_table',
          sectionCode: 'lineage',
          headerTitle: '陈氏家谱',
          eyebrowTitle: '谱系',
          hallName: '聚兴堂',
          title: '谱系表',
          lineageStyle: 'modern_double',
          lineageEntries: [
            {
              id: 'p1',
              name: '明远',
              generation: 2,
              fatherName: '世松',
              rank: '长子',
              fatherPageRef: 25,
              summaryText: '世松长子，配王氏，生三子：兴恕、兴明、兴国；一女：兴兰。',
              highlightNames: ['世松', '王氏', '兴恕', '兴明', '兴国', '兴兰'],
              childrenNames: ['兴恕', '兴明', '兴国', '兴兰'],
              childrenRefs: [
                { name: '兴恕', sex: 'male', pageRef: 25 },
                { name: '兴明', sex: 'male', pageRef: 27 },
                { name: '兴国', sex: 'male', pageRef: 28 },
                { name: '兴兰', sex: 'female', pageRef: 28 },
              ],
            },
          ],
        },
      }),
    );
    expect(bioDedupHtml).not.toContain('子四');
    expect(bioDedupHtml).not.toContain('P25');
    expect(bioDedupHtml).toContain('<strong class="font-bold text-[#1c1815]">兴恕</strong>');
    expect(bioDedupHtml).toContain('<strong class="font-bold text-[#1c1815]">兴兰</strong>');

    const fallbackSplitHtml = renderToStaticMarkup(
      React.createElement(CompiledPageRenderer, {
        book: modernBook,
        layout: { ...modernBook.layoutConfig, showBiography: false },
        banxinSide: 'left',
        page: {
          pageNo: 25,
          type: 'lineage_table',
          sectionCode: 'lineage',
          headerTitle: '陈氏家谱',
          eyebrowTitle: '谱系',
          hallName: '聚兴堂',
          title: '谱系表',
          lineageStyle: 'modern_double',
          lineageEntries: [
            {
              id: 'p1',
              name: '明远',
              generation: 2,
              summaryText: '',
              childrenNames: ['兴恕', '兴明', '兴国', '兴兰'],
              childrenRefs: [
                { name: '兴恕', sex: 'male', pageRef: 25 },
                { name: '兴明', sex: 'male', pageRef: 27 },
                { name: '兴国', sex: 'male', pageRef: 28 },
                { name: '兴兰', sex: 'female', pageRef: 28 },
              ],
            },
          ],
        },
      }),
    );
    expect(fallbackSplitHtml).toContain('子三');
    expect(fallbackSplitHtml).toContain('女一');
    expect(fallbackSplitHtml).not.toContain('子四');
  });

  it('renders custom generationTitleBorderStyle and 5-column index table in CompiledPageRenderer (ADR-0125)', () => {
    const bioPlaqueHtml = renderToStaticMarkup(
      React.createElement(CompiledPageRenderer, {
        book: modernBook,
        layout: {
          ...modernBook.layoutConfig,
          generationTitleBorderStyle: 'style_8',
          borderStyle: 'ornate',
        },
        banxinSide: 'left',
        page: {
          pageNo: 6,
          type: 'lineage_table',
          sectionCode: 'lineage',
          headerTitle: '陈氏家谱',
          eyebrowTitle: '谱系',
          hallName: '聚兴堂',
          title: '陈氏家谱源流',
          lineageStyle: 'modern_double',
          lineageEntries: [
            {
              id: 'p1',
              name: '箕',
              generation: 1,
              spousesText: '金氏',
              summaryText: '始迁祖。',
              childrenNames: [],
            },
          ],
        },
      }),
    );
    expect(bioPlaqueHtml).toContain('data-gen-plaque-style="style_8"');

    const index5Html = renderToStaticMarkup(
      React.createElement(CompiledPageRenderer, {
        book: modernBook,
        layout: {
          ...modernBook.layoutConfig,
          indexTableStyle: 'horizontal',
          indexTableColumns: 5,
        },
        banxinSide: 'right',
        page: {
          pageNo: 2,
          type: 'lineage_index',
          sectionCode: 'lineage',
          headerTitle: '陈氏家谱',
          eyebrowTitle: '索引',
          hallName: '聚兴堂',
          title: '索引',
          indexRows: [
            { name: '陈箕', generation: 1, fatherName: '—', pageRef: 6 },
            { name: '王启元', generation: 5, fatherName: '肖云', pageRef: 6 },
          ],
        },
      }),
    );
    expect(index5Html).toContain('data-index-columns="5"');
    expect(index5Html).toContain('data-index-direction="horizontal"');
  });

  it('places 显示谱系表 and 显示照片 in 谱系表 tab, removes 显示传记, and collapses sub-controls when showShixi is false', () => {
    const shixiOnHtml = renderToStaticMarkup(
      React.createElement(BookLayoutSettingsPanel, {
        book: makeBook(),
        activeTab: 'biography',
        onTabChange: vi.fn(),
        onLayoutPatch: vi.fn(),
      }),
    );
    expect(shixiOnHtml).toContain('aria-label="谱系表设置"');
    expect(shixiOnHtml).toContain('显示谱系表');
    expect(shixiOnHtml).toContain('显示照片');
    expect(shixiOnHtml).toContain('手工传记策略');
    expect(shixiOnHtml).toContain('open-biography-template-modal');
    expect(shixiOnHtml).not.toContain('显示传记');

    const shixiOffHtml = renderToStaticMarkup(
      React.createElement(BookLayoutSettingsPanel, {
        book: makeBook({ layoutConfig: { ...DEFAULT_BOOK_LAYOUT, showShixi: false } }),
        activeTab: 'biography',
        onTabChange: vi.fn(),
        onLayoutPatch: vi.fn(),
      }),
    );
    expect(shixiOffHtml).toContain('显示谱系表');
    expect(shixiOffHtml).not.toContain('显示照片');
    expect(shixiOffHtml).not.toContain('手工传记策略');
    expect(shixiOffHtml).not.toContain('open-biography-template-modal');

    // Backward compatibility: legacy showBiography=false is ignored and always resolves to true
    expect(
      resolveBookLayoutOptions({
        ...DEFAULT_BOOK_LAYOUT,
        showBiography: false,
      }).showBiography,
    ).toBe(true);
  });
});
