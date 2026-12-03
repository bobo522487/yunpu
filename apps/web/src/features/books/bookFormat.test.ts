import { describe, expect, it } from 'vitest';
import {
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
});
