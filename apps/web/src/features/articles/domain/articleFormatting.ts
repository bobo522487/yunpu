export const FONT_FAMILIES = [
  { label: '宋体（默认）', shortLabel: '宋体', value: "'Noto Serif SC', 'Songti SC', 'SimSun', serif" },
  { label: '楷体', shortLabel: '楷体', value: "'Kaiti SC', 'KaiTi', 'STKaiti', 'Noto Serif SC', serif" },
  { label: '仿宋', shortLabel: '仿宋', value: "'FangSong', 'STFangsong', 'Noto Serif SC', serif" },
  { label: '黑体', shortLabel: '黑体', value: "'Noto Sans SC', 'PingFang SC', 'Microsoft YaHei', sans-serif" },
  { label: '等宽体', shortLabel: '等宽体', value: "'JetBrains Mono', monospace" },
] as const;

export const FONT_SIZES = [
  { label: '12px (小五)', shortLabel: '小五', value: '12px' },
  { label: '14px (五号)', shortLabel: '五号', value: '14px' },
  { label: '15px (小四)', shortLabel: '小四', value: '15px' },
  { label: '16px (四号)', shortLabel: '四号', value: '16px' },
  { label: '18px (小三)', shortLabel: '小三', value: '18px' },
  { label: '20px (三号)', shortLabel: '三号', value: '20px' },
  { label: '24px (二号)', shortLabel: '二号', value: '24px' },
  { label: '28px (一号)', shortLabel: '一号', value: '28px' },
  { label: '32px (小初)', shortLabel: '小初', value: '32px' },
] as const;

export const TEXT_COLORS = [
  { label: '默认墨色', value: '' },
  { label: '深黑', value: '#111827' },
  { label: '石青灰', value: '#4B5563' },
  { label: '朱砂红', value: '#991B1B' },
  { label: '赭石棕', value: '#92400E' },
  { label: '松烟绿', value: '#065F46' },
  { label: '靛蓝', value: '#1E40AF' },
  { label: '紫檀', value: '#6B21A8' },
] as const;

export const LINE_HEIGHT_OPTIONS: ReadonlyArray<{
  label: string;
  value: 'default' | '1.5' | '1.8' | '2.0';
}> = [
  { label: '默认行距', value: 'default' },
  { label: '1.5 倍', value: '1.5' },
  { label: '1.8 倍', value: '1.8' },
  { label: '2.0 倍', value: '2.0' },
];

export function getFontFamilyShortLabel(fontFamily: string): string {
  const matched = FONT_FAMILIES.find((f) => f.value === fontFamily);
  return matched ? matched.shortLabel : '宋体';
}

export function getFontSizeShortLabel(fontSize: string): string {
  const matched = FONT_SIZES.find((s) => s.value === fontSize);
  return matched ? matched.shortLabel : fontSize || '四号';
}

export function stepFontSize(currentSize: string, direction: 1 | -1): string {
  const idx = FONT_SIZES.findIndex((s) => s.value === currentSize);
  const baseIdx = idx >= 0 ? idx : FONT_SIZES.findIndex((s) => s.value === '16px');
  const nextIdx = Math.min(FONT_SIZES.length - 1, Math.max(0, baseIdx + direction));
  return FONT_SIZES[nextIdx].value;
}

export function shouldShowSelectionBubbleMenu(params: {
  isPreview: boolean;
  isComposing: boolean;
  selectionEmpty: boolean;
  isImageSelected: boolean;
  selectedText: string;
}): boolean {
  if (params.isPreview || params.isComposing) return false;
  if (params.selectionEmpty || params.isImageSelected) return false;
  return params.selectedText.trim().length > 0;
}

export function clampContextMenuPosition(params: {
  x: number;
  y: number;
  menuWidth: number;
  menuHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  padding?: number;
}): { left: number; top: number } {
  const pad = params.padding ?? 8;
  const maxLeft = Math.max(pad, params.viewportWidth - params.menuWidth - pad);
  const maxTop = Math.max(pad, params.viewportHeight - params.menuHeight - pad);
  return {
    left: Math.min(Math.max(pad, params.x), maxLeft),
    top: Math.min(Math.max(pad, params.y), maxTop),
  };
}
