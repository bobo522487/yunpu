import { describe, expect, it } from 'vitest';
import {
  buildArchiveCode,
  buildEyebrow,
  buildSubtitle,
  formatDateWithGanzhi,
  ganzhiYear,
  isFieldHidden,
  parseLegacyEditionRound,
  toChineseOrdinal,
} from './bookCover';

describe('bookCover pure helpers', () => {
  it('builds eyebrow from junwang and hallName without fake defaults', () => {
    expect(buildEyebrow('颍川郡', '聚兴堂')).toBe('颍川郡·聚兴堂');
    expect(buildEyebrow('颍川郡', '')).toBe('颍川郡');
    expect(buildEyebrow('', '聚兴堂')).toBe('聚兴堂');
    expect(buildEyebrow('', '')).toBe('');
    expect(buildEyebrow('颍川郡', '聚兴堂', { showHall: false })).toBe('颍川郡');
    expect(buildEyebrow('颍川郡', '聚兴堂', { showJunwang: false })).toBe('聚兴堂');
  });

  it('computes sexagenary ganzhi year using Lichun (Feb 4) boundary', () => {
    expect(ganzhiYear('2026-12-16')).toBe('丙午');
    expect(ganzhiYear('2026-01-15')).toBe('乙巳');
    expect(ganzhiYear('2026-02-03')).toBe('乙巳');
    expect(ganzhiYear('2026-02-04')).toBe('丙午');
    expect(ganzhiYear('2026-02-05')).toBe('丙午');
    expect(ganzhiYear('')).toBe('');
  });

  it('formats Chinese ordinals 1..99', () => {
    expect(toChineseOrdinal(1)).toBe('一');
    expect(toChineseOrdinal(3)).toBe('三');
    expect(toChineseOrdinal(10)).toBe('十');
    expect(toChineseOrdinal(12)).toBe('十二');
    expect(toChineseOrdinal(20)).toBe('二十');
    expect(toChineseOrdinal(23)).toBe('二十三');
    expect(toChineseOrdinal(0)).toBe('');
    expect(toChineseOrdinal(100)).toBe('');
  });

  it('builds subtitle with ancestorLine, editionNo and ganzhi year', () => {
    expect(
      buildSubtitle({
        ancestorLine: '箕公支脉',
        editionNo: 3,
        date: '2026-12-16',
      }),
    ).toBe('箕公支脉 · 丙午三修');
    expect(
      buildSubtitle({
        ancestorLine: '箕公支脉',
        editionNo: 3,
        date: '2026-12-16',
        showEditionNo: false,
      }),
    ).toBe('箕公支脉');
    expect(
      buildSubtitle({
        ancestorLine: '箕公支脉',
        editionNo: 3,
        date: '2026-12-16',
        showAncestorLine: false,
      }),
    ).toBe('丙午三修');
    expect(buildSubtitle({ ancestorLine: '', editionNo: undefined })).toBe('');
  });

  it('parses legacy editionRound into editionNo or subtitleOverride', () => {
    expect(parseLegacyEditionRound('第三届续修')).toEqual({ editionNo: 3 });
    expect(parseLegacyEditionRound('第12次修')).toEqual({ editionNo: 12 });
    expect(parseLegacyEditionRound('光绪重修本')).toEqual({
      subtitleOverride: '光绪重修本',
    });
  });

  it('builds archive code and formatted date with ganzhi', () => {
    expect(buildArchiveCode('2026', 1)).toBe('YP-2026-001');
    expect(buildArchiveCode('2026-12-16', 12)).toBe('YP-2026-012');
    expect(formatDateWithGanzhi('2026-12-16')).toBe('2026年12月16日 · 丙午年');
  });

  it('checks field visibility with backwards-compatible legacy layout flags', () => {
    expect(isFieldHidden(['cover.hall'], 'cover.hall')).toBe(true);
    expect(isFieldHidden(['cover.hall'], 'cover.volume')).toBe(false);
    expect(
      isFieldHidden(undefined, 'cover.hall', { showCoverHallName: false }),
    ).toBe(true);
    expect(
      isFieldHidden([], 'cover.hall', { showCoverHallName: false }),
    ).toBe(false);
    expect(
      isFieldHidden(undefined, 'cover.volume', { showCoverVolume: false }),
    ).toBe(true);
  });
});
