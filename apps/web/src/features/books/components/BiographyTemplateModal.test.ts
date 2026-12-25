import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { getDefaultBiographyTemplate } from '../../lineage/domain/biographyTemplate';

vi.mock('react-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-dom')>();
  return {
    ...actual,
    createPortal: (node: React.ReactNode) => node,
  };
});

import { BiographyTemplateModal } from './BiographyTemplateModal';

describe('BiographyTemplateModal (ADR-0191)', () => {
  it('renders four-column table with prefix/suffix/enable/reorder and without removed controls', () => {
    const prevDoc = (globalThis as { document?: unknown }).document;
    (globalThis as { document?: unknown }).document = { body: {} };
    try {
      const html = renderToStaticMarkup(
        React.createElement(BiographyTemplateModal, {
          open: true,
          onClose: vi.fn(),
          lineageStyle: 'euler',
          initialTemplate: getDefaultBiographyTemplate('euler'),
          biographyPunctuation: 'punctuation',
          childrenPunctuation: 'punctuation',
          onSave: vi.fn(),
        }),
      );
      expect(html).toContain('aria-label="行传自定义"');
      expect(html).toContain('data-testid="bio-column-maleMember"');
      expect(html).toContain('data-testid="bio-column-femaleMember"');
      expect(html).toContain('data-testid="bio-column-maleSpouse"');
      expect(html).toContain('data-testid="bio-column-femaleSpouse"');
      expect(html).toContain('男性族人');
      expect(html).toContain('女性族人');
      expect(html).toContain('男性配偶');
      expect(html).toContain('女性配偶');
      expect(html).toContain('启用男性族人排行');
      expect(html).toContain('男性族人常用名前缀');
      expect(html).toContain('男性族人出生日期后缀');
      expect(html).toContain('上移男性族人排行');
      expect(html).toContain('下移男性族人排行');
      expect(html).toContain('重置默认顺序');
      expect(html).toContain('事件-火葬');
      expect(html).toContain('事件-迁葬');
      expect(html).toContain('字辈');
      expect(html).toContain('头衔');
      expect(html).not.toContain('换行：');
      expect(html).not.toContain('加粗：');
      expect(html).not.toContain('格式与拼接');
      expect(html).not.toContain('按性别分别配置');
      // 实时预览条应包含 4 角色切换、语法提示且展示欧式 \n 换行与示例页码
      expect(html).toContain('data-testid="biography-template-preview"');
      expect(html).toContain('\\n 换行 · $page 子女页码');
      expect(html).toContain('又名陈安，小远');
      expect(html).not.toContain('第十八世');
      expect(html).not.toContain('与夫合葬');
      expect(html).not.toContain('本科；');
      expect(html).toContain('迁葬于2020年贵州省遵义市桐梓县凤凰山新茔');
      expect(html).toContain('二子志强[页6]、志明[页7]，一女静雅[页8]。</div>');
      expect(html).not.toContain('一女静雅，高级教师');
      expect(html).not.toContain('$page</div>');
    } finally {
      if (prevDoc === undefined) {
        delete (globalThis as { document?: unknown }).document;
      } else {
        (globalThis as { document?: unknown }).document = prevDoc;
      }
    }
  });

  it('normalizes legacy splitByGender=false templates into four columns without dropping customizations', () => {
    const prevDoc = (globalThis as { document?: unknown }).document;
    (globalThis as { document?: unknown }).document = { body: {} };
    try {
      const legacy = getDefaultBiographyTemplate('su');
      legacy.splitByGender = false;
      legacy.member = legacy.member.map((item) =>
        item.key === 'common_name' ? { ...item, prefix: '别名' } : item,
      );
      legacy.maleMember = [];
      legacy.femaleMember = [];
      legacy.maleSpouse = [];
      legacy.femaleSpouse = [];

      const html = renderToStaticMarkup(
        React.createElement(BiographyTemplateModal, {
          open: true,
          onClose: vi.fn(),
          lineageStyle: 'su',
          initialTemplate: legacy,
          biographyPunctuation: 'space',
          childrenPunctuation: 'none',
          onSave: vi.fn(),
        }),
      );
      expect(html).toContain('value="别名"');
      expect(html).toContain('别名陈安 小远');
      expect(html).toContain('二子志强志明一女静雅');
    } finally {
      if (prevDoc === undefined) {
        delete (globalThis as { document?: unknown }).document;
      } else {
        (globalThis as { document?: unknown }).document = prevDoc;
      }
    }
  });
});
