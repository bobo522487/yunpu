import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_BOOK_LAYOUT, createEmptySections } from '../bookDefaults';
import type { BookEdition, BookRecord } from '../types';
import { BookLayoutStep } from './BookLayoutStep';

function makeBook(): BookRecord {
  return {
    id: 'book-layout-1',
    bookName: '清河张氏宗谱',
    headerName: '清河张氏',
    hallName: '百忍堂',
    volumeNo: '卷一',
    editor: '编委会',
    compilationDate: '2026',
    sections: createEmptySections(),
    layoutConfig: DEFAULT_BOOK_LAYOUT,
    updatedAt: '2026-12-16T00:00:00Z',
  };
}

function makeEdition(book: BookRecord): BookEdition {
  return {
    id: 'ed-layout-1',
    projectId: 'p1',
    bookId: book.id,
    bindingStyle: 'thread',
    lineageStyle: 'euler',
    paperSize: 'thread_185x290',
    pageCount: 1,
    memberCount: 0,
    wordCount: 0,
    printStatus: 'none',
    publishedAt: null,
    layoutSnapshot: book.layoutConfig,
    pages: [
      {
        pageNo: 1,
        type: 'cover',
        sectionCode: 'cover',
        headerTitle: '清河张氏',
        eyebrowTitle: '封面',
        hallName: '百忍堂',
        title: '封面',
      },
    ],
    createdAt: '2026-12-16 10:00',
  };
}

describe('BookLayoutStep', () => {
  it('renders preset cards, advanced params trigger, live preview and step navigation', () => {
    const book = makeBook();
    const html = renderToStaticMarkup(
      React.createElement(BookLayoutStep, {
        book,
        edition: makeEdition(book),
        resolvedHall: '百忍堂',
        customTemplates: [],
        onLayoutPatch: vi.fn(),
        onApplyTemplate: vi.fn(),
        onSaveCurrentAsTemplate: vi.fn(),
        onRenameCustomTemplate: vi.fn(),
        onDeleteCustomTemplate: vi.fn(),
        onPrintPdf: vi.fn(),
        onPrevStep: vi.fn(),
        onNextStep: vi.fn(),
      }),
    );

    expect(html).toContain('封面字段');
    expect(html).toContain('查看封面大图');
    expect(html).toContain('封面确认');
    expect(html).toContain('堂号 / 家族');
    expect(html).toContain('卷次');
    expect(html).toContain('版式预设');
    expect(html).toContain('古籍线装经典');
    expect(html).toContain('欧式五世提行');
    expect(html).toContain('当前使用');
    expect(html).toContain('推荐');
    expect(html).toContain('高级参数设置');
    expect(html).toContain('下一步：生成谱书');
    expect(html).toContain('data-testid="book-page-viewer"');
    expect(html).not.toContain('谱例');
    expect(html).not.toContain('发行版本');
    expect(html).not.toContain('版次');
  });
});
