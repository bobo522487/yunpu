import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { createEmptyBookSections, DEFAULT_BOOK_LAYOUT } from '@yunpu/shared';
import type { BookEdition, BookRecord } from '../types';
import { BookCoverStep } from './BookCoverStep';

function makeBook(): BookRecord {
  return {
    id: 'book-cover-step-1',
    bookName: '清河张氏宗谱',
    headerName: '清河张氏',
    hallName: '百忍堂',
    volumeNo: '卷一',
    editor: '张氏编委会',
    compilationDate: '2026-12-16',
    sections: createEmptyBookSections(),
    layoutConfig: DEFAULT_BOOK_LAYOUT,
    updatedAt: '2026-12-16T00:00:00Z',
  };
}

function makeEdition(book: BookRecord): BookEdition {
  return {
    id: 'ed-cover-step-1',
    projectId: 'p1',
    bookId: book.id,
    bindingStyle: 'thread',
    lineageStyle: 'euler',
    paperSize: 'thread_185x290',
    pageCount: 2,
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
        headerTitle: book.headerName,
        eyebrowTitle: book.volumeNo,
        hallName: book.hallName,
        title: book.bookName,
      },
      {
        pageNo: 2,
        type: 'toc',
        sectionCode: 'preface',
        headerTitle: book.headerName,
        eyebrowTitle: '目录',
        hallName: book.hallName || '',
        title: '目录',
      },
    ],
    createdAt: '2026-12-16 10:00',
  };
}

function render() {
  const book = makeBook();
  return renderToStaticMarkup(
    React.createElement(BookCoverStep, {
      book,
      edition: makeEdition(book),
      resolvedHall: book.hallName || '',
      onLayoutPatch: vi.fn(),
      onEditBookMeta: vi.fn(),
      onPrintPdf: vi.fn(),
      onNextStep: vi.fn(),
    }),
  );
}

describe('BookCoverStep（选择封面 · ADR-0101）', () => {
  it('渲染封面信息、装帧切换与四个字段开关', () => {
    const html = render();
    expect(html).toContain('选择封面');
    expect(html).toContain('清河张氏宗谱');
    expect(html).toContain('百忍堂');
    expect(html).toContain('编辑封面与扉页信息');
    expect(html).toContain('装帧样式');
    expect(html).toContain('古籍线装');
    expect(html).toContain('现代精装');
    expect(html).toContain('封面字段');
    expect(html).toContain('堂号 / 家族');
    expect(html).toContain('卷次');
    expect(html).toContain('编修者');
    expect(html).toContain('编修年份');
  });

  it('提供下一步导航并复用封面大图预览', () => {
    const html = render();
    expect(html).toContain('下一步：目录编排');
    expect(html).toContain('导出 PDF');
    expect(html).toContain('与印刷校样、导出 PDF 同源');
    expect(html).toContain('data-testid="book-page-viewer"');
  });
});
