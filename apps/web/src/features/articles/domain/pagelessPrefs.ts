export type PagelessBackgroundId = 'white' | 'rice' | 'mist';
export type PagelessWidthId = 'standard' | 'wide' | 'full';

export interface PagelessBackgroundOption {
  id: PagelessBackgroundId;
  label: string;
  swatchColor: string;
}

export interface PagelessWidthOption {
  id: PagelessWidthId;
  label: string;
}

export const PAGELESS_BACKGROUND_OPTIONS: readonly PagelessBackgroundOption[] = [
  { id: 'white', label: '纯白', swatchColor: '#FFFFFF' },
  { id: 'rice', label: '暖宣', swatchColor: '#F6EFE0' },
  { id: 'mist', label: '护眼灰', swatchColor: '#E8EDF2' },
];

export const PAGELESS_WIDTH_OPTIONS: readonly PagelessWidthOption[] = [
  { id: 'standard', label: '标准' },
  { id: 'wide', label: '宽幅' },
  { id: 'full', label: '全宽' },
];

export const PAGELESS_BG_KEY = 'yunpu:article-editor-pageless-bg';
export const PAGELESS_WIDTH_KEY = 'yunpu:article-editor-pageless-width';
export const LEGACY_FULL_WIDTH_KEY = 'yunpu:article-editor-full-width';

export function isPagelessBackgroundId(
  value: unknown,
): value is PagelessBackgroundId {
  return value === 'white' || value === 'rice' || value === 'mist';
}

export function isPagelessWidthId(value: unknown): value is PagelessWidthId {
  return value === 'standard' || value === 'wide' || value === 'full';
}

export function loadPagelessBackground(
  storage: Pick<Storage, 'getItem'> | null | undefined,
): PagelessBackgroundId {
  try {
    const raw = storage?.getItem(PAGELESS_BG_KEY);
    return isPagelessBackgroundId(raw) ? raw : 'white';
  } catch {
    return 'white';
  }
}

export function savePagelessBackground(
  storage: Pick<Storage, 'setItem'> | null | undefined,
  next: PagelessBackgroundId,
): void {
  try {
    storage?.setItem(PAGELESS_BG_KEY, next);
  } catch {
    // ignore storage errors in restricted environments
  }
}

export function loadPagelessWidth(
  storage: Pick<Storage, 'getItem'> | null | undefined,
): PagelessWidthId {
  try {
    const raw = storage?.getItem(PAGELESS_WIDTH_KEY);
    if (isPagelessWidthId(raw)) {
      return raw;
    }
    if (storage?.getItem(LEGACY_FULL_WIDTH_KEY) === '1') {
      return 'full';
    }
    return 'standard';
  } catch {
    return 'standard';
  }
}

export function savePagelessWidth(
  storage: Pick<Storage, 'setItem'> | null | undefined,
  next: PagelessWidthId,
): void {
  try {
    storage?.setItem(PAGELESS_WIDTH_KEY, next);
    storage?.setItem(LEGACY_FULL_WIDTH_KEY, next === 'full' ? '1' : '0');
  } catch {
    // ignore storage errors in restricted environments
  }
}
