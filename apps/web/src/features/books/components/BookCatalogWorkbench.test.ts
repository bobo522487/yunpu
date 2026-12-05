import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_BOOK_LAYOUT, createEmptySections } from '../bookDefaults';
import type { BookRecord } from '../types';
import { BookCatalogWorkbench } from './BookCatalogWorkbench';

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
      totalTitle: '清河张氏总谱',
      eyebrowTitle: '张挥公支系',
      indexConfig: { enabled: true, inToc: true, tocTitle: '族丁检索表' },
      diaoxianConfig: { enabled: true, inToc: true, tocTitle: '吊线图' },
      shixiConfig: { enabled: true, inToc: true, tocTitle: '谱系表' },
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
  it('renders all 4 editorial sections, article cards, and lineage cards with real controls', () => {
    const html = renderToStaticMarkup(
      React.createElement(BookCatalogWorkbench, {
        projectId: 'proj-1',
        book: makeTestBook(),
        activeSection: 'lineage',
        onSelectSection: vi.fn(),
        auditIssues: [
          {
            sourceArticleId: 'src-art-1',
            displayTitle: '祖先像赞、遗像、图片',
            reason: 'missing',
          },
        ],
        graphIndexByChart: {},
        onToggleSectionCollapsed: vi.fn(),
        onUpdateArticleRef: vi.fn(),
        onRequestReplaceArticle: vi.fn(),
        onUpdateLineageRef: vi.fn(),
        onRequestPickLineageStart: vi.fn(),
        onRequestPickLineageEnd: vi.fn(),
        onMoveNode: vi.fn(),
        onRemoveNode: vi.fn(),
      }),
    );

    expect(html).toContain('卷首');
    expect(html).toContain('正文目录');
    expect(html).toContain('谱系目录');
    expect(html).toContain('附录');

    // Article card fields + audit badge
    expect(html).toContain('谱文标题：');
    expect(html).toContain('引用谱文：');
    expect(html).toContain('祖先像赞、遗像、图片');
    expect(html).toContain('已删');

    // Lineage card fields + 3 real checkboxes + 更多设置
    expect(html).toContain('谱系标题：');
    expect(html).toContain('支目标题：');
    expect(html).toContain('起始族人：');
    expect(html).toContain('后代显示：');
    expect(html).toContain('清河张氏总谱');
    expect(html).toContain('张挥公支系');
    expect(html).toContain('检索表');
    expect(html).toContain('吊线图');
    expect(html).toContain('谱系表');
    expect(html).toContain('更多设置');

    // Strict GLOSSARY.md terminology check
    expect(html).not.toContain('世系');
    expect(html).not.toContain('族员');
  });

  it('enforces GLOSSARY.md terminology across refactored books workbench components', () => {
    const files = [
      'BookListPanel.tsx',
      'BookCatalogWorkbench.tsx',
      'BookAssetPickerPanel.tsx',
      'BookPreviewModal.tsx',
      'BookWorkspace.tsx',
    ];
    for (const file of files) {
      const content = readFileSync(resolve(__dirname, file), 'utf-8');
      expect(content, `${file} should not contain 世系`).not.toContain('世系');
      expect(content, `${file} should not contain 族员`).not.toContain('族员');
    }
  });
});
