import type { CoreFrontMatterPayload } from '@yunpu/genealogy-core';
import type React from 'react';
import {
  getFrontMatterFontStack,
  resolveFieldTypography,
} from '../domain/bookCover';
import {
  isCoverBgPresetToken,
  resolveCoverBgImageUrl,
} from '../domain/bookCoverBgPresets';
import type { BookFrontMatterStyle } from '../types';

export function isFieldHighlighted(
  highlightedField: string | null | undefined,
  keys: string[],
): boolean {
  if (!highlightedField) return false;
  return keys.includes(highlightedField);
}

export function highlightClass(active: boolean): string {
  return active
    ? 'outline-2 outline-primary outline-offset-2 rounded-[2px] bg-primary/[0.08] transition-[outline-color,background-color] duration-150 motion-reduce:transition-none'
    : '';
}

function resolveBgImageCss(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const src = isCoverBgPresetToken(trimmed)
    ? resolveCoverBgImageUrl(trimmed)
    : trimmed;
  return src ? `url("${src}")` : undefined;
}

export function fieldTextStyle(
  fieldKey: string,
  style: BookFrontMatterStyle,
  payload: CoreFrontMatterPayload,
  vertical = false,
): React.CSSProperties {
  const typo = resolveFieldTypography(fieldKey, style, payload.fieldStyles);
  const bgImageCss = resolveBgImageCss(typo.backgroundImage);
  const hasAbsolutePos = typo.x !== undefined || typo.y !== undefined;

  return {
    fontFamily: getFrontMatterFontStack(typo.fontFamily),
    fontWeight: typo.fontWeight === 'bold' ? 700 : 400,
    fontStyle: typo.fontStyle === 'italic' ? 'italic' : 'normal',
    fontSize: `${typo.fontSize}px`,
    letterSpacing: `${typo.letterSpacing}px`,
    ...(typo.color ? { color: typo.color } : {}),
    ...(typo.textAlign ? { textAlign: typo.textAlign } : {}),
    ...(typo.backgroundColor ? { backgroundColor: typo.backgroundColor } : {}),
    ...(bgImageCss
      ? {
          backgroundImage: bgImageCss,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }
      : {}),
    ...(hasAbsolutePos
      ? {
          position: 'absolute' as const,
          left: typo.x !== undefined ? `${typo.x}mm` : undefined,
          top: typo.y !== undefined ? `${typo.y}mm` : undefined,
          zIndex: 5,
        }
      : {}),
    ...(typo.width !== undefined ? { width: `${typo.width}mm` } : {}),
    ...(typo.height !== undefined ? { height: `${typo.height}mm` } : {}),
    ...(typo.opacity !== undefined
      ? { opacity: Math.min(100, Math.max(0, typo.opacity)) / 100 }
      : {}),
    ...((typo.writingMode === 'vertical' ||
      (typo.writingMode === undefined && vertical))
      ? {
          writingMode: 'vertical-rl' as const,
          textOrientation: 'upright' as const,
        }
      : typo.writingMode === 'horizontal'
        ? {
            writingMode: 'horizontal-tb' as const,
          }
        : {}),
  };
}
