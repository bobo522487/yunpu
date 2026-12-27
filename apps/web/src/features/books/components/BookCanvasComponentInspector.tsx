import React, { useEffect, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import {
  INSPECTOR_INPUT_CLASS,
  InspectorHeaderBar,
  InspectorPropertyRow,
  InspectorSection,
  InspectorSwitchRow,
} from '@/components/ui/inspector-primitives';
import {
  CHINESE_FONT_SIZE_OPTIONS,
  FRONT_MATTER_FONT_OPTIONS,
  normalizeCoverStyle,
  normalizeTitleStyle,
  resolveFieldTypography,
  snapToChineseFontSize,
} from '../domain/bookCover';
import {
  hasCanvasComponentStyleOverride,
  isCanvasComponentHideable,
  isCanvasComponentHidden,
  readCanvasComponentText,
  type CanvasComponentSpec,
} from '../domain/bookCanvasComponentRegistry';
import type {
  BookLayoutConfig,
  BookRecord,
  FrontMatterFieldTypography,
  FrontMatterFontFamily,
} from '../types';

export interface BookCanvasComponentInspectorProps {
  spec: CanvasComponentSpec;
  book: BookRecord;
  layout: BookLayoutConfig;
  resolvedHall?: string;
  canWrite: boolean;
  onBackToPage: () => void;
  onCommitText: (componentId: string, nextValue: string) => void;
  onToggleVisibility: (componentId: string, visible: boolean) => void;
  onUpdateStyle: (
    componentId: string,
    patch: Partial<FrontMatterFieldTypography> | null,
  ) => void;
}

/**
 * 右侧检查器单组件聚焦视图（ADR-0201）：
 * - 顶部面包屑（如「封面 › 书名」）一键返回页面级完整属性；
 * - 集中呈现内容、字形样式覆盖（带蓝点与一键「恢复默认」）及显隐开关。
 */
export const BookCanvasComponentInspector: React.FC<
  BookCanvasComponentInspectorProps
> = ({
  spec,
  book,
  layout,
  resolvedHall,
  canWrite,
  onBackToPage,
  onCommitText,
  onToggleVisibility,
  onUpdateStyle,
}) => {
  const currentText = readCanvasComponentText(spec, book, layout, resolvedHall);
  const [draftText, setDraftText] = useState(currentText);

  useEffect(() => {
    setDraftText(currentText);
  }, [currentText, spec.id]);

  const isTitlePageField = spec.id.startsWith('title.') || spec.id.startsWith('copyright.');
  const frontMatterStyle = isTitlePageField
    ? normalizeTitleStyle(layout.publishingMeta?.pageTemplates?.title)
    : normalizeCoverStyle(layout.publishingMeta?.pageTemplates?.cover);

  const styleOverrideActive = hasCanvasComponentStyleOverride(spec, layout);
  const resolvedTypography = spec.fieldStyleKey
    ? resolveFieldTypography(
        spec.fieldStyleKey,
        frontMatterStyle,
        layout.publishingMeta?.fieldStyles,
      )
    : null;

  const hideable = isCanvasComponentHideable(spec);
  const isHidden = isCanvasComponentHidden(spec, layout);

  const commitIfChanged = () => {
    if (!canWrite) return;
    const trimmed = draftText.trim();
    if (trimmed !== currentText) {
      onCommitText(spec.id, trimmed);
    }
  };

  return (
    <div
      data-testid="book-canvas-component-inspector"
      className="flex-1 h-full flex flex-col min-w-0 min-h-0 overflow-hidden bg-white dark:bg-background border-l border-[#E7E7E9] dark:border-border"
    >
      <InspectorHeaderBar
        testId="book-canvas-component-inspector-header"
        section={spec.pageLabel}
        title={spec.label}
        backLabel={spec.pageLabel}
        onBack={onBackToPage}
      />

      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 pb-16 space-y-5">
        {spec.textBinding && (
          <InspectorSection title="内容">
            <InspectorPropertyRow label={spec.label}>
              <input
                type="text"
                data-testid="canvas-inspector-text-input"
                value={draftText}
                disabled={!canWrite}
                placeholder={spec.placeholder ?? `请输入${spec.label}`}
                onChange={(e) => setDraftText(e.target.value)}
                onBlur={commitIfChanged}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.currentTarget.blur();
                  }
                }}
                className={INSPECTOR_INPUT_CLASS}
              />
            </InspectorPropertyRow>
          </InspectorSection>
        )}

        {spec.fieldStyleKey && resolvedTypography && (
          <InspectorSection title="字形与样式">
            <div className="mb-2 flex items-center justify-between gap-2 text-[12px]">
              <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                {styleOverrideActive ? (
                  <>
                    <span
                      data-testid="canvas-style-override-dot"
                      className="h-2 w-2 rounded-full bg-primary"
                    />
                    <span className="font-medium text-primary">
                      已覆盖全书默认
                    </span>
                  </>
                ) : (
                  <span>跟随全书默认主题</span>
                )}
              </span>

              {styleOverrideActive && canWrite && (
                <button
                  type="button"
                  data-testid="canvas-style-reset-btn"
                  onClick={() => onUpdateStyle(spec.id, null)}
                  className="yp-touch-target inline-flex h-6 cursor-pointer items-center gap-1 rounded px-1.5 text-[12px] font-medium text-primary transition-[background-color] duration-150 hover:bg-primary/10"
                >
                  <RotateCcw size={12} aria-hidden="true" />
                  <span>恢复默认</span>
                </button>
              )}
            </div>

            <InspectorPropertyRow label="字体">
              <select
                aria-label={`${spec.label}字体`}
                disabled={!canWrite}
                value={resolvedTypography.fontFamily}
                onChange={(e) =>
                  onUpdateStyle(spec.id, {
                    fontFamily: e.target.value as FrontMatterFontFamily,
                  })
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
                aria-label={`${spec.label}字号`}
                disabled={!canWrite}
                value={snapToChineseFontSize(resolvedTypography.fontSize)}
                onChange={(e) =>
                  onUpdateStyle(spec.id, {
                    fontSize: Number(e.target.value),
                  })
                }
                className={INSPECTOR_INPUT_CLASS}
              >
                {CHINESE_FONT_SIZE_OPTIONS.map((opt) => (
                  <option key={opt.px} value={opt.px}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </InspectorPropertyRow>

            <InspectorPropertyRow label="字距 (px)">
              <input
                type="number"
                aria-label={`${spec.label}字距`}
                disabled={!canWrite}
                min={0}
                max={40}
                value={resolvedTypography.letterSpacing ?? 0}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  if (Number.isFinite(next)) {
                    onUpdateStyle(spec.id, {
                      letterSpacing: Math.max(0, Math.min(40, next)),
                    });
                  }
                }}
                className={`${INSPECTOR_INPUT_CLASS} tabular-nums`}
              />
            </InspectorPropertyRow>
          </InspectorSection>
        )}

        {hideable && (
          <InspectorSection title="显示控制">
            <InspectorSwitchRow
              label={`在${spec.pageLabel}显示`}
              checked={!isHidden}
              disabled={!canWrite}
              onCheckedChange={(checked) =>
                onToggleVisibility(spec.id, checked)
              }
            />
          </InspectorSection>
        )}
      </div>
    </div>
  );
};
