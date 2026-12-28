import React, { useMemo } from 'react';
import {
  resolveClickableCanvasSpecsForTarget,
  type CanvasComponentSpec,
} from '../domain/bookCanvasComponentRegistry';
import type { BookWorkspaceTarget } from '../domain/bookWorkspaceSelection';
import type { BookLayoutConfig, BookRecord } from '../types';
import { BookSidebarComponentTree } from './BookSidebarComponentTree';

export interface BookPageComponentListProps {
  target: BookWorkspaceTarget;
  /** 可选由 bookInspectorModel 预解析的可点击组件清单（省略则按 target 从单一事实源推导） */
  specs?: readonly CanvasComponentSpec[];
  book: BookRecord;
  layout: BookLayoutConfig;
  resolvedHall: string;
  canWrite: boolean;
  selectedComponentId?: string | null;
  onSelectComponent: (componentId: string) => void;
  onClearComponentSelection?: () => void;
  onToggleVisibility?: (componentId: string, visible: boolean) => void;
}

/** 兼容重导出，单一事实源位于 `bookCanvasComponentRegistry.resolveClickableCanvasSpecsForTarget`。 */
export const listClickableCanvasSpecsForTarget =
  resolveClickableCanvasSpecsForTarget;

/**
 * 兼容适配层（ADR-0206 → ADR-0210）：
 * 复用统一 `BookSidebarComponentTree`（`components/common/Tree` 目录树原语）渲染装帧页组件列表。
 */
export const BookPageComponentList: React.FC<BookPageComponentListProps> = ({
  target,
  specs: providedSpecs,
  layout,
  canWrite,
  selectedComponentId = null,
  onSelectComponent,
  onClearComponentSelection,
  onToggleVisibility,
}) => {
  const specs = useMemo<readonly CanvasComponentSpec[]>(
    () => providedSpecs ?? resolveClickableCanvasSpecsForTarget(target),
    [providedSpecs, target],
  );

  if (specs.length === 0) {
    return (
      <div
        data-testid="book-page-component-list-empty"
        className="px-4 py-6 text-center text-[12px] text-muted-foreground"
      >
        当前页面暂无画布可点击组件
      </div>
    );
  }

  return (
    <div data-testid="book-page-component-list" className="flex-1 min-h-0 flex flex-col">
      <BookSidebarComponentTree
        target={target}
        frontMatterSpecs={specs}
        layout={layout}
        canWrite={canWrite}
        selectedComponentId={selectedComponentId}
        onSelectComponent={onSelectComponent}
        onClearComponentSelection={onClearComponentSelection}
        onToggleComponentVisibility={onToggleVisibility}
      />
    </div>
  );
};
