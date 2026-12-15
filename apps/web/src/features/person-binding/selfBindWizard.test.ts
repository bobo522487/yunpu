import { describe, expect, it } from 'vitest';
import {
  buildAdminContactCopyText,
  buildUnlistedProfileCopyText,
  formatCandidateRelationsLine,
  parseOptionalBirthYear,
} from './selfBindWizard';

describe('ADR-0094 selfBindWizard domain helpers', () => {
  it('parses valid 4-digit birth years and rejects invalid inputs', () => {
    expect(parseOptionalBirthYear('1992')).toBe(1992);
    expect(parseOptionalBirthYear(' 1988 ')).toBe(1988);
    expect(parseOptionalBirthYear('')).toBeUndefined();
    expect(parseOptionalBirthYear('92')).toBeUndefined();
    expect(parseOptionalBirthYear('abc')).toBeUndefined();
  });

  it('formats disambiguation relation line cleanly', () => {
    expect(
      formatCandidateRelationsLine({
        fatherName: '陈建国',
        motherName: '李秀兰',
        spouseNames: ['王芳'],
      }),
    ).toBe('父：陈建国 · 母：李秀兰 · 配偶：王芳');

    expect(
      formatCandidateRelationsLine({
        fatherName: '陈建国',
        motherName: null,
        spouseNames: [],
      }),
    ).toBe('父：陈建国');
  });

  it('builds actionable copy texts for admin binding and unlisted registration', () => {
    expect(
      buildAdminContactCopyText({
        displayName: '陈伟',
        lineageName: '迁川支系',
        generation: 18,
        birthYear: 1990,
        fatherName: '陈建国',
      }),
    ).toContain('所属谱系：迁川支系');

    expect(
      buildUnlistedProfileCopyText({
        name: '陈明',
        sex: 'male',
        birthYear: '1995',
        fatherName: '陈建国',
      }),
    ).toContain('父亲姓名：陈建国');
  });
});
