import type { BookGenerationTitleBorderStyle } from '@yunpu/shared';

export type GenerationPlaqueImageStyleId =
  | 'style_2'
  | 'style_3'
  | 'style_4'
  | 'style_5'
  | 'style_6'
  | 'style_7';

export interface GenerationPlaqueImageSpec {
  src: string;
  /** 基于原始 54×150 PNG 的 9-slice 内缩像素值 */
  slice: { top: number; right: number; bottom: number; left: number };
  repeat: 'round' | 'stretch';
  textColor: string;
  bgColor: string;
  /** Web DOM 各尺寸档位下的边框渲染宽度（px） */
  widthPx: { xs: number; sm: number; picker: number };
  /** PDF Canvas 相对短边比例（用于保证角饰清晰不压字） */
  pdfWidthRatio: number;
}

/**
 * 世数标题边框图片资源映射（style_2 ~ style_7）：
 * Web CSS `border-image` 与 PDF Canvas 9-slice 共用同一份切片参数，保证双端一致。
 */
export const GENERATION_PLAQUE_IMAGE_SPECS: Readonly<
  Record<GenerationPlaqueImageStyleId, GenerationPlaqueImageSpec>
> = {
  style_2: {
    src: '/images/generation-plaques/style_2.png',
    slice: { top: 9, right: 9, bottom: 9, left: 9 },
    repeat: 'round',
    textColor: '#3a3530',
    bgColor: '#ffffff',
    widthPx: { xs: 4.5, sm: 6, picker: 8 },
    pdfWidthRatio: 0.2,
  },
  style_3: {
    src: '/images/generation-plaques/style_3.png',
    slice: { top: 9, right: 9, bottom: 9, left: 9 },
    repeat: 'round',
    textColor: '#3a3530',
    bgColor: '#ffffff',
    widthPx: { xs: 4.5, sm: 6, picker: 8 },
    pdfWidthRatio: 0.2,
  },
  style_4: {
    src: '/images/generation-plaques/style_4.png',
    slice: { top: 9, right: 9, bottom: 10, left: 9 },
    repeat: 'round',
    textColor: '#3a3530',
    bgColor: '#ffffff',
    widthPx: { xs: 4.5, sm: 6, picker: 8 },
    pdfWidthRatio: 0.2,
  },
  style_5: {
    src: '/images/generation-plaques/style_5.png',
    slice: { top: 9, right: 9, bottom: 9, left: 9 },
    repeat: 'round',
    textColor: '#3a3530',
    bgColor: '#ffffff',
    widthPx: { xs: 4.5, sm: 6, picker: 8 },
    pdfWidthRatio: 0.2,
  },
  style_6: {
    src: '/images/generation-plaques/style_6.png',
    slice: { top: 10, right: 10, bottom: 10, left: 10 },
    repeat: 'round',
    textColor: '#3a3530',
    bgColor: '#ffffff',
    widthPx: { xs: 5, sm: 6.5, picker: 8.5 },
    pdfWidthRatio: 0.21,
  },
  style_7: {
    src: '/images/generation-plaques/style_7.png',
    slice: { top: 12, right: 12, bottom: 12, left: 12 },
    repeat: 'stretch',
    textColor: '#4a3933',
    bgColor: '#fdfaf7',
    widthPx: { xs: 5.5, sm: 7, picker: 9 },
    pdfWidthRatio: 0.24,
  },
};

export function getGenerationPlaqueImageSpec(
  styleId: BookGenerationTitleBorderStyle,
): GenerationPlaqueImageSpec | null {
  if (Object.hasOwn(GENERATION_PLAQUE_IMAGE_SPECS, styleId)) {
    return GENERATION_PLAQUE_IMAGE_SPECS[
      styleId as GenerationPlaqueImageStyleId
    ];
  }
  return null;
}
