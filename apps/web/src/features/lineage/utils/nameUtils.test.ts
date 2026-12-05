import { describe, expect, test } from 'vitest';
import { resolvePersonCardName } from './nameUtils';

describe('resolvePersonCardName (ADR-0071)', () => {
  test('omits clan surname for same-clan main-line members', () => {
    expect(
      resolvePersonCardName({ surname: '林', name: '文昭' }, false, '林'),
    ).toEqual({
      effectiveSurname: '林',
      displayName: '文昭',
    });

    expect(
      resolvePersonCardName({ surname: '林', name: '林文昭' }, false, '林'),
    ).toEqual({
      effectiveSurname: '林',
      displayName: '文昭',
    });

    expect(
      resolvePersonCardName({ surname: undefined, name: '文昭' }, false, '林'),
    ).toEqual({
      effectiveSurname: '林',
      displayName: '文昭',
    });
  });

  test('preserves own surname for main-line members with a different surname from the clan', () => {
    expect(
      resolvePersonCardName({ surname: '王', name: '明' }, false, '林'),
    ).toEqual({
      effectiveSurname: '王',
      displayName: '王明',
    });

    expect(
      resolvePersonCardName({ surname: '王', name: '王明' }, false, '林'),
    ).toEqual({
      effectiveSurname: '王',
      displayName: '王明',
    });
  });

  test('always preserves surname for attached spouses and never injects clan surname', () => {
    expect(
      resolvePersonCardName({ surname: '陈', name: '芳' }, true, '林'),
    ).toEqual({
      effectiveSurname: '陈',
      displayName: '陈芳',
    });

    expect(
      resolvePersonCardName({ surname: '陈', name: '氏' }, true, '林'),
    ).toEqual({
      effectiveSurname: '陈',
      displayName: '陈氏',
    });

    expect(
      resolvePersonCardName({ surname: undefined, name: '王氏' }, true, '林'),
    ).toEqual({
      effectiveSurname: '',
      displayName: '王氏',
    });

    expect(
      resolvePersonCardName({ surname: undefined, name: '' }, true, '林'),
    ).toEqual({
      effectiveSurname: '',
      displayName: '配偶',
    });
  });
});
