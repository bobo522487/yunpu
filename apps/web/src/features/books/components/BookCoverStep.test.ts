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

describe('BookFrontMatterEditor（新建/编辑谱书弹窗 · 封面与扉页融合 · ADR-0107）', () => {
  it('渲染双 Tab、封面表单含起始页、无字段级复选框、每项字体触发器及 4 套封面模板（朱红鎏金居首）', () => {
    const html = render('create');
    expect(html).toContain('新建谱书');
    expect(html).toContain('封面 · 封底');
    expect(html).toContain('扉页 · 版权');

    expect(html).not.toContain('在书中显示封面与封底');
    expect(html).not.toContain('输入框留空自动隐藏');
    expect(html).not.toContain('封面（封一）');
    expect(html).not.toContain('封底（封四）');
    expect(html).toContain('>封面<');
    expect(html).toContain('>封底<');
    const checkboxMatches = html.match(/type="checkbox"/g) ?? [];
    expect(checkboxMatches.length).toBe(0);

    // 封面表单项：标题、副标题、郡望、堂号、卷号、起始页
    expect(html).toContain('桐梓毛台陈氏宗谱');
    expect(html).toContain('标题');
    expect(html).toContain('副标题');
    expect(html).toContain('郡望');
    expect(html).toContain('堂号');
    expect(html).toContain('卷号');
    expect(html).toContain('起始页');

    // 4 套封面模板（朱红鎏金排第一，移除现代素雅），且卡片不展示冗长副标题说明
    expect(html).toContain('朱红鎏金');
    expect(html).toContain('墨绿松烟');
    expect(html).toContain('藏青绀蓝');
    expect(html).toContain('御黄洒金');
    expect(html).not.toContain('现代素雅');
    expect(html.indexOf('朱红鎏金')).toBeLessThan(html.indexOf('墨绿松烟'));
    expect(html).not.toContain('四眼线装');
    expect(html).not.toContain('素纸细线');
    expect(html).toContain('齐伋复刻体 一号');
    expect(html).toContain('齐伋复刻体 五号');
  });

  it('严格遵循 GLOSSARY.md 术语规范，不出现禁用词', () => {
    const html = render('create');
    expect(html).not.toContain('世系');
    expect(html).not.toContain('简介');
    expect(html).not.toContain('族员');
    expect(html).not.toContain('colophon');
  });

  it('弹窗底栏提供确定与取消动作，不再包含步骤流下一步与导出 PDF 按钮', () => {
    const createHtml = render('create');
    expect(createHtml).toContain('确定');
    expect(createHtml).toContain('取消');
    expect(createHtml).not.toContain('下一步：目录编排');
    expect(createHtml).not.toContain('导出 PDF');

    const editHtml = render('edit');
    expect(editHtml).toContain('谱书设置');
    expect(editHtml).toContain('装订与开本');
    expect(editHtml).toContain('开本方向');
    expect(editHtml).toContain('装订尺寸');
    expect(editHtml).toContain('确定');
    expect(editHtml).toContain('取消');
  });
});
