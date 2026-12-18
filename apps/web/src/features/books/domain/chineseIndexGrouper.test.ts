import { describe, expect, it } from 'vitest';
import {
  formatStrokeGroupLabel,
  getChineseStrokeCount,
  getPinyinInitial,
  groupIndexRowsByStrokeAndPinyin,
} from './chineseIndexGrouper';

describe('chineseIndexGrouper (ADR-0112)', () => {
  it('resolves stroke counts and pinyin initials for common genealogy names', () => {
    expect(getChineseStrokeCount('文祥')).toBe(4);
    expect(getChineseStrokeCount('启元')).toBe(7);
    expect(getChineseStrokeCount('良弼')).toBe(7);
    expect(getChineseStrokeCount('瑞祥')).toBe(13);
    expect(getChineseStrokeCount('箕')).toBe(14);
    expect(formatStrokeGroupLabel(4)).toBe('四画');
    expect(formatStrokeGroupLabel(11)).toBe('十一画');
    expect(formatStrokeGroupLabel(14)).toBe('十四画');
    expect(formatStrokeGroupLabel(0)).toBe('其他');

    expect(getPinyinInitial('启元')).toBe('Q');
    expect(getPinyinInitial('文祥')).toBe('W');
    expect(getPinyinInitial('陈箕')).toBe('C');
    expect(getPinyinInitial('良弼')).toBe('L');
  });

  it('groups index rows by ascending stroke count and A-Z pinyin initial', () => {
    const groups = groupIndexRowsByStrokeAndPinyin([
      { name: '瑞祥', generation: 7, fatherName: '良弼', pageRef: 7 },
      { name: '文祥', generation: 7, fatherName: '良弼', pageRef: 7 },
      { name: '仁祥', generation: 7, fatherName: '良弼', pageRef: 7 },
      { name: '法清', generation: 2, fatherName: '箕', pageRef: 6 },
    ]);

    expect(groups.map((g) => g.strokeLabel)).toEqual(['四画', '八画', '十三画']);
    expect(groups[0].initialGroups.map((ig) => ig.initial)).toEqual(['R', 'W']);
    expect(groups[0].initialGroups[0].rows[0].name).toBe('仁祥');
    expect(groups[0].initialGroups[1].rows[0].name).toBe('文祥');
  });
});
