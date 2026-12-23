import {
  extractFamilyLayoutConfig,
  type BookBindingStyle,
  type BookPaperSize,
  type FamilyFrontMatterDefaults,
  type FamilyLayoutConfigInput,
} from '@yunpu/shared';
import type { BookStylePreset } from './bookLayoutPresets';

export interface BindingOptionMeta {
  id: BookBindingStyle;
  label: string;
  subtitle: string;
  defaultPaperSize: BookPaperSize;
  allowedPaperSizes: readonly PaperSizeOptionMeta[];
}

export interface PaperSizeOptionMeta {
  id: BookPaperSize;
  label: string;
  caption: string;
}

export const THREAD_PAPER_SIZES: readonly PaperSizeOptionMeta[] = [
  {
    id: 'thread_185x290',
    label: '185×290mm',
    caption: '古籍标准线装开本',
  },
] as const;

export const HARDCOVER_PAPER_SIZES: readonly PaperSizeOptionMeta[] = [
  {
    id: 'd16_210x285',
    label: '210×285mm',
    caption: '大 16 开',
  },
  {
    id: 'k16_185x260',
    label: '185×260mm',
    caption: '小 16 开',
  },
] as const;

export const BINDING_OPTIONS: readonly BindingOptionMeta[] = [
  {
    id: 'thread',
    label: '古籍线装',
    subtitle: '传统右开 · 185×290mm',
    defaultPaperSize: 'thread_185x290',
    allowedPaperSizes: THREAD_PAPER_SIZES,
  },
  {
    id: 'hardcover',
    label: '硬壳精装',
    subtitle: '现代左开 · 210×285 / 185×260mm',
    defaultPaperSize: 'd16_210x285',
    allowedPaperSizes: HARDCOVER_PAPER_SIZES,
  },
] as const;

/** 根据装订方式返回合法装订尺寸列表（ADR-0181）。 */
export function getAllowedPaperSizesForBinding(
  bindingStyle: BookBindingStyle,
): readonly PaperSizeOptionMeta[] {
  return bindingStyle === 'hardcover'
    ? HARDCOVER_PAPER_SIZES
    : THREAD_PAPER_SIZES;
}

/** 规范化装订方式与尺寸组合：古籍线装强制锁定 185×290mm，硬壳精装仅允许 210×285mm 或 185×260mm。 */
export function resolveBindingChangePatch(
  nextBinding: BookBindingStyle,
  currentPaperSize?: BookPaperSize | null,
): {
  bindingStyle: BookBindingStyle;
  openDirection: 'right' | 'left';
  paperSize: BookPaperSize;
} {
  if (nextBinding === 'thread') {
    return {
      bindingStyle: 'thread',
      openDirection: 'right',
      paperSize: 'thread_185x290',
    };
  }
  const validHardcoverSize: BookPaperSize =
    currentPaperSize === 'd16_210x285' || currentPaperSize === 'k16_185x260'
      ? currentPaperSize
      : 'd16_210x285';
  return {
    bindingStyle: 'hardcover',
    openDirection: 'left',
    paperSize: validHardcoverSize,
  };
}

/**
 * 两步正交解耦应用版式预设（ADR-0181）：
 * 仅切换内页版式（欧式 / 苏式 / 现代式）及其配套排版规则，严格保留用户第一步已选的封面装订方式与尺寸。
 */
export function applyLineageStyleOrthogonal(
  current: FamilyLayoutConfigInput,
  preset: BookStylePreset,
  defaultCustodyNote: string,
): FamilyLayoutConfigInput {
  const keepCustomBio = current.biographyTemplate?.customized === true;
  const isModernPreset = preset.id === 'modern_double';
  const nextDefaults: FamilyFrontMatterDefaults = {
    ...(current.frontMatterDefaults ?? {}),
    ...(isModernPreset && current.frontMatterDefaults?.summary === undefined
      ? { summary: defaultCustodyNote }
      : {}),
  };
  const {
    bindingStyle: _ignoredBinding,
    openDirection: _ignoredOpenDirection,
    paperSize: _ignoredPaperSize,
    ...styleOnlyPatch
  } = preset.layoutPatch;

  return extractFamilyLayoutConfig({
    ...current,
    ...styleOnlyPatch,
    bindingStyle: current.bindingStyle ?? 'thread',
    openDirection: current.openDirection ?? 'right',
    paperSize: current.paperSize ?? 'thread_185x290',
    showBackCoverJunwang: isModernPreset,
    showBackCoverHallName: isModernPreset,
    showBackCoverCustodyNote: isModernPreset,
    frontMatterDefaults: nextDefaults,
    biographyTemplate: keepCustomBio ? current.biographyTemplate : undefined,
  });
}
