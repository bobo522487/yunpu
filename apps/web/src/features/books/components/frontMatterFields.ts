import {
  COVER_TEMPLATE_PALETTES,
  type CoverTemplatePalette,
  type NormalizedCoverStyle,
  type NormalizedTitleStyle,
} from '../domain/bookCover';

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
    leftPageLabel: '封面（封一）',
    rightPageLabel: '封底（封四）',
    groupToggleLabel: '在书中显示封面与封底',
  },
  {
    id: 'title',
    label: '扉页 · 版权',
    leftPageLabel: '扉页 正面',
    rightPageLabel: '扉页 背面（版权页）',
    groupToggleLabel: '在书中显示扉页与版权页',
  },
] as const;

export const COVER_TEMPLATE_CARDS: readonly CoverTemplatePalette[] =
  COVER_TEMPLATE_PALETTES;

export interface TitleTemplateCardDef {
  style: NormalizedTitleStyle;
  name: string;
  subtitle: string;
  surfaceBg: string;
  inkColor: string;
  accentColor: string;
}

export const TITLE_TEMPLATE_CARDS: readonly TitleTemplateCardDef[] = [
  {
    style: 'traditional',
    name: '古籍雅韵',
    subtitle: '双龙祥云 · 水墨版权码',
    surfaceBg: '#FFFDF9',
    inkColor: '#1E1C1A',
    accentColor: '#C8A24A',
  },
  {
    style: 'modern',
    name: '现代素雅',
    subtitle: '素纸细线 · 横排居中',
    surfaceBg: '#FAFAF8',
    inkColor: '#1F2933',
    accentColor: '#52606D',
  },
] as const;

export type { NormalizedCoverStyle, NormalizedTitleStyle };
