import React from 'react';
import {
  INSPECTOR_INPUT_CLASS,
  InspectorPropertyRow,
  InspectorSection,
  InspectorSegmentedControl,
} from '@/components/ui/inspector-primitives';
import type { BookWritingDirection } from '../types';
import {
  InspectorColorControl,
  InspectorImageDrillRow,
} from './BookComponentCommonPropertySections';

export interface PagePresetOption {
  value: string;
  label: string;
}

/** 通用组件页可选视觉预设（不改变页面在目录树中的角色槽位，ADR-0208 Q2） */
export const CANVAS_PAGE_PRESET_OPTIONS: readonly PagePresetOption[] = [
  { value: 'blank', label: '空白组件页' },
  { value: 'cover', label: '封面封一' },
  { value: 'cover_inside', label: '封面封二' },
  { value: 'title_page', label: '扉页正面' },
  { value: 'copyright', label: '扉页反面（牌记）' },
  { value: 'back_cover_inside', label: '封底封三' },
  { value: 'back_cover', label: '封底封四' },
] as const;

const PAGE_DIRECTION_OPTIONS: readonly {
  value: BookWritingDirection;
  label: string;
}[] = [
  { value: 'horizontal', label: '水平' },
  { value: 'vertical', label: '垂直' },
] as const;

export interface BookPageCommonPropertySectionsProps {
  /** 唯一标识前缀，用于 data-testid 和下钻视图 ID */
  pageId: string;
  projectId?: string;
  disabled: boolean;

  /** 页面 · 预设（传入 options 且非空时展示） */
  presetOptions?: readonly PagePresetOption[];
  presetValue?: string;
  onChangePreset?: (value: string) => void;

  /** 页面 · 标题 */
  titleValue: string;
  titlePlaceholder?: string;
  titleReadOnly?: boolean;
  onChangeTitle?: (value: string) => void;
  onBlurTitle?: () => void;

  /** 页面区块附加单行控件（如「收录目录」、封面「纹样 / 题签」） */
  extraPageRows?: React.ReactNode;

  /** 布局 · 排向（水平 / 垂直） */
  directionValue: BookWritingDirection;
  onChangeDirection: (direction: BookWritingDirection) => void;

  /** 布局区块附加单行控件（如文章页奇偶页起收与字号/行距微调） */
  extraLayoutRows?: React.ReactNode;

  /** 样式 · 背景颜色 / 背景图片 */
  backgroundColor?: string;
  onChangeBackgroundColor: (color: string | undefined) => void;
  backgroundImage?: string;
  onChangeBackgroundImage: (url: string | undefined) => void;
  onUploadFile?: (file: File) => Promise<string | undefined>;
}

/**
 * 谱书编辑器统一页面属性检查器三段骨架（ADR-0208）：
 * 1. 页面：预设、标题（+ 角色专属单行扩展）
 * 2. 布局：排向（水平 / 垂直）（+ 角色专属单行扩展）
 * 3. 样式：背景颜色、背景图片（单行入口 + 就地下钻三源选择器）
 *
 * 严格遵循人物详情检查器单行 UI/UE 规范（`inspector-primitives.tsx`）。
 */
export const BookPageCommonPropertySections: React.FC<
  BookPageCommonPropertySectionsProps
> = ({
  pageId,
  projectId,
  disabled,
  presetOptions,
  presetValue,
  onChangePreset,
  titleValue,
  titlePlaceholder = '输入页面标题',
  titleReadOnly = false,
  onChangeTitle,
  onBlurTitle,
  extraPageRows,
  directionValue,
  onChangeDirection,
  extraLayoutRows,
  backgroundColor,
  onChangeBackgroundColor,
  backgroundImage,
  onChangeBackgroundImage,
  onUploadFile,
}) => (
  <div
    className="flex flex-col gap-5 min-w-0"
    data-testid={`book-page-properties-${pageId}`}
  >
    <InspectorSection title="页面">
      {presetOptions && presetOptions.length > 0 && onChangePreset && (
        <InspectorPropertyRow label="预设">
          <select
            aria-label="页面预设"
            data-testid={`page-prop-preset-${pageId}`}
            disabled={disabled}
            value={presetValue ?? presetOptions[0]?.value ?? ''}
            onChange={(e) => onChangePreset(e.target.value)}
            className={INSPECTOR_INPUT_CLASS}
          >
            {presetOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </InspectorPropertyRow>
      )}

      <InspectorPropertyRow label="标题">
        {titleReadOnly || !onChangeTitle ? (
          <div
            data-testid={`page-prop-title-readonly-${pageId}`}
            className="flex h-8 items-center truncate rounded-[8px] border border-transparent px-2 text-[13px] text-[#374151] dark:text-foreground"
          >
            {titleValue || '—'}
          </div>
        ) : (
          <input
            type="text"
            aria-label="页面标题"
            data-testid={`page-prop-title-${pageId}`}
            disabled={disabled}
            value={titleValue}
            placeholder={titlePlaceholder}
            onChange={(e) => onChangeTitle(e.target.value)}
            onBlur={onBlurTitle}
            className={INSPECTOR_INPUT_CLASS}
          />
        )}
      </InspectorPropertyRow>

      {extraPageRows}
    </InspectorSection>

    <InspectorSection title="布局">
      <InspectorPropertyRow label="排向">
        <InspectorSegmentedControl
          ariaLabel="页面排向"
          value={directionValue}
          disabled={disabled}
          options={PAGE_DIRECTION_OPTIONS}
          onChange={onChangeDirection}
        />
      </InspectorPropertyRow>

      {extraLayoutRows}
    </InspectorSection>

    <InspectorSection title="样式">
      <InspectorPropertyRow label="背景颜色">
        <InspectorColorControl
          ariaLabel="页面背景颜色"
          testIdPrefix={`page-bg-color-${pageId}`}
          value={backgroundColor}
          disabled={disabled}
          onChange={onChangeBackgroundColor}
        />
      </InspectorPropertyRow>

      <InspectorImageDrillRow
        projectId={projectId}
        drillId={`page-bg-image-${pageId}`}
        rowLabel="背景图片"
        pickerLabel="页面背景图片"
        testIdPrefix={`page-bg-image-${pageId}`}
        value={backgroundImage}
        disabled={disabled}
        onUploadFile={onUploadFile}
        onChange={onChangeBackgroundImage}
      />
    </InspectorSection>
  </div>
);
