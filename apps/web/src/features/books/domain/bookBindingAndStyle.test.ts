import { DEFAULT_FAMILY_LAYOUT } from '@yunpu/shared';
import { describe, expect, it } from 'vitest';
import { BOOK_STYLE_PRESETS } from './bookLayoutPresets';
import {
  applyLineageStyleOrthogonal,
  BINDING_OPTIONS,
  getAllowedPaperSizesForBinding,
  resolveBindingChangePatch,
} from './bookBindingAndStyle';

describe('bookBindingAndStyle (ADR-0181 两步式封面与版式正交约束)', () => {
  it('默认提供古籍线装与硬壳精装两项，且装订尺寸严格受装订方式约束', () => {
    expect(BINDING_OPTIONS.map((o) => o.id)).toEqual(['thread', 'hardcover']);
    expect(BINDING_OPTIONS.map((o) => o.label)).toEqual([
      '古籍线装',
      '硬壳精装',
    ]);

    expect(
      getAllowedPaperSizesForBinding('thread').map((s) => s.id),
    ).toEqual(['thread_185x290']);
    expect(
      getAllowedPaperSizesForBinding('hardcover').map((s) => s.id),
    ).toEqual(['d16_210x285', 'k16_185x260']);
  });

  it('切换到古籍线装时强制锁定 185×290mm 与右开；切换到硬壳精装时自动落到合法 16 开尺寸与左开', () => {
    expect(resolveBindingChangePatch('thread', 'd16_210x285')).toEqual({
      bindingStyle: 'thread',
      openDirection: 'right',
      paperSize: 'thread_185x290',
    });

    expect(resolveBindingChangePatch('hardcover', 'thread_185x290')).toEqual({
      bindingStyle: 'hardcover',
      openDirection: 'left',
      paperSize: 'd16_210x285',
    });

    expect(resolveBindingChangePatch('hardcover', 'k16_185x260')).toEqual({
      bindingStyle: 'hardcover',
      openDirection: 'left',
      paperSize: 'k16_185x260',
    });
  });

  it('第二步切换欧式/苏式/现代式版式时正交解耦，不覆写第一步已选的封面装订与尺寸', () => {
    const modernPreset = BOOK_STYLE_PRESETS.find(
      (p) => p.id === 'modern_double',
    )!;
    const eulerPreset = BOOK_STYLE_PRESETS.find((p) => p.id === 'euler')!;

    // 古籍线装 + 185×290mm 切到现代式，仍保留古籍线装与 185×290mm
    const threadModern = applyLineageStyleOrthogonal(
      {
        ...DEFAULT_FAMILY_LAYOUT,
        bindingStyle: 'thread',
        openDirection: 'right',
        paperSize: 'thread_185x290',
      },
      modernPreset,
      '内部资料·妥善珍藏',
    );
    expect(threadModern.lineageStyle).toBe('modern_double');
    expect(threadModern.bindingStyle).toBe('thread');
    expect(threadModern.paperSize).toBe('thread_185x290');
    expect(threadModern.openDirection).toBe('right');

    // 硬壳精装 + 185×260mm 切到欧式，仍保留硬壳精装与 185×260mm
    const hardcoverEuler = applyLineageStyleOrthogonal(
      {
        ...DEFAULT_FAMILY_LAYOUT,
        bindingStyle: 'hardcover',
        openDirection: 'left',
        paperSize: 'k16_185x260',
      },
      eulerPreset,
      '内部资料·妥善珍藏',
    );
    expect(hardcoverEuler.lineageStyle).toBe('euler');
    expect(hardcoverEuler.bindingStyle).toBe('hardcover');
    expect(hardcoverEuler.paperSize).toBe('k16_185x260');
    expect(hardcoverEuler.openDirection).toBe('left');
  });
});
