import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  buildCanvasComponentStylePatch,
  buildCanvasComponentTextPatch,
  buildCanvasComponentVisibilityPatch,
  resolveCanvasComponentSpec,
} from '../domain/bookCanvasComponentRegistry';
import type { BookCatalogCommand } from '../domain/bookCatalog';
import {
  createCanvasPageNode,
  type BookCanvasPageTemplate,
} from '../domain/bookWidgetRegistry';
import {
  parseSelectedCanvasItem,
  patchWidgetBoxInList,
  prepareNewWidgetForHost,
  resolvePageWidgetCollection,
  toWidgetSelectionKey,
  type PageWidgetHost,
} from '../domain/pageWidgetHost';
import {
  findCatalogNode,
  type BookWorkspaceTarget,
} from '../domain/bookWorkspaceSelection';
import type {
  BookLayoutConfig,
  BookMetaInput,
  BookRecord,
  BookWidgetInstance,
  BookWidgetType,
  FrontMatterBgPageKey,
  FrontMatterFieldTypography,
} from '../types';
import {
  snapshotToBookMetaInput,
  useBookEditHistory,
  type BookEditSnapshot,
} from './useBookEditHistory';

export interface WidgetPaletteState {
  open: boolean;
  mode: 'template' | 'widget';
  volumeId?: string;
  nodeId?: string;
  frontMatterPageKey?: FrontMatterBgPageKey;
}

export interface UseBookCanvasComponentActionsOptions {
  book: BookRecord | null;
  layout: BookLayoutConfig | null;
  canWrite: boolean;
  selectedTarget: BookWorkspaceTarget;
  updateBookMeta: (bookId: string, input: BookMetaInput) => void;
  rawDispatchCatalogCommand: (
    bookId: string,
    command: BookCatalogCommand,
  ) => { blockedReason?: string };
  onSelectTarget: (target: BookWorkspaceTarget, physicalPage?: number) => void;
  onHistoryApplied?: (bookId: string) => void;
  onCopyWidget?: (widget: BookWidgetInstance) => void;
}

/**
 * 编排编辑态画布组件选中、就地改字、显隐切换、样式覆盖、组件页拼装与会话级 Undo/Redo（ADR-0201 / ADR-0202）。
 */
export function useBookCanvasComponentActions({
  book,
  layout,
  canWrite,
  selectedTarget,
  updateBookMeta,
  rawDispatchCatalogCommand,
  onSelectTarget,
  onHistoryApplied,
  onCopyWidget,
}: UseBookCanvasComponentActionsOptions) {
  const [selectedComponentId, setSelectedComponentId] = useState<string | null>(
    null,
  );
  const [widgetPalette, setWidgetPalette] = useState<WidgetPaletteState>({
    open: false,
    mode: 'template',
  });
  const activeBookId = book?.id ?? null;
  const activePageSelectionKey = (() => {
    switch (selectedTarget.kind) {
      case 'front_matter':
        return `front_matter:${selectedTarget.pageKey}`;
      case 'article':
        return `article:${selectedTarget.nodeId}`;
      case 'chapter':
        return `chapter:${selectedTarget.chapterId}`;
      case 'lineage_node':
        return `lineage_node:${selectedTarget.nodeId}`;
      case 'lineage_tree':
        return `lineage_tree:${selectedTarget.nodeId ?? ''}`;
      case 'lineage_table':
        return `lineage_table:${selectedTarget.nodeId ?? ''}`;
      case 'canvas_page':
        return `canvas_page:${selectedTarget.nodeId}`;
      default:
        return selectedTarget.kind;
    }
  })();

  useEffect(() => {
    setSelectedComponentId(null);
    setWidgetPalette({ open: false, mode: 'template' });
  }, [activeBookId]);

  useEffect(() => {
    setSelectedComponentId(null);
  }, [activePageSelectionKey]);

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
    onHistoryApplied,
  });

  const dispatchCatalogCommand = useCallback(
    (bookId: string, command: BookCatalogCommand) => {
      history.recordBeforeChange();
      return rawDispatchCatalogCommand(bookId, command);
    },
    [history, rawDispatchCatalogCommand],
  );

  const handleSelectCanvasComponent = useCallback(
    (componentId: string | null) => {
      setSelectedComponentId(componentId);
      if (!componentId) {
        if (selectedTarget.kind === 'canvas_page' && selectedTarget.widgetId) {
          onSelectTarget({
            kind: 'canvas_page',
            nodeId: selectedTarget.nodeId,
          });
        }
        return;
      }
      const parsed = parseSelectedCanvasItem(componentId);
      if (parsed?.kind === 'widget') {
        if (selectedTarget.kind === 'canvas_page') {
          onSelectTarget({
            kind: 'canvas_page',
            nodeId: selectedTarget.nodeId,
            widgetId: parsed.widgetId,
          });
        }
        return;
      }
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
    [onSelectTarget, selectedTarget],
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

  const handleUpdateFrontMatterWidgets = useCallback(
    (pageKey: FrontMatterBgPageKey, nextWidgets: BookWidgetInstance[]) => {
      if (!book || !canWrite) return;
      history.recordBeforeChange();
      updateBookMeta(book.id, {
        bookName: book.bookName,
        headerName: book.headerName,
        hallName: book.hallName,
        volumeNo: book.volumeNo,
        editor: book.editor,
        compilationDate: book.compilationDate,
        publishingMeta: {
          ...(book.layoutConfig.publishingMeta ?? {}),
          customPageWidgets: {
            ...(book.layoutConfig.publishingMeta?.customPageWidgets ?? {}),
            [pageKey]: nextWidgets,
          },
        },
      });
    },
    [book, canWrite, history, updateBookMeta],
  );

  const handleUpdateComponentBox = useCallback(
    (
      componentId: string,
      boxPatch: { x?: number; y?: number; width?: number; height?: number },
    ) => {
      if (!book || !canWrite) return;
      const parsed = parseSelectedCanvasItem(componentId);
      if (parsed?.kind === 'widget') {
        const collection = resolvePageWidgetCollection(book, selectedTarget);
        if (!collection) return;
        const nextWidgets = patchWidgetBoxInList(
          collection.widgets,
          parsed.widgetId,
          boxPatch,
        );
        if (collection.kind === 'canvas_page' && collection.canvasNodeId) {
          dispatchCatalogCommand(book.id, {
            type: 'update_canvas_page',
            nodeId: collection.canvasNodeId,
            updates: { widgets: nextWidgets },
          });
        } else if (
          collection.kind === 'front_matter' &&
          collection.frontMatterPageKey
        ) {
          handleUpdateFrontMatterWidgets(
            collection.frontMatterPageKey,
            nextWidgets,
          );
        }
        return;
      }
      handleUpdateComponentStyle(componentId, boxPatch);
    },
    [
      book,
      canWrite,
      dispatchCatalogCommand,
      handleUpdateComponentStyle,
      handleUpdateFrontMatterWidgets,
      selectedTarget,
    ],
  );

  const openCreateCanvasPageModal = useCallback((volumeId: string) => {
    setWidgetPalette({ open: true, mode: 'template', volumeId });
  }, []);

  const openAddCanvasWidgetModal = useCallback((nodeId: string) => {
    setWidgetPalette({ open: true, mode: 'widget', nodeId });
  }, []);

  const openAddFrontMatterWidgetModal = useCallback(
    (pageKey: FrontMatterBgPageKey) => {
      setWidgetPalette({
        open: true,
        mode: 'widget',
        frontMatterPageKey: pageKey,
      });
    },
    [],
  );

  const closeWidgetPalette = useCallback(() => {
    setWidgetPalette((prev) => ({ ...prev, open: false }));
  }, []);

  const handleSelectCanvasPageTemplate = useCallback(
    (templateId: BookCanvasPageTemplate['id'], customTitle?: string) => {
      if (!book || !canWrite) return;
      const volumeId = widgetPalette.volumeId ?? 'body';
      const node = createCanvasPageNode(templateId, customTitle);
      dispatchCatalogCommand(book.id, {
        type: 'add_canvas_page',
        volumeId,
        node,
      });
      setWidgetPalette({ open: false, mode: 'template' });
      onSelectTarget({ kind: 'canvas_page', nodeId: node.id });
    },
    [book, canWrite, dispatchCatalogCommand, onSelectTarget, widgetPalette.volumeId],
  );

  const handleInsertCanvasWidget = useCallback(
    (type: BookWidgetType) => {
      if (!book || !canWrite) return;
      if (widgetPalette.frontMatterPageKey) {
        const pageKey = widgetPalette.frontMatterPageKey;
        const existing =
          book.layoutConfig.publishingMeta?.customPageWidgets?.[pageKey] ?? [];
        const widget = prepareNewWidgetForHost(
          type,
          'front_matter',
          existing.length,
        );
        handleUpdateFrontMatterWidgets(pageKey, [...existing, widget]);
        setWidgetPalette({ open: false, mode: 'widget' });
        setSelectedComponentId(toWidgetSelectionKey(widget.id));
        return;
      }
      if (!widgetPalette.nodeId) return;
      const found = findCatalogNode(book, widgetPalette.nodeId);
      if (found?.leaf?.nodeType !== 'canvas_page') return;
      const existing = found.leaf.widgets ?? [];
      const widget = prepareNewWidgetForHost(
        type,
        'canvas_page',
        existing.length,
      );
      dispatchCatalogCommand(book.id, {
        type: 'update_canvas_page',
        nodeId: found.leaf.id,
        updates: { widgets: [...existing, widget] },
      });
      setWidgetPalette({ open: false, mode: 'widget' });
      onSelectTarget({
        kind: 'canvas_page',
        nodeId: found.leaf.id,
        widgetId: widget.id,
      });
      setSelectedComponentId(toWidgetSelectionKey(widget.id));
    },
    [
      book,
      canWrite,
      dispatchCatalogCommand,
      handleUpdateFrontMatterWidgets,
      onSelectTarget,
      widgetPalette.frontMatterPageKey,
      widgetPalette.nodeId,
    ],
  );

  const handleSelectCanvasWidget = useCallback(
    (nodeId: string, widgetId: string | null) => {
      onSelectTarget({
        kind: 'canvas_page',
        nodeId,
        widgetId: widgetId ?? undefined,
      });
      setSelectedComponentId(widgetId ? toWidgetSelectionKey(widgetId) : null);
    },
    [onSelectTarget],
  );

  const handleReorderCanvasWidgets = useCallback(
    (nodeId: string, activeWidgetId: string, overWidgetId: string) => {
      if (!book || !canWrite) return;
      dispatchCatalogCommand(book.id, {
        type: 'reorder_canvas_widgets',
        nodeId,
        activeWidgetId,
        overWidgetId,
      });
    },
    [book, canWrite, dispatchCatalogCommand],
  );

  const handleCopyCanvasWidget = useCallback(
    (widgetId: string) => {
      const collection = resolvePageWidgetCollection(book, selectedTarget);
      const targetWidget = collection?.widgets.find((w) => w.id === widgetId);
      if (targetWidget) {
        onCopyWidget?.(targetWidget);
      }
    },
    [book, selectedTarget, onCopyWidget],
  );

  const effectiveSelectedComponentId =
    selectedTarget.kind === 'canvas_page'
      ? selectedTarget.widgetId
        ? toWidgetSelectionKey(selectedTarget.widgetId)
        : null
      : selectedComponentId;

  const widgetHost = useMemo<PageWidgetHost | null>(() => {
    const collection = resolvePageWidgetCollection(book, selectedTarget);
    if (!collection || !book) return null;
    if (collection.kind === 'canvas_page' && collection.canvasNodeId) {
      const nodeId = collection.canvasNodeId;
      return {
        ...collection,
        selectedWidgetId:
          selectedTarget.kind === 'canvas_page'
            ? (selectedTarget.widgetId ?? null)
            : null,
        updateWidgets: (nextWidgets) => {
          dispatchCatalogCommand(book.id, {
            type: 'update_canvas_page',
            nodeId,
            updates: { widgets: nextWidgets },
          });
        },
        selectWidget: (widgetId) => {
          handleSelectCanvasWidget(nodeId, widgetId);
        },
        requestAddWidget: () => openAddCanvasWidgetModal(nodeId),
      };
    }
    if (collection.kind === 'front_matter' && collection.frontMatterPageKey) {
      const pageKey = collection.frontMatterPageKey;
      const parsed = parseSelectedCanvasItem(selectedComponentId);
      return {
        ...collection,
        selectedWidgetId: parsed?.kind === 'widget' ? parsed.widgetId : null,
        updateWidgets: (nextWidgets) => {
          handleUpdateFrontMatterWidgets(pageKey, nextWidgets);
        },
        selectWidget: (widgetId) => {
          handleSelectCanvasComponent(
            widgetId ? toWidgetSelectionKey(widgetId) : null,
          );
        },
        requestAddWidget: () => openAddFrontMatterWidgetModal(pageKey),
      };
    }
    return null;
  }, [
    book,
    dispatchCatalogCommand,
    handleSelectCanvasComponent,
    handleSelectCanvasWidget,
    handleUpdateFrontMatterWidgets,
    openAddCanvasWidgetModal,
    openAddFrontMatterWidgetModal,
    selectedComponentId,
    selectedTarget,
  ]);

  return {
    selectedComponentId: effectiveSelectedComponentId,
    widgetHost,
    setSelectedComponentId,
    dispatchCatalogCommand,
    handleSelectCanvasComponent,
    handleCommitComponentText,
    handleToggleComponentVisibility,
    handleUpdateComponentStyle,
    handleUpdateComponentBox,
    widgetPalette,
    openCreateCanvasPageModal,
    openAddCanvasWidgetModal,
    openAddFrontMatterWidgetModal,
    handleUpdateFrontMatterWidgets,
    closeWidgetPalette,
    handleSelectCanvasPageTemplate,
    handleInsertCanvasWidget,
    handleSelectCanvasWidget,
    handleReorderCanvasWidgets,
    handleCopyCanvasWidget,
    history,
  };
}
