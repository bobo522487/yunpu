export interface SpouseLike {
  displayName?: string | null;
  surname?: string | null;
  sex?: 'male' | 'female' | 'other' | 'unknown' | null;
  isLiving?: boolean | null;
}

export function formatBookSpouseName(spouse: SpouseLike): string {
  const sSurname = spouse.surname?.trim() || '';
  const sRaw = spouse.displayName?.trim() || '';
  if (sSurname && sRaw && !sRaw.startsWith(sSurname)) {
    return `${sSurname}${sRaw}`;
  }
  return sRaw || sSurname;
}

export function formatBookSpousesText(
  spouses: readonly SpouseLike[],
): string | undefined {
  const names = spouses.map(formatBookSpouseName).filter(Boolean);
  return names.length > 0 ? names.join('、') : undefined;
}

/**
 * Resolve the genealogy spouse fallback prefix (配 / 妻 / 夫 / 妣)
 * based on spouse sex and living status (ADR-0118).
 */
export function resolveSpouseFallbackPrefix(
  spouses: readonly SpouseLike[],
  subjectSex?: SpouseLike['sex'],
): '夫' | '妣' | '妻' | '配' {
  if (spouses.length === 0) return '配';

  const allMale = spouses.every((s) => s.sex === 'male');
  if (
    allMale ||
    (subjectSex === 'female' && spouses.every((s) => s.sex !== 'female'))
  ) {
    return '夫';
  }

  const allFemale = spouses.every((s) => s.sex === 'female');
  if (allFemale) {
    if (spouses.every((s) => s.isLiving === false)) return '妣';
    if (spouses.every((s) => s.isLiving === true)) return '妻';
    return '配';
  }

  return '配';
}

export function formatSpouseFallbackLine(entry: {
  spousesText?: string | null;
  spouseFallbackPrefix?: string | null;
}): { prefix: string; names: string; text: string } | null {
  const names = entry.spousesText?.trim();
  if (!names) return null;
  const prefix = entry.spouseFallbackPrefix?.trim() || '配';
  return { prefix, names, text: `${prefix} ${names}` };
}

export function formatDiaoxianSpouseCaption(
  spousesText?: string | null,
  maxChars = 6,
): string | undefined {
  const names = spousesText?.trim();
  if (!names) return undefined;
  const full = `配${names}`;
  const chars = Array.from(full);
  if (chars.length <= maxChars) return full;
  return `${chars.slice(0, Math.max(2, maxChars - 1)).join('')}…`;
}
