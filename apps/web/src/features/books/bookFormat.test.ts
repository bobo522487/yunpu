import { describe, expect, it } from 'vitest';
import {
  formatBanxinMiddleParts,
  formatBanxinPageNumber,
  formatBanxinText,
} from './bookFormat';

describe('bookFormat Banxin helpers', () => {
  it('formats 3-digit traditional Chinese Banxin page numbers', () => {
    expect(formatBanxinPageNumber(1)).toBe('〇〇一');
    expect(formatBanxinPageNumber(9)).toBe('〇〇九');
    expect(formatBanxinPageNumber(12)).toBe('〇一二');
    expect(formatBanxinPageNumber(108)).toBe('一〇八');
  });

  it('builds canonical Banxin string like 张氏族谱卷一〇〇一百忍堂', () => {
    expect(
      formatBanxinText({
        bookName: '张氏族谱',
        volumeNo: '卷一',
        pageNo: 1,
        hallName: '百忍堂',
        showHeaderName: true,
        showHallName: true,
        pageNumberStyle: 'chinese',
      }),
    ).toBe('张氏族谱卷一〇〇一百忍堂');

    expect(
      formatBanxinText({
        bookName: '张氏族谱',
        volumeNo: '卷一',
        pageNo: 12,
        hallName: '百忍堂',
        showHeaderName: false,
        showHallName: true,
        pageNumberStyle: 'arabic',
      }),
    ).toBe('012百忍堂');
  });

  it('formats Banxin middle parts with optional bold volumeNo and deduplicated chapter/article title', () => {
    // Left page with volumeNo + chapter + article title
    expect(
      formatBanxinMiddleParts({
        railOnLeft: true,
        volumeNo: '卷一',
        chapterTitle: '世系',
        articleTitle: '陈氏家谱源流世系',
        bookSubtitle: '箕公支系 · 丙午三修',
      }),
    ).toEqual({
      volumeNo: '卷一',
      bodyText: '世系 · 陈氏家谱源流世系',
    });

    // Left page without volumeNo and identical chapter/article title (deduplicated)
    expect(
      formatBanxinMiddleParts({
        railOnLeft: true,
        volumeNo: '',
        chapterTitle: '凡例',
        articleTitle: '凡例',
        bookSubtitle: '箕公支系 · 丙午三修',
      }),
    ).toEqual({
      volumeNo: '',
      bodyText: '凡例',
    });

    // Right page uses bookSubtitle when present
    expect(
      formatBanxinMiddleParts({
        railOnLeft: false,
        volumeNo: '卷一',
        chapterTitle: '世系',
        articleTitle: '陈氏家谱源流世系',
        bookSubtitle: '箕公支系 · 丙午三修',
      }),
    ).toEqual({
      volumeNo: '',
      bodyText: '箕公支系 · 丙午三修',
    });

    // Right page falls back to volumeNo + chapter/title when subtitle is empty
    expect(
      formatBanxinMiddleParts({
        railOnLeft: false,
        volumeNo: '卷上',
        chapterTitle: '序言',
        articleTitle: '清河张氏云岭支系谱序',
        bookSubtitle: '',
      }),
    ).toEqual({
      volumeNo: '卷上',
      bodyText: '序言 · 清河张氏云岭支系谱序',
    });
  });
});
