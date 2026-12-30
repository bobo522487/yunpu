import React, { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { InspectorSection } from '@/components/ui/inspector-primitives';
import { TITLE_TEMPLATE_VISUALS } from '../domain/bookCover';
import type { BookWritingDirection } from '../types';

export interface PagePresetOption {
  value: string;
  label: string;
}

/** 通用组件页可选视觉预设（ADR-0208 / ADR-0211） */
export const CANVAS_PAGE_PRESET_OPTIONS: readonly PagePresetOption[] = [
  { value: 'none', label: '无' },
  { value: 'blank', label: '空白页' },
  { value: 'cover', label: '封面封一' },
  { value: 'cover_inside', label: '封面封二' },
  { value: 'title_page', label: '扉页正面' },
  { value: 'copyright', label: '扉页反面' },
  { value: 'back_cover_inside', label: '封底封三' },
  { value: 'back_cover', label: '封底封四' },
] as const;

interface PresetVisualStyle {
  bg: string;
  frame: string;
  accent: string;
  vertical?: boolean;
  empty?: boolean;
  labelSlip?: boolean;
}

const PRESET_VISUAL_MAP: Record<string, PresetVisualStyle> = {
  // 无预设（纯净无装饰）
  none: { bg: '#FFFFFF', frame: '#E5E7EB', accent: '#D1D5DB', empty: true },
  // 封面 / 扉页风格预设
  cinnabar_gold: { bg: '#7D201A', frame: '#E6C26B', accent: '#F7E7B4', vertical: true, labelSlip: true },
  pine_gold: { bg: '#16302B', frame: '#DFC07A', accent: '#F4E5B8', vertical: true, labelSlip: true },
  indigo_gold: { bg: '#142642', frame: '#DFC07A', accent: '#F4E5B8', vertical: true, labelSlip: true },
  ochre_ivory: { bg: '#F4ECDC', frame: '#9C6B3B', accent: '#5A3A1B', vertical: true, labelSlip: true },
  modern: { bg: '#F8F9FA', frame: '#D1D5DB', accent: '#1F293A', vertical: false },
  palace_dragon: { bg: '#FAF4E6', frame: '#A43A2C', accent: '#7D201A', vertical: true },
  song_landscape: { bg: '#F6F2E9', frame: '#7A8278', accent: '#2D3A34', vertical: true },
  traditional: { bg: '#F9F5EB', frame: '#2E2A26', accent: '#2E2A26', vertical: true },
  // 组件页角色预设
  blank: { bg: '#FFFFFF', frame: '#E5E7EB', accent: '#D1D5DB', empty: true },
  cover: { bg: '#7D201A', frame: '#E6C26B', accent: '#F7E7B4', vertical: true, labelSlip: true },
  cover_inside: { bg: '#F6F1E7', frame: '#E5DDD0', accent: '#C8B9A6', empty: true },
  title_page: { bg: '#FAF5EB', frame: '#8C221C', accent: '#2E2A26', vertical: true },
  copyright: { bg: '#FAF8F4', frame: '#9CA3AF', accent: '#4B5563', vertical: false },
  back_cover_inside: { bg: '#F6F1E7', frame: '#E5DDD0', accent: '#C8B9A6', empty: true },
  back_cover: { bg: '#142642', frame: '#DFC07A', accent: '#F4E5B8', vertical: true },
};

function renderPresetThumbnail(value: string) {
  if (value === 'none') {
    return (
      <div
        className="relative flex h-14 w-full items-center justify-center overflow-hidden rounded-[5px] border border-dashed border-[#D1D5DB] bg-white dark:bg-card"
        aria-hidden="true"
      >
        <span className="h-[1px] w-7 -rotate-45 bg-[#CBD5E1]" />
      </div>
    );
  }
  const titleBgUrl =
    value === 'palace_dragon' || value === 'song_landscape'
      ? TITLE_TEMPLATE_VISUALS[value]?.bgImageUrl
      : undefined;
  if (titleBgUrl) {
    return (
      <div
        className="relative flex h-14 w-full items-center justify-center overflow-hidden rounded-[5px] border border-black/10 bg-white"
        aria-hidden="true"
      >
        <img
          data-testid={`page-preset-thumb-img-${value}`}
          src={titleBgUrl}
          alt=""
          className="h-full w-full object-cover object-center"
        />
      </div>
    );
  }
  const v = PRESET_VISUAL_MAP[value] ?? {
    bg: '#F5F6F8',
    frame: '#D1D5DB',
    accent: '#6B7280',
  };

  return (
    <div
      className="relative flex h-14 w-full items-center justify-center overflow-hidden rounded-[5px] border border-black/10"
      style={{ backgroundColor: v.bg }}
      aria-hidden="true"
    >
      {/* 内框线 */}
      <div
        className="relative flex h-[44px] w-[34px] items-center justify-center rounded-[2px] border"
        style={{ borderColor: v.frame }}
      >
        {v.empty ? (
          <span
            className="h-2.5 w-2.5 rounded-full border border-dashed opacity-45"
            style={{ borderColor: v.accent }}
          />
        ) : v.labelSlip ? (
          <div className="flex h-full w-full items-start justify-end p-1">
            <div
              className="flex h-7 w-2.5 flex-col items-center justify-center gap-0.5 rounded-[1px] border"
              style={{
                backgroundColor: '#FAF5E8',
                borderColor: v.frame,
              }}
            >
              <span className="h-3 w-0.5 rounded-full bg-[#3A281A]/80" />
            </div>
          </div>
        ) : v.vertical ? (
          <div className="flex items-center gap-1">
            <span
              className="h-6 w-0.5 rounded-full opacity-75"
              style={{ backgroundColor: v.accent }}
            />
            <span
              className="h-7 w-1 rounded-full"
              style={{ backgroundColor: v.accent }}
            />
            <span
              className="h-5 w-0.5 rounded-full opacity-55"
              style={{ backgroundColor: v.accent }}
            />
          </div>
        ) : (
          <div className="flex w-full flex-col gap-1 px-1.5">
            <span
              className="h-1 w-4/5 rounded-full"
              style={{ backgroundColor: v.accent }}
            />
            <span
              className="h-0.5 w-3/5 rounded-full opacity-60"
              style={{ backgroundColor: v.accent }}
            />
            <span
              className="h-0.5 w-2/3 rounded-full opacity-40"
              style={{ backgroundColor: v.accent }}
            />
          </div>
        )}
      </div>
    </div>
  );
}

export interface BookPageCommonPropertySectionsProps {
  /** 唯一标识前缀，用于 data-testid */
  pageId: string;
  projectId?: string;
  disabled: boolean;

  /** 页面 · 预设缩略图网格（传入 options 且非空时展示） */
  presetOptions?: readonly PagePresetOption[];
  presetValue?: string;
  onChangePreset?: (value: string) => void;

  /** 兼容保留的属性（ADR-0211 精简页面属性区后不再在右侧冗余展示标题/排向/背景图） */
  titleValue?: string;
  titlePlaceholder?: string;
  titleReadOnly?: boolean;
  onChangeTitle?: (value: string) => void;
  onBlurTitle?: () => void;
  extraPageRows?: React.ReactNode;
  directionValue?: BookWritingDirection;
  onChangeDirection?: (direction: BookWritingDirection) => void;
  extraLayoutRows?: React.ReactNode;

  /** 背景颜色 */
  backgroundColor?: string;
  onChangeBackgroundColor: (color: string | undefined) => void;
  backgroundImage?: string;
  onChangeBackgroundImage?: (url: string | undefined) => void;
  onUploadFile?: (file: File) => Promise<string | undefined>;
}

/**
 * 谱书编辑器精简页面属性面板（ADR-0211）：
 * - 预设：2 列实时视觉缩略图网格，点选直观切换效果；
 * - 背景：Figma 风格极简色块 + HEX 单行胶囊 + 显隐眼睛开关。
 */
export const BookPageCommonPropertySections: React.FC<
  BookPageCommonPropertySectionsProps
> = ({
  pageId,
  disabled,
  presetOptions,
  presetValue,
  onChangePreset,
  extraLayoutRows,
  backgroundColor,
  onChangeBackgroundColor,
}) => {
  const lastColorRef = useRef<string>(backgroundColor || '#FAF7F2');
  const [hexDraft, setHexDraft] = useState<string>(
    (backgroundColor || '#EFEFEF').replace(/^#/, '').toUpperCase(),
  );

  useEffect(() => {
    if (backgroundColor && backgroundColor.trim()) {
      lastColorRef.current = backgroundColor.trim();
      setHexDraft(backgroundColor.trim().replace(/^#/, '').toUpperCase());
    } else {
      setHexDraft('EFEFEF');
    }
  }, [backgroundColor]);

  const hasColor = Boolean(backgroundColor && backgroundColor.trim());
  const displayHex = hasColor
    ? backgroundColor!.replace(/^#/, '').toUpperCase()
    : 'EFEFEF';
  const swatchColor =
    hasColor && /^#[0-9a-fA-F]{6}$/.test(backgroundColor!.trim())
      ? backgroundColor!.trim()
      : '#EFEFEF';

  const handleToggleBgVisible = () => {
    if (disabled) return;
    if (hasColor) {
      lastColorRef.current = backgroundColor!;
      onChangeBackgroundColor(undefined);
    } else {
      const restored = lastColorRef.current || '#FAF7F2';
      setHexDraft(restored.replace(/^#/, '').toUpperCase());
      onChangeBackgroundColor(restored);
    }
  };

  return (
    <div
      className="flex flex-col gap-5 min-w-0"
      data-testid={`book-page-properties-${pageId}`}
    >
      {presetOptions && presetOptions.length > 0 && onChangePreset && (
        <InspectorSection title="预设">
          <div
            role="radiogroup"
            aria-label="页面预设"
            data-testid={`page-prop-preset-${pageId}`}
            className="grid grid-cols-2 gap-2"
          >
            {presetOptions.map((opt) => {
              const active = (presetValue ?? presetOptions[0]?.value) === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  disabled={disabled}
                  data-testid={`page-preset-card-${pageId}-${opt.value}`}
                  onClick={() => onChangePreset(opt.value)}
                  className={`yp-touch-target group flex flex-col gap-1.5 rounded-[8px] border p-1.5 text-left transition-[border-color,background-color,box-shadow] duration-150 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                    active
                      ? 'border-primary bg-primary/[0.04] ring-1 ring-primary/30'
                      : 'border-[#E7E7E9] dark:border-border bg-white dark:bg-card hover:border-primary/45'
                  }`}
                >
                  {renderPresetThumbnail(opt.value)}
                  <span
                    className={`w-full truncate px-0.5 text-[12px] font-medium ${
                      active
                        ? 'text-primary'
                        : 'text-[#374151] dark:text-foreground'
                    }`}
                  >
                    {opt.label}
                  </span>
                </button>
              );
            })}
          </div>
        </InspectorSection>
      )}

      <InspectorSection title="背景">
        <div
          data-testid={`page-bg-pill-${pageId}`}
          className="flex items-center gap-2 min-w-0"
        >
          <button
            type="button"
            disabled={disabled}
            data-testid={`page-bg-color-${pageId}-toggle`}
            aria-label={hasColor ? '隐藏自定义背景颜色' : '启用自定义背景颜色'}
            title={hasColor ? '隐藏背景颜色（恢复默认）' : '启用背景颜色'}
            onClick={handleToggleBgVisible}
            className="yp-touch-target inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-[6px] text-[#6A7184] transition-colors hover:bg-[#F5F6F8] hover:text-[#1F293A] dark:hover:bg-accent disabled:opacity-50"
          >
            {hasColor ? (
              <Eye size={14} aria-hidden="true" />
            ) : (
              <EyeOff size={14} aria-hidden="true" />
            )}
          </button>

          <div
            className={`flex h-8 flex-1 min-w-0 items-center gap-2 rounded-[6px] bg-[#F5F6F8] dark:bg-muted/60 px-2 transition-opacity ${
              hasColor ? 'opacity-100' : 'opacity-65'
            }`}
          >
            <label className="relative flex h-4.5 w-4.5 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-[4px] border border-black/15">
              <span
                className="block h-full w-full"
                style={{ backgroundColor: swatchColor }}
              />
              <input
                type="color"
                aria-label="页面背景颜色"
                data-testid={`page-bg-color-${pageId}-picker`}
                disabled={disabled}
                value={swatchColor}
                onChange={(e) => {
                  const next = e.target.value.toUpperCase();
                  lastColorRef.current = next;
                  setHexDraft(next.replace(/^#/, ''));
                  onChangeBackgroundColor(next);
                }}
                className="absolute inset-0 cursor-pointer opacity-0"
              />
            </label>

            <input
              type="text"
              aria-label="页面背景颜色色值"
              data-testid={`page-bg-color-${pageId}-hex`}
              disabled={disabled}
              value={hasColor ? displayHex : hexDraft}
              onChange={(e) => {
                const raw = e.target.value.replace(/[^0-9a-fA-F]/g, '').slice(0, 6).toUpperCase();
                setHexDraft(raw);
                if (raw.length === 6) {
                  const next = `#${raw}`;
                  lastColorRef.current = next;
                  onChangeBackgroundColor(next);
                }
              }}
              className="min-w-0 flex-1 bg-transparent text-[13px] font-medium text-[#1F293A] dark:text-foreground tabular-nums focus:outline-none"
            />

            <span className="shrink-0 text-[12px] text-[#6A7184] dark:text-muted-foreground tabular-nums select-none">
              100%
            </span>
          </div>
        </div>
      </InspectorSection>

      {extraLayoutRows && (
        <InspectorSection title="排版">
          {extraLayoutRows}
        </InspectorSection>
      )}
    </div>
  );
};
