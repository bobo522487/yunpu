import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_BOOK_LAYOUT,
  DEFAULT_FAMILY_LAYOUT,
  createEmptyBookSections,
} from '@yunpu/shared';
import type { BookRecord } from '../types';
import { BookInlineFamilyLayoutInspector } from './BookInlineFamilyLayoutInspector';

function makeBook(): BookRecord {
  return {
    id: 'book-tree-dir',
    projectId: 'proj-1',
    folderId: null,
    seq: 1,
    bookName: '陈氏宗谱',
    headerName: '陈氏宗谱',
    hallName: '聚兴堂',
    volumeNo: '卷一',
    editor: '陈主编',
    compilationDate: '2026年',
    sections: createEmptyBookSections(),
    layoutConfig: { ...DEFAULT_BOOK_LAYOUT },
    version: 1,
    createdAt: '2026-12-31T00:00:00Z',
    updatedAt: '2026-12-31T00:00:00Z',
  };
}

describe('BookInlineFamilyLayoutInspector — lineage_tree direction switch', () => {
  it('renders independent 横排 / 竖排 direction switch inside 世系图 panel', () => {
    const qc = new QueryClient();
    const html = renderToStaticMarkup(
      React.createElement(
        QueryClientProvider,
        { client: qc },
        React.createElement(BookInlineFamilyLayoutInspector, {
          projectId: 'proj-1',
          book: makeBook(),
          canEdit: true,
          mode: 'lineage_tree',
          controlledLayout: {
            ...DEFAULT_FAMILY_LAYOUT,
            lineageTreeStyle: 'horizontal',
          },
          onControlledLayoutChange: vi.fn(),
        }),
      ),
    );

    expect(html).toContain('排布方向');
    expect(html).toContain('data-testid="inline-preset-group-tree-direction"');
    expect(html).toContain(
      'data-testid="inline-preset-tree-direction-horizontal"',
    );
    expect(html).toContain(
      'data-testid="inline-preset-tree-direction-vertical"',
    );
    expect(html).toContain('横排');
    expect(html).toContain('竖排');
    expect(html).toContain('每页世数');
    expect(html).toContain('图谱样式');
  });
});
