import type { CoreFrontMatterPayload } from '@yunpu/genealogy-core';
import type React from 'react';
import {
  getFrontMatterFontStack,
  resolveFieldTypography,
} from '../domain/bookCover';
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

export function fieldTextStyle(
  fieldKey: string,
  style: BookFrontMatterStyle,
  payload: CoreFrontMatterPayload,
  vertical = false,
): React.CSSProperties {
  const typo = resolveFieldTypography(fieldKey, style, payload.fieldStyles);
  return {
    fontFamily: getFrontMatterFontStack(typo.fontFamily),
    fontWeight: 400,
    fontSize: `${typo.fontSize}px`,
    letterSpacing: `${typo.letterSpacing}px`,
    ...(vertical
      ? {
          writingMode: 'vertical-rl' as const,
          textOrientation: 'upright' as const,
        }
      : {}),
  };
}
