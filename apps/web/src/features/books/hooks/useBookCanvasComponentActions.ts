import { useCallback, useEffect, useState } from 'react';
import {
  buildCanvasComponentStylePatch,
  buildCanvasComponentTextPatch,
  buildCanvasComponentVisibilityPatch,
  resolveCanvasComponentSpec,
} from '../domain/bookCanvasComponentRegistry';
import type { BookWorkspaceTarget } from '../domain/bookWorkspaceSelection';
import type {
  BookLayoutConfig,
  BookMetaInput,
  BookRecord,
  FrontMatterFieldTypography,
} from '../types';
import {
  snapshotToBookMetaInput,
  useBookEditHistory,
  type BookEditSnapshot,
} from './useBookEditHistory';

export interface UseBookCanvasComponentActionsOptions {
  book: BookRecord | null;
  layout: BookLayoutConfig | null;
  canWrite: boolean;
  updateBookMeta: (bookId: string, input: BookMetaInput) => void;
  onSelectTarget: (target: BookWorkspaceTarget, physicalPage?: number) => void;
}

/**
 * 编排编辑态画布组件选中、就地改字、显隐切换、样式覆盖与会话级 Undo/Redo（ADR-0201）。
 */
export function useBookCanvasComponentActions({
  book,
  layout,
  canWrite,
  updateBookMeta,
  onSelectTarget,
}: UseBookCanvasComponentActionsOptions) {
  const [selectedComponentId, setSelectedComponentId] = useState<string | null>(
    null,
  );
  const activeBookId = book?.id ?? null;

  useEffect(() => {
    setSelectedComponentId(null);
  }, [activeBookId]);

  const applySnapshot = useCallback(
    (bookId: string, snapshot: BookEditSnapshot) => {
      updateBookMeta(bookId, snapshotToBookMetaInput(snapshot));
    },
    [updateBookMeta],
  );

  const history = useBookEditHistory({
    book,
    canWrite,
    onApplySnapshot: applySnapshot,
  });

  const handleSelectCanvasComponent = useCallback(
    (componentId: string | null) => {
      setSelectedComponentId(componentId);
      if (!componentId) return;
      const spec = resolveCanvasComponentSpec(componentId);
      if (!spec) return;
      if (spec.category === 'interior_block' && spec.targetKind) {
        if (spec.targetKind === 'global') {
          onSelectTarget({ kind: 'global' });
        } else if (spec.targetKind === 'toc') {
          onSelectTarget({ kind: 'toc' });
        } else if (spec.targetKind === 'index') {
          onSelectTarget({ kind: 'index' });
        } else if (spec.targetKind === 'lineage_tree') {
          onSelectTarget({ kind: 'lineage_tree' });
        } else if (spec.targetKind === 'lineage_table') {
          onSelectTarget({ kind: 'lineage_table' });
        }
      }
    },
    [onSelectTarget],
  );

  const handleCommitComponentText = useCallback(
    (componentId: string, nextValue: string) => {
      if (!book || !canWrite) return;
      const spec = resolveCanvasComponentSpec(componentId);
      if (!spec) return;
      const patch = buildCanvasComponentTextPatch(spec, book, nextValue);
      if (!patch) return;
      history.recordBeforeChange();
      updateBookMeta(book.id, patch);
    },
    [book, canWrite, history, updateBookMeta],
  );

  const handleToggleComponentVisibility = useCallback(
    (componentId: string, visible: boolean) => {
      if (!book || !layout || !canWrite) return;
      const spec = resolveCanvasComponentSpec(componentId);
      if (!spec) return;
      const patch = buildCanvasComponentVisibilityPatch(
        spec,
        book,
        layout,
        visible,
      );
      if (!patch) return;
      history.recordBeforeChange();
      updateBookMeta(book.id, patch);
      if (!visible && selectedComponentId === componentId) {
        setSelectedComponentId(null);
      }
    },
    [book, canWrite, history, layout, selectedComponentId, updateBookMeta],
  );

  const handleUpdateComponentStyle = useCallback(
    (
      componentId: string,
      stylePatch: Partial<FrontMatterFieldTypography> | null,
    ) => {
      if (!book || !layout || !canWrite) return;
      const spec = resolveCanvasComponentSpec(componentId);
      if (!spec) return;
      const patch = buildCanvasComponentStylePatch(
        spec,
        book,
        layout,
        stylePatch,
      );
      if (!patch) return;
      history.recordBeforeChange();
      updateBookMeta(book.id, patch);
    },
    [book, canWrite, history, layout, updateBookMeta],
  );

  return {
    selectedComponentId,
    setSelectedComponentId,
    handleSelectCanvasComponent,
    handleCommitComponentText,
    handleToggleComponentVisibility,
    handleUpdateComponentStyle,
    history,
  };
}
