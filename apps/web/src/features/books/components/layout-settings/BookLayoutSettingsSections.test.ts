import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DEFAULT_BOOK_LAYOUT, createEmptyBookSections } from '@yunpu/shared';
import type { BookRecord } from '../../types';
import { BookLayoutSettingsProvider } from './BookLayoutSettingsContext';
import {
  BookGeneralLayoutSection,
  BookIndexTableLayoutSection,
  BookLineageTableLayoutSection,
  BookLineageTreeLayoutSection,
  BookTypographySection,
} from './BookLayoutSettingsSections';

function makeTestBook(): BookRecord {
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
  };
}

describe('BookLayoutSettingsSections — direct composition seam', () => {
  it('renders independent sections directly via BookLayoutSettingsProvider without panel wrapper', () => {
    const html = renderToStaticMarkup(
      React.createElement(BookLayoutSettingsProvider, {
        book: makeTestBook(),
        onLayoutPatch: () => {},
        embedded: true,
        sharedOnly: true,
        children: [
          React.createElement(BookTypographySection, { key: 'typo' }),
          React.createElement(BookIndexTableLayoutSection, { key: 'index' }),
        ],
      }),
    );

    expect(html).not.toContain('data-testid="book-layout-minimal-settings"');
    expect(html).toContain('data-testid="layout-panel-style"');
    expect(html).toContain('data-testid="layout-panel-index-standalone"');
    expect(html).toContain('data-testid="prose-typo-body"');
    expect(html).toContain('data-testid="show-index-table-group"');
  });

  it('respects sharedOnly and hideLineageOutputToggles across tree, table, and general sections', () => {
    const sharedHtml = renderToStaticMarkup(
      React.createElement(BookLayoutSettingsProvider, {
        book: makeTestBook(),
        onLayoutPatch: () => {},
        embedded: true,
        sharedOnly: true,
        hideLineageOutputToggles: true,
        children: [
          React.createElement(BookGeneralLayoutSection, {
            key: 'general',
            showStartPageNo: false,
          }),
          React.createElement(BookLineageTreeLayoutSection, { key: 'tree' }),
          React.createElement(BookLineageTableLayoutSection, { key: 'table' }),
        ],
      }),
    );

    expect(sharedHtml).not.toContain('data-testid="binding-style-group"');
    expect(sharedHtml).not.toContain('data-testid="lineage-tree-direction-group"');
    expect(sharedHtml).toContain('data-testid="header-show-hall-switch"');
    expect(sharedHtml).toContain('data-testid="chart-member-scope-group"');
    expect(sharedHtml).toContain('data-testid="lineage-entry-order-group"');
    expect(sharedHtml).not.toContain('data-testid="show-diaoxian-group"');
    expect(sharedHtml).not.toContain('data-testid="show-shixi-group"');
  });
});
