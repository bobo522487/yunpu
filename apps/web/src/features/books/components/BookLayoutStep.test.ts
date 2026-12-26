import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_BOOK_LAYOUT, createEmptyBookSections } from '@yunpu/shared';
import type { BookLayoutConfig, BookRecord } from '../types';
import { BookLayoutStep } from './BookLayoutStep';
import { BookLayoutSettingsPanel, HEADER_STYLE_OPTIONS } from './BookLayoutSettingsPanel';
import { CompiledPageRenderer } from './CompiledPageRenderer';
import { generatePersonBiography } from '../../lineage/domain/personBiographyGenerator';
import { buildLineageGraphIndex } from '../../lineage/domain/lineageGraphIndex';
import type { PersonDto } from '../../lineage/api';
import { EULER_CHILDREN_SLOT_TOKEN } from '../../lineage/domain/biography/facts';
import { buildEulerRegisterPages } from '../domain/eulerRegisterLayout';
import {
  BOOK_STYLE_PRESETS,
  resolveBookLayoutOptions,
  resolveBookStylePresetId,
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
  it('renders compact 2-column workbench: 3 preset tabs + 4 detail tabs (通用/页眉/世系图/世系表) on left and live dual-page spread on right (ADR-0157)', () => {
    const html = renderToStaticMarkup(
      React.createElement(BookLayoutStep, {
        book: makeBook(),
        onLayoutPatch: vi.fn(),
        onUpdateHeaderName: vi.fn(),
      }),
    );

    // Preset card grid (现代 / 欧式 / 苏式) + 4 grouped cards: 样式设置 / 字体设置 / 世系设置 / 行传设置 (ADR-0168)
    expect(html).toContain('data-testid="book-layout-detail-column"');
    expect(html).toContain('data-testid="book-layout-minimal-settings"');
    expect(html).toContain('data-testid="layout-preset-row"');
    expect(html).toContain('欧式');
    const grpGeneralIdx = html.indexOf('data-testid="layout-panel-general"');
    const grpStyleIdx = html.indexOf('data-testid="layout-panel-style"');
    const grpLineageIdx = html.indexOf('data-testid="layout-panel-lineage"');
    const grpBioIdx = html.indexOf('data-testid="layout-panel-biography"');
    expect(grpGeneralIdx).toBeGreaterThan(-1);
    expect(grpStyleIdx).toBeGreaterThan(grpGeneralIdx);
    expect(grpLineageIdx).toBeGreaterThan(grpStyleIdx);
    expect(grpBioIdx).toBeGreaterThan(grpLineageIdx);
    expect(html).toContain('>样式设置<');
    expect(html).toContain('>字体设置<');
    expect(html).toContain('>世系设置<');
    expect(html).toContain('>行传设置<');

    // Single-row text items & switches inside 世系图 / 世系表（ADR-0193 收口重复排向开关）
    expect(html).toContain('显示世系图');
    expect(html).not.toContain('data-testid="lineage-tree-direction-group"');
    expect(html).toContain('data-testid="lineage-tree-variant-select"');
    expect(html).toContain('每页世数');
    expect(html).toContain('五世');
    expect(html).toContain('显示世系表');

    // Right: minimal「版式范例」dual-page spread with floating flip arrows & single-line preset description
    expect(html).toContain('data-testid="book-layout-preview-column"');
    expect(html).toContain('data-testid="book-layout-dual-spread"');
    expect(html).toContain('版式范例');
    expect(html).toContain('data-testid="preview-spread-prev-left"');
    expect(html).toContain('data-testid="preview-spread-next-right"');
    expect(html).toContain('data-testid="preview-preset-description"');
  });

  it('renders 5-row 页眉/边框 controls inside 样式设置 (页眉样式 + 显示堂号 + 世数边框 + 页面边框 + 页码样式) with all 7 header styles in approved order (ADR-0157/ADR-0168)', () => {
    const headerHtml = renderToStaticMarkup(
      React.createElement(BookLayoutSettingsPanel, {
        book: makeBook(),
        activeTab: 'header',
        onTabChange: vi.fn(),
        onLayoutPatch: vi.fn(),
      }),
    );
    expect(headerHtml).toContain('data-testid="layout-panel-general"');
    expect(headerHtml).toContain('页眉样式');
    expect(headerHtml).toContain('data-testid="header-style-group"');
    expect(headerHtml).toContain('显示堂号');
    expect(headerHtml).toContain('data-testid="header-show-hall-switch"');
    expect(headerHtml).toContain('data-testid="generation-title-border-picker"');
    expect(headerHtml).toContain('data-testid="page-border-style-group"');
    expect(headerHtml).toContain('data-testid="page-number-style-group"');
    expect(headerHtml).toContain('页码样式');
    expect(HEADER_STYLE_OPTIONS.map((o) => o.value)).toEqual([
      'style_1',
      'style_2',
      'classical_3',
      'tongzi',
      'tongzi_center',
      'style_3',
      'none',
    ]);
  });

  it('renders 样式设置 (with 起始页码, without duplicate 卷号), 字体设置 (正文/标题1-3/行距), and 检索表 sub-group inside 行传设置 (ADR-0168)', () => {
    const html = renderToStaticMarkup(
      React.createElement(BookLayoutSettingsPanel, {
        book: makeBook(),
        volumeNo: '卷一',
        onVolumeNoChange: vi.fn(),
        onLayoutPatch: vi.fn(),
      }),
    );
    expect(html).toContain('data-testid="layout-panel-general"');
    expect(html).toContain('data-testid="binding-style-group"');
    expect(html).toContain('线装');
    expect(html).not.toContain('简装');
    expect(html).not.toContain('data-testid="open-direction-group"');
    expect(html).not.toContain('翻阅方向');
    expect(html).not.toContain('>右翻<');
    expect(html).not.toContain('>左翻<');
    expect(html).toContain('data-testid="paper-size-group"');
    expect(html).toContain('简繁转换');
    expect(html).not.toContain('data-testid="all-content-direction-group"');
    expect(html).not.toContain('data-testid="toc-style-group"');
    expect(html).not.toContain('data-testid="article-direction-group"');
    expect(html).not.toContain('data-testid="layout-volume-no-row"');
    expect(html).toContain('data-testid="layout-start-page-no-row"');

    expect(html).toContain('data-testid="layout-panel-style"');
    expect(html).toContain('data-testid="prose-typo-body"');
    expect(html).toContain('data-testid="prose-typo-h1"');
    expect(html).toContain('data-testid="prose-typo-h2"');
    expect(html).toContain('data-testid="prose-typo-h3"');
    expect(html).toContain('data-testid="prose-line-height-group"');

    expect(html).toContain('data-testid="layout-panel-index"');
    expect(html).toContain('显示检索表');
    expect(html).not.toContain('data-testid="index-table-style-group"');
    expect(html).toContain('显示列数');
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
  it('provides 5 canonical 4-char presets with aligned directions and open directions (ADR-0193)', () => {
    expect(BOOK_STYLE_PRESETS.map((p) => p.id)).toEqual([
      'modern_horizontal',
      'euler_vertical',
      'euler_horizontal',
      'su_vertical',
      'su_horizontal',
    ]);
    expect(BOOK_STYLE_PRESETS.map((p) => p.name)).toEqual([
      '现代横排',
      '欧式竖排',
      '欧式横排',
      '苏式竖排',
      '苏式横排',
    ]);
    const modernPreset = BOOK_STYLE_PRESETS.find((p) => p.id === 'modern_horizontal')!;
    const modern = resolveBookLayoutOptions({
      ...DEFAULT_BOOK_LAYOUT,
      ...modernPreset.layoutPatch,
    });
    expect(modern.openDirection).toBe('left');
    expect(modern.tocStyle).toBe('horizontal');
    expect(modern.headerStyle).toBe('style_1');
    expect(modern.indexTableColumns).toBe(4);
    expect(modern.lineageTreeStyle).toBe('horizontal');
    expect(modern.lineageTreeVariant).toBe('style_1');
    expect(modern.lineageTreeGenerations).toBe(6);
    expect(modern.photoDisplayMode).toBe('standalone');

    // resolveBookStylePresetId 无损映射全部 5 套预设与 DEFAULT_BOOK_LAYOUT
    for (const preset of BOOK_STYLE_PRESETS) {
      expect(
        resolveBookStylePresetId({
          ...DEFAULT_BOOK_LAYOUT,
          ...preset.layoutPatch,
        }),
      ).toBe(preset.id);
    }
    expect(resolveBookStylePresetId(DEFAULT_BOOK_LAYOUT)).toBe('euler_vertical');
  });

  it('enforces 5-8 generation bounds per diaoxian direction and variant (ADR-0124 / ADR-0125 Rev 2026-12-24)', () => {
    expect(resolveGenerationsForTreeStyle('vertical', 'style_1', 7)).toBe(7);
    expect(resolveGenerationsForTreeStyle('vertical', 'style_1', 8)).toBe(8);
    expect(resolveGenerationsForTreeStyle('vertical', 'style_2', 8)).toBe(8);
    expect(resolveGenerationsForTreeStyle('vertical', 'style_3', 8)).toBe(8);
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
    expect(bio1).toContain('1900年生');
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
    expect(bioSpace).toContain('生1900年');
    expect(bioSpace).toContain('1970年殁');
    expect(bioSpace).not.toContain('。');
  });
});

describe('CompiledPageRenderer modern book layout (ADR-0112)', () => {
  const modernLayout = {
    ...DEFAULT_BOOK_LAYOUT,
    ...BOOK_STYLE_PRESETS.find((p) => p.id === 'modern_horizontal')!.layoutPatch,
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
          eyebrowTitle: '世系',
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
          eyebrowTitle: '世系',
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
    expect(bioHtml).toContain('data-register-variant="modern_horizontal_table"');
    expect(bioHtml).toContain('data-gen-plaque-style="none"');
    expect(bioHtml).toContain('父亲<br/>谱名');
    expect(bioHtml).toContain('本世<br/>谱名');
    expect(bioHtml).toContain('行传');
    expect(bioHtml).toContain('<strong class="font-bold">箕</strong>之子');
    expect(bioHtml).toContain('data-inline-page-ref="1"');
    expect(bioHtml).toContain('P6');
  });

  it('renders inline below-name spouse captions without extra lines in horizontal and vertical diaoxian, and renders dynamic spouse fallback in lineage tables (ADR-0118 / ADR-0123 v2)', () => {
    const horizontalTreePage = {
      pageNo: 4,
      type: 'lineage_tree' as const,
      sectionCode: 'lineage' as const,
      headerTitle: '陈氏家谱',
      eyebrowTitle: '世系',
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
          eyebrowTitle: '世系',
          hallName: '聚兴堂',
          title: '世系表',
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
          eyebrowTitle: '世系',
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
          eyebrowTitle: '世系',
          hallName: '聚兴堂',
          title: '世系表',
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
          eyebrowTitle: '世系',
          hallName: '聚兴堂',
          title: '世系表',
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
          eyebrowTitle: '世系',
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

  it('places 显示世系表 and 显示照片 in 世系表 tab, removes 显示传记, and collapses sub-controls when showShixi is false', () => {
    const shixiOnHtml = renderToStaticMarkup(
      React.createElement(BookLayoutSettingsPanel, {
        book: makeBook(),
        activeTab: 'biography',
        onTabChange: vi.fn(),
        onLayoutPatch: vi.fn(),
      }),
    );
    expect(shixiOnHtml).toContain('aria-label="行传设置"');
    expect(shixiOnHtml).toContain('显示世系表');
    expect(shixiOnHtml).toContain('显示照片');
    expect(shixiOnHtml).toContain('手工传记');
    expect(shixiOnHtml).toContain('open-biography-template-modal');
    expect(shixiOnHtml).toContain('行传自定义');
    expect(shixiOnHtml).not.toContain('行传模板');
    expect(shixiOnHtml).toContain('biography-punctuation-group');
    expect(shixiOnHtml).toContain('行传断句符号');
    expect(shixiOnHtml).toContain('children-punctuation-group');
    expect(shixiOnHtml).toContain('生子断句符号');
    expect(shixiOnHtml).not.toContain('显示传记');

    const shixiOffHtml = renderToStaticMarkup(
      React.createElement(BookLayoutSettingsPanel, {
        book: makeBook({ layoutConfig: { ...DEFAULT_BOOK_LAYOUT, showShixi: false } }),
        activeTab: 'biography',
        onTabChange: vi.fn(),
        onLayoutPatch: vi.fn(),
      }),
    );
    expect(shixiOffHtml).toContain('显示世系表');
    expect(shixiOffHtml).not.toContain('显示照片');
    expect(shixiOffHtml).not.toContain('手工传记');
    expect(shixiOffHtml).not.toContain('open-biography-template-modal');
    expect(shixiOffHtml).not.toContain('biography-punctuation-group');
    expect(shixiOffHtml).not.toContain('children-punctuation-group');

    // Backward compatibility: legacy showBiography=false is ignored and always resolves to true
    expect(
      resolveBookLayoutOptions({
        ...DEFAULT_BOOK_LAYOUT,
        showBiography: false,
      }).showBiography,
    ).toBe(true);
  });

  it('omits in-page <h2> titles for lineage_table, lineage_tree, and lineage_index when headerStyle !== none, and keeps them under none', () => {
    const lineagePages = [
      {
        pageNo: 5,
        type: 'lineage_index' as const,
        sectionCode: 'lineage' as const,
        headerTitle: '陈氏家谱',
        eyebrowTitle: '索引',
        hallName: '聚兴堂',
        title: '族丁检索表',
        indexRows: [{ name: '陈箕', generation: 1, fatherName: '—', pageRef: 8 }],
      },
      {
        pageNo: 6,
        type: 'lineage_tree' as const,
        sectionCode: 'lineage' as const,
        headerTitle: '陈氏家谱',
        eyebrowTitle: '陈国世系',
        hallName: '聚兴堂',
        title: '陈国世系 · 吊线图',
        treePersons: [{ id: 'p1', name: '箕', sex: 'male' as const, generation: 1, fatherId: null }],
      },
      {
        pageNo: 8,
        type: 'lineage_table' as const,
        sectionCode: 'lineage' as const,
        headerTitle: '陈氏家谱',
        eyebrowTitle: '陈国世系',
        hallName: '聚兴堂',
        title: '陈国世系 · 世系表',
        lineageEntries: [
          { id: 'p1', name: '跃', generation: 11, summaryText: '', childrenNames: [] },
        ],
      },
    ];

    for (const page of lineagePages) {
      for (const layout of [
        { ...DEFAULT_BOOK_LAYOUT, lineageStyle: 'modern_double' as const, headerStyle: 'style_1' as const, lineageTreeStyle: 'horizontal' as const },
        { ...DEFAULT_BOOK_LAYOUT, lineageStyle: 'euler' as const, headerStyle: 'style_1' as const, lineageTreeStyle: 'vertical' as const },
      ]) {
        const html = renderToStaticMarkup(
          React.createElement(CompiledPageRenderer, {
            book: makeBook({ layoutConfig: layout }),
            layout,
            banxinSide: 'left',
            page,
          }),
        );
        expect(html).not.toContain('<h2');
      }

      const noneLayout = {
        ...DEFAULT_BOOK_LAYOUT,
        lineageStyle: 'modern_double' as const,
        headerStyle: 'none' as const,
        borderStyle: 'none' as const,
      };
      const noneHtml = renderToStaticMarkup(
        React.createElement(CompiledPageRenderer, {
          book: makeBook({ layoutConfig: noneLayout }),
          layout: noneLayout,
          banxinSide: 'left',
          page,
        }),
      );
      expect(noneHtml).toContain('<h2');
      expect(noneHtml).toContain(page.title);
    }
  });

  it('renders Euler multi-child DOM columns with headers and boxed page badge', () => {
    const layout = {
      ...DEFAULT_BOOK_LAYOUT,
      lineageStyle: 'euler' as const,
      bindingStyle: 'thread' as const,
      openDirection: 'right' as const,
      paperSize: 'thread_185x290' as const,
      headerStyle: 'style_1' as const,
      lineageTreeGenerations: 5,
      showBiography: true,
    };
    const eulerRes = buildEulerRegisterPages({
      entries: [
        {
          id: 'f1',
          name: '晓文',
          generation: 15,
          summaryText: `配李氏\n${EULER_CHILDREN_SLOT_TOKEN}`,
          childrenNames: ['瑾秋', '瑾明', '瑾英'],
          childrenRefs: [
            { id: 'c1', name: '瑾秋', sex: 'male' },
            { id: 'c2', name: '瑾明', sex: 'male' },
            { id: 'c3', name: '瑾英', sex: 'female' },
          ],
          eulerChildrenConfig: { leadPrefix: '生', suffixTemplate: '[页$page]' },
        },
        { id: 'c1', name: '瑾秋', generation: 16, summaryText: '长子。', childrenNames: [] },
        { id: 'c2', name: '瑾明', generation: 16, summaryText: '次子。', childrenNames: [] },
        { id: 'c3', name: '瑾英', generation: 16, summaryText: '长女。', childrenNames: [] },
      ],
      parentByPersonId: new Map([
        ['f1', null],
        ['c1', 'f1'],
        ['c2', 'f1'],
        ['c3', 'f1'],
      ]),
      layout,
      showBiography: true,
      photoDisplayMode: 'none',
      firstPageNo: 6,
      firstPageIndex: 1,
      startsWithCover: true,
      hasPageTitle: false,
    });
    const html = renderToStaticMarkup(
      React.createElement(CompiledPageRenderer, {
        book: makeBook({ layoutConfig: layout }),
        layout,
        banxinSide: 'right',
        page: {
          pageNo: 6,
          type: 'lineage_table',
          sectionCode: 'lineage',
          headerTitle: '陈氏宗谱',
          eyebrowTitle: '世系',
          hallName: '颍川堂',
          eulerGridPage: eulerRes.pages[0].eulerGridPage,
        },
      }),
    );
    expect(html).toContain('data-euler-child-col="true"');
    expect(html).toContain('data-euler-child-header="true"');
    expect(html).toContain('生子二');
    expect(html).toContain('生女一');
    expect(html).toContain('data-euler-child-page-badge="true"');
    expect(html).toContain('页6');
  });

  it('hides redundant direction/registerStyle switches in UI across all 5 canonical presets (ADR-0193)', () => {
    for (const preset of BOOK_STYLE_PRESETS) {
      const layout: BookLayoutConfig = {
        ...DEFAULT_BOOK_LAYOUT,
        ...preset.layoutPatch,
      };
      const html = renderToStaticMarkup(
        React.createElement(BookLayoutSettingsPanel, {
          book: makeBook({ layoutConfig: layout }),
          onLayoutPatch: vi.fn(),
        }),
      );
      expect(html).not.toContain('data-testid="all-content-direction-group"');
      expect(html).not.toContain('data-testid="open-direction-group"');
      expect(html).not.toContain('data-testid="toc-style-group"');
      expect(html).not.toContain('data-testid="article-direction-group"');
      expect(html).not.toContain('data-testid="index-table-style-group"');
      expect(html).not.toContain('data-testid="lineage-tree-direction-group"');
      expect(html).not.toContain('data-testid="register-style-group"');
      expect(html).not.toContain('data-testid="register-direction-group"');
      expect(html).toContain('data-testid="lineage-tree-variant-select"');
    }
  });

  it('renders euler_horizontal_grid in Web DOM with left plaques and horizontal cells (ADR-0192)', () => {
    const layout: BookLayoutConfig = {
      ...DEFAULT_BOOK_LAYOUT,
      lineageStyle: 'modern_double',
      registerStyle: 'euler_grid',
      registerDirection: 'horizontal',
      lineageTreeGenerations: 5,
      showBiography: true,
    };
    const eulerRes = buildEulerRegisterPages({
      entries: [
        { id: 'f1', name: '明远', generation: 15, summaryText: '始迁祖。', childrenNames: ['建国'] },
        { id: 'f2', name: '建国', generation: 16, summaryText: '长子。', childrenNames: [] },
      ],
      parentByPersonId: new Map([
        ['f1', null],
        ['f2', 'f1'],
      ]),
      layout,
      showBiography: true,
      photoDisplayMode: 'none',
      firstPageNo: 6,
      firstPageIndex: 1,
      startsWithCover: true,
      hasPageTitle: false,
      direction: 'horizontal',
    });
    const html = renderToStaticMarkup(
      React.createElement(CompiledPageRenderer, {
        book: makeBook({ layoutConfig: layout }),
        layout,
        banxinSide: 'left',
        page: {
          pageNo: 6,
          type: 'lineage_table',
          sectionCode: 'lineage',
          headerTitle: '陈氏宗谱',
          eyebrowTitle: '世系',
          hallName: '颍川堂',
          eulerGridPage: eulerRes.pages[0].eulerGridPage,
        },
      }),
    );
    expect(html).toContain('data-register-variant="euler_horizontal_grid"');
    expect(html).toContain('明远');
    expect(html).toContain('始迁祖。');
    expect(html).toContain('十五世');
  });
});
