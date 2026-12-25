import React, { useId } from 'react';
import type { BookGenerationTitleBorderStyle } from '@yunpu/shared';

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
 * 支持横排 / 竖排，并复用在版式设置下拉选择器、吊线图世标与行传世次标题中。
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
  const uid = useId().replace(/:/g, '');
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

  // 样式七：朱砂/砖红回纹角饰双框（区分横/竖 viewBox，避免角饰拉伸压扁）
  if (styleId === 'style_7') {
    return (
      <div
        data-gen-plaque-style="style_7"
        className={`relative inline-flex items-center justify-center bg-[#fdfaf7] text-[#4a3933] font-bold whitespace-nowrap ${padClass} ${textSizeClass} ${className}`}
        style={writingStyle}
      >
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 w-full h-full"
          viewBox={isVertical ? '0 0 36 120' : '0 0 120 36'}
          preserveAspectRatio="none"
        >
          {isVertical ? (
            <>
              <rect
                x="1.2"
                y="1.2"
                width="33.6"
                height="117.6"
                fill="none"
                stroke="#c58879"
                strokeWidth="1.2"
              />
              <rect
                x="4"
                y="4"
                width="28"
                height="112"
                fill="none"
                stroke="#d49e90"
                strokeWidth="0.9"
              />
              <path
                d="M1.2 8 H8 V1.2 M34.8 8 H28 V1.2 M1.2 112 H8 V118.8 M34.8 112 H28 V118.8"
                fill="none"
                stroke="#c58879"
                strokeWidth="1.1"
              />
              <path
                d="M3.5 6 H6 V3.5 M32.5 6 H30 V3.5 M3.5 114 H6 V116.5 M32.5 114 H30 V116.5"
                fill="none"
                stroke="#c58879"
                strokeWidth="0.8"
              />
            </>
          ) : (
            <>
              <rect
                x="1.2"
                y="1.2"
                width="117.6"
                height="33.6"
                fill="none"
                stroke="#c58879"
                strokeWidth="1.2"
              />
              <rect
                x="4"
                y="4"
                width="112"
                height="28"
                fill="none"
                stroke="#d49e90"
                strokeWidth="0.9"
              />
              {/* 四角回纹折角 */}
              <path
                d="M1.2 8 H8 V1.2 M118.8 8 H112 V1.2 M1.2 28 H8 V34.8 M118.8 28 H112 V34.8"
                fill="none"
                stroke="#c58879"
                strokeWidth="1.1"
              />
              <path
                d="M3.5 6 H6 V3.5 M116.5 6 H114 V3.5 M3.5 30 H6 V32.5 M116.5 30 H114 V32.5"
                fill="none"
                stroke="#c58879"
                strokeWidth="0.8"
              />
            </>
          )}
        </svg>
        <span className={`relative z-10 ${labelLeadingClass}`}>{label}</span>
      </div>
    );
  }

  // 样式二 ~ 样式六：SVG 纹样边框（带白底内框 + 墨色细线）
  const patternId = `yp-gen-pat-${styleId}-${uid}`;
  const frameInset = size === 'picker' ? 6 : size === 'xs' ? 3 : 4;

  const renderPatternDef = () => {
    if (styleId === 'style_2') {
      // 样式二：浅底星点十字菱形花纹框
      return (
        <pattern
          id={patternId}
          width="6"
          height="6"
          patternUnits="userSpaceOnUse"
        >
          <rect width="6" height="6" fill="#f3f3f3" />
          <path
            d="M3 0.8 L5.2 3 L3 5.2 L0.8 3 Z"
            fill="none"
            stroke="#2f2f2f"
            strokeWidth="0.7"
          />
          <circle cx="3" cy="3" r="0.85" fill="#2f2f2f" />
        </pattern>
      );
    }
    if (styleId === 'style_3') {
      // 样式三：深色密集雕花纹框
      return (
        <pattern
          id={patternId}
          width="6"
          height="6"
          patternUnits="userSpaceOnUse"
        >
          <rect width="6" height="6" fill="#222222" />
          <path
            d="M3 0.6 L5.4 3 L3 5.4 L0.6 3 Z"
            fill="#ffffff"
            stroke="#222222"
            strokeWidth="0.5"
          />
          <circle cx="3" cy="3" r="0.9" fill="#222222" />
        </pattern>
      );
    }
    if (styleId === 'style_4') {
      // 样式四：传统回纹边框
      return (
        <pattern
          id={patternId}
          width="8"
          height="8"
          patternUnits="userSpaceOnUse"
        >
          <rect width="8" height="8" fill="#ffffff" />
          <path
            d="M1 7 V1 H7 V6 H2.8 V2.8 H5.2 V4.4 H4"
            fill="none"
            stroke="#303030"
            strokeWidth="0.95"
          />
        </pattern>
      );
    }
    if (styleId === 'style_5') {
      // 样式五：45° 细斜纹边框
      return (
        <pattern
          id={patternId}
          width="5"
          height="5"
          patternUnits="userSpaceOnUse"
        >
          <rect width="5" height="5" fill="#ffffff" />
          <path
            d="M-1 1 L1 -1 M0 5 L5 0 M4 6 L6 4"
            stroke="#4a4a4a"
            strokeWidth="0.85"
          />
        </pattern>
      );
    }
    // 样式六：如意云纹/半圆波浪边框
    return (
      <pattern
        id={patternId}
        width="10"
        height="8"
        patternUnits="userSpaceOnUse"
      >
        <rect width="10" height="8" fill="#ffffff" />
        <path
          d="M0 8 A5 5 0 0 1 10 8 M2.2 8 A2.8 2.8 0 0 1 7.8 8"
          fill="none"
          stroke="#262626"
          strokeWidth="0.95"
        />
      </pattern>
    );
  };

  return (
    <div
      data-gen-plaque-style={styleId}
      className={`relative inline-flex items-center justify-center bg-white text-[#4a4540] font-bold whitespace-nowrap ${padClass} ${textSizeClass} ${className}`}
      style={writingStyle}
    >
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 w-full h-full"
      >
        <defs>{renderPatternDef()}</defs>
        <rect
          x="0.5"
          y="0.5"
          width="calc(100% - 1px)"
          height="calc(100% - 1px)"
          fill={`url(#${patternId})`}
          stroke="#333333"
          strokeWidth="1"
        />
        <rect
          x={frameInset}
          y={frameInset}
          width={`calc(100% - ${frameInset * 2}px)`}
          height={`calc(100% - ${frameInset * 2}px)`}
          fill="#ffffff"
          stroke="#444444"
          strokeWidth="0.8"
        />
      </svg>
      <span className={`relative z-10 ${labelLeadingClass}`}>{label}</span>
    </div>
  );
};
