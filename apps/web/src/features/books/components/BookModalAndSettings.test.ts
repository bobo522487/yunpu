import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/components/ui/modal', () => ({
  ModalShell: ({ open, children }: { open: boolean; children: React.ReactNode }) =>
    open ? React.createElement('div', { 'data-mock-modal': 'true' }, children) : null,
  ModalHeader: ({ title }: { title: string }) =>
    React.createElement('header', null, title),
  ModalBody: ({ children }: { children: React.ReactNode }) =>
    React.createElement('div', null, children),
  ModalFooter: ({ children }: { children: React.ReactNode }) =>
    React.createElement('footer', null, children),
}));
import { createEmptyBookSections, DEFAULT_FAMILY_LAYOUT } from '@yunpu/shared';
import {
  BookBasicInfoModal,
  suggestNextVolumeNo,
} from './BookBasicInfoModal';

describe('家族与谱书统一交互模型（ADR-0172）', () => {
  it('suggestNextVolumeNo 按已有册数依次建议卷号', () => {
    expect(suggestNextVolumeNo(0)).toBe('卷一');
    expect(suggestNextVolumeNo(0, '首卷')).toBe('首卷');
    expect(suggestNextVolumeNo(1)).toBe('卷二');
    expect(suggestNextVolumeNo(9)).toBe('卷十');
    expect(suggestNextVolumeNo(10)).toBe('卷11');
  });

  it('BookBasicInfoModal 新建模式渲染轻量表单、年份在修次之前、4 选 1 谱例与折叠更多信息', () => {
    const html = renderToStaticMarkup(
      React.createElement(BookBasicInfoModal, {
        open: true,
        mode: 'create',
        familyName: '桐梓毛台陈氏',
        familyHallName: '颍川堂',
        familyLayout: DEFAULT_FAMILY_LAYOUT,
        existingBookCount: 1,
        onClose: () => {},
        onSubmit: () => {},
      }),
    );

    expect(html).toContain('新建谱书');
    expect(html).toContain('谱名');
    expect(html).toContain('卷号');
    expect(html).toContain('卷名');
    expect(html).toContain('年份');
    expect(html).toContain('修次');
    expect(html).toContain('编者');
    expect(html.indexOf('book-basic-cover-year')).toBeLessThan(
      html.indexOf('book-basic-edition-round'),
    );
    expect(html).not.toContain('跟随家族默认');
    expect(html).not.toContain('初始谱例');
    expect(html).toContain('更多卷册信息');
    expect(html).toContain('创建');
  });

  it('BookBasicInfoModal 编辑模式隐藏初始谱例选择，保留轻量基本信息编辑', () => {
    const html = renderToStaticMarkup(
      React.createElement(BookBasicInfoModal, {
        open: true,
        mode: 'edit',
        book: {
          id: 'b1',
          bookName: '桐梓毛台陈氏宗谱',
          headerName: '桐梓毛台陈氏宗谱',
          hallName: '颍川堂',
          volumeNo: '卷一',
          editor: '陈氏编委会',
          compilationDate: '2026年',
          sections: createEmptyBookSections(),
          publishingMeta: {},
          startPageNo: 1,
          layoutConfig: {
            ...DEFAULT_FAMILY_LAYOUT,
            publishingMeta: {},
          },
          updatedAt: '',
        },
        onClose: () => {},
        onSubmit: () => {},
      }),
    );

    expect(html).toContain('编辑谱书信息');
    expect(html).not.toContain('初始谱例');
    expect(html).toContain('保存');
  });

});

