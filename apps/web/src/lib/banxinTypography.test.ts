import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  BANXIN_SERIF_FONT_STACK,
  formatBanxinPageNumber,
  formatBanxinText,
  formatPageNumberLabel,
  getPublicationFontStack,
  getTraditionalBanxinCss,
  renderTraditionalBanxinRailHtml,
  toChineseNumeral,
} from './banxinTypography';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SRC_ROOT = resolve(__dirname, '..');

describe('banxinTypography shared module', () => {
  it('formats Chinese numerals, Banxin page numbers, and running Banxin text', () => {
    expect(toChineseNumeral(1)).toBe('一');
    expect(toChineseNumeral(10)).toBe('十');
    expect(toChineseNumeral(23)).toBe('二十三');
    expect(toChineseNumeral(100)).toBe('一百');
    expect(toChineseNumeral(105)).toBe('一百零五');
    expect(toChineseNumeral(128)).toBe('一百二十八');

    expect(formatBanxinPageNumber(1)).toBe('〇〇一');
    expect(formatBanxinPageNumber(12)).toBe('〇一二');
    expect(formatBanxinPageNumber(105)).toBe('一〇五');

    expect(
      formatBanxinText({
        bookName: '清河张氏',
        volumeNo: '卷一',
        pageNo: 3,
        hallName: '百忍堂',
      }),
    ).toBe('清河张氏卷一〇〇三百忍堂');

    expect(
      formatBanxinText({
        bookName: '清河张氏',
        volumeNo: '卷一',
        pageNo: 3,
        hallName: '百忍堂',
        showHeaderName: false,
        pageNumberStyle: 'arabic',
      }),
    ).toBe('003百忍堂');

    expect(formatPageNumberLabel(5, 'chinese')).toBe('五');
    expect(formatPageNumberLabel(16, 'chinese')).toBe('十六');
    expect(formatPageNumberLabel(5, 'arabic')).toBe('5');
    expect(formatPageNumberLabel(16, 'arabic')).toBe('16');
  });

  it('provides unified publication font stacks and Banxin CSS/HTML rendering', () => {
    expect(getPublicationFontStack('song')).toBe(BANXIN_SERIF_FONT_STACK);
    expect(getPublicationFontStack('zhaohua')).toContain('ZhaohuaMinA');
    expect(getPublicationFontStack('kinghwa')).toContain('KingHwa_OldSong');
    expect(getPublicationFontStack('kai')).toContain('LXGW WenKai GB');
    expect(getPublicationFontStack('fangsong')).toBe(BANXIN_SERIF_FONT_STACK);
    expect(getPublicationFontStack('hei')).toContain('Noto Sans SC');

    const css = getTraditionalBanxinCss();
    expect(css).toContain('.banxin-page-shell');
    expect(css).toContain('.banxin-rail');
    expect(css).toContain(BANXIN_SERIF_FONT_STACK);

    const railHtml = renderTraditionalBanxinRailHtml({
      bookName: '清河<张氏>',
      volumeNo: '卷一',
      articleLabel: '重修谱序',
      pageNo: 7,
      hallName: '百忍堂',
    });
    expect(railHtml).toContain('清河&lt;张氏&gt;');
    expect(railHtml).toContain('〇〇七');
    expect(railHtml).toContain('百忍堂');
  });

  it('severs bidirectional dependency between features/books and features/articles', () => {
    const bookPageScene = readFileSync(
      resolve(SRC_ROOT, 'features/books/domain/bookPageScene.ts'),
      'utf-8',
    );
    const banxinChrome = readFileSync(
      resolve(SRC_ROOT, 'features/books/domain/banxinChromeModel.ts'),
      'utf-8',
    );
    const articleProof = readFileSync(
      resolve(SRC_ROOT, 'features/articles/domain/articleProofHtml.ts'),
      'utf-8',
    );
    const banxinOverlay = readFileSync(
      resolve(SRC_ROOT, 'features/articles/components/BanxinPageOverlay.tsx'),
      'utf-8',
    );

    expect(bookPageScene).not.toMatch(/from\s+['"][^'"]*articles/);
    expect(banxinChrome).not.toMatch(/from\s+['"][^'"]*articles/);
    expect(articleProof).not.toMatch(/from\s+['"][^'"]*books/);
    expect(banxinOverlay).not.toMatch(/from\s+['"][^'"]*books/);
  });
});
