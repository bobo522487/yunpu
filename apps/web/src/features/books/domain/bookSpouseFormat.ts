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

function sanitizeDiaoxianSpouseText(raw?: string | null): string {
  if (!raw) return '';
  return raw.replace(/(?:\\n|\/n|\r?\n)+/g, '').trim();
}

export interface DiaoxianSpouseItem {
  prefix: string;
  name: string;
}

/**
 * Resolve structured diaoxian spouse annotations using the biography template's
 * `spouses.prefix` setting (ADR-0123 v2).
 */
export function buildDiaoxianSpouseItems(
  spouses: readonly (SpouseLike & { id?: string })[],
  options: {
    configuredPrefix?: string;
    subjectSex?: SpouseLike['sex'];
    getRoleLabel?: (spouseId: string) => string | undefined;
  } = {},
): DiaoxianSpouseItem[] {
  if (spouses.length === 0) return [];
  const hasExplicit = options.configuredPrefix !== undefined;
  const basePrefix = hasExplicit
    ? sanitizeDiaoxianSpouseText(options.configuredPrefix)
    : options.subjectSex === 'female'
      ? '适'
      : '配';

  const result: DiaoxianSpouseItem[] = [];
  spouses.forEach((sp, index) => {
    const name = sanitizeDiaoxianSpouseText(formatBookSpouseName(sp));
    if (!name) return;
    const rawRel = sanitizeDiaoxianSpouseText(
      sp.id ? options.getRoleLabel?.(sp.id) : undefined,
    );
    let prefix: string;
    if (index === 0) {
      prefix = basePrefix;
    } else if (
      rawRel &&
      rawRel !== '配' &&
      rawRel !== '夫' &&
      rawRel !== '妻'
    ) {
      prefix = rawRel;
    } else if (basePrefix === '配') {
      prefix = '继配';
    } else if (basePrefix === '适') {
      prefix = '再适';
    } else {
      prefix = basePrefix;
    }
    result.push({ prefix, name });
  });
  return result;
}

export function parseLegacySpousesTextToItems(
  spousesText?: string | null,
  fallbackPrefix = '配',
): DiaoxianSpouseItem[] {
  const raw = sanitizeDiaoxianSpouseText(spousesText);
  if (!raw) return [];
  const cleanFallback = sanitizeDiaoxianSpouseText(fallbackPrefix);
  const parts = raw
    .split(/[、,，\s]+/)
    .map((s) => sanitizeDiaoxianSpouseText(s))
    .filter(Boolean);
  return parts.map((name, idx) => ({
    prefix: idx === 0 ? cleanFallback : cleanFallback === '配' ? '继配' : cleanFallback,
    name,
  }));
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

export function resolveDiaoxianSpouseItems(
  person: {
    spouses?: ReadonlyArray<DiaoxianSpouseItem>;
    spousesText?: string;
  },
  showTreeSpouse: boolean,
): DiaoxianSpouseItem[] {
  if (!showTreeSpouse) return [];
  if (person.spouses && person.spouses.length > 0) {
    return person.spouses
      .map((item) => ({
        prefix: sanitizeDiaoxianSpouseText(item.prefix),
        name: sanitizeDiaoxianSpouseText(item.name),
      }))
      .filter((item) => Boolean(item.name));
  }
  return parseLegacySpousesTextToItems(person.spousesText);
}
