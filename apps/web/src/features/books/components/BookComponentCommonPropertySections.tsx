import React, { useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Image as ImageIcon,
  Italic,
  Link2,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  INSPECTOR_INPUT_CLASS,
  InspectorPropertyRow,
  InspectorSection,
  InspectorSwitchRow,
} from '@/components/ui/inspector-primitives';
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

export interface ComponentBoxValues {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
}

export interface ComponentAppearanceValues {
  hidden: boolean;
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

const BG_COLOR_SWATCHES = [
  { hex: '#FAF7F2', label: '宣纸白' },
  { hex: '#F4DA6B', label: '题签金' },
  { hex: '#8C221C', label: '朱砂红' },
  { hex: '#0F213A', label: '靛青' },
  { hex: '#132220', label: '松墨绿' },
  { hex: '#FFFFFF', label: '纯白' },
] as const;

const TEXT_COLOR_SWATCHES = [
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
  { value: 'cover', label: '裁切铺满' },
  { value: 'contain', label: '完整适应' },
  { value: 'fill', label: '拉伸填满' },
] as const;

const TEXT_ALIGN_OPTIONS: readonly {
  value: BookTextAlign;
  label: string;
  icon: React.ReactNode;
}[] = [
  { value: 'left', label: '左对齐', icon: <AlignLeft size={14} aria-hidden="true" /> },
  { value: 'center', label: '居中对齐', icon: <AlignCenter size={14} aria-hidden="true" /> },
  { value: 'right', label: '右对齐', icon: <AlignRight size={14} aria-hidden="true" /> },
] as const;

function parseOptionalMm(raw: string, min: number): number | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const num = Number(trimmed);
  if (!Number.isFinite(num)) return undefined;
  return Math.round(Math.min(500, Math.max(min, num)) * 10) / 10;
}

function resolvePreviewImageSrc(raw?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (isCoverBgPresetToken(trimmed)) {
    return resolveCoverBgImageUrl(trimmed) ?? null;
  }
  return trimmed;
}

interface ColorControlProps {
  ariaLabel: string;
  testIdPrefix: string;
  value?: string;
  swatches: readonly { hex: string; label: string }[];
  disabled: boolean;
  onChange: (next: string | undefined) => void;
}

const InspectorColorControl: React.FC<ColorControlProps> = ({
  ariaLabel,
  testIdPrefix,
  value,
  swatches,
  disabled,
  onChange,
}) => {
  const normalizedHex =
    value && /^#[0-9a-fA-F]{6}$/.test(value.trim()) ? value.trim() : '#1C1815';

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1.5">
        <label
          className="relative inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-md border border-input bg-background"
          title={`选择${ariaLabel}`}
        >
          <span
            className="h-5 w-5 rounded-[3px] border border-black/10"
            style={{
              backgroundColor: value || 'transparent',
              backgroundImage: value
                ? undefined
                : 'linear-gradient(135deg, transparent 45%, #dc2626 48%, #dc2626 52%, transparent 55%)',
            }}
          />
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
          value={value ?? ''}
          placeholder="默认 / 透明"
          maxLength={32}
          onChange={(e) => {
            const next = e.target.value.trim();
            onChange(next ? next : undefined);
          }}
          className={`${INSPECTOR_INPUT_CLASS} flex-1 font-mono tabular-nums`}
        />

        {value && !disabled && (
          <button
            type="button"
            aria-label={`清除${ariaLabel}`}
            title={`清除${ariaLabel}`}
            onClick={() => onChange(undefined)}
            className="yp-touch-target inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-md border border-border/80 text-muted-foreground transition-[background-color,color] duration-150 hover:bg-muted hover:text-foreground"
          >
            <Trash2 size={13} aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="flex items-center gap-1.5">
        {swatches.map((swatch) => {
          const active = value?.toUpperCase() === swatch.hex.toUpperCase();
          return (
            <button
              key={swatch.hex}
              type="button"
              disabled={disabled}
              aria-label={`${ariaLabel}：${swatch.label}`}
              title={`${swatch.label} (${swatch.hex})`}
              onClick={() => onChange(swatch.hex)}
              className={`h-5 w-5 cursor-pointer rounded-full border transition-[transform,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:cursor-not-allowed ${
                active
                  ? 'scale-110 border-primary ring-2 ring-primary/30'
                  : 'border-black/15 hover:scale-105'
              }`}
              style={{ backgroundColor: swatch.hex }}
            />
          );
        })}
      </div>
    </div>
  );
};

interface ImageSourcePickerProps {
  projectId?: string;
  label: string;
  testIdPrefix: string;
  value?: string;
  disabled: boolean;
  onChange: (next: string | undefined) => void;
}

const InspectorImageSourcePicker: React.FC<ImageSourcePickerProps> = ({
  projectId,
  label,
  testIdPrefix,
  value,
  disabled,
  onChange,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [sourceTab, setSourceTab] = useState<'upload' | 'preset' | 'url'>(() =>
    isCoverBgPresetToken(value) ? 'preset' : value ? 'url' : 'upload',
  );
  const [uploading, setUploading] = useState(false);

  const previewSrc = resolvePreviewImageSrc(value);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || disabled) return;
    if (!projectId) {
      toast.error('当前未关联家族项目，无法上传图片');
      return;
    }
    setUploading(true);
    try {
      const res = await uploadArticleAssetRequest(
        projectId,
        file,
        file.type || 'image/png',
        { title: file.name || label },
      );
      if (res?.url) {
        onChange(res.url);
        toast.success(`已上传${label}`);
      }
    } catch {
      toast.error(`${label}上传失败，请稍后重试`);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-2" data-testid={`${testIdPrefix}-picker`}>
      {/* 三源分段切换 */}
      <div
        role="tablist"
        aria-label={`${label}来源`}
        className="grid grid-cols-3 rounded-md border border-border/80 bg-[var(--surface-subtle)] p-0.5 text-[12px]"
      >
        {(
          [
            { key: 'upload', text: '上传', icon: <Upload size={12} aria-hidden="true" /> },
            { key: 'preset', text: '预设', icon: <Sparkles size={12} aria-hidden="true" /> },
            { key: 'url', text: '链接', icon: <Link2 size={12} aria-hidden="true" /> },
          ] as const
        ).map((tab) => {
          const active = sourceTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSourceTab(tab.key)}
              className={`yp-touch-target inline-flex h-7 cursor-pointer items-center justify-center gap-1 rounded-[4px] font-medium transition-[background-color,color] duration-150 ${
                active
                  ? 'bg-background text-foreground shadow-2xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {tab.icon}
              <span>{tab.text}</span>
            </button>
          );
        })}
      </div>

      {/* 预览条 */}
      {previewSrc && (
        <div className="flex items-center gap-2 rounded-md border border-border/75 bg-[var(--surface-subtle)]/50 p-1.5">
          <img
            src={previewSrc}
            alt={`${label}预览`}
            className="h-9 w-12 shrink-0 rounded-[3px] border border-border/60 object-cover bg-white"
          />
          <span className="min-w-0 flex-1 truncate text-[12px] text-muted-foreground">
            {isCoverBgPresetToken(value)
              ? COVER_BG_PRESETS.find((p) => encodeCoverBgPresetToken(p.id) === value)?.label ?? '内置预设'
              : value}
          </span>
          {!disabled && (
            <button
              type="button"
              aria-label={`清除${label}`}
              data-testid={`${testIdPrefix}-clear`}
              onClick={() => onChange(undefined)}
              className="yp-touch-target inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded text-muted-foreground transition-[background-color,color] duration-150 hover:bg-destructive/10 hover:text-destructive"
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
            className="yp-touch-target inline-flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border border-dashed border-border bg-background text-[12px] font-medium text-foreground transition-[border-color,color] duration-150 hover:border-primary/60 hover:text-primary disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Upload size={13} aria-hidden="true" />
            <span>{uploading ? '正在上传…' : `选择本地图片作为${label}`}</span>
          </button>
        </div>
      )}

      {sourceTab === 'preset' && (
        <div className="grid grid-cols-3 gap-1.5">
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
                onClick={() => onChange(token)}
                className={`yp-touch-target flex cursor-pointer flex-col items-center gap-1 rounded-md border p-1 text-center transition-[border-color,background-color] duration-150 disabled:cursor-not-allowed ${
                  active
                    ? 'border-primary bg-primary/5 text-primary'
                    : 'border-border/80 bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground'
                }`}
              >
                {uri ? (
                  <img
                    src={uri}
                    alt={preset.label}
                    className="h-8 w-full rounded-[3px] object-cover"
                  />
                ) : (
                  <span className="flex h-8 w-full items-center justify-center rounded-[3px] bg-muted">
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
            onChange(next ? next : undefined);
          }}
          className={INSPECTOR_INPUT_CLASS}
        />
      )}
    </div>
  );
};

/**
 * 通用属性 · 位置（X / Y）与尺寸（宽度 / 高度），物理毫米 mm 可选覆写（ADR-0207）。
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
    values.height !== undefined;

  return (
    <div className="space-y-4" data-testid="component-geometry-section">
      <InspectorSection
        title="位置"
        action={
          hasBoxOverride && !disabled ? (
            <button
              type="button"
              data-testid="component-box-reset-btn"
              onClick={() =>
                onChange({
                  x: undefined,
                  y: undefined,
                  width: undefined,
                  height: undefined,
                })
              }
              className="yp-touch-target inline-flex h-6 cursor-pointer items-center gap-1 rounded px-1.5 text-[12px] font-medium text-primary transition-[background-color] duration-150 hover:bg-primary/10"
            >
              <RotateCcw size={12} aria-hidden="true" />
              <span>恢复自动</span>
            </button>
          ) : undefined
        }
      >
        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1">
            <span className="block text-[12px] text-muted-foreground">
              起点 X (mm)
            </span>
            <input
              type="number"
              step={0.5}
              min={0}
              max={500}
              aria-label="起点坐标X"
              data-testid="component-pos-x-input"
              disabled={disabled}
              placeholder="自动"
              value={values.x ?? ''}
              onChange={(e) => onChange({ x: parseOptionalMm(e.target.value, 0) })}
              className={`${INSPECTOR_INPUT_CLASS} tabular-nums`}
            />
          </label>
          <label className="space-y-1">
            <span className="block text-[12px] text-muted-foreground">
              起点 Y (mm)
            </span>
            <input
              type="number"
              step={0.5}
              min={0}
              max={500}
              aria-label="起点坐标Y"
              data-testid="component-pos-y-input"
              disabled={disabled}
              placeholder="自动"
              value={values.y ?? ''}
              onChange={(e) => onChange({ y: parseOptionalMm(e.target.value, 0) })}
              className={`${INSPECTOR_INPUT_CLASS} tabular-nums`}
            />
          </label>
        </div>
      </InspectorSection>

      <InspectorSection title="尺寸">
        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1">
            <span className="block text-[12px] text-muted-foreground">
              宽度 (mm)
            </span>
            <input
              type="number"
              step={0.5}
              min={1}
              max={500}
              aria-label="宽度"
              data-testid="component-size-width-input"
              disabled={disabled}
              placeholder="自动"
              value={values.width ?? ''}
              onChange={(e) =>
                onChange({ width: parseOptionalMm(e.target.value, 1) })
              }
              className={`${INSPECTOR_INPUT_CLASS} tabular-nums`}
            />
          </label>
          <label className="space-y-1">
            <span className="block text-[12px] text-muted-foreground">
              高度 (mm)
            </span>
            <input
              type="number"
              step={0.5}
              min={1}
              max={500}
              aria-label="高度"
              data-testid="component-size-height-input"
              disabled={disabled}
              placeholder="自动"
              value={values.height ?? ''}
              onChange={(e) =>
                onChange({ height: parseOptionalMm(e.target.value, 1) })
              }
              className={`${INSPECTOR_INPUT_CLASS} tabular-nums`}
            />
          </label>
        </div>
      </InspectorSection>
    </div>
  );
};

/**
 * 通用属性 · 样式（隐藏、背景颜色、背景图片）（ADR-0207）。
 */
export const ComponentAppearanceSection: React.FC<{
  projectId?: string;
  values: ComponentAppearanceValues;
  hideable?: boolean;
  disabled: boolean;
  onToggleHidden: (hidden: boolean) => void;
  onChangeAppearance: (patch: {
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
}) => (
  <InspectorSection title="样式">
    {hideable && (
      <InspectorSwitchRow
        label="隐藏组件"
        checked={values.hidden}
        disabled={disabled}
        onCheckedChange={onToggleHidden}
      />
    )}

    <InspectorPropertyRow label="背景颜色">
      <InspectorColorControl
        ariaLabel="背景颜色"
        testIdPrefix="component-bg-color"
        value={values.backgroundColor}
        swatches={BG_COLOR_SWATCHES}
        disabled={disabled}
        onChange={(backgroundColor) => onChangeAppearance({ backgroundColor })}
      />
    </InspectorPropertyRow>

    <InspectorPropertyRow label="背景图片">
      <InspectorImageSourcePicker
        projectId={projectId}
        label="背景图片"
        testIdPrefix="component-bg-image"
        value={values.backgroundImage}
        disabled={disabled}
        onChange={(backgroundImage) => onChangeAppearance({ backgroundImage })}
      />
    </InspectorPropertyRow>
  </InspectorSection>
);

/**
 * 文本个性化 · 文本样式（颜色、字体、字号、对齐、加粗、斜体、字间距）（ADR-0207）。
 */
export const ComponentTextStyleSection: React.FC<{
  labelPrefix: string;
  values: ComponentTextStyleValues;
  disabled: boolean;
  onChange: (patch: Partial<ComponentTextStyleValues>) => void;
}> = ({ labelPrefix, values, disabled, onChange }) => {
  const isBold = values.fontWeight === 'bold';
  const isItalic = values.fontStyle === 'italic';

  return (
    <InspectorSection title="文本样式">
      <InspectorPropertyRow label="颜色">
        <InspectorColorControl
          ariaLabel={`${labelPrefix}颜色`}
          testIdPrefix="component-text-color"
          value={values.color}
          swatches={TEXT_COLOR_SWATCHES}
          disabled={disabled}
          onChange={(color) => onChange({ color })}
        />
      </InspectorPropertyRow>

      <InspectorPropertyRow label="字体">
        <select
          aria-label={`${labelPrefix}字体`}
          data-testid="component-text-font-family"
          disabled={disabled}
          value={values.fontFamily}
          onChange={(e) =>
            onChange({ fontFamily: e.target.value as FrontMatterFontFamily })
          }
          className={INSPECTOR_INPUT_CLASS}
        >
          {FRONT_MATTER_FONT_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </InspectorPropertyRow>

      <InspectorPropertyRow label="字号">
        <select
          aria-label={`${labelPrefix}字号`}
          data-testid="component-text-font-size"
          disabled={disabled}
          value={snapToChineseFontSize(values.fontSize)}
          onChange={(e) => onChange({ fontSize: Number(e.target.value) })}
          className={INSPECTOR_INPUT_CLASS}
        >
          {CHINESE_FONT_SIZE_OPTIONS.map((opt) => (
            <option key={opt.px} value={opt.px}>
              {opt.label}
            </option>
          ))}
        </select>
      </InspectorPropertyRow>

      <InspectorPropertyRow label="对齐">
        <div
          role="group"
          aria-label={`${labelPrefix}对齐方式`}
          className="grid grid-cols-3 gap-1 rounded-md border border-border/80 bg-[var(--surface-subtle)] p-0.5"
        >
          {TEXT_ALIGN_OPTIONS.map((opt) => {
            const active = (values.textAlign ?? 'left') === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                disabled={disabled}
                aria-label={opt.label}
                aria-pressed={active}
                data-testid={`component-text-align-${opt.value}`}
                onClick={() => onChange({ textAlign: opt.value })}
                className={`yp-touch-target inline-flex h-7 cursor-pointer items-center justify-center rounded-[4px] transition-[background-color,color] duration-150 disabled:cursor-not-allowed ${
                  active
                    ? 'bg-background text-primary shadow-2xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {opt.icon}
              </button>
            );
          })}
        </div>
      </InspectorPropertyRow>

      <InspectorPropertyRow label="加粗 / 斜体">
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            disabled={disabled}
            aria-label={`${labelPrefix}加粗`}
            aria-pressed={isBold}
            data-testid="component-text-bold-btn"
            onClick={() =>
              onChange({ fontWeight: isBold ? 'normal' : 'bold' })
            }
            className={`yp-touch-target inline-flex h-8 cursor-pointer items-center justify-center gap-1 rounded-md border text-[12px] font-medium transition-[background-color,border-color,color] duration-150 disabled:cursor-not-allowed ${
              isBold
                ? 'border-primary bg-primary/10 text-primary'
                : 'border-border/80 bg-background text-foreground hover:bg-muted/60'
            }`}
          >
            <Bold size={13} aria-hidden="true" />
            <span>加粗</span>
          </button>
          <button
            type="button"
            disabled={disabled}
            aria-label={`${labelPrefix}斜体`}
            aria-pressed={isItalic}
            data-testid="component-text-italic-btn"
            onClick={() =>
              onChange({ fontStyle: isItalic ? 'normal' : 'italic' })
            }
            className={`yp-touch-target inline-flex h-8 cursor-pointer items-center justify-center gap-1 rounded-md border text-[12px] font-medium transition-[background-color,border-color,color] duration-150 disabled:cursor-not-allowed ${
              isItalic
                ? 'border-primary bg-primary/10 text-primary'
                : 'border-border/80 bg-background text-foreground hover:bg-muted/60'
            }`}
          >
            <Italic size={13} aria-hidden="true" />
            <span>斜体</span>
          </button>
        </div>
      </InspectorPropertyRow>

      <InspectorPropertyRow label="字间距 (px)">
        <input
          type="number"
          aria-label={`${labelPrefix}字间距`}
          data-testid="component-text-letter-spacing"
          disabled={disabled}
          min={-4}
          max={40}
          value={values.letterSpacing ?? 0}
          onChange={(e) => {
            const next = Number(e.target.value);
            if (Number.isFinite(next)) {
              onChange({
                letterSpacing: Math.max(-4, Math.min(40, next)),
              });
            }
          }}
          className={`${INSPECTOR_INPUT_CLASS} tabular-nums`}
        />
      </InspectorPropertyRow>
    </InspectorSection>
  );
};

/**
 * 图片个性化 · 来源与填充方式（ADR-0207）。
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
  <InspectorSection title="图片设置">
    <InspectorPropertyRow label="图片来源">
      <InspectorImageSourcePicker
        projectId={projectId}
        label="图片"
        testIdPrefix="component-image-source"
        value={imageUrl}
        disabled={disabled}
        onChange={(nextUrl) => onChange({ imageUrl: nextUrl })}
      />
    </InspectorPropertyRow>

    <InspectorPropertyRow label="填充方式">
      <div
        role="group"
        aria-label="图片填充方式"
        className="grid grid-cols-3 gap-1 rounded-md border border-border/80 bg-[var(--surface-subtle)] p-0.5 text-[12px]"
      >
        {IMAGE_FIT_OPTIONS.map((opt) => {
          const active = imageFit === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              disabled={disabled}
              aria-pressed={active}
              data-testid={`component-image-fit-${opt.value}`}
              onClick={() => onChange({ imageFit: opt.value })}
              className={`yp-touch-target inline-flex h-7 cursor-pointer items-center justify-center rounded-[4px] font-medium transition-[background-color,color] duration-150 disabled:cursor-not-allowed ${
                active
                  ? 'bg-background text-primary shadow-2xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </InspectorPropertyRow>
  </InspectorSection>
);
