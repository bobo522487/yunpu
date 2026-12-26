import React from 'react';
import type { BookGenerationTitleBorderStyle } from '@yunpu/shared';
import { getGenerationPlaqueImageSpec } from '../domain/generationPlaqueAssets';

export interface GenerationTitlePlaqueProps {
  styleId: BookGenerationTitleBorderStyle;
  label: string;
  orientation?: 'horizontal' | 'vertical';
  /** 下拉选择器中的大号预览条模式 */
  size?: 'xs' | 'sm' | 'picker';
  /** 固定字号（px），用于世系表统一锁定小四 12pt */
  fontSizePx?: number;
  /** 可选覆盖字体家族 */
  fontFamily?: string;
  className?: string;
}

const SERIF_FONT = "'Noto Serif SC', 'Songti SC', 'SimSun', serif";

/**
 * 世数标题边框样式组件（ADR-0125）：
 * 完整还原 9 套传统家谱世标边框（样式一 ~ 样式八 + 无边框），
 * 其中 style_2 ~ style_7 采用用户提供的高清 9-slice PNG 边框图，
 * 支持横排 / 竖排，并复用在版式设置选择器、吊线图世标与行传世次标题中。
 */
export const GenerationTitlePlaque: React.FC<GenerationTitlePlaqueProps> = ({
  styleId,
  label,
  orientation = 'horizontal',
  size = 'sm',
  fontSizePx,
  fontFamily,
  className = '',
}) => {
  const isVertical = orientation === 'vertical';

  const textSizeClass =
    fontSizePx !== undefined
      ? isVertical
        ? 'tracking-[0.06em]'
        : 'tracking-[0.08em]'
      : size === 'picker'
        ? 'text-[14px] tracking-[0.12em]'
        : size === 'xs'
          ? isVertical
            ? 'text-[9.5px] tracking-[0.06em]'
            : 'text-[10px] tracking-[0.04em]'
          : isVertical
            ? 'text-[10.5px] tracking-[0.08em]'
            : 'text-[12px] tracking-[0.08em]';

  const padClass =
    size === 'picker'
      ? 'px-4 py-1.5 min-h-[34px] w-full'
      : size === 'xs'
        ? isVertical
          ? 'min-w-[24px] min-h-[64px] px-[7px] py-[8px]'
          : 'h-[20px] px-2'
        : isVertical
          ? 'min-w-[26px] min-h-[72px] px-[8px] py-[10px]'
          : 'min-h-[24px] px-3.5 py-0.5';

  const labelLeadingClass = isVertical ? 'leading-[1.2]' : 'leading-none';

  const effectiveFontFamily = fontFamily ?? SERIF_FONT;
  const writingStyle: React.CSSProperties = isVertical
    ? {
        fontFamily: effectiveFontFamily,
        ...(fontSizePx !== undefined ? { fontSize: `${fontSizePx}px` } : {}),
        writingMode: 'vertical-rl',
        textOrientation: 'upright',
      }
    : {
        fontFamily: effectiveFontFamily,
        ...(fontSizePx !== undefined ? { fontSize: `${fontSizePx}px` } : {}),
      };

  // 无边框
  if (styleId === 'none') {
    return (
      <div
        data-gen-plaque-style="none"
        className={`inline-flex items-center justify-center font-semibold text-[#4a4540] whitespace-nowrap ${padClass} ${textSizeClass} ${className}`}
        style={writingStyle}
      >
        {label}
      </div>
    );
  }

  // 样式一：黑底白字圆角双线框
  if (styleId === 'style_1') {
    return (
      <div
        data-gen-plaque-style="style_1"
        className={`relative inline-flex items-center justify-center rounded-[5px] bg-[#111111] text-white font-bold whitespace-nowrap ${padClass} ${textSizeClass} ${className}`}
        style={writingStyle}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-[2px] rounded-[3.5px] border border-white/85"
        />
        <span className={`relative z-10 ${labelLeadingClass}`}>{label}</span>
      </div>
    );
  }

  // 样式八：朱红底白字圆角双线框
  if (styleId === 'style_8') {
    return (
      <div
        data-gen-plaque-style="style_8"
        className={`relative inline-flex items-center justify-center rounded-[5px] bg-[#dc1414] text-white font-bold whitespace-nowrap ${padClass} ${textSizeClass} ${className}`}
        style={writingStyle}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-[2px] rounded-[3.5px] border border-white/85"
        />
        <span className={`relative z-10 ${labelLeadingClass}`}>{label}</span>
      </div>
    );
  }

  // 样式二 ~ 样式七：统一采用 9-slice PNG 边框贴图
  const spec = getGenerationPlaqueImageSpec(styleId);
  if (!spec) {
    return (
      <div
        data-gen-plaque-style={styleId}
        className={`inline-flex items-center justify-center font-semibold text-[#4a4540] whitespace-nowrap ${padClass} ${textSizeClass} ${className}`}
        style={writingStyle}
      >
        {label}
      </div>
    );
  }

  const bw = spec.widthPx[size];
  const { top, right, bottom, left } = spec.slice;
  const effectiveFontPx =
    fontSizePx ?? (size === 'picker' ? 14 : size === 'xs' ? 10 : 12);
  const padInlineX = isVertical
    ? Math.ceil(bw) + 2
    : Math.max(10, Math.ceil(bw) + 4);
  const padBlockY = isVertical
    ? Math.max(9, Math.ceil(bw) + 3)
    : size === 'xs'
      ? Math.ceil(bw) + 2
      : Math.max(6, Math.ceil(bw) + 3);
  const minInnerH = !isVertical
    ? Math.ceil(effectiveFontPx + padBlockY * 2)
    : undefined;
  const imagePadClass =
    size === 'picker'
      ? 'min-h-[36px] w-full'
      : isVertical
        ? size === 'xs'
          ? 'min-w-[24px] min-h-[64px]'
          : 'min-w-[26px] min-h-[72px]'
        : '';

  return (
    <div
      data-gen-plaque-style={styleId}
      className={`relative inline-flex items-center justify-center font-bold whitespace-nowrap ${imagePadClass} ${textSizeClass} ${className}`}
      style={{
        ...writingStyle,
        backgroundColor: spec.bgColor,
        color: spec.textColor,
        paddingLeft: `${padInlineX}px`,
        paddingRight: `${padInlineX}px`,
        paddingTop: `${padBlockY}px`,
        paddingBottom: `${padBlockY}px`,
        ...(minInnerH !== undefined ? { minHeight: `${minInnerH}px` } : {}),
      }}
    >
      <span
        aria-hidden="true"
        data-gen-plaque-image={spec.src}
        className="pointer-events-none absolute inset-0"
        style={{
          borderStyle: 'solid',
          borderColor: 'transparent',
          borderWidth: `${bw}px`,
          borderImageSource: `url(${spec.src})`,
          borderImageSlice: `${top} ${right} ${bottom} ${left}`,
          borderImageWidth: `${bw}px`,
          borderImageRepeat: spec.repeat,
        }}
      />
      <span className={`relative z-10 ${labelLeadingClass}`}>{label}</span>
    </div>
  );
};
