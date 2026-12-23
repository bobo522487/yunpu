import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_BOOK_LAYOUT } from '@yunpu/shared';
import type { BookMetaInput } from '../types';
import { BookFrontMatterEditor } from './BookMetaModal';

function makeInitialMeta(): Partial<BookMetaInput> {
  return {
    bookName: '桐梓毛台陈氏宗谱',
    headerName: '桐梓毛台陈氏',
    hallName: '聚兴堂',
    volumeNo: '卷一',
    editor: '陈氏编委会',
    compilationDate: '2026-10',
    publishingMeta: {
      ...DEFAULT_BOOK_LAYOUT.publishingMeta,
      junwang: '颍川郡',
      coverSubtitle: '箕公支系 · 丙午三修',
      responsibleEditor: '陈兴恕',
    },
  };
}

function render(mode: 'create' | 'edit' = 'create') {
  return renderToStaticMarkup(
    React.createElement(BookFrontMatterEditor, {
      mode,
      titleId: 'book-front-matter-modal-title',
      initialValue: makeInitialMeta(),
      layoutConfig: DEFAULT_BOOK_LAYOUT,
      resolvedHall: '聚兴堂',
      onClose: vi.fn(),
      onSubmit: vi.fn(),
    }),
  );
}

describe('BookFrontMatterEditor（新建/编辑谱书弹窗 · ADR-0107 & ADR-0155 瘦身）', () => {
  it('渲染双 Tab、卷册核心字段与家族继承提示，且不再重复展示封面模板与装订选择器', () => {
    const html = render('create');
    expect(html).toContain('新建谱书');
    expect(html).toContain('封面 · 封底');
    expect(html).toContain('扉页 · 牌记');
    expect(html).toContain('data-testid="book-meta-family-inherited-notice"');

    expect(html).not.toContain('在书中显示封面与封底');
    expect(html).not.toContain('输入框留空自动隐藏');
    expect(html).not.toContain('封面（封一）');
    expect(html).not.toContain('封底（封四）');
    expect(html).toContain('>封面<');
    expect(html).toContain('>封底<');
    const checkboxMatches = html.match(/type="checkbox"/g) ?? [];
    expect(checkboxMatches.length).toBe(0);

    // 卷册表单项：标题、副标题、郡望、堂号、卷号、起始页
    expect(html).toContain('桐梓毛台陈氏宗谱');
    expect(html).toContain('标题');
    expect(html).toContain('副标题');
    expect(html).toContain('郡望');
    expect(html).toContain('堂号');
    expect(html).toContain('卷号');
    expect(html).toContain('起始页');

    // ADR-0155: 模板选择与装订配置已收口至家族管理，单本弹窗不再重复露出
    expect(html).not.toContain('封面 · 封底模板');
    expect(html).not.toContain('装订与开本');
  });

  it('严格遵循 GLOSSARY.md 术语规范，不出现禁用词', () => {
    const html = render('create');
    expect(html).not.toContain('世系');
    expect(html).not.toContain('简介');
    expect(html).not.toContain('族员');
    const visibleText = html.replace(/<[^>]+>/g, '');
    expect(visibleText).not.toContain('colophon');
  });

  it('弹窗底栏提供确定与取消动作，不再包含步骤流下一步与导出 PDF 按钮', () => {
    const createHtml = render('create');
    expect(createHtml).toContain('确定');
    expect(createHtml).toContain('取消');
    expect(createHtml).not.toContain('下一步：目录编排');
    expect(createHtml).not.toContain('导出 PDF');

    const editHtml = render('edit');
    expect(editHtml).toContain('谱书设置');
    expect(editHtml).toContain('确定');
    expect(editHtml).toContain('取消');
  });

  it('编辑模式支持本册封面样式覆写与「恢复默认」重置按钮（ADR-0171）', () => {
    const htmlWithOverride = renderToStaticMarkup(
      React.createElement(BookFrontMatterEditor, {
        mode: 'edit',
        titleId: 'book-front-matter-modal-title',
        initialValue: makeInitialMeta(),
        layoutConfig: DEFAULT_BOOK_LAYOUT,
        rawPublishingMeta: {
          pageTemplates: { cover: 'indigo_gold' },
        },
        resolvedHall: '聚兴堂',
        onClose: vi.fn(),
        onSubmit: vi.fn(),
      }),
    );
    expect(htmlWithOverride).toContain('data-testid="book-cover-override-panel"');
    expect(htmlWithOverride).toContain('data-testid="book-fm-reset-family-defaults"');
    expect(htmlWithOverride).toContain('恢复默认');
  });
});
