import {
  COVER_TEMPLATE_PALETTES,
  type CoverTemplatePalette,
  type NormalizedCoverStyle,
  type NormalizedTitleStyle,
  TITLE_TEMPLATE_VISUALS,
} from '../domain/bookCover';

export type FrontMatterTabId = 'cover' | 'title';

export interface FrontMatterTabDef {
  id: FrontMatterTabId;
  label: string;
  leftPageLabel: string;
  rightPageLabel: string;
}

export const FRONT_MATTER_TABS: readonly FrontMatterTabDef[] = [
  {
    id: 'cover',
    label: '封面 · 封底',
    leftPageLabel: '封面',
    rightPageLabel: '封底',
  },
  {
    id: 'title',
    label: '扉页 · 版权',
    leftPageLabel: '扉页',
    rightPageLabel: '版权页',
  },
] as const;

export const COVER_TEMPLATE_CARDS: readonly CoverTemplatePalette[] =
  COVER_TEMPLATE_PALETTES;

export interface TitleTemplateCardDef {
  style: NormalizedTitleStyle;
  name: string;
  subtitle: string;
  surfaceBg: string;
  copyrightBg: string;
  inkColor: string;
  accentColor: string;
  bgImageUrl?: string;
}

export const TITLE_TEMPLATE_CARDS: readonly TitleTemplateCardDef[] = [
  {
    style: 'traditional',
    name: '古籍雅韵',
    subtitle: '双龙祥云 · 水墨版权码',
    surfaceBg: TITLE_TEMPLATE_VISUALS.traditional.titlePaperBg,
    copyrightBg: TITLE_TEMPLATE_VISUALS.traditional.copyrightPaperBg,
    inkColor: '#1E1C1A',
    accentColor: '#C8A24A',
  },
  {
    style: 'song_landscape',
    name: '宋韵远山',
    subtitle: '青绿远山 · 描金双龙',
    surfaceBg: TITLE_TEMPLATE_VISUALS.song_landscape.titlePaperBg,
    copyrightBg: TITLE_TEMPLATE_VISUALS.song_landscape.copyrightPaperBg,
    inkColor: '#1E1C1A',
    accentColor: '#8CA394',
    bgImageUrl: TITLE_TEMPLATE_VISUALS.song_landscape.bgImageUrl,
  },
  {
    style: 'palace_dragon',
    name: '宫廷双龙',
    subtitle: '海水江崖 · 仿古宣纸',
    surfaceBg: TITLE_TEMPLATE_VISUALS.palace_dragon.titlePaperBg,
    copyrightBg: TITLE_TEMPLATE_VISUALS.palace_dragon.copyrightPaperBg,
    inkColor: '#1E1C1A',
    accentColor: '#C4A052',
    bgImageUrl: TITLE_TEMPLATE_VISUALS.palace_dragon.bgImageUrl,
  },
  {
    style: 'modern',
    name: '现代素雅',
    subtitle: '素纸细线 · 横排居中',
    surfaceBg: TITLE_TEMPLATE_VISUALS.modern.titlePaperBg,
    copyrightBg: TITLE_TEMPLATE_VISUALS.modern.copyrightPaperBg,
    inkColor: '#1F2933',
    accentColor: '#52606D',
  },
] as const;

export type { NormalizedCoverStyle, NormalizedTitleStyle };
