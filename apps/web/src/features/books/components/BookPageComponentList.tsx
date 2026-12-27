import React, { useMemo } from 'react';
import { ChevronRight, Eye, EyeOff, Layers } from 'lucide-react';
import {
  hasCanvasComponentStyleOverride,
  isCanvasComponentHideable,
  isCanvasComponentHidden,
  listCanvasComponentSpecs,
  readCanvasComponentText,
  type CanvasComponentSpec,
} from '../domain/bookCanvasComponentRegistry';
import type { BookWorkspaceTarget } from '../domain/bookWorkspaceSelection';
import type { BookLayoutConfig, BookRecord } from '../types';

export interface BookPageComponentListProps {
  target: BookWorkspaceTarget;
  book: BookRecord;
  layout: BookLayoutConfig;
  resolvedHall: string;
  canWrite: boolean;
  selectedComponentId?: string | null;
  onSelectComponent: (componentId: string) => void;
  onClearComponentSelection?: () => void;
  onToggleVisibility?: (componentId: string, visible: boolean) => void;
}

function getClickableFrontMatterPrefixes(target: BookWorkspaceTarget): string[] {
  if (target.kind !== 'front_matter') return [];
  if (target.pageKey === 'cover') return ['cover.'];
  if (target.pageKey === 'title_page') return ['title.'];
  if (target.pageKey === 'copyright') return ['copyright.'];
  if (target.pageKey === 'back_cover') return ['back.'];
  // cover_inside / back_cover_inside 无画布可点击组件，自动隐藏组件清单（ADR-0206）
  return [];
}

/**
 * 解析当前页面节点对应的画布可点击组件列表（ADR-0206）：
 * - 仅返回可在画布上点击定位的 front_matter_field 组件；
 * - 无可点击组件的页面（封二、封三、谱文、总目、检索表、世系等）返回空数组，驱动右侧下半区自动隐藏。
 */
export function listClickableCanvasSpecsForTarget(
  target: BookWorkspaceTarget,
): CanvasComponentSpec[] {
  const prefixes = getClickableFrontMatterPrefixes(target);
  if (prefixes.length === 0) return [];
  return listCanvasComponentSpecs().filter(
    (spec) =>
      spec.category === 'front_matter_field' &&
      prefixes.some((prefix) => spec.id.startsWith(prefix)),
  );
}

/**
 * 右侧检查器下半区常驻「组件清单」（ADR-0206）：
 * - 展示当前页全部画布可点击组件，高亮当前选中项；
 * - 点击组件行在画布高亮并切换上半区至「组件设置」；再次点击已选中行返回「页面设置」；
 * - 右侧眼睛按钮支持一键隐藏/恢复组件。
 */
export const BookPageComponentList: React.FC<BookPageComponentListProps> = ({
  target,
  book,
  layout,
  resolvedHall,
  canWrite,
  selectedComponentId = null,
  onSelectComponent,
  onClearComponentSelection,
  onToggleVisibility,
}) => {
  const specs = useMemo<CanvasComponentSpec[]>(
    () => listClickableCanvasSpecsForTarget(target),
    [target],
  );

  if (specs.length === 0) {
    return (
      <div
        data-testid="book-page-component-list-empty"
        className="px-4 py-6 text-center space-y-1.5"
      >
        <div className="mx-auto flex h-8 w-8 items-center justify-center rounded-lg bg-muted text-muted-foreground">
          <Layers size={15} aria-hidden="true" />
        </div>
        <p className="text-xs font-medium text-foreground">
          当前页面暂无画布可点击组件
        </p>
      </div>
    );
  }

  return (
    <div
      data-testid="book-page-component-list"
      className="flex-1 min-h-0 overflow-y-auto px-3 py-2.5 bg-white dark:bg-background"
    >
      <div className="space-y-1">
        {specs.map((spec) => {
          const hidden = isCanvasComponentHidden(spec, layout);
          const hideable = isCanvasComponentHideable(spec);
          const hasOverride = hasCanvasComponentStyleOverride(spec, layout);
          const isSelected = selectedComponentId === spec.id;
          const previewText = spec.textBinding
            ? readCanvasComponentText(spec, book, layout, resolvedHall)
            : '';

          return (
            <div
              key={spec.id}
              data-testid={`book-component-list-row-${spec.id}`}
              data-selected={isSelected ? 'true' : 'false'}
              className={`group flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 transition-colors ${
                isSelected
                  ? 'border-primary bg-primary/[0.06]'
                  : hidden
                    ? 'border-border/50 bg-muted/30 opacity-75'
                    : 'border-border/75 bg-background hover:border-primary/45 hover:bg-primary/[0.03]'
              }`}
            >
              <button
                type="button"
                aria-pressed={isSelected}
                onClick={() => {
                  if (isSelected && onClearComponentSelection) {
                    onClearComponentSelection();
                  } else {
                    onSelectComponent(spec.id);
                  }
                }}
                className="flex-1 min-w-0 flex items-center justify-between gap-2 text-left cursor-pointer"
              >
                <span className="min-w-0 flex-1">
                  <span
                    className={`flex items-center gap-1.5 text-xs font-medium ${
                      isSelected ? 'text-primary' : 'text-foreground'
                    }`}
                  >
                    <span className="truncate">{spec.label}</span>
                    {hasOverride && (
                      <span
                        title="已自定义样式覆盖"
                        className="h-1.5 w-1.5 rounded-full bg-primary shrink-0"
                      />
                    )}
                    {hidden && (
                      <span className="rounded bg-muted px-1 py-0.5 text-xs font-normal text-muted-foreground shrink-0">
                        已隐藏
                      </span>
                    )}
                  </span>
                  {spec.textBinding && (
                    <span className="block truncate text-xs text-muted-foreground mt-0.5">
                      {previewText.trim() || '未填写'}
                    </span>
                  )}
                </span>
                <ChevronRight
                  size={13}
                  className={`shrink-0 transition-colors ${
                    isSelected
                      ? 'text-primary'
                      : 'text-muted-foreground group-hover:text-primary'
                  }`}
                  aria-hidden="true"
                />
              </button>

              {hideable && canWrite && onToggleVisibility && (
                <button
                  type="button"
                  data-testid={`book-component-visibility-btn-${spec.id}`}
                  aria-label={hidden ? `显示${spec.label}` : `隐藏${spec.label}`}
                  title={hidden ? '显示该组件' : '隐藏该组件'}
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleVisibility(spec.id, hidden);
                  }}
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
                >
                  {hidden ? <EyeOff size={13} /> : <Eye size={13} />}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
