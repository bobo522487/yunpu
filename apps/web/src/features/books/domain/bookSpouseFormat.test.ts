import { describe, expect, it } from 'vitest';
import {
  formatBookSpouseName,
  formatBookSpousesText,
  formatDiaoxianSpouseCaption,
  formatSpouseFallbackLine,
  resolveSpouseFallbackPrefix,
} from './bookSpouseFormat';

describe('bookSpouseFormat (ADR-0118)', () => {
  it('preserves full surname for spouses instead of stripping it', () => {
    expect(formatBookSpouseName({ surname: '王', displayName: '王氏' })).toBe('王氏');
    expect(formatBookSpouseName({ surname: '李', displayName: '秀英' })).toBe('李秀英');
    expect(formatBookSpouseName({ surname: null, displayName: '张氏' })).toBe('张氏');
    expect(
      formatBookSpousesText([
        { surname: '王', displayName: '王氏' },
        { surname: '李', displayName: '秀英' },
      ]),
    ).toBe('王氏、李秀英');
  });

  it('resolves spouse fallback prefix by sex and living status', () => {
    expect(
      resolveSpouseFallbackPrefix([{ sex: 'female', isLiving: false }], 'male'),
    ).toBe('妣');
    expect(
      resolveSpouseFallbackPrefix([{ sex: 'female', isLiving: true }], 'male'),
    ).toBe('妻');
    expect(
      resolveSpouseFallbackPrefix(
        [
          { sex: 'female', isLiving: false },
          { sex: 'female', isLiving: true },
        ],
        'male',
      ),
    ).toBe('配');
    expect(
      resolveSpouseFallbackPrefix([{ sex: 'male', isLiving: true }], 'female'),
    ).toBe('夫');
    expect(
      resolveSpouseFallbackPrefix([{ sex: 'unknown', isLiving: false }], 'male'),
    ).toBe('配');
  });

  it('formats spouse fallback line and defaults legacy snapshots to 配', () => {
    expect(formatSpouseFallbackLine({ spousesText: '' })).toBeNull();
    expect(formatSpouseFallbackLine({ spousesText: '王氏' })).toEqual({
      prefix: '配',
      names: '王氏',
      text: '配 王氏',
    });
    expect(
      formatSpouseFallbackLine({
        spousesText: '王氏',
        spouseFallbackPrefix: '妣',
      }),
    ).toEqual({
      prefix: '妣',
      names: '王氏',
      text: '妣 王氏',
    });
  });

  it('formats compact diaoxian spouse captions with truncation', () => {
    expect(formatDiaoxianSpouseCaption(undefined)).toBeUndefined();
    expect(formatDiaoxianSpouseCaption('王氏')).toBe('配王氏');
    expect(formatDiaoxianSpouseCaption('王氏、李秀英', 6)).toBe('配王氏、李…');
  });
});
