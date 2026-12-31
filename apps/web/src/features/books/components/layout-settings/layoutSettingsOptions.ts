import type {
  BookBindingStyle,
  BookFontFamily,
  BookOpenDirection,
  BookPaperSize,
} from '@yunpu/shared';
import {
  FONT_OPTIONS as PRESET_PROSE_FONT_OPTIONS,
  HEADER_STYLE_OPTIONS as PRESET_HEADER_STYLE_OPTIONS,
} from '../../domain/bookLayoutPresets';

export type LayoutSettingsTab =
  | 'general'
  | 'style'
  | 'header'
  | 'lineage'
  | 'biography';

export type LayoutPanelSectionKey =
  | 'preset'
  | 'general'
  | 'style'
  | 'toc'
  | 'lineage_tree'
  | 'lineage_table'
  | 'index';

export const GEN_NUM_LABELS: Record<number, string> = {
  5: '五世',
  6: '六世',
  7: '七世',
  8: '八世',
};

export const HEADER_STYLE_OPTIONS = PRESET_HEADER_STYLE_OPTIONS.map((opt) => ({
  value: opt.value,
  label: opt.label,
}));

export const BINDING_STYLE_OPTIONS: ReadonlyArray<{
  value: BookBindingStyle;
  label: string;
}> = [
  { value: 'thread', label: '线装' },
  { value: 'hardcover', label: '精装' },
];

export const OPEN_DIRECTION_OPTIONS: ReadonlyArray<{
  value: BookOpenDirection;
  label: string;
}> = [
  { value: 'right', label: '古籍右开' },
  { value: 'left', label: '现代左开' },
];

export const PAPER_SIZE_OPTIONS: ReadonlyArray<{
  value: BookPaperSize;
  label: string;
}> = [
  { value: 'thread_185x290', label: '标准线装 (185×290mm)' },
  { value: 'd16_210x285', label: '大度16开 (210×285mm)' },
  { value: 'k16_185x260', label: '正度16开 (185×260mm)' },
];

export const PROSE_FONT_FAMILY_OPTIONS: ReadonlyArray<{
  value: BookFontFamily;
  label: string;
}> = PRESET_PROSE_FONT_OPTIONS;

export const CHINESE_FONT_SIZE_OPTIONS: ReadonlyArray<{
  value: string;
  label: string;
}> = [
  { value: '42', label: '初号' },
  { value: '36', label: '小初' },
  { value: '26', label: '一号' },
  { value: '24', label: '小一' },
  { value: '22', label: '二号' },
  { value: '18', label: '小二' },
  { value: '16', label: '三号' },
  { value: '15', label: '小三' },
  { value: '14', label: '四号' },
  { value: '12', label: '小四' },
  { value: '10.5', label: '五号' },
  { value: '9', label: '小五' },
];

export const LINE_HEIGHT_OPTIONS: ReadonlyArray<{
  value: string;
  label: string;
}> = [
  { value: '1.2', label: '1.2 倍' },
  { value: '1.35', label: '1.35 倍' },
  { value: '1.5', label: '1.5 倍' },
  { value: '1.75', label: '1.75 倍' },
  { value: '2', label: '2.0 倍' },
];

export const PROSE_LEVEL_ROWS: ReadonlyArray<{
  key: 'body' | 'h1' | 'h2' | 'h3';
  label: string;
}> = [
  { key: 'body', label: '正文' },
  { key: 'h1', label: '标题 1' },
  { key: 'h2', label: '标题 2' },
  { key: 'h3', label: '标题 3' },
];

export const DETAIL_TABS: ReadonlyArray<{
  id: LayoutSettingsTab;
  label: string;
}> = [
  { id: 'general', label: '通用' },
  { id: 'style', label: '样式' },
  { id: 'header', label: '边框' },
  { id: 'lineage', label: '世系图' },
  { id: 'biography', label: '世系表' },
];

export type ActiveLayoutDialog =
  | null
  | { kind: 'preset' }
  | { kind: 'bindingStyle' }
  | { kind: 'openDirection' }
  | { kind: 'paperSize' }
  | { kind: 'scriptConversion' }
  | { kind: 'allContentDirection' }
  | { kind: 'tocStyle' }
  | { kind: 'articleDirection' }
  | { kind: 'volumeNo' }
  | { kind: 'startPageNo' }
  | { kind: 'proseLevel'; level: 'body' | 'h1' | 'h2' | 'h3'; label: string }
  | { kind: 'lineHeight' }
  | { kind: 'headerStyle' }
  | { kind: 'genBorder' }
  | { kind: 'pageBorder' }
  | { kind: 'pageNumber' }
  | { kind: 'lineageDirection' }
  | { kind: 'lineageVariant' }
  | { kind: 'lineageGenerations' }
  | { kind: 'lineageLineColor' }
  | { kind: 'lineagePersonPageRef' }
  | { kind: 'chartMemberScope' }
  | { kind: 'eulerChartMode' }
  | { kind: 'registerStyle' }
  | { kind: 'registerDirection' }
  | { kind: 'lineageEntryOrder' }
  | { kind: 'childrenOrderPolicy' }
  | { kind: 'photoDisplayMode' }
  | { kind: 'manualBiography' }
  | { kind: 'biographyPunctuation' }
  | { kind: 'childrenPunctuation' }
  | { kind: 'indexTableStyle' }
  | { kind: 'indexTableColumns' };

export function lookupLabel<T extends string>(
  options: ReadonlyArray<{ value: T; label: string }>,
  val: string,
  fallback = '',
): string {
  return options.find((o) => o.value === val)?.label ?? fallback;
}

export function formatProseLevelSummary(
  fontFamily: BookFontFamily,
  fontSizePt: number,
): string {
  const normalizedFont: BookFontFamily =
    fontFamily === 'fangsong' ? 'song' : fontFamily;
  const fontLabel = lookupLabel(
    PROSE_FONT_FAMILY_OPTIONS,
    normalizedFont,
    '思源宋体',
  );
  const sizeLabel =
    CHINESE_FONT_SIZE_OPTIONS.find(
      (o) => Math.abs(Number(o.value) - fontSizePt) < 0.01,
    )?.label ?? `${fontSizePt}pt`;
  return `${fontLabel} · ${sizeLabel}`;
}
