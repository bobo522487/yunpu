import React, { useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Italic,
  Minus,
  MoveHorizontal,
  MoveVertical,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  INSPECTOR_INPUT_CLASS,
  InspectorDrillButton,
  InspectorPropertyRow,
  InspectorSection,
  InspectorSegmentedControl,
} from '@/components/ui/inspector-primitives';
import { Button } from '@/components/ui/button';
import { uploadArticleAssetRequest } from '../../articles/api';
import {
  CHINESE_FONT_SIZE_OPTIONS,
  FRONT_MATTER_FONT_OPTIONS,
  snapToChineseFontSize,
} from '../domain/bookCover';
import {
  COVER_BG_PRESETS,
  encodeCoverBgPresetToken,
  getCoverBgPresetDataUri,
  isCoverBgPresetToken,
  resolveCoverBgImageUrl,
} from '../domain/bookCoverBgPresets';
import type {
  BookFontStyle,
  BookFontWeight,
  BookImageFitMode,
  BookTextAlign,
  FrontMatterFontFamily,
} from '../types';
import { useBookInspectorDrill } from './BookInspectorDrillContext';

export interface ComponentBoxValues {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  writingMode?: 'horizontal' | 'vertical';
}

export interface ComponentAppearanceValues {
  hidden: boolean;
  opacity?: number;
  backgroundColor?: string;
  backgroundImage?: string;
}

export interface ComponentTextStyleValues {
  color?: string;
  fontFamily: FrontMatterFontFamily;
  fontSize: number;
  textAlign?: BookTextAlign;
  fontWeight?: BookFontWeight;
  fontStyle?: BookFontStyle;
  letterSpacing: number;
}

export const INSPECTOR_BG_COLOR_SWATCHES = [
  { hex: '#FAF7F2', label: '宣纸白' },
  { hex: '#F4DA6B', label: '题签金' },
  { hex: '#8C221C', label: '朱砂红' },
  { hex: '#0F213A', label: '靛青' },
  { hex: '#132220', label: '松墨绿' },
  { hex: '#FFFFFF', label: '纯白' },
] as const;

export const INSPECTOR_TEXT_COLOR_SWATCHES = [
  { hex: '#1C1815', label: '墨黑' },
  { hex: '#5C544D', label: '松烟灰' },
  { hex: '#8C221C', label: '朱砂红' },
  { hex: '#B8860B', label: '鎏金' },
  { hex: '#0F213A', label: '藏青' },
  { hex: '#FAF7EE', label: '宣白' },
] as const;

const IMAGE_FIT_OPTIONS: readonly {
  value: BookImageFitMode;
  label: string;
}[] = [
  { value: 'cover', label: '裁切' },
  { value: 'contain', label: '适应' },
  { value: 'fill', label: '拉伸' },
] as const;

const TEXT_ALIGN_OPTIONS: readonly {
  value: BookTextAlign;
  label: string;
  Icon: typeof AlignLeft;
}[] = [
  { value: 'left', label: '左对齐', Icon: AlignLeft },
  { value: 'center', label: '居中', Icon: AlignCenter },
  { value: 'right', label: '右对齐', Icon: AlignRight },
] as const;

const FIGMA_PILL_BASE_CLASS =
  'h-8 w-full rounded-[6px] border border-transparent bg-[#F5F6F8] dark:bg-muted/60 text-[12px] text-[#1F293A] dark:text-foreground transition-colors hover:border-[#E2E4E9] dark:hover:border-border focus-within:border-primary focus-within:bg-white dark:focus-within:bg-card';

function parseOptionalMm(raw: string, min: number): number | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const num = Number(trimmed);
  if (!Number.isFinite(num)) return undefined;
  return Math.round(Math.min(500, Math.max(min, num)) * 10) / 10;
}

function clampOpacity(raw: number): number {
  if (!Number.isFinite(raw)) return 100;
  return Math.round(Math.min(100, Math.max(0, raw)));
}

export function resolveInspectorPreviewImageSrc(raw?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (isCoverBgPresetToken(trimmed)) {
    return resolveCoverBgImageUrl(trimmed) ?? null;
  }
  return trimmed;
}

export function describeInspectorImageSummary(raw?: string): string {
  if (!raw || !raw.trim()) return '未设置';
  const trimmed = raw.trim();
  if (isCoverBgPresetToken(trimmed)) {
    const preset = COVER_BG_PRESETS.find(
      (p) => encodeCoverBgPresetToken(p.id) === trimmed,
    );
    return preset ? `预设 · ${preset.label}` : '内置预设';
  }
  if (trimmed.startsWith('data:')) return '已上传图片';
  const clean = trimmed.split('?')[0] ?? trimmed;
  const segments = clean.split('/').filter(Boolean);
  const tail = segments[segments.length - 1];
  return tail ? decodeURIComponent(tail).slice(0, 18) : '已设置图片';
}

export interface InspectorSingleRowNumberInputProps {
  ariaLabel: string;
  testId?: string;
  value?: number;
  unit: string;
  min?: number;
  max?: number;
  step?: number;
  placeholder?: string;
  disabled: boolean;
  onChange: (raw: string) => void;
}

/** 单行数值输入框（带右侧单位后缀，严格遵循 32px 行高与 tabular-nums，ADR-0208） */
export const InspectorSingleRowNumberInput: React.FC<
  InspectorSingleRowNumberInputProps
> = ({
  ariaLabel,
  testId,
  value,
  unit,
  min,
  max,
  step = 0.5,
  placeholder = '自动',
  disabled,
  onChange,
}) => (
  <div className="relative flex items-center min-w-0">
    <input
      type="number"
      step={step}
      min={min}
      max={max}
      aria-label={ariaLabel}
      data-testid={testId}
      disabled={disabled}
      placeholder={placeholder}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value)}
      className={`${INSPECTOR_INPUT_CLASS} pr-9 tabular-nums`}
    />
    <span
      aria-hidden="true"
      className="pointer-events-none absolute right-2.5 text-[12px] font-medium text-[#9CA3AF] select-none"
    >
      {unit}
    </span>
  </div>
);

interface FigmaPrefixNumberPillProps {
  prefix: string;
  ariaLabel: string;
  testId?: string;
  value?: number;
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  placeholder?: string;
  disabled: boolean;
  onChange: (raw: string) => void;
}

/** Figma 风格紧凑胶囊数值框：内嵌前缀（X/Y/W/H/A）+ 数值 + 单位后缀（ADR-0211） */
const FigmaPrefixNumberPill: React.FC<FigmaPrefixNumberPillProps> = ({
  prefix,
  ariaLabel,
  testId,
  value,
  unit,
  min,
  max,
  step = 0.5,
  placeholder = '自动',
  disabled,
  onChange,
}) => (
  <div
    className={`flex items-center gap-1.5 px-2 min-w-0 ${FIGMA_PILL_BASE_CLASS} ${
      disabled ? 'opacity-60' : ''
    }`}
  >
    <span
      aria-hidden="true"
      className="shrink-0 text-[12px] font-medium text-[#8C93A3] dark:text-muted-foreground select-none"
    >
      {prefix}
    </span>
    <input
      type="number"
      step={step}
      min={min}
      max={max}
      aria-label={ariaLabel}
      data-testid={testId}
      disabled={disabled}
      placeholder={placeholder}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value)}
      className="min-w-0 flex-1 bg-transparent text-[12px] font-medium text-[#1F293A] dark:text-foreground placeholder:text-[#9CA3AF] focus:outline-none tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
    />
    {unit && (
      <span
        aria-hidden="true"
        className="shrink-0 text-[12px] text-[#9CA3AF] select-none"
      >
        {unit}
      </span>
    )}
  </div>
);

export interface InspectorColorControlProps {
  ariaLabel: string;
  testIdPrefix: string;
  value?: string;
  fallbackColor?: string;
  disabled: boolean;
  onChange: (next: string | undefined) => void;
}

/**
 * Figma 风格单行颜色胶囊控件（ADR-0211）：
 * `[👁 显隐] [色块 + HEX + 100%] [- 清除]`
 */
export const InspectorColorControl: React.FC<InspectorColorControlProps> = ({
  ariaLabel,
  testIdPrefix,
  value,
  fallbackColor = '#1C1815',
  disabled,
  onChange,
}) => {
  const [lastColor, setLastColor] = useState<string>(value || fallbackColor);

  useEffect(() => {
    if (value && value.trim()) {
      setLastColor(value.trim());
    }
  }, [value]);

  const hasColor = Boolean(value && value.trim());
  const normalizedHex =
    value && /^#[0-9a-fA-F]{6}$/.test(value.trim())
      ? value.trim()
      : fallbackColor;
  const displayHex = value ? value.trim().replace(/^#/, '').toUpperCase() : '';

  return (
    <div className="flex items-center gap-1.5 min-w-0">
      <button
        type="button"
        disabled={disabled}
        aria-label={hasColor ? `隐藏${ariaLabel}` : `显示${ariaLabel}`}
        aria-pressed={hasColor}
        data-testid={`${testIdPrefix}-toggle`}
        onClick={() => onChange(hasColor ? undefined : lastColor || fallbackColor)}
        className="yp-touch-target inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-[6px] text-[#6A7184] transition-colors hover:bg-[#F5F6F8] hover:text-[#1F293A] dark:text-muted-foreground dark:hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50"
      >
        {hasColor ? (
          <Eye size={14} aria-hidden="true" />
        ) : (
          <EyeOff size={14} aria-hidden="true" />
        )}
      </button>

      <div
        className={`flex flex-1 items-center gap-2 px-2 min-w-0 ${FIGMA_PILL_BASE_CLASS} ${
          disabled ? 'opacity-60' : ''
        }`}
      >
        <label
          className="relative inline-flex h-4.5 w-4.5 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-[4px] border border-black/15"
          title={`选择${ariaLabel}`}
          style={{
            backgroundColor: hasColor ? value : 'transparent',
            backgroundImage: hasColor
              ? undefined
              : 'linear-gradient(135deg, transparent 45%, #dc2626 48%, #dc2626 52%, transparent 55%)',
          }}
        >
          <input
            type="color"
            aria-label={ariaLabel}
            data-testid={`${testIdPrefix}-picker`}
            disabled={disabled}
            value={normalizedHex}
            onChange={(e) => onChange(e.target.value)}
            className="absolute inset-0 cursor-pointer opacity-0 disabled:cursor-not-allowed"
          />
        </label>

        <input
          type="text"
          aria-label={`${ariaLabel}色值`}
          data-testid={`${testIdPrefix}-hex`}
          disabled={disabled}
          value={displayHex}
          placeholder="默认"
          maxLength={32}
          onChange={(e) => {
            const raw = e.target.value.trim();
            if (!raw) {
              onChange(undefined);
              return;
            }
            const next = /^[0-9a-fA-F]{3,8}$/.test(raw) ? `#${raw}` : raw;
            onChange(next);
          }}
          className="min-w-0 flex-1 bg-transparent font-mono text-[12px] text-[#1F293A] dark:text-foreground placeholder:font-sans placeholder:text-[#9CA3AF] focus:outline-none tabular-nums"
        />

        <span
          aria-hidden="true"
          className="shrink-0 text-[12px] text-[#6A7184] dark:text-muted-foreground tabular-nums select-none"
        >
          {hasColor ? '100%' : '0%'}
        </span>
      </div>

      {hasColor && !disabled && (
        <button
          type="button"
          aria-label={`清除${ariaLabel}`}
          title={`清除${ariaLabel}`}
          data-testid={`${testIdPrefix}-clear`}
          onClick={() => onChange(undefined)}
          className="yp-touch-target inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-[6px] text-[#6A7184] transition-colors hover:bg-[#F5F6F8] hover:text-[#1F293A] dark:text-muted-foreground dark:hover:bg-accent"
        >
          <Minus size={14} aria-hidden="true" />
        </button>
      )}
    </div>
  );
};

export interface InspectorImagePickerSubViewProps {
  projectId?: string;
  label: string;
  testIdPrefix: string;
  initialValue?: string;
  disabled: boolean;
  onUploadFile?: (file: File) => Promise<string | undefined>;
  onChange: (next: string | undefined) => void;
}

/**
 * 三源图片选择器子视图（上传 / 内置预设 / 外链 URL），
 * 供就地下钻面板或无下钻上下文时的展开态共用（ADR-0208）。
 */
export const InspectorImagePickerSubView: React.FC<
  InspectorImagePickerSubViewProps
> = ({
  projectId,
  label,
  testIdPrefix,
  initialValue,
  disabled,
  onUploadFile,
  onChange,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [value, setValue] = useState<string | undefined>(initialValue);
  const [sourceTab, setSourceTab] = useState<'upload' | 'preset' | 'url'>(() =>
    isCoverBgPresetToken(initialValue)
      ? 'preset'
      : initialValue
        ? 'url'
        : 'upload',
  );
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    setValue(initialValue);
  }, [initialValue]);

  const commit = (next: string | undefined) => {
    setValue(next);
    onChange(next);
  };

  const previewSrc = resolveInspectorPreviewImageSrc(value);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || disabled) return;
    setUploading(true);
    try {
      if (onUploadFile) {
        const uploadedUrl = await onUploadFile(file);
        if (uploadedUrl) {
          commit(uploadedUrl);
          toast.success(`已上传${label}`);
        }
        return;
      }
      if (!projectId) {
        toast.error('当前未关联家族项目，无法上传图片');
        return;
      }
      const res = await uploadArticleAssetRequest(
        projectId,
        file,
        file.type || 'image/png',
        { title: file.name || label },
      );
      if (res?.url) {
        commit(res.url);
        toast.success(`已上传${label}`);
      }
    } catch {
      toast.error(`${label}上传失败，请稍后重试`);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="flex flex-col gap-4 min-w-0" data-testid={`${testIdPrefix}-picker`}>
      <InspectorSegmentedControl
        ariaLabel={`${label}来源`}
        value={sourceTab}
        disabled={disabled}
        options={[
          { value: 'upload', label: '上传' },
          { value: 'preset', label: '预设' },
          { value: 'url', label: '链接' },
        ]}
        onChange={(next) => setSourceTab(next)}
      />

      {previewSrc && (
        <div className="flex items-center gap-2 rounded-[8px] border border-[#E7E7E9] dark:border-border bg-[#FAFAFB] dark:bg-muted/30 p-2">
          <img
            src={previewSrc}
            alt={`${label}预览`}
            className="h-9 w-12 shrink-0 rounded-[4px] border border-black/10 object-cover bg-white"
          />
          <span className="min-w-0 flex-1 truncate text-[12px] text-[#374151] dark:text-foreground">
            {describeInspectorImageSummary(value)}
          </span>
          {!disabled && (
            <button
              type="button"
              aria-label={`清除${label}`}
              data-testid={`${testIdPrefix}-clear`}
              onClick={() => commit(undefined)}
              className="yp-touch-target inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-[6px] text-[#6A7184] transition-colors hover:bg-destructive/10 hover:text-destructive"
            >
              <Trash2 size={13} aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      {sourceTab === 'upload' && (
        <div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/svg+xml"
            disabled={disabled || uploading}
            onChange={(e) => void handleFileChange(e)}
            className="hidden"
          />
          <button
            type="button"
            disabled={disabled || uploading}
            data-testid={`${testIdPrefix}-upload-btn`}
            onClick={() => fileInputRef.current?.click()}
            className="yp-touch-target inline-flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border border-dashed border-[#D1D5DB] dark:border-border bg-white dark:bg-card text-[13px] font-medium text-[#1F293A] dark:text-foreground transition-colors hover:border-primary/60 hover:text-primary disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Upload size={14} aria-hidden="true" />
            <span>{uploading ? '正在上传…' : `选择本地图片`}</span>
          </button>
        </div>
      )}

      {sourceTab === 'preset' && (
        <div className="grid grid-cols-3 gap-2">
          {COVER_BG_PRESETS.map((preset) => {
            const token = encodeCoverBgPresetToken(preset.id);
            const active = value === token;
            const uri = getCoverBgPresetDataUri(preset.id);
            return (
              <button
                key={preset.id}
                type="button"
                disabled={disabled}
                aria-pressed={active}
                data-testid={`${testIdPrefix}-preset-${preset.id}`}
                onClick={() => commit(token)}
                className={`yp-touch-target flex cursor-pointer flex-col items-center gap-1 rounded-[8px] border p-1 text-center transition-colors disabled:cursor-not-allowed ${
                  active
                    ? 'border-primary bg-primary/[0.06] text-primary'
                    : 'border-[#E7E7E9] dark:border-border bg-white dark:bg-card text-[#6A7184] hover:border-[#D1D5DB] hover:text-[#1F293A]'
                }`}
              >
                {uri ? (
                  <img
                    src={uri}
                    alt={preset.label}
                    className="h-9 w-full rounded-[4px] object-cover"
                  />
                ) : (
                  <span className="flex h-9 w-full items-center justify-center rounded-[4px] bg-muted">
                    <ImageIcon size={13} aria-hidden="true" />
                  </span>
                )}
                <span className="w-full truncate text-[12px] font-medium">
                  {preset.label}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {sourceTab === 'url' && (
        <input
          type="url"
          aria-label={`${label}地址`}
          data-testid={`${testIdPrefix}-url-input`}
          disabled={disabled}
          value={isCoverBgPresetToken(value) ? '' : (value ?? '')}
          placeholder="https://… 输入图片链接"
          onChange={(e) => {
            const next = e.target.value.trim();
            commit(next ? next : undefined);
          }}
          className={INSPECTOR_INPUT_CLASS}
        />
      )}
    </div>
  );
};

export interface InspectorImageDrillRowProps {
  projectId?: string;
  drillId: string;
  rowLabel: string;
  pickerLabel: string;
  testIdPrefix: string;
  value?: string;
  disabled: boolean;
  onUploadFile?: (file: File) => Promise<string | undefined>;
  onChange: (next: string | undefined) => void;
}

/**
 * 单行图片属性入口（ADR-0208）：
 * 主视图严格呈现为 32px 单行 `InspectorDrillButton`，点击就地下钻进入三源图片选择器。
 */
export const InspectorImageDrillRow: React.FC<InspectorImageDrillRowProps> = ({
  projectId,
  drillId,
  rowLabel,
  pickerLabel,
  testIdPrefix,
  value,
  disabled,
  onUploadFile,
  onChange,
}) => {
  const drill = useBookInspectorDrill();
  const [inlineExpanded, setInlineExpanded] = useState(false);
  const previewSrc = resolveInspectorPreviewImageSrc(value);
  const summary = describeInspectorImageSummary(value);

  const handleOpen = () => {
    if (disabled) return;
    if (drill) {
      drill.openDrill({
        id: drillId,
        title: pickerLabel,
        render: () => (
          <InspectorImagePickerSubView
            projectId={projectId}
            label={pickerLabel}
            testIdPrefix={testIdPrefix}
            initialValue={value}
            disabled={disabled}
            onUploadFile={onUploadFile}
            onChange={onChange}
          />
        ),
      });
    } else {
      setInlineExpanded((prev) => !prev);
    }
  };

  return (
    <div className="flex flex-col gap-2 min-w-0">
      <InspectorPropertyRow label={rowLabel}>
        <div className="flex items-center gap-1.5 min-w-0">
          {previewSrc && (
            <img
              src={previewSrc}
              alt=""
              aria-hidden="true"
              className="h-6 w-6 shrink-0 rounded-[4px] border border-black/10 object-cover bg-white"
            />
          )}
          <div className="flex-1 min-w-0">
            <InspectorDrillButton
              testId={`${testIdPrefix}-drill-btn`}
              value={summary}
              placeholder="未设置"
              disabled={disabled}
              onClick={handleOpen}
            />
          </div>
        </div>
      </InspectorPropertyRow>

      {!drill && inlineExpanded && (
        <div className="pt-1">
          <InspectorImagePickerSubView
            projectId={projectId}
            label={pickerLabel}
            testIdPrefix={testIdPrefix}
            initialValue={value}
            disabled={disabled}
            onUploadFile={onUploadFile}
            onChange={onChange}
          />
        </div>
      )}
    </div>
  );
};

interface MultilineTextSubViewProps {
  title: string;
  initialValue: string;
  placeholder?: string;
  testId?: string;
  disabled: boolean;
  onCommit: (next: string) => void;
  onClose: () => void;
}

const MultilineTextSubView: React.FC<MultilineTextSubViewProps> = ({
  title,
  initialValue,
  placeholder,
  testId,
  disabled,
  onCommit,
  onClose,
}) => {
  const [draft, setDraft] = useState(initialValue);

  useEffect(() => {
    setDraft(initialValue);
  }, [initialValue]);

  return (
    <div className="flex flex-col gap-3 min-w-0">
      <textarea
        rows={8}
        autoFocus
        aria-label={title}
        data-testid={testId}
        disabled={disabled}
        value={draft}
        placeholder={placeholder}
        onChange={(e) => {
          setDraft(e.target.value);
          onCommit(e.target.value);
        }}
        className={`${INSPECTOR_INPUT_CLASS} h-auto py-2 leading-relaxed`}
      />
      <div className="flex items-center justify-end">
        <Button type="button" size="sm" onClick={onClose}>
          完成
        </Button>
      </div>
    </div>
  );
};

export interface InspectorMultilineTextDrillRowProps {
  drillId: string;
  rowLabel: string;
  title: string;
  testId?: string;
  value: string;
  placeholder?: string;
  disabled: boolean;
  onChange: (next: string) => void;
}

/** 单行多段文本下钻入口：主视图单行摘要，点击进入多行编辑子视图（ADR-0208） */
export const InspectorMultilineTextDrillRow: React.FC<
  InspectorMultilineTextDrillRowProps
> = ({
  drillId,
  rowLabel,
  title,
  testId,
  value,
  placeholder = '输入内容',
  disabled,
  onChange,
}) => {
  const drill = useBookInspectorDrill();
  const [inlineExpanded, setInlineExpanded] = useState(false);
  const firstLine = value.trim().split('\n')[0] ?? '';

  const handleOpen = () => {
    if (disabled) return;
    if (drill) {
      drill.openDrill({
        id: drillId,
        title,
        render: (close) => (
          <MultilineTextSubView
            title={title}
            initialValue={value}
            placeholder={placeholder}
            testId={testId}
            disabled={disabled}
            onCommit={onChange}
            onClose={close}
          />
        ),
      });
    } else {
      setInlineExpanded((prev) => !prev);
    }
  };

  return (
    <div className="flex flex-col gap-2 min-w-0">
      <InspectorPropertyRow label={rowLabel}>
        <InspectorDrillButton
          testId={testId ? `${testId}-drill` : undefined}
          value={firstLine || undefined}
          placeholder={placeholder}
          disabled={disabled}
          onClick={handleOpen}
        />
      </InspectorPropertyRow>
      {!drill && inlineExpanded && (
        <textarea
          rows={4}
          aria-label={title}
          data-testid={testId}
          disabled={disabled}
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          className={`${INSPECTOR_INPUT_CLASS} h-auto py-1.5 leading-relaxed`}
        />
      )}
    </div>
  );
};

/**
 * 通用属性 · Figma 紧凑 3 行 × 2 列几何网格（ADR-0211）：
 * Row 1: `[X | Y]` (mm)
 * Row 2: `[W | H]` (mm)
 * Row 3: `[横排 | 竖排]` (writingMode)
 */
export const ComponentBoxGeometrySection: React.FC<{
  values: ComponentBoxValues;
  disabled: boolean;
  onChange: (patch: Partial<ComponentBoxValues>) => void;
}> = ({ values, disabled, onChange }) => {
  const hasBoxOverride =
    values.x !== undefined ||
    values.y !== undefined ||
    values.width !== undefined ||
    values.height !== undefined ||
    values.writingMode !== undefined;
  const activeWritingMode = values.writingMode ?? 'horizontal';

  return (
    <div className="flex flex-col gap-2 min-w-0" data-testid="component-geometry-section">
      {hasBoxOverride && !disabled && (
        <div className="flex items-center justify-end">
          <button
            type="button"
            data-testid="component-box-reset-btn"
            onClick={() =>
              onChange({
                x: undefined,
                y: undefined,
                width: undefined,
                height: undefined,
                writingMode: undefined,
              })
            }
            className="yp-touch-target inline-flex h-6 cursor-pointer items-center gap-1 rounded px-1.5 text-[12px] font-medium text-primary transition-colors hover:bg-primary/10"
          >
            <RotateCcw size={12} aria-hidden="true" />
            <span>恢复自动</span>
          </button>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        <FigmaPrefixNumberPill
          prefix="X"
          ariaLabel="起点坐标X"
          testId="component-pos-x-input"
          value={values.x}
          unit="mm"
          min={0}
          max={500}
          disabled={disabled}
          onChange={(raw) => onChange({ x: parseOptionalMm(raw, 0) })}
        />
        <FigmaPrefixNumberPill
          prefix="Y"
          ariaLabel="起点坐标Y"
          testId="component-pos-y-input"
          value={values.y}
          unit="mm"
          min={0}
          max={500}
          disabled={disabled}
          onChange={(raw) => onChange({ y: parseOptionalMm(raw, 0) })}
        />
        <FigmaPrefixNumberPill
          prefix="W"
          ariaLabel="宽度"
          testId="component-size-width-input"
          value={values.width}
          unit="mm"
          min={1}
          max={500}
          disabled={disabled}
          onChange={(raw) => onChange({ width: parseOptionalMm(raw, 1) })}
        />
        <FigmaPrefixNumberPill
          prefix="H"
          ariaLabel="高度"
          testId="component-size-height-input"
          value={values.height}
          unit="mm"
          min={1}
          max={500}
          disabled={disabled}
          onChange={(raw) => onChange({ height: parseOptionalMm(raw, 1) })}
        />
        <button
          type="button"
          disabled={disabled}
          aria-pressed={activeWritingMode === 'horizontal'}
          data-testid="component-writing-mode-horizontal"
          onClick={() => onChange({ writingMode: 'horizontal' })}
          className={`yp-touch-target inline-flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border text-[12px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
            activeWritingMode === 'horizontal'
              ? 'border-primary/40 bg-primary/[0.08] text-primary'
              : 'border-transparent bg-[#F5F6F8] dark:bg-muted/60 text-[#4B5563] dark:text-muted-foreground hover:border-[#E2E4E9] hover:text-[#1F293A]'
          }`}
        >
          <MoveHorizontal size={13} aria-hidden="true" />
          <span>横排</span>
        </button>
        <button
          type="button"
          disabled={disabled}
          aria-pressed={activeWritingMode === 'vertical'}
          data-testid="component-writing-mode-vertical"
          onClick={() => onChange({ writingMode: 'vertical' })}
          className={`yp-touch-target inline-flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border text-[12px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
            activeWritingMode === 'vertical'
              ? 'border-primary/40 bg-primary/[0.08] text-primary'
              : 'border-transparent bg-[#F5F6F8] dark:bg-muted/60 text-[#4B5563] dark:text-muted-foreground hover:border-[#E2E4E9] hover:text-[#1F293A]'
          }`}
        >
          <MoveVertical size={13} aria-hidden="true" />
          <span>竖排</span>
        </button>
      </div>
    </div>
  );
};

/**
 * 通用属性 · Figma 图层（显隐 + 不透明度滑块）与填充（背景色胶囊 + 可选背景图）（ADR-0211）。
 */
export const ComponentAppearanceSection: React.FC<{
  projectId?: string;
  values: ComponentAppearanceValues;
  hideable?: boolean;
  disabled: boolean;
  onToggleHidden: (hidden: boolean) => void;
  onChangeAppearance: (patch: {
    opacity?: number;
    backgroundColor?: string;
    backgroundImage?: string;
  }) => void;
}> = ({
  projectId,
  values,
  hideable = true,
  disabled,
  onToggleHidden,
  onChangeAppearance,
}) => {
  const opacity = clampOpacity(values.opacity ?? 100);

  return (
    <div className="flex flex-col gap-5 min-w-0">
      <InspectorSection title="图层">
        <div
          className="flex items-center gap-2 min-w-0"
          data-testid="component-layer-opacity-row"
        >
          <button
            type="button"
            disabled={disabled || !hideable}
            aria-label={values.hidden ? '显示图层' : '隐藏图层'}
            aria-pressed={!values.hidden}
            data-testid="component-layer-visibility-btn"
            onClick={() => onToggleHidden(!values.hidden)}
            className="yp-touch-target inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-[6px] text-[#6A7184] transition-colors hover:bg-[#F5F6F8] hover:text-[#1F293A] dark:text-muted-foreground dark:hover:bg-accent disabled:cursor-not-allowed disabled:opacity-45"
          >
            {values.hidden ? (
              <EyeOff size={14} aria-hidden="true" />
            ) : (
              <Eye size={14} aria-hidden="true" />
            )}
          </button>

          <input
            type="range"
            min={0}
            max={100}
            step={1}
            aria-label="不透明度"
            data-testid="component-opacity-slider"
            disabled={disabled}
            value={opacity}
            onChange={(e) =>
              onChangeAppearance({ opacity: clampOpacity(Number(e.target.value)) })
            }
            className="h-1.5 flex-1 min-w-0 cursor-pointer accent-primary disabled:cursor-not-allowed disabled:opacity-50"
          />

          <div
            className={`flex w-[64px] shrink-0 items-center px-2 ${FIGMA_PILL_BASE_CLASS} ${
              disabled ? 'opacity-60' : ''
            }`}
          >
            <input
              type="number"
              min={0}
              max={100}
              step={1}
              aria-label="不透明度百分比"
              data-testid="component-opacity-input"
              disabled={disabled}
              value={opacity}
              onChange={(e) => {
                const parsed = Number(e.target.value);
                if (Number.isFinite(parsed)) {
                  onChangeAppearance({ opacity: clampOpacity(parsed) });
                }
              }}
              className="min-w-0 flex-1 bg-transparent text-right text-[12px] font-medium text-[#1F293A] dark:text-foreground focus:outline-none tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
            />
            <span
              aria-hidden="true"
              className="ml-0.5 shrink-0 text-[12px] text-[#6A7184] dark:text-muted-foreground select-none"
            >
              %
            </span>
          </div>
        </div>
      </InspectorSection>

      <InspectorSection title="背景填充">
        <InspectorColorControl
          ariaLabel="背景颜色"
          testIdPrefix="component-bg-color"
          value={values.backgroundColor}
          fallbackColor="#FAF7F2"
          disabled={disabled}
          onChange={(backgroundColor) => onChangeAppearance({ backgroundColor })}
        />

        <InspectorImageDrillRow
          projectId={projectId}
          drillId="component-bg-image"
          rowLabel="背景图"
          pickerLabel="背景图片"
          testIdPrefix="component-bg-image"
          value={values.backgroundImage}
          disabled={disabled}
          onChange={(backgroundImage) => onChangeAppearance({ backgroundImage })}
        />
      </InspectorSection>
    </div>
  );
};

/**
 * 文本个性化 · Figma 紧凑文本面板 + 文字填充（ADR-0211）：
 * - Row 1: 字体（全宽下拉）
 * - Row 2: `[字重 | 字号]`（双列）
 * - Row 3: `[A 字间距 | 斜体]`（双列）
 * - Row 4: 对齐分段条（左对齐 / 居中 / 右对齐）
 * - 填充：Figma 单行颜色胶囊
 */
export const ComponentTextStyleSection: React.FC<{
  labelPrefix: string;
  values: ComponentTextStyleValues;
  disabled: boolean;
  onChange: (patch: Partial<ComponentTextStyleValues>) => void;
}> = ({ labelPrefix, values, disabled, onChange }) => {
  const isBold = values.fontWeight === 'bold';
  const isItalic = values.fontStyle === 'italic';
  const activeAlign = values.textAlign ?? 'left';

  return (
    <div className="flex flex-col gap-5 min-w-0">
      <InspectorSection title="文本">
        <div className="flex flex-col gap-2 min-w-0">
          {/* Row 1: 全宽字体选择 */}
          <select
            aria-label={`${labelPrefix}字体`}
            data-testid="component-text-font-family"
            disabled={disabled}
            value={values.fontFamily}
            onChange={(e) =>
              onChange({ fontFamily: e.target.value as FrontMatterFontFamily })
            }
            className={`${FIGMA_PILL_BASE_CLASS} px-2.5 font-medium focus:outline-none focus:border-primary disabled:cursor-not-allowed disabled:opacity-60`}
          >
            {FRONT_MATTER_FONT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          {/* Row 2: 字重 + 字号 */}
          <div className="grid grid-cols-2 gap-2">
            <select
              aria-label={`${labelPrefix}字重`}
              data-testid="component-text-font-weight"
              disabled={disabled}
              value={isBold ? 'bold' : 'normal'}
              onChange={(e) =>
                onChange({ fontWeight: e.target.value as BookFontWeight })
              }
              className={`${FIGMA_PILL_BASE_CLASS} px-2.5 font-medium focus:outline-none focus:border-primary disabled:cursor-not-allowed disabled:opacity-60`}
            >
              <option value="normal">常规</option>
              <option value="bold">加粗</option>
            </select>

            <select
              aria-label={`${labelPrefix}字号`}
              data-testid="component-text-font-size"
              disabled={disabled}
              value={snapToChineseFontSize(values.fontSize)}
              onChange={(e) => onChange({ fontSize: Number(e.target.value) })}
              className={`${FIGMA_PILL_BASE_CLASS} px-2.5 font-medium tabular-nums focus:outline-none focus:border-primary disabled:cursor-not-allowed disabled:opacity-60`}
            >
              {CHINESE_FONT_SIZE_OPTIONS.map((opt) => (
                <option key={opt.px} value={opt.px}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Row 3: 字间距 + 斜体 */}
          <div className="grid grid-cols-2 gap-2">
            <FigmaPrefixNumberPill
              prefix="A"
              ariaLabel={`${labelPrefix}字间距`}
              testId="component-text-letter-spacing"
              value={values.letterSpacing ?? 0}
              unit="px"
              min={-4}
              max={40}
              step={1}
              placeholder="0"
              disabled={disabled}
              onChange={(raw) => {
                const next = Number(raw);
                if (Number.isFinite(next)) {
                  onChange({
                    letterSpacing: Math.max(-4, Math.min(40, next)),
                  });
                }
              }}
            />

            <button
              type="button"
              disabled={disabled}
              aria-label={`${labelPrefix}斜体`}
              aria-pressed={isItalic}
              data-testid="component-text-italic-btn"
              onClick={() =>
                onChange({ fontStyle: isItalic ? 'normal' : 'italic' })
              }
              className={`yp-touch-target inline-flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border text-[12px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                isItalic
                  ? 'border-primary/40 bg-primary/[0.08] text-primary'
                  : 'border-transparent bg-[#F5F6F8] dark:bg-muted/60 text-[#4B5563] dark:text-muted-foreground hover:border-[#E2E4E9] hover:text-[#1F293A]'
              }`}
            >
              <Italic size={13} aria-hidden="true" />
              <span>斜体</span>
            </button>
          </div>

          {/* Row 4: 对齐分段条 */}
          <div
            role="group"
            aria-label={`${labelPrefix}对齐方式`}
            className="grid grid-cols-3 gap-1 rounded-[6px] bg-[#F5F6F8] dark:bg-muted/60 p-0.5"
          >
            {TEXT_ALIGN_OPTIONS.map(({ value, label, Icon }) => {
              const active = activeAlign === value;
              return (
                <button
                  key={value}
                  type="button"
                  disabled={disabled}
                  aria-label={label}
                  title={label}
                  aria-pressed={active}
                  data-testid={`component-text-align-${value}`}
                  onClick={() => onChange({ textAlign: value })}
                  className={`yp-touch-target inline-flex h-7 cursor-pointer items-center justify-center rounded-[5px] transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                    active
                      ? 'bg-white dark:bg-card text-[#1F293A] dark:text-foreground shadow-xs'
                      : 'text-[#6A7184] dark:text-muted-foreground hover:text-[#1F293A] dark:hover:text-foreground'
                  }`}
                >
                  <Icon size={14} aria-hidden="true" />
                </button>
              );
            })}
          </div>
        </div>
      </InspectorSection>

      <InspectorSection title="填充">
        <InspectorColorControl
          ariaLabel={`${labelPrefix}颜色`}
          testIdPrefix="component-text-color"
          value={values.color}
          fallbackColor="#1C1815"
          disabled={disabled}
          onChange={(color) => onChange({ color })}
        />
      </InspectorSection>
    </div>
  );
};

/**
 * 图片个性化 · 来源（就地下钻三源选择器）与填充方式（分段开关）（ADR-0207 / ADR-0208）。
 */
export const ComponentImageFieldsSection: React.FC<{
  projectId?: string;
  imageUrl?: string;
  imageFit?: BookImageFitMode;
  disabled: boolean;
  onChange: (patch: {
    imageUrl?: string;
    imageFit?: BookImageFitMode;
  }) => void;
}> = ({ projectId, imageUrl, imageFit = 'cover', disabled, onChange }) => (
  <InspectorSection title="图片">
    <InspectorImageDrillRow
      projectId={projectId}
      drillId="component-image-source"
      rowLabel="来源"
      pickerLabel="图片来源"
      testIdPrefix="component-image-source"
      value={imageUrl}
      disabled={disabled}
      onChange={(nextUrl) => onChange({ imageUrl: nextUrl })}
    />

    <InspectorPropertyRow label="填充方式">
      <InspectorSegmentedControl
        ariaLabel="图片填充方式"
        value={imageFit}
        disabled={disabled}
        options={IMAGE_FIT_OPTIONS}
        onChange={(nextFit) => onChange({ imageFit: nextFit })}
      />
    </InspectorPropertyRow>
  </InspectorSection>
);
