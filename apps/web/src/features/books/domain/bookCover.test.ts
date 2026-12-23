import { describe, expect, it } from 'vitest';
import {
  buildSealText,
  CHINESE_FONT_SIZE_OPTIONS,
  COVER_PATTERN_OPTIONS,
  COVER_TEMPLATE_PALETTES,
  getCoverPatternCssUrl,
  normalizeCoverPattern,
  formatChineseFontSizeLabel,
  formatChineseYearMonth,
  FRONT_MATTER_FONT_OPTIONS,
  getFrontMatterFontStack,
  normalizeCoverStyle,
  normalizeTitleStyle,
  resolveCoverSubtitle,
  resolveFieldTypography,
  sanitizeQrImageDataUrl,
  snapToChineseFontSize,
  TITLE_TEMPLATE_VISUALS,
} from './bookCover';

describe('bookCover domain helpers (ADR-0103)', () => {
  it('normalizes cover and title styles with legacy compatibility', () => {
    expect(normalizeCoverStyle(undefined)).toBe('cinnabar_gold');
    expect(normalizeCoverStyle('traditional')).toBe('cinnabar_gold');
    expect(normalizeCoverStyle('cinnabar_gold')).toBe('cinnabar_gold');
    expect(normalizeCoverStyle('pine_gold')).toBe('pine_gold');
    expect(normalizeCoverStyle('indigo_gold')).toBe('indigo_gold');
    expect(normalizeCoverStyle('ochre_ivory')).toBe('ochre_ivory');
    expect(normalizeCoverStyle('modern')).toBe('modern');

    expect(normalizeTitleStyle(undefined)).toBe('palace_dragon');
    expect(normalizeTitleStyle('pine_gold')).toBe('palace_dragon');
    expect(normalizeTitleStyle('palace_dragon')).toBe('palace_dragon');
    expect(normalizeTitleStyle('song_landscape')).toBe('song_landscape');
    expect(normalizeTitleStyle('modern')).toBe('modern');
    expect(normalizeTitleStyle('traditional')).toBe('traditional');
    expect(TITLE_TEMPLATE_VISUALS.song_landscape.bgImageUrl).toBe(
      '/images/front-matter/title-song-landscape.jpg',
    );
    expect(TITLE_TEMPLATE_VISUALS.palace_dragon.bgImageUrl).toBe(
      '/images/front-matter/title-palace-dragon.jpg',
    );

    expect(COVER_TEMPLATE_PALETTES.map((p) => p.style)).toEqual([
      'indigo_gold',
      'cinnabar_gold',
      'ochre_ivory',
      'pine_gold',
    ]);
    expect(COVER_TEMPLATE_PALETTES.map((p) => p.name)).toEqual([
      '藏青',
      '绛红',
      '宣黄',
      '墨绿',
    ]);
    expect(COVER_TEMPLATE_PALETTES[0].clothBg).toBe('#2C5081');
    expect(COVER_TEMPLATE_PALETTES[0].clothBorder).toBe('#1E3A63');
    expect(COVER_TEMPLATE_PALETTES[0].name).toBe('藏青');
    expect(COVER_TEMPLATE_PALETTES[1].clothBg).toBe('#8C221C');
    expect(COVER_TEMPLATE_PALETTES[2].clothBg).toBe('#C9A735');
    expect(COVER_TEMPLATE_PALETTES[3].clothBg).toBe('#132220');
  });

  it('builds 4-char vermilion seal text from hallName with safe fallback', () => {
    expect(buildSealText('聚兴堂')).toBe('聚兴堂印');
    expect(buildSealText('颍川聚兴堂')).toBe('颍川聚兴');
    expect(buildSealText('百忍')).toBe('百忍之印');
    expect(buildSealText('')).toBe('宗谱珍藏');
    expect(buildSealText(undefined)).toBe('宗谱珍藏');
  });

  it('formats ISO dates and year-month strings into classical Chinese year-month', () => {
    expect(formatChineseYearMonth('2026-10')).toBe('二零二六年十月');
    expect(formatChineseYearMonth('2026-10-15')).toBe('二零二六年十月');
    expect(formatChineseYearMonth('2026-01')).toBe('二零二六年一月');
    expect(formatChineseYearMonth('2026-12')).toBe('二零二六年十二月');
    expect(formatChineseYearMonth('2026')).toBe('二零二六年');
    expect(formatChineseYearMonth('二零二六年十月')).toBe('二零二六年十月');
    expect(formatChineseYearMonth('')).toBe('');
  });

  it('resolves coverSubtitle with explicit empty string honored and legacy fallback', () => {
    expect(
      resolveCoverSubtitle({ coverSubtitle: '箕公支系 · 丙午三修' }),
    ).toBe('箕公支系 · 丙午三修');
    expect(
      resolveCoverSubtitle({
        coverSubtitle: '',
        ancestorLine: '箕公支系',
        editionNo: 3,
      }),
    ).toBe('');
    expect(
      resolveCoverSubtitle({ subtitleOverride: '旧版副标题' }),
    ).toBe('旧版副标题');
    expect(
      resolveCoverSubtitle(
        { ancestorLine: '箕公支系', editionNo: 3 },
        '2026-10',
      ),
    ).toBe('箕公支系 · 丙午三修');
  });

  it('resolves per-field typography defaults (classical zhaohua+kinghwa, modern hei+song) and custom overrides', () => {
    expect(FRONT_MATTER_FONT_OPTIONS.map((f) => f.value)).toEqual([
      'zhaohua',
      'kinghwa',
      'song',
      'hei',
      'qijic',
      'kai',
      'mashanzheng',
    ]);
    expect(getFrontMatterFontStack('zhaohua')).toContain('"ZhaohuaMinA"');
    expect(getFrontMatterFontStack('kinghwa')).toContain('"KingHwa_OldSong"');
    expect(getFrontMatterFontStack('qijic')).toContain('"QIJIC"');
    // Legacy fangsong maps smoothly to 思源宋体
    expect(getFrontMatterFontStack('fangsong')).toContain('"Noto Serif SC"');

    const defCoverTitle = resolveFieldTypography('cover.title', 'pine_gold');
    expect(defCoverTitle.fontFamily).toBe('zhaohua');
    expect(defCoverTitle.fontSize).toBeGreaterThan(20);
    expect(resolveFieldTypography('title.editor', 'pine_gold').fontFamily).toBe('kinghwa');
    expect(resolveFieldTypography('cover.title', 'modern').fontFamily).toBe('hei');
    expect(resolveFieldTypography('cover.subtitle', 'modern').fontFamily).toBe('song');

    const custom = resolveFieldTypography('cover.title', 'pine_gold', {
      'cover.title': { fontFamily: 'mashanzheng', fontSize: 40, letterSpacing: 8 },
    });
    expect(custom).toEqual({
      fontFamily: 'mashanzheng',
      fontSize: 40,
      letterSpacing: 8,
    });
  });

  it('sanitizes QR image data URLs and guards against prototype keys / out-of-range typography', () => {
    expect(sanitizeQrImageDataUrl('data:image/png;base64,iVBORw0KGgo=')).toBe(
      'data:image/png;base64,iVBORw0KGgo=',
    );
    expect(sanitizeQrImageDataUrl('data:image/svg+xml;base64,PHN2Zz4=')).toBeUndefined();
    expect(sanitizeQrImageDataUrl('https://cdn.example.com/qr.png')).toBe('https://cdn.example.com/qr.png');
    expect(sanitizeQrImageDataUrl('javascript:alert(1)')).toBeUndefined();

    expect(getFrontMatterFontStack('constructor' as never)).toContain('"ZhaohuaMinA"');
    const clamped = resolveFieldTypography('cover.title', 'pine_gold', {
      'cover.title': { fontFamily: 'toString' as never, fontSize: 999, letterSpacing: -99 },
    });
    expect(clamped).toEqual({
      fontFamily: 'zhaohua',
      fontSize: 72,
      letterSpacing: -4,
    });
  });

  it('maps 13 standard Chinese font size tiers and snaps legacy px values cleanly', () => {
    expect(CHINESE_FONT_SIZE_OPTIONS.length).toBe(13);
    expect(formatChineseFontSizeLabel(56)).toBe('初号');
    expect(formatChineseFontSizeLabel(48)).toBe('小初');
    expect(formatChineseFontSizeLabel(35)).toBe('一号');
    expect(formatChineseFontSizeLabel(14)).toBe('五号');
    expect(formatChineseFontSizeLabel(12)).toBe('小五');
    expect(formatChineseFontSizeLabel(10)).toBe('六号');
    // 历史保存的 38px 吸附至最接近的一号(35px)
    expect(snapToChineseFontSize(38)).toBe(35);
    expect(formatChineseFontSizeLabel(38)).toBe('一号');
  });

  it('exposes only 无/回纹/梅花/团龙 patterns and silently falls back legacy pattern_2~4 to none', () => {
    expect(COVER_PATTERN_OPTIONS.map((o) => [o.id, o.label])).toEqual([
      ['none', '无'],
      ['pattern_1', '回纹'],
      ['plum', '梅花'],
      ['round_dragon', '团龙'],
    ]);
    expect(normalizeCoverPattern('pattern_1')).toBe('pattern_1');
    expect(normalizeCoverPattern('plum')).toBe('plum');
    expect(normalizeCoverPattern('round_dragon')).toBe('round_dragon');
    expect(normalizeCoverPattern('pattern_2')).toBe('none');
    expect(normalizeCoverPattern('pattern_3')).toBe('none');
    expect(normalizeCoverPattern('pattern_4')).toBe('none');
    expect(getCoverPatternCssUrl('plum')).toContain('data:image/svg+xml');
    expect(getCoverPatternCssUrl('round_dragon')).toContain('data:image/svg+xml');
    expect(getCoverPatternCssUrl('pattern_2')).toBeUndefined();
  });
});
