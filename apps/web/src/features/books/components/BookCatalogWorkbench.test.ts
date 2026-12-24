import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  createEmptyBookSections as createEmptySections,
  DEFAULT_BOOK_LAYOUT,
} from '@yunpu/shared';
import type { BookRecord, CompiledPage } from '../types';
import { BookAssetPickerPanel } from './BookAssetPickerPanel';
import { BookCatalogWorkbench } from './BookCatalogWorkbench';
import { CompiledPageRenderer } from './CompiledPageRenderer';

const __dirname = dirname(fileURLToPath(import.meta.url));

function makeTestBook(): BookRecord {
  const sections = createEmptySections();
  sections.preface.items = [
    {
      id: 'art-node-1',
      nodeType: 'article',
      displayTitle: '祖先像赞、遗像、图片',
      sourceArticleId: 'src-art-1',
      sourceTitle: '祖先像赞、遗像、图片',
    },
  ];
  sections.lineage.items = [
    {
      id: 'lin-node-1',
      nodeType: 'lineage',
      chartId: 'chart-1',
      chartName: '张氏总谱',
      startMemberId: 'person-1',
      startMemberName: '张挥',
      descendantScope: 'all',
      totalTitle: '张挥公支系',
      eyebrowTitle: '张挥公支系',
      indexConfig: { enabled: true, inToc: true, tocTitle: '族丁检索表' },
      diaoxianConfig: { enabled: true, inToc: true, tocTitle: '吊线图' },
      shixiConfig: { enabled: true, inToc: true, tocTitle: '世系表' },
    },
  ];

  return {
    id: 'book-1',
    bookName: '清河张氏',
    headerName: '清河张氏',
    hallName: '百忍堂',
    volumeNo: '卷一',
    editor: '张氏编委会',
    compilationDate: '2026',
    sections,
    layoutConfig: DEFAULT_BOOK_LAYOUT,
    updatedAt: '2026-12-04T00:00:00Z',
  };
}

describe('BookCatalogWorkbench', () => {
  it('renders fixed 4 sections with hints, section actions, article cards, and simplified lineage cards', () => {
    const html = renderToStaticMarkup(
      React.createElement(BookCatalogWorkbench, {
        projectId: 'proj-1',
        book: makeTestBook(),
        activeVolumeId: 'body',
        onSelectVolume: vi.fn(),
        auditIssues: [
          {
            sourceArticleId: 'src-art-1',
            displayTitle: '祖先像赞、遗像、图片',
            reason: 'missing',
          },
        ],
        graphIndexByChart: {},
        onCommand: vi.fn(),
        onRequestAddArticle: vi.fn(),
        onRequestAddLineage: vi.fn(),
        onRequestReplaceArticle: vi.fn(),
        onRequestPickLineageStart: vi.fn(),
        onRequestPickLineageEnd: vi.fn(),
      }),
    );

    expect(html).not.toContain('封面与扉页');
    expect(html).not.toContain('扉页与版权页');
    expect(html).not.toContain('进总目');
    expect(html).not.toContain('不进目');
    expect(html).not.toContain('分卷目录');
    expect(html).not.toContain('新增卷');
    expect(html).not.toContain('套用模板');

    expect(html).toContain('卷首');
    expect(html).toContain('显示在目录之前的内容');
    expect(html).toContain('正文');
    expect(html).toContain('建议放源流、字辈、碑文等');
    expect(html).toContain('世系');
    expect(html).toContain('族丁检索表、吊线图、世系表');
    expect(html).toContain('附录');

    expect(html).toContain('添加章节');
    expect(html).toContain('添加谱文');
    expect(html).toContain('添加世系');
    expect(html.match(/添加世系/g)?.length).toBe(1);

    expect(html).toContain('谱文标题：');
    expect(html).toContain('引用谱文：');
    expect(html).toContain('祖先像赞、遗像、图片');
    expect(html).toContain('已删');

    expect(html).toContain('支系名称：');
    expect(html).not.toContain('世系标题：');
    expect(html).not.toContain('支目标题：');
    expect(html).toContain('起始族人：');
    expect(html).toContain('后代显示：');
    expect(html).toContain('张挥公支系');
    expect(html).toContain('检索表');
    expect(html).toContain('吊线图');
    expect(html).toContain('世系表');
    expect(html).toContain('更多设置');

    expect(html).not.toContain('世系');
    expect(html).not.toContain('族员');
  });

  it('renders article folders and articles in BookAssetPickerPanel', () => {
    const html = renderToStaticMarkup(
      React.createElement(BookAssetPickerPanel, {
        projectId: 'proj-1',
        book: makeTestBook(),
        activeSectionLabel: '卷首',
        activeTab: 'article',
        onTabChange: vi.fn(),
        selectionMode: null,
        onCancelSelectionMode: vi.fn(),
        lineageTree: [],
        personsByChart: {},
        graphIndexByChart: {},
        articleTree: [
          {
            id: 'folder-1',
            type: 'folder',
            data: { name: '第一章 谱序与凡例' },
            children: [
              {
                id: 'src-art-1',
                type: 'article',
                data: { name: '本次重修谱序' },
                children: [],
              },
            ],
          },
        ],
        articlesByKey: {},
        onPickLineageMember: vi.fn(),
        onPickArticle: vi.fn(),
        onPickArticleFolder: vi.fn(),
      }),
    );

    expect(html).toContain('第一章 谱序与凡例');
    expect(html).toContain('整夹');
    expect(html).toContain('本次重修谱序');
    expect(html).toContain('1 篇');
  });

  it('enforces GLOSSARY.md terminology across refactored books workbench components', () => {
    const files = [
      'BookListPanel.tsx',
      'BookCatalogWorkbench.tsx',
      'BookStepNav.tsx',
      'BookCatalogStep.tsx',
      'CatalogSection.tsx',
      'CatalogArticleCard.tsx',
      'CatalogLineageCard.tsx',
      'CatalogSystemCard.tsx',
      'CatalogToolbar.tsx',
      'CatalogDnd.tsx',
      'LineageMemberPickerModal.tsx',
      'AddArticleModal.tsx',
      'AddLineageModal.tsx',
      'useBookCatalogInteractions.ts',
      'BookAssetPickerPanel.tsx',
      'BookLineagePickerTab.tsx',
      'BookArticlePickerTab.tsx',
      'BookLayoutStep.tsx',
      'BookEditionsStep.tsx',
      'BookUnifiedReaderStage.tsx',
      'BookUnifiedReaderTopBar.tsx',
      'BookUnifiedReaderSidebar.tsx',
      'BookViewerReader.tsx',
      'CompiledPageRenderer.tsx',
      'CompiledPageBody.tsx',
      'CompiledLineageTreeBody.tsx',
      'BookWorkspace.tsx',
    ];
    for (const file of files) {
      const content = readFileSync(resolve(__dirname, file), 'utf-8');
      expect(content, `${file} should not contain 世系`).not.toContain('世系');
      expect(content, `${file} should not contain 族员`).not.toContain('族员');
    }
  });
});

describe('CompiledPageRenderer', () => {
  it('renders cover, toc, article, and lineage pages in both thread and hardcover bindings', () => {
    const book = makeTestBook();
    const pages: CompiledPage[] = [
      { pageNo: 1, type: 'cover', sectionCode: 'cover', headerTitle: '清河张氏', eyebrowTitle: '封面', hallName: '百忍堂' },
      {
        pageNo: 2,
        type: 'toc', sectionCode: 'toc',
        headerTitle: '清河张氏',
        eyebrowTitle: '总目',
        hallName: '百忍堂',
        tocEntries: [{ title: '谱序', sectionLabel: '卷首', pageNo: 3, level: 1 }],
      },
      {
        pageNo: 3,
        type: 'article', sectionCode: 'preface',
        headerTitle: '清河张氏',
        eyebrowTitle: '卷首',
        hallName: '百忍堂',
        title: '谱序',
        contentHtml: '<p>清河张氏源流考</p>',
      },
      {
        pageNo: 4,
        type: 'lineage_table', sectionCode: 'lineage',
        headerTitle: '清河张氏',
        eyebrowTitle: '世系表',
        hallName: '百忍堂',
        title: '世系表',
        lineageEntries: [
          {
            id: 'p1',
            name: '张挥',
            generation: 1,
            summaryText: '始祖挥公',
            childrenNames: [],
          },
        ],
      },
    ];

    for (const bindingStyle of ['thread', 'hardcover'] as const) {
      for (const page of pages) {
        const html = renderToStaticMarkup(
          React.createElement(CompiledPageRenderer, {
            page,
            book,
            layout: { ...DEFAULT_BOOK_LAYOUT, bindingStyle },
            resolvedHall: '百忍堂',
            onJumpToPage: vi.fn(),
          }),
        );
        expect(html.length).toBeGreaterThan(50);
        expect(html).not.toContain('世系');
      }
    }
  });
});
