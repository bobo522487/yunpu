import { describe, expect, it } from 'vitest';
import { getSchema } from '@tiptap/core';
import { createArticleExtensions } from '../extensions/createArticleExtensions';
import { extractEditorOutline } from './articleOutline';

describe('extractEditorOutline', () => {
  const schema = getSchema(createArticleExtensions({ withPagination: false }));

  it('returns empty array when document has no headings', () => {
    const doc = schema.nodeFromJSON({
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: '普通正文' }] }],
    });
    expect(extractEditorOutline(doc)).toEqual([]);
  });

  it('extracts H1–H3 headings in document order with positions and fallback label', () => {
    const doc = schema.nodeFromJSON({
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: '第一章 源流' }] },
        { type: 'paragraph', content: [{ type: 'text', text: '引言内容' }] },
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: '第一节   迁徙' }] },
        { type: 'heading', attrs: { level: 3 } },
      ],
    });

    const outline = extractEditorOutline(doc);
    expect(outline).toHaveLength(3);
    expect(outline[0]).toMatchObject({ index: 0, level: 1, text: '第一章 源流', pos: 0 });
    expect(outline[1]).toMatchObject({ index: 1, level: 2, text: '第一节 迁徙' });
    expect(outline[1].pos).toBeGreaterThan(outline[0].pos);
    expect(outline[2]).toMatchObject({ index: 2, level: 3, text: '无标题' });
  });
});
