import { describe, expect, it } from 'vitest';
import { DEFAULT_BOOK_LAYOUT } from '@yunpu/shared';
import {
  BUILTIN_BOOK_TEMPLATES,
  createCustomBookTemplate,
  isBookTemplateApplied,
} from './bookTemplates';

describe('bookTemplates', () => {
  it('provides built-in templates across cover, prose, and lineage groups', () => {
    const groups = new Set(BUILTIN_BOOK_TEMPLATES.map((t) => t.group));
    expect(groups.has('cover')).toBe(true);
    expect(groups.has('prose')).toBe(true);
    expect(groups.has('lineage')).toBe(true);
  });

  it('marks the default classic layout templates as recommended', () => {
    expect(
      BUILTIN_BOOK_TEMPLATES.filter((tpl) => tpl.isRecommended).length,
    ).toBeGreaterThan(0);
  });

  it('creates a cross-project custom template snapshot from layout config', () => {
    const tpl = createCustomBookTemplate('百忍堂宣纸版', DEFAULT_BOOK_LAYOUT);
    expect(tpl.group).toBe('custom');
    expect(tpl.isCustom).toBe(true);
    expect(tpl.name).toBe('百忍堂宣纸版');
    expect(tpl.layoutPatch).toEqual(DEFAULT_BOOK_LAYOUT);
  });

  it('detects whether a template patch matches the current layout', () => {
    const classic = BUILTIN_BOOK_TEMPLATES[0];
    expect(isBookTemplateApplied(DEFAULT_BOOK_LAYOUT, classic)).toBe(true);
    expect(
      isBookTemplateApplied(
        { ...DEFAULT_BOOK_LAYOUT, fontFamily: 'hei' },
        classic,
      ),
    ).toBe(false);
  });

  it('模板说明只描述编译器真实存在的维度，不含竞品特有虚假能力（ADR-0100）', () => {
    const forbidden = ['配偶单独立传', '头像', '右开', '左开', '固定列宽'];
    for (const tpl of BUILTIN_BOOK_TEMPLATES) {
      for (const term of forbidden) {
        expect(tpl.description).not.toContain(term);
      }
    }
  });

  it('模板说明中的开本关键词与 layoutPatch.paperSize 一致（ADR-0100）', () => {
    const byId = new Map(BUILTIN_BOOK_TEMPLATES.map((t) => [t.id, t]));

    // 大度16开模板与正度十六开模板说明需与 paperSize 一致。
    const d16 = byId.get('builtin-prose-kai-clean')!;
    expect(d16.layoutPatch.paperSize).toBe('d16_210x285');
    expect(d16.description).toContain('大度16开');
    expect(d16.description).not.toContain('A4');

    const k16 = byId.get('builtin-prose-fangsong')!;
    expect(k16.layoutPatch.paperSize).toBe('k16_185x260');
    expect(k16.description).toContain('十六开');
  });

  it('模板说明中的世系排法关键词与 layoutPatch.lineageStyle 一致（ADR-0100）', () => {
    const byId = new Map(BUILTIN_BOOK_TEMPLATES.map((t) => [t.id, t]));
    expect(byId.get('builtin-lineage-euler')!.layoutPatch.lineageStyle).toBe('euler');
    expect(byId.get('builtin-lineage-euler')!.description).toContain('欧阳修');
    expect(byId.get('builtin-lineage-su')!.layoutPatch.lineageStyle).toBe('su');
    expect(byId.get('builtin-lineage-su')!.description).toContain('苏洵');
    expect(byId.get('builtin-lineage-modern')!.layoutPatch.lineageStyle).toBe('modern_double');
    expect(byId.get('builtin-lineage-modern')!.name).toBe('现代书籍');
    expect(byId.get('builtin-lineage-modern')!.description).toContain('现代书籍');

    for (const id of [
      'builtin-lineage-euler',
      'builtin-lineage-su',
      'builtin-lineage-modern',
    ]) {
      expect(byId.get(id)!.layoutPatch.showDiaoxian).toBe(true);
      expect(byId.get(id)!.layoutPatch.showShixi).toBe(true);
    }
  });
});
