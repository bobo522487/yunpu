import { describe, expect, it } from 'vitest';
import { DEFAULT_BOOK_LAYOUT } from '../bookDefaults';
import {
  BUILTIN_BOOK_TEMPLATES,
  createCustomBookTemplate,
} from './bookTemplates';

describe('bookTemplates', () => {
  it('provides built-in templates across cover, prose, and lineage groups', () => {
    const groups = new Set(BUILTIN_BOOK_TEMPLATES.map((t) => t.group));
    expect(groups.has('cover')).toBe(true);
    expect(groups.has('prose')).toBe(true);
    expect(groups.has('lineage')).toBe(true);
  });

  it('creates a cross-project custom template snapshot from layout config', () => {
    const tpl = createCustomBookTemplate('百忍堂宣纸版', DEFAULT_BOOK_LAYOUT);
    expect(tpl.group).toBe('custom');
    expect(tpl.isCustom).toBe(true);
    expect(tpl.name).toBe('百忍堂宣纸版');
    expect(tpl.layoutPatch).toEqual(DEFAULT_BOOK_LAYOUT);
  });
});
