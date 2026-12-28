import React, { useEffect, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import {
  INSPECTOR_INPUT_CLASS,
  InspectorHeaderBar,
  InspectorPropertyRow,
  InspectorSection,
} from '@/components/ui/inspector-primitives';
import {
  normalizeCoverStyle,
  normalizeTitleStyle,
  resolveFieldTypography,
} from '../domain/bookCover';
import {
  hasCanvasComponentStyleOverride,
  isCanvasComponentHideable,
  isCanvasComponentHidden,
  isCanvasComponentTextStyled,
  readCanvasComponentText,
  resolveCanvasComponentStyleKey,
  type CanvasComponentSpec,
} from '../domain/bookCanvasComponentRegistry';
import type {
  BookLayoutConfig,
  BookRecord,
  FrontMatterFieldTypography,
} from '../types';
import {
  ComponentAppearanceSection,
  ComponentBoxGeometrySection,
  ComponentTextStyleSection,
} from './BookComponentCommonPropertySections';

export interface BookCanvasComponentInspectorProps {
  projectId?: string;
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
 * 右侧检查器单组件聚焦视图（ADR-0201 / ADR-0207）：
 * - 统一呈现：位置（X/Y mm）→ 尺寸（宽/高 mm）→ 样式（隐藏、背景颜色、背景图片）；
 * - 文本类族谱组件紧随呈现：文本内容 + 文本样式（颜色、字体、字号、对齐、加粗、斜体、字间距）；
 * - 带覆写状态点与一键「恢复默认」。
 */
export const BookCanvasComponentInspector: React.FC<
  BookCanvasComponentInspectorProps
> = ({
  projectId,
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

  const isTitlePageField =
    spec.id.startsWith('title.') || spec.id.startsWith('copyright.');
  const frontMatterStyle = isTitlePageField
    ? normalizeTitleStyle(layout.publishingMeta?.pageTemplates?.title)
    : normalizeCoverStyle(layout.publishingMeta?.pageTemplates?.cover);

  const styleKey = resolveCanvasComponentStyleKey(spec);
  const styleOverrideActive = hasCanvasComponentStyleOverride(spec, layout);
  const resolvedTypography = resolveFieldTypography(
    styleKey,
    frontMatterStyle,
    layout.publishingMeta?.fieldStyles,
  );
  const textStyled = isCanvasComponentTextStyled(spec);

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
        section={`${spec.pageLabel} · 族谱组件`}
        title={spec.label}
        backLabel={spec.pageLabel}
        onBack={onBackToPage}
      />

      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 pb-16 space-y-5">
        {/* 覆写状态与一键恢复 */}
        <div className="flex items-center justify-between gap-2 border-b border-border/60 pb-3 text-[12px]">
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

        {/* 通用属性：位置（X/Y）与尺寸（宽/高） */}
        <ComponentBoxGeometrySection
          values={{
            x: resolvedTypography.x,
            y: resolvedTypography.y,
            width: resolvedTypography.width,
            height: resolvedTypography.height,
          }}
          disabled={!canWrite}
          onChange={(patch) => onUpdateStyle(spec.id, patch)}
        />

        {/* 通用属性：样式（隐藏、背景颜色、背景图片） */}
        <ComponentAppearanceSection
          projectId={projectId ?? book.projectId}
          values={{
            hidden: isHidden,
            backgroundColor: resolvedTypography.backgroundColor,
            backgroundImage: resolvedTypography.backgroundImage,
          }}
          hideable={hideable}
          disabled={!canWrite}
          onToggleHidden={(hidden) => onToggleVisibility(spec.id, !hidden)}
          onChangeAppearance={(patch) => onUpdateStyle(spec.id, patch)}
        />

        {/* 文本内容（绑定谱书元数据） */}
        {spec.textBinding && (
          <InspectorSection title="文本内容">
            <InspectorPropertyRow label={spec.label}>
              {spec.multiline ? (
                <textarea
                  rows={3}
                  data-testid="canvas-inspector-text-input"
                  value={draftText}
                  disabled={!canWrite}
                  placeholder={spec.placeholder ?? `请输入${spec.label}`}
                  onChange={(e) => setDraftText(e.target.value)}
                  onBlur={commitIfChanged}
                  className={`${INSPECTOR_INPUT_CLASS} h-auto py-1.5`}
                />
              ) : (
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
              )}
            </InspectorPropertyRow>
          </InspectorSection>
        )}

        {/* 文本样式（颜色、字体、字号、对齐、加粗、斜体、字间距） */}
        {textStyled && (
          <ComponentTextStyleSection
            labelPrefix={spec.label}
            values={{
              color: resolvedTypography.color,
              fontFamily: resolvedTypography.fontFamily,
              fontSize: resolvedTypography.fontSize,
              textAlign: resolvedTypography.textAlign,
              fontWeight: resolvedTypography.fontWeight,
              fontStyle: resolvedTypography.fontStyle,
              letterSpacing: resolvedTypography.letterSpacing,
            }}
            disabled={!canWrite}
            onChange={(patch) => onUpdateStyle(spec.id, patch)}
          />
        )}
      </div>
    </div>
  );
};
