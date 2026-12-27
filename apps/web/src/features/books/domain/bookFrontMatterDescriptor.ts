import type { FrontMatterBgPageKey } from '@yunpu/shared';
import type { CompiledPage, FixedBookPageKey } from '../types';

export interface FrontMatterPageDescriptor {
  readonly pageKey: FrontMatterBgPageKey;
  /** 所属固定页槽位（用于按需移出固定页与启用状态判定） */
  readonly fixedPageKey: Extract<
    FixedBookPageKey,
    'cover' | 'title_page' | 'back_cover'
  >;
  /** 编辑态聚焦画布标题 */
  readonly focusedLabel: string;
  /** 该装帧节点在聚焦画布中展示的关联物理面类型（如封一+封二同属封面切片） */
  readonly slicePageTypes: readonly CompiledPage['type'][];
  /** 进入该切片时默认聚焦的物理面类型 */
  readonly preferredPageType: CompiledPage['type'];
  /** 画布可点击组件 ID 前缀；空数组表示该页无画布可点击组件（自动隐藏右侧组件清单） */
  readonly clickableSpecPrefixes: readonly string[];
}

/**
 * 谱书 6 个装帧面（封一 / 封二 / 扉页 / 牌记 / 封三 / 封四）的单一事实描述表（SSOT）：
 * 统一收口聚焦画布切片、固定页归属与画布可点击组件前缀，避免多模块散落硬编码导致错链或前缀漂移。
 */
export const FRONT_MATTER_PAGE_DESCRIPTORS: Readonly<
  Record<FrontMatterBgPageKey, FrontMatterPageDescriptor>
> = {
  cover: {
    pageKey: 'cover',
    fixedPageKey: 'cover',
    focusedLabel: '封面',
    slicePageTypes: ['cover', 'cover_inside'],
    preferredPageType: 'cover',
    clickableSpecPrefixes: ['cover.'],
  },
  cover_inside: {
    pageKey: 'cover_inside',
    fixedPageKey: 'cover',
    focusedLabel: '封二内衬',
    slicePageTypes: ['cover', 'cover_inside'],
    preferredPageType: 'cover_inside',
    clickableSpecPrefixes: [],
  },
  title_page: {
    pageKey: 'title_page',
    fixedPageKey: 'title_page',
    focusedLabel: '扉页',
    slicePageTypes: ['title_page', 'copyright'],
    preferredPageType: 'title_page',
    clickableSpecPrefixes: ['title.'],
  },
  copyright: {
    pageKey: 'copyright',
    fixedPageKey: 'title_page',
    focusedLabel: '版权牌记',
    slicePageTypes: ['title_page', 'copyright'],
    preferredPageType: 'copyright',
    clickableSpecPrefixes: ['copyright.'],
  },
  back_cover_inside: {
    pageKey: 'back_cover_inside',
    fixedPageKey: 'back_cover',
    focusedLabel: '封三内衬',
    slicePageTypes: ['back_cover_inside', 'back_cover'],
    preferredPageType: 'back_cover_inside',
    clickableSpecPrefixes: [],
  },
  back_cover: {
    pageKey: 'back_cover',
    fixedPageKey: 'back_cover',
    focusedLabel: '封底',
    slicePageTypes: ['back_cover_inside', 'back_cover'],
    preferredPageType: 'back_cover',
    clickableSpecPrefixes: ['back.'],
  },
};

export function getFrontMatterPageDescriptor(
  pageKey: FrontMatterBgPageKey,
): FrontMatterPageDescriptor {
  return FRONT_MATTER_PAGE_DESCRIPTORS[pageKey];
}
