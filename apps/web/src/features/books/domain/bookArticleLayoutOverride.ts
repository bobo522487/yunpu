import type { ArticleLayoutOverride, BookLayoutConfig } from '../types';
import { resolveDensityToken } from './bookTypesettingSpec';

export const ARTICLE_FONT_SIZE_DELTA_MIN = -2;
export const ARTICLE_FONT_SIZE_DELTA_MAX = 2;
export const ARTICLE_FONT_SIZE_DELTA_STEP = 0.5;

export const ARTICLE_LINE_HEIGHT_DELTA_MIN = -0.2;
export const ARTICLE_LINE_HEIGHT_DELTA_MAX = 0.2;
export const ARTICLE_LINE_HEIGHT_DELTA_STEP = 0.05;

function clampAndSnap(
  value: number,
  min: number,
  max: number,
  step: number,
  decimals: number,
): number {
  const clamped = Math.max(min, Math.min(max, value));
  const snapped = Math.round(clamped / step) * step;
  return Number(snapped.toFixed(decimals));
}

/** 规范化单篇谱文轻量版式微调；全为默认值时返回 undefined 以保持 JSONB 精简（ADR-0205）。 */
export function normalizeArticleLayoutOverride(
  raw?: ArticleLayoutOverride | null,
): ArticleLayoutOverride | undefined {
  if (!raw) return undefined;
  const out: ArticleLayoutOverride = {};
  if (raw.startOnOddPage === true) {
    out.startOnOddPage = true;
  }
  if (raw.endWithEvenPage === true) {
    out.endWithEvenPage = true;
  }
  if (
    typeof raw.fontSizeDeltaPt === 'number' &&
    Number.isFinite(raw.fontSizeDeltaPt)
  ) {
    const snapped = clampAndSnap(
      raw.fontSizeDeltaPt,
      ARTICLE_FONT_SIZE_DELTA_MIN,
      ARTICLE_FONT_SIZE_DELTA_MAX,
      ARTICLE_FONT_SIZE_DELTA_STEP,
      1,
    );
    if (snapped !== 0) {
      out.fontSizeDeltaPt = snapped;
    }
  }
  if (
    typeof raw.lineHeightDelta === 'number' &&
    Number.isFinite(raw.lineHeightDelta)
  ) {
    const snapped = clampAndSnap(
      raw.lineHeightDelta,
      ARTICLE_LINE_HEIGHT_DELTA_MIN,
      ARTICLE_LINE_HEIGHT_DELTA_MAX,
      ARTICLE_LINE_HEIGHT_DELTA_STEP,
      2,
    );
    if (snapped !== 0) {
      out.lineHeightDelta = snapped;
    }
  }
  if (raw.direction === 'vertical' || raw.direction === 'horizontal') {
    out.direction = raw.direction;
  }
  if (typeof raw.backgroundColor === 'string' && raw.backgroundColor.trim()) {
    out.backgroundColor = raw.backgroundColor.trim();
  }
  if (typeof raw.backgroundImage === 'string' && raw.backgroundImage.trim()) {
    out.backgroundImage = raw.backgroundImage.trim();
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export function hasActiveArticleLayoutOverride(
  raw?: ArticleLayoutOverride | null,
): boolean {
  return Boolean(normalizeArticleLayoutOverride(raw));
}

/**
 * 将单篇谱文的字号/行距微调合并到全书版式配置，生成该篇专属有效版式（ADR-0205）。
 * 若未启用字号或行距微调，原样返回 layout 引用（零额外分配）。
 */
export function resolveArticleEffectiveLayout(
  layout: BookLayoutConfig,
  override?: ArticleLayoutOverride | null,
): BookLayoutConfig {
  const normalized = normalizeArticleLayoutOverride(override);
  if (
    !normalized ||
    (normalized.fontSizeDeltaPt === undefined &&
      normalized.lineHeightDelta === undefined)
  ) {
    return layout;
  }
  const density = resolveDensityToken(layout.density);
  const baseBodyPt = layout.proseTypography?.body?.fontSizePt ?? density.bodyPt;
  const baseBodyFont =
    layout.proseTypography?.body?.fontFamily ?? layout.fontFamily;
  const baseLineHeight =
    layout.proseTypography?.lineHeight ?? density.lineHeightRatio;

  const nextBodyPt =
    normalized.fontSizeDeltaPt !== undefined
      ? Math.max(
          8,
          Math.min(24, Number((baseBodyPt + normalized.fontSizeDeltaPt).toFixed(1))),
        )
      : baseBodyPt;

  const nextLineHeight =
    normalized.lineHeightDelta !== undefined
      ? Math.max(
          1.1,
          Math.min(
            2.6,
            Number((baseLineHeight + normalized.lineHeightDelta).toFixed(2)),
          ),
        )
      : baseLineHeight;

  return {
    ...layout,
    proseTypography: {
      ...layout.proseTypography,
      body: {
        fontFamily: baseBodyFont,
        fontSizePt: nextBodyPt,
      },
      lineHeight: nextLineHeight,
    },
  };
}
