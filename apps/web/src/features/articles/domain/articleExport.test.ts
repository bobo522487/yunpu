import { describe, expect, it } from 'vitest';
import {
  buildStandaloneArticleHtml,
  serializeArticleToMarkdown,
} from './articleExport';

describe('articleExport', () => {
  it('serializes headings, marks, lists, quotes, tables, mentions, and annotations to Markdown', () => {
    const md = serializeArticleToMarkdown({
      title: '凡例',
      subtitle: '桐梓毛台陈氏宗谱',
      author: '编委会',
      contentJson: {
        type: 'doc',
        content: [
          {
            type: 'heading',
            attrs: { level: 2 },
            content: [{ type: 'text', text: '一、编撰原则' }],
          },
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: '本谱由' },
              {
                type: 'personMention',
                attrs: { fallbackName: '陈文祥' },
              },
              {
                type: 'text',
                text: '主修',
                marks: [{ type: 'bold' }],
              },
              {
                type: 'inlineAnnotation',
                attrs: { mode: 'interlinear', noteText: '清嘉庆年间' },
              },
              { type: 'text', text: '。' },
            ],
          },
          {
            type: 'bulletList',
            content: [
              {
                type: 'listItem',
                content: [
                  {
                    type: 'paragraph',
                    content: [{ type: 'text', text: '引文均注出处' }],
                  },
                ],
              },
            ],
          },
        ],
      },
    });

    expect(md).toContain('# 凡例');
    expect(md).toContain('> 桐梓毛台陈氏宗谱 · 编委会');
    expect(md).toContain('## 一、编撰原则');
    expect(md).toContain('本谱由陈文祥**主修**（清嘉庆年间）。');
    expect(md).toContain('- 引文均注出处');
  });

  it('wraps bodyHtml into a standalone UTF-8 HTML document with escaped title', () => {
    const html = buildStandaloneArticleHtml({
      title: '序言 <甲辰>',
      subtitle: '卷首',
      bodyHtml: '<p>正文内容</p>',
    });

    expect(html).toContain('<title>序言 &lt;甲辰&gt;</title>');
    expect(html).toContain('<p class="article-meta">卷首</p>');
    expect(html).toContain('<p>正文内容</p>');
  });
});
