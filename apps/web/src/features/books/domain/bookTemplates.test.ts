import { describe, expect, it } from 'vitest';
import { DEFAULT_BOOK_LAYOUT } from '../bookDefaults';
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
});
