import { Schema } from '@tiptap/pm/model';
import { describe, expect, it } from 'vitest';
import {
  shouldShowInjectedArticleHeader,
  type ArticleInjectedHeaderState,
} from './ArticleInjectedHeader';

const testSchema = new Schema({
  nodes: {
    doc: { content: 'block+' },
    paragraph: { group: 'block', content: 'text*' },
    heading: {
      attrs: { level: { default: 1 } },
      group: 'block',
      content: 'text*',
    },
    pageBreak: { group: 'block', atom: true },
    text: { group: 'inline' },
  },
});

const baseState: ArticleInjectedHeaderState = {
  title: '重修谱序',
  author: '张公',
  writingMode: 'vertical',
  isModernCenter: false,
};

describe('ArticleInjectedHeader (ADR-0189)', () => {
  it('injects header when title is non-empty and doc starts with a paragraph', () => {
    const doc = testSchema.node('doc', null, [
      testSchema.node('paragraph', null, [testSchema.text('盖闻木发千枝。')]),
    ]);
    const before = doc.toJSON();
    expect(shouldShowInjectedArticleHeader(doc, baseState)).toBe(true);
    expect(doc.toJSON()).toEqual(before);
  });

  it('suppresses header when doc starts with h1', () => {
    const doc = testSchema.node('doc', null, [
      testSchema.node('heading', { level: 1 }, [testSchema.text('自序')]),
      testSchema.node('paragraph', null, [testSchema.text('正文内容。')]),
    ]);
    expect(shouldShowInjectedArticleHeader(doc, baseState)).toBe(false);
  });

  it('suppresses header when doc starts with h2 matching article title', () => {
    const doc = testSchema.node('doc', null, [
      testSchema.node('heading', { level: 2 }, [testSchema.text('《重修谱序》')]),
      testSchema.node('paragraph', null, [testSchema.text('正文内容。')]),
    ]);
    expect(shouldShowInjectedArticleHeader(doc, baseState)).toBe(false);
  });

  it('injects header when doc starts with h2 having a different title', () => {
    const doc = testSchema.node('doc', null, [
      testSchema.node('heading', { level: 2 }, [testSchema.text('缘起')]),
      testSchema.node('paragraph', null, [testSchema.text('正文内容。')]),
    ]);
    expect(shouldShowInjectedArticleHeader(doc, baseState)).toBe(true);
  });

  it('skips leading empty blocks and pageBreak nodes when checking heading dedup', () => {
    const doc = testSchema.node('doc', null, [
      testSchema.node('pageBreak'),
      testSchema.node('paragraph'),
      testSchema.node('heading', { level: 1 }, [testSchema.text('重修谱序')]),
    ]);
    expect(shouldShowInjectedArticleHeader(doc, baseState)).toBe(false);
  });

  it('does not inject when state is null or title is empty', () => {
    const doc = testSchema.node('doc', null, [
      testSchema.node('paragraph', null, [testSchema.text('正文内容。')]),
    ]);
    expect(shouldShowInjectedArticleHeader(doc, null)).toBe(false);
    expect(
      shouldShowInjectedArticleHeader(doc, { ...baseState, title: '   ' }),
    ).toBe(false);
  });
});
