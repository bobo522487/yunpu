import { describe, expect, it } from 'vitest';
import {
  getGenderAvatarToneClass,
  getGenderBarClass,
  getGenderCardSurfaceClass,
  getGenderFocusBgClass,
  getGenderTopStripeClass,
  type LineageGender,
} from './lineageTheme';

const LEGACY_COLOR_PATTERN = /#[0-9a-fA-F]{3,8}|sky-|rose-|slate-|emerald-/;

describe('lineageTheme 辅助函数与 CSS 令牌契约', () => {
  const genders: LineageGender[] = ['male', 'female', 'unknown'];

  it('性别类辅助函数返回语义化 lineage-* 类名且无硬编码色值或遗留色阶', () => {
    for (const gender of genders) {
      const classes = [
        getGenderTopStripeClass(gender),
        getGenderBarClass(gender),
        getGenderAvatarToneClass(gender),
        getGenderFocusBgClass(gender),
      ];
      for (const cls of classes) {
        expect(cls).toContain(`lineage-${gender}`);
        expect(cls).not.toMatch(LEGACY_COLOR_PATTERN);
      }

      const cardSurface = getGenderCardSurfaceClass(gender);
      expect(cardSurface).not.toMatch(LEGACY_COLOR_PATTERN);
      if (gender === 'unknown') {
        expect(cardSurface).toContain('--surface-subtle');
      } else {
        expect(cardSurface).toContain(`lineage-${gender}`);
      }
    }
  });
});
