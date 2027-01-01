import React from 'react';
import type { BookStylePreset } from '../domain/bookLayoutPresets';
import type { BookLayoutConfig, BookRecord } from '../types';
import { BookLayoutSettingsProvider } from './layout-settings/BookLayoutSettingsContext';
import {
  BookGeneralLayoutSection,
  BookIndexTableLayoutSection,
  BookLineageTableLayoutSection,
  BookLineageTreeLayoutSection,
  BookPresetStyleSection,
  BookTypographySection,
} from './layout-settings/BookLayoutSettingsSections';
import {
  DETAIL_TABS,
  HEADER_STYLE_OPTIONS,
  type LayoutPanelSectionKey,
  type LayoutSettingsTab,
} from './layout-settings/layoutSettingsOptions';

export {
  DETAIL_TABS,
  HEADER_STYLE_OPTIONS,
  type LayoutPanelSectionKey,
  type LayoutSettingsTab,
};

export interface BookLayoutSettingsPanelProps {
  book: BookRecord;
  activeTab?: LayoutSettingsTab;
  onTabChange?: (tab: LayoutSettingsTab) => void;
  onLayoutPatch: (patch: Partial<BookLayoutConfig>) => void;
  /** 顶部「版式预设（欧式 / 苏式 / 现代）」单行弹窗选择回调 */
  onSelectPreset?: (preset: BookStylePreset) => void;
  /** 通用区「卷号」当前值与变更回调 */
  volumeNo?: string;
  onVolumeNoChange?: (nextVolumeNo: string) => void;
  /** 嵌入统一设置页时隐藏外层冗余标题条 */
  embedded?: boolean;
  /** 按模块切片渲染（单册上下文编辑区复用；省略则渲染全部设置组） */
  visibleSections?: readonly LayoutPanelSectionKey[];
  /** 单册上下文模式下隐藏整书「显示世系图 / 显示世系表」双开关（统一收口至支系输出范围） */
  hideLineageOutputToggles?: boolean;
  /** 家族「生成设置」模式：仅展示跨体例共性字段（ADR-0194） */
  sharedOnly?: boolean;
  /** 操作各分组时通知外部同步右侧实时预览页 */
  onSectionInteract?: (section: LayoutSettingsTab) => void;
  /** 操作检索表子分组时通知外部将预览切换至「目录 · 检索」对页 */
  onIndexInteract?: () => void;
  /** 从外部快捷入口（如「目录 / 索引 -> 改样式」）进入时自动打开指定设置弹窗 */
  initialDialog?: { kind: 'tocStyle' | 'indexTableStyle'; seq: number } | null;
  onInitialDialogConsumed?: () => void;
  readOnly?: boolean;
  disabled?: boolean;
}

/**
 * 版式设置面板兼容外壳（ADR-0157 / #05）：
 * 复用 `BookLayoutSettingsProvider` 与独立可组合区块组件，保留完整向导页与既有单测接口。
 */
export const BookLayoutSettingsPanel: React.FC<
  BookLayoutSettingsPanelProps
> = ({
  book,
  onLayoutPatch,
  onSelectPreset,
  volumeNo,
  onVolumeNoChange,
  embedded = false,
  visibleSections,
  hideLineageOutputToggles = false,
  sharedOnly = false,
  onSectionInteract,
  onIndexInteract,
  initialDialog,
  onInitialDialogConsumed,
  readOnly = false,
  disabled = false,
}) => {
  const isSliced = Array.isArray(visibleSections);
  const showSection = (key: LayoutPanelSectionKey) =>
    !isSliced || visibleSections.includes(key);
  const showInlineIndex = !isSliced;

  return (
    <BookLayoutSettingsProvider
      book={book}
      onLayoutPatch={onLayoutPatch}
      onSelectPreset={onSelectPreset}
      volumeNo={volumeNo}
      onVolumeNoChange={onVolumeNoChange}
      embedded={embedded}
      hideLineageOutputToggles={hideLineageOutputToggles}
      sharedOnly={sharedOnly}
      onSectionInteract={onSectionInteract}
      onIndexInteract={onIndexInteract}
      initialDialog={initialDialog}
      onInitialDialogConsumed={onInitialDialogConsumed}
      readOnly={readOnly}
      disabled={disabled}
    >
      <div
        data-testid="book-layout-minimal-settings"
        className={
          embedded
            ? 'flex flex-col gap-5'
            : 'flex-1 min-h-0 overflow-y-auto px-4 py-4 pb-16 flex flex-col gap-5 bg-white dark:bg-background'
        }
      >
        {showSection('preset') && <BookPresetStyleSection />}
        {showSection('general') && (
          <BookGeneralLayoutSection showStartPageNo={!embedded || isSliced} />
        )}
        {showSection('style') && <BookTypographySection />}
        {showSection('lineage_tree') && <BookLineageTreeLayoutSection />}
        {showSection('lineage_table') && (
          <BookLineageTableLayoutSection includeInlineIndex={showInlineIndex} />
        )}
        {isSliced && showSection('index') && <BookIndexTableLayoutSection />}
      </div>
    </BookLayoutSettingsProvider>
  );
};
