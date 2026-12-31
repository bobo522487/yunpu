import { describe, expect, it } from 'vitest';
import {
  buildDiaoxianSpouseItems,
  formatBookSpouseName,
  formatBookSpousesText,
  formatDiaoxianSpouseCaption,
  formatSpouseFallbackLine,
  parseLegacySpousesTextToItems,
  resolveDiaoxianSpouseItems,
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

  it('builds structured diaoxian spouse items from biography prefix (ADR-0123 v2)', () => {
    expect(
      buildDiaoxianSpouseItems(
        [
          { surname: '李', displayName: '李氏' },
          { surname: '王', displayName: '王氏' },
        ],
        { configuredPrefix: '配', subjectSex: 'male' },
      ),
    ).toEqual([
      { prefix: '配', name: '李氏' },
      { prefix: '继配', name: '王氏' },
    ]);

    expect(
      buildDiaoxianSpouseItems(
        [
          { surname: '张', displayName: '建国' },
          { surname: '赵', displayName: '明' },
        ],
        { configuredPrefix: '适', subjectSex: 'female' },
      ),
    ).toEqual([
      { prefix: '适', name: '张建国' },
      { prefix: '再适', name: '赵明' },
    ]);

    expect(
      buildDiaoxianSpouseItems(
        [
          { id: 'sp1', surname: '李', displayName: '秀兰' },
          { id: 'sp2', surname: '王', displayName: '桂芬' },
        ],
        {
          configuredPrefix: '配偶：',
          subjectSex: 'male',
          getRoleLabel: (id) => (id === 'sp2' ? '侧室' : undefined),
        },
      ),
    ).toEqual([
      { prefix: '配偶：', name: '李秀兰' },
      { prefix: '侧室', name: '王桂芬' },
    ]);

    expect(parseLegacySpousesTextToItems('李氏、王氏')).toEqual([
      { prefix: '配', name: '李氏' },
      { prefix: '继配', name: '王氏' },
    ]);
  });

  it('strips stray /n, \\n, and newline escapes from diaoxian spouse prefixes and names', () => {
    expect(
      buildDiaoxianSpouseItems(
        [
          { surname: '王', displayName: '王氏/n' },
          { surname: '李', displayName: '李氏\n' },
        ],
        { configuredPrefix: '/n配\n', subjectSex: 'male' },
      ),
    ).toEqual([
      { prefix: '配', name: '王氏' },
      { prefix: '继配', name: '李氏' },
    ]);

    expect(parseLegacySpousesTextToItems('/n配王氏\n、李氏/n')).toEqual([
      { prefix: '配', name: '配王氏' },
      { prefix: '继配', name: '李氏' },
    ]);

    expect(
      resolveDiaoxianSpouseItems(
        {
          spouses: [{ prefix: '/n配', name: '张氏\n' }],
        },
        true,
      ),
    ).toEqual([{ prefix: '配', name: '张氏' }]);
  });
});
