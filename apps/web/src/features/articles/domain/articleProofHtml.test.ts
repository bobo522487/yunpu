// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import type { JSONContent } from '@tiptap/core';
import {
  generateArticleProofHtml,
  sliceArticleDocIntoPages,
} from './articleProofHtml';

describe('articleProofHtml', () => {
  it('slices multi-page article JSON on explicit page breaks and generates authentic Banxin pages', () => {
    const doc: JSONContent = {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: '第一页重修谱序正文。' }] },
        { type: 'pageBreak' },
        { type: 'paragraph', content: [{ type: 'text', text: '第二页续写内容。' }] },
      ],
    };

    const slices = sliceArticleDocIntoPages(doc);
    expect(slices).toHaveLength(2);
    expect(slices[0].pageNumber).toBe(1);
    expect(slices[1].pageNumber).toBe(2);

    const html = generateArticleProofHtml({
      bookName: '张氏族谱',
      volumeNo: '卷一',
      articleTitle: '谱文01',
      hallName: '百忍堂',
      contentJson: doc,
      orientation: 'vertical',
      mode: 'proof',
    });

    expect(html).toContain('张氏族谱');
    expect(html).toContain('卷一');
    expect(html).toContain('谱文01');
    expect(html).toContain('百忍堂');
    expect(html).toContain('〇〇一');
    expect(html).toContain('〇〇二');
    expect(html).toContain('is-vertical');
    expect(html).toMatch(
      /\.article-proof-body\s*\{[^}]*font-family:\s*'SimSun',\s*'Songti SC',\s*'STSong',\s*'Noto Serif SC',\s*serif/,
    );
    expect(html).toMatch(
      /\.article-proof-body h1,\s*\.article-proof-body h2,\s*\.article-proof-body h3\s*\{[^}]*font-family:\s*'SimHei',\s*'Heiti SC',\s*'PingFang SC',\s*'Microsoft YaHei',\s*'Noto Sans SC',\s*sans-serif/,
    );
    expect(html).toMatch(/\.article-proof-body h1\s*\{[^}]*font-size:\s*29px/);
    expect(html).toMatch(/\.article-proof-body h2\s*\{[^}]*font-size:\s*21px/);
    expect(html).toMatch(/\.article-proof-body h3\s*\{[^}]*font-size:\s*20px/);
  });
});
