import type { BookFrontMatterStyle } from '../types';

export type FrontMatterTabId = 'cover' | 'title';

export interface FrontMatterTabDef {
  id: FrontMatterTabId;
  label: string;
  leftPageLabel: string;
  rightPageLabel: string;
  groupToggleLabel: string;
}

export const FRONT_MATTER_TABS: readonly FrontMatterTabDef[] = [
  {
    id: 'cover',
    label: '封面 · 封底',
    leftPageLabel: '封底（封四）',
    rightPageLabel: '封面（封一）',
    groupToggleLabel: '在书中显示封面与封底',
  },
  {
    id: 'title',
    label: '扉页 · 版权',
    leftPageLabel: '扉页正面',
    rightPageLabel: '扉页背面（版权 / 牌记）',
    groupToggleLabel: '在书中显示扉页与版权页',
  },
] as const;

export interface PairedTemplateCardDef {
  style: BookFrontMatterStyle;
  name: string;
  subtitle: string;
  surfaceBg: string;
  inkColor: string;
}

export const PAIRED_FRONT_MATTER_TEMPLATES: readonly PairedTemplateCardDef[] = [
  {
    style: 'traditional',
    name: '传统',
    subtitle: '宣纸双线 · 竖排右起',
    surfaceBg: '#F4EEE2',
    inkColor: '#2B2118',
  },
  {
    style: 'modern',
    name: '现代',
    subtitle: '素纸细线 · 横排居中',
    surfaceBg: '#FAFAF8',
    inkColor: '#1F2933',
  },
] as const;

/**
 * 切换单个字段的显示/隐藏状态，返回去重且稳定的 `hiddenFields` 数组。
 */
export function toggleHiddenField(
  current: readonly string[] | undefined,
  fieldKey: string,
  visible: boolean,
): string[] {
  const next = new Set(current ?? []);
  if (visible) {
    next.delete(fieldKey);
  } else {
    next.add(fieldKey);
  }
  return Array.from(next);
}
