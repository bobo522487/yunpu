import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  FilePlus,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  GitFork,
  GripVertical,
  LayoutGrid,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { formatCatalogPageRange } from '../bookFormat';
import type {
  BookArticleAuditIssue,
  BookLineageAuditIssue,
} from '../domain/bookArticleAudit';
import {
  SECTION_META,
  type BookCatalogCommand,
} from '../domain/bookCatalog';
import { getBookWidgetDefinition } from '../domain/bookWidgetRegistry';
import type { LineageSubSegmentRanges } from '../domain/bookStructureBlueprint';
import type {
  CatalogChapterNode,
  CatalogLeafNode,
  CatalogNode,
  CatalogSectionCode,
  CatalogVolume,
} from '../types';
import {
  DroppableContainer,
  SortableContext,
  SortableRow,
  verticalListSortingStrategy,
} from './CatalogDnd';

function getLeafTitle(node: CatalogLeafNode): string {
  if (node.nodeType === 'article') {
    return node.displayTitle || node.sourceTitle || '未命名谱文';
  }
  if (node.nodeType === 'lineage') {
    return node.totalTitle || node.eyebrowTitle || node.chartName || '未命名世系';
  }
  if (node.nodeType === 'canvas_page') {
    return node.displayTitle || '自定义组件页';
  }
  return node.displayTitle || '系统页';
}

export interface BookContentChecklistVolumeProps {
  volume: CatalogVolume;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  issueByArticleId: Map<string, BookArticleAuditIssue>;
  lineageIssueByNodeId?: Map<string, BookLineageAuditIssue>;
  pageRanges: Record<string, { start: number; end: number }>;
  physicalPageRanges?: Record<string, { start: number; end: number }>;
  lineageSubRanges?: Record<string, LineageSubSegmentRanges>;
  activeItemKey: string | null;
  onRunCommand: (command: BookCatalogCommand) => void;
  onSelectLeaf: (nodeId: string, pageNo: number, subKey?: 'tree' | 'table') => void;
  onRequestAddArticle: (volume: CatalogVolume, chapter?: CatalogChapterNode) => void;
  onRequestAddLineage: (volume: CatalogVolume) => void;
  onSelectChapter?: (volume: CatalogVolume, chapter: CatalogChapterNode) => void;
  onRequestDelete: (target: { id: string; title: string; isChapter?: boolean }) => void;
  /** 扁平 NocoDB 侧栏树模式（ADR-0200）：去卡片边框，以可折叠多级文件夹承载段与章节 */
  variant?: 'standalone' | 'sidebar-tree';
  /** 外部触发新建文件夹（章节）的递增信号 */
  triggerAddFolderSeq?: number;
  selectedCanvasWidgetId?: string | null;
  onSelectCanvasWidget?: (nodeId: string, widgetId: string | null) => void;
  onRequestAddCanvasWidget?: (nodeId: string) => void;
}

export const BookContentChecklistVolume: React.FC<
  BookContentChecklistVolumeProps
> = ({
  volume,
  isCollapsed,
  onToggleCollapse,
  issueByArticleId,
  lineageIssueByNodeId,
  pageRanges,
  physicalPageRanges,
  lineageSubRanges,
  activeItemKey,
  onRunCommand,
  onSelectLeaf,
  onRequestAddArticle,
  onRequestAddLineage,
  onSelectChapter,
  onRequestDelete,
  variant = 'standalone',
  triggerAddFolderSeq = 0,
  selectedCanvasWidgetId = null,
  onSelectCanvasWidget,
  onRequestAddCanvasWidget,
}) => {
  const isFlatTree = variant === 'sidebar-tree';
  const isLineageSection = volume.id === 'lineage';
  const sectionLabel =
    SECTION_META[volume.id as CatalogSectionCode]?.title ?? volume.title;
  const itemCount = volume.items.reduce(
    (s, n) => s + (n.nodeType === 'chapter' ? n.children.length : 1),
    0,
  );

  const [addingChapter, setAddingChapter] = useState(false);
  const [newChapterTitle, setNewChapterTitle] = useState('');
  const [editingChapterId, setEditingChapterId] = useState<string | null>(null);
  const [editingChapterTitle, setEditingChapterTitle] = useState('');
  const [collapsedChapters, setCollapsedChapters] = useState<
    Record<string, boolean>
  >({});

  useEffect(() => {
    if (triggerAddFolderSeq > 0 && !isLineageSection) {
      if (isCollapsed) onToggleCollapse();
      setAddingChapter(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [triggerAddFolderSeq]);

  const toggleChapterCollapse = (chapterId: string) => {
    setCollapsedChapters((prev) => ({
      ...prev,
      [chapterId]: !prev[chapterId],
    }));
  };

  const handleConfirmAddChapter = () => {
    const trimmed = newChapterTitle.trim();
    if (!trimmed) {
      setAddingChapter(false);
      return;
    }
    onRunCommand({
      type: 'add_chapter',
      volumeId: volume.id,
      title: trimmed,
    });
    setNewChapterTitle('');
    setAddingChapter(false);
  };

  const handleCommitRenameChapter = (chapterId: string) => {
    const trimmed = editingChapterTitle.trim();
    if (trimmed) {
      onRunCommand({
        type: 'rename_chapter',
        chapterId,
        title: trimmed,
      });
    }
    setEditingChapterId(null);
    setEditingChapterTitle('');
  };

  const renderLeafRow = (
    node: CatalogLeafNode,
    index: number,
    total: number,
    parentChapterId?: string,
  ) => {
    const title = getLeafTitle(node);
    const displayRange = pageRanges[node.id];
    const jumpRange = physicalPageRanges?.[node.id] ?? displayRange;
    const pageLabel = formatCatalogPageRange(displayRange);
    const isActivePage =
      activeItemKey === `node:${node.id}` ||
      activeItemKey === `node:${node.id}:tree` ||
      activeItemKey === `node:${node.id}:table`;
    const articleIssue =
      node.nodeType === 'article'
        ? issueByArticleId.get(node.sourceArticleId)
        : undefined;
    const lineageIssue =
      node.nodeType === 'lineage'
        ? lineageIssueByNodeId?.get(node.id)
        : undefined;
    const issueLabel = articleIssue
      ? '原谱文已删除'
      : lineageIssue?.reason === 'lineage_missing'
        ? '原世系已删除'
        : lineageIssue?.reason === 'start_member_missing'
          ? '起始族人已删除'
          : lineageIssue?.reason === 'end_member_missing'
            ? '结束族人已删除'
            : '';

    const subRanges =
      node.nodeType === 'lineage' ? lineageSubRanges?.[node.id] : undefined;
    const subItems =
      node.nodeType === 'lineage' && subRanges
        ? ([
            subRanges.tree
              ? {
                  key: 'tree' as const,
                  label: '世系图',
                  range: subRanges.tree,
                }
              : null,
            subRanges.table
              ? {
                  key: 'table' as const,
                  label: '世系表',
                  range: subRanges.table,
                }
              : null,
          ].filter((s): s is NonNullable<typeof s> => s !== null))
        : [];

    return (
      <SortableRow
        key={node.id}
        id={node.id}
        data={{
          volumeId: volume.id,
          parentChapterId,
          nodeType: node.nodeType,
          index,
        }}
      >
        {(handleProps) => (
          <div
            data-testid={`book-checklist-item-${node.id}`}
            className={
              isFlatTree
                ? `group relative rounded-md px-1 py-1 transition-colors ${
                    isActivePage
                      ? 'bg-primary/10 text-primary before:absolute before:inset-y-1 before:left-0 before:w-0.5 before:rounded-full before:bg-primary'
                      : 'hover:bg-[var(--surface-hover)]'
                  }`
                : `group rounded-lg border px-2 py-1.5 transition-colors ${
                    isActivePage
                      ? 'border-primary/40 bg-primary/5'
                      : 'border-transparent hover:border-border/80 hover:bg-muted/45'
                  }`
            }
          >
            <div className="flex items-center gap-1">
              <button
                type="button"
                {...handleProps}
                aria-label={`拖拽排序「${title}」`}
                title="拖拽调整顺序"
                className={`h-5 w-3.5 shrink-0 flex items-center justify-center rounded text-muted-foreground/45 hover:text-foreground cursor-grab active:cursor-grabbing ${
                  isFlatTree
                    ? '[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 transition-opacity'
                    : ''
                }`}
              >
                <GripVertical size={11} />
              </button>

              <button
                type="button"
                aria-current={isActivePage ? 'true' : undefined}
                onClick={() => onSelectLeaf(node.id, jumpRange?.start ?? 0)}
                title={
                  jumpRange
                    ? pageLabel
                      ? `点击跳转到「${title}」（${pageLabel}）`
                      : `点击打开「${title}」`
                    : `点击管理「${title}」`
                }
                className="flex-1 min-w-0 flex items-center gap-1.5 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
              >
                {isFlatTree ? (
                  <span
                    className={`shrink-0 ${
                      isActivePage ? 'text-primary' : 'text-muted-foreground'
                    }`}
                  >
                    {node.nodeType === 'lineage' ? (
                      <GitFork size={13} />
                    ) : node.nodeType === 'canvas_page' ? (
                      <LayoutGrid size={13} />
                    ) : node.nodeType === 'system' ? (
                      <Sparkles size={13} />
                    ) : (
                      <FileText size={13} />
                    )}
                  </span>
                ) : (
                  <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-background border border-border/70 text-primary">
                    {node.nodeType === 'lineage' ? (
                      <GitFork size={13} />
                    ) : node.nodeType === 'canvas_page' ? (
                      <LayoutGrid size={13} />
                    ) : node.nodeType === 'system' ? (
                      <Sparkles size={13} />
                    ) : (
                      <FileText size={13} />
                    )}
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span
                    className={`block truncate text-[12px] ${
                      isActivePage
                        ? 'font-semibold text-primary'
                        : 'font-medium text-foreground'
                    }`}
                  >
                    {title}
                  </span>
                  {issueLabel && (
                    <span className="block truncate text-[12px] text-amber-700 dark:text-amber-300">
                      {issueLabel}
                    </span>
                  )}
                </span>
                {pageLabel && (
                  <span className="shrink-0 text-[12px] font-mono tabular-nums text-muted-foreground/80">
                    {pageLabel}
                  </span>
                )}
              </button>

              <div className="flex items-center gap-0.5 shrink-0 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
                <button
                  type="button"
                  disabled={index === 0}
                  aria-label="上移"
                  title="上移"
                  onClick={() =>
                    onRunCommand({
                      type: 'move_node',
                      volumeId: volume.id,
                      parentChapterId,
                      nodeId: node.id,
                      direction: 'up',
                    })
                  }
                  className="h-5 w-5 rounded flex items-center justify-center text-muted-foreground hover:bg-background hover:text-foreground disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                >
                  <ArrowUp size={11} />
                </button>
                <button
                  type="button"
                  disabled={index === total - 1}
                  aria-label="下移"
                  title="下移"
                  onClick={() =>
                    onRunCommand({
                      type: 'move_node',
                      volumeId: volume.id,
                      parentChapterId,
                      nodeId: node.id,
                      direction: 'down',
                    })
                  }
                  className="h-5 w-5 rounded flex items-center justify-center text-muted-foreground hover:bg-background hover:text-foreground disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                >
                  <ArrowDown size={11} />
                </button>
                <button
                  type="button"
                  aria-label={`移出「${title}」`}
                  title="从本谱书移出（不影响原内容）"
                  onClick={() => onRequestDelete({ id: node.id, title })}
                  className="h-5 w-5 rounded flex items-center justify-center text-muted-foreground hover:bg-destructive/10 hover:text-destructive cursor-pointer"
                >
                  <Trash2 size={11} />
                </button>
              </div>
            </div>
            {subItems.length > 0 && (
              <div
                className={`mt-1 flex flex-wrap items-center gap-1 ${
                  isFlatTree ? 'pl-6' : 'pl-12'
                }`}
              >
                {subItems.map((sub) => {
                  const subPageLabel = formatCatalogPageRange(sub.range.printed);
                  const isSubActive =
                    activeItemKey === `node:${node.id}:${sub.key}`;
                  return (
                    <button
                      key={sub.key}
                      type="button"
                      data-testid={`book-checklist-lineage-sub-${node.id}-${sub.key}`}
                      onClick={() =>
                        onSelectLeaf(node.id, sub.range.physical.start, sub.key)
                      }
                      title={
                        subPageLabel
                          ? `跳转到「${title} · ${sub.label}」（${subPageLabel}）`
                          : `跳转到「${title} · ${sub.label}」`
                      }
                      className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[12px] transition-colors cursor-pointer ${
                        isSubActive
                          ? 'bg-primary/15 text-primary font-medium'
                          : 'bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground'
                      }`}
                    >
                      <span>{sub.label}</span>
                      {subPageLabel && (
                        <span className="font-mono tabular-nums opacity-80">
                          {subPageLabel}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
            {node.nodeType === 'canvas_page' && isActivePage && (
              <div
                data-testid={`book-canvas-page-layers-${node.id}`}
                className={`mt-1 space-y-0.5 border-l border-border/60 pl-2 ${
                  isFlatTree ? 'ml-4' : 'ml-6'
                }`}
              >
                {(node.widgets ?? []).map((widget, wIdx, arr) => {
                  const def = getBookWidgetDefinition(widget.type);
                  const isWidgetSelected = selectedCanvasWidgetId === widget.id;
                  const moveWidget = (dir: -1 | 1) => {
                    const targetIdx = wIdx + dir;
                    if (targetIdx < 0 || targetIdx >= arr.length) return;
                    const next = [...arr];
                    const [moved] = next.splice(wIdx, 1);
                    next.splice(targetIdx, 0, moved!);
                    onRunCommand({
                      type: 'update_canvas_page',
                      nodeId: node.id,
                      updates: { widgets: next },
                    });
                  };
                  return (
                    <div
                      key={widget.id}
                      data-testid={`book-canvas-layer-item-${widget.id}`}
                      className={`group/layer flex items-center gap-1 rounded px-1.5 py-0.5 text-[12px] transition-colors ${
                        isWidgetSelected
                          ? 'bg-primary/12 text-primary font-medium'
                          : 'text-foreground/80 hover:bg-[var(--surface-hover)]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          onSelectCanvasWidget?.(node.id, widget.id)
                        }
                        className={`min-w-0 flex-1 truncate text-left cursor-pointer ${
                          widget.hidden ? 'opacity-50 line-through' : ''
                        }`}
                      >
                        {widget.title || def.label}
                      </button>
                      <div className="flex shrink-0 items-center gap-0.5 opacity-80 sm:opacity-0 sm:group-hover/layer:opacity-100 transition-opacity">
                        <button
                          type="button"
                          onClick={() =>
                            onRunCommand({
                              type: 'update_canvas_page',
                              nodeId: node.id,
                              updates: {
                                widgets: arr.map((w) =>
                                  w.id === widget.id
                                    ? { ...w, hidden: !w.hidden }
                                    : w,
                                ),
                              },
                            })
                          }
                          aria-label={widget.hidden ? '显示组件' : '隐藏组件'}
                          className="yp-touch-target inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-background hover:text-foreground"
                        >
                          {widget.hidden ? (
                            <EyeOff size={11} />
                          ) : (
                            <Eye size={11} />
                          )}
                        </button>
                        <button
                          type="button"
                          disabled={wIdx === 0}
                          onClick={() => moveWidget(-1)}
                          aria-label="组件上移"
                          className="yp-touch-target inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-background hover:text-foreground disabled:opacity-30"
                        >
                          <ArrowUp size={11} />
                        </button>
                        <button
                          type="button"
                          disabled={wIdx === arr.length - 1}
                          onClick={() => moveWidget(1)}
                          aria-label="组件下移"
                          className="yp-touch-target inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-background hover:text-foreground disabled:opacity-30"
                        >
                          <ArrowDown size={11} />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onRunCommand({
                              type: 'update_canvas_page',
                              nodeId: node.id,
                              updates: {
                                widgets: arr.filter((w) => w.id !== widget.id),
                              },
                            })
                          }
                          aria-label="删除组件"
                          className="yp-touch-target inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>
                    </div>
                  );
                })}
                {onRequestAddCanvasWidget && (
                  <button
                    type="button"
                    data-testid={`book-canvas-layer-add-btn-${node.id}`}
                    onClick={() => onRequestAddCanvasWidget(node.id)}
                    className="yp-touch-target flex w-full cursor-pointer items-center gap-1 rounded px-1.5 py-1 text-[12px] text-primary hover:bg-primary/8 transition-colors"
                  >
                    <Plus size={12} aria-hidden="true" />
                    <span>添加组件</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </SortableRow>
    );
  };

  const renderChapterNode = (
    chapter: CatalogChapterNode,
    idx: number,
    total: number,
  ) => {
    const isEditing = editingChapterId === chapter.id;
    const isChapterActive =
      activeItemKey === `chapter:${volume.id}:${chapter.id}`;
    const isChapterCollapsed = Boolean(collapsedChapters[chapter.id]);
    const FolderIcon = isChapterCollapsed ? Folder : FolderOpen;

    return (
      <SortableRow
        key={chapter.id}
        id={chapter.id}
        data={{
          volumeId: volume.id,
          nodeType: 'chapter',
          index: idx,
        }}
      >
        {(handleProps) => (
          <div
            data-testid={`book-checklist-chapter-${chapter.id}`}
            aria-current={isChapterActive ? 'true' : undefined}
            className={
              isFlatTree
                ? 'space-y-0.5'
                : `rounded-lg border p-1.5 space-y-1 transition-colors ${
                    isChapterActive
                      ? 'border-primary/45 bg-primary/5'
                      : 'border-border/60 bg-muted/25'
                  }`
            }
          >
            <div
              className={`group flex items-center gap-1 rounded-md px-1 py-1 transition-colors ${
                isFlatTree && isChapterActive
                  ? 'bg-primary/10 text-primary'
                  : isFlatTree
                    ? 'hover:bg-[var(--surface-hover)]'
                    : ''
              }`}
            >
              <button
                type="button"
                {...handleProps}
                aria-label={`拖拽排序章节「${chapter.title}」`}
                title="拖拽调整文件夹顺序"
                className={`h-5 w-3.5 shrink-0 flex items-center justify-center rounded text-muted-foreground/45 hover:text-foreground cursor-grab active:cursor-grabbing ${
                  isFlatTree
                    ? '[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 transition-opacity'
                    : ''
                }`}
              >
                <GripVertical size={11} />
              </button>

              <button
                type="button"
                onClick={() => toggleChapterCollapse(chapter.id)}
                aria-label={
                  isChapterCollapsed
                    ? `展开文件夹「${chapter.title}」`
                    : `收起文件夹「${chapter.title}」`
                }
                className="flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center text-muted-foreground hover:text-foreground"
              >
                {isChapterCollapsed ? (
                  <ChevronRight size={12} aria-hidden="true" />
                ) : (
                  <ChevronDown size={12} aria-hidden="true" />
                )}
              </button>

              <FolderIcon
                size={13}
                className={`shrink-0 ${
                  isChapterActive ? 'text-primary' : 'text-muted-foreground'
                }`}
                aria-hidden="true"
              />

              {isEditing ? (
                <div className="flex-1 min-w-0 flex items-center gap-1">
                  <input
                    type="text"
                    autoFocus
                    value={editingChapterTitle}
                    onChange={(e) => setEditingChapterTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleCommitRenameChapter(chapter.id);
                      if (e.key === 'Escape') {
                        setEditingChapterId(null);
                        setEditingChapterTitle('');
                      }
                    }}
                    onBlur={() => handleCommitRenameChapter(chapter.id)}
                    aria-label="编辑章节名称"
                    className="flex-1 min-w-0 h-6 rounded border border-primary/50 bg-background px-1.5 text-[12px] font-medium text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                  <button
                    type="button"
                    aria-label="确认重命名"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handleCommitRenameChapter(chapter.id)}
                    className="h-6 w-6 rounded flex items-center justify-center text-primary hover:bg-primary/10 cursor-pointer"
                  >
                    <Check size={12} />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => onSelectChapter?.(volume, chapter)}
                  onDoubleClick={() => {
                    setEditingChapterId(chapter.id);
                    setEditingChapterTitle(chapter.title);
                  }}
                  title="单击管理文件夹，双击重命名"
                  className="flex-1 min-w-0 text-left truncate text-[12px] font-medium text-foreground cursor-pointer"
                >
                  {chapter.title}
                </button>
              )}

              {!isEditing && (
                <div className="flex items-center gap-0.5 shrink-0 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
                  <button
                    type="button"
                    aria-label={`向「${chapter.title}」添加谱文`}
                    title="向本文件夹添加谱文"
                    onClick={() => {
                      setCollapsedChapters((prev) => ({
                        ...prev,
                        [chapter.id]: false,
                      }));
                      onRequestAddArticle(volume, chapter);
                    }}
                    className="h-5 w-5 rounded flex items-center justify-center text-muted-foreground hover:bg-background hover:text-foreground cursor-pointer"
                  >
                    <FilePlus size={11} />
                  </button>
                  <button
                    type="button"
                    aria-label={`重命名章节「${chapter.title}」`}
                    title="重命名文件夹"
                    onClick={() => {
                      setEditingChapterId(chapter.id);
                      setEditingChapterTitle(chapter.title);
                    }}
                    className="h-5 w-5 rounded flex items-center justify-center text-muted-foreground hover:bg-background hover:text-foreground cursor-pointer"
                  >
                    <Pencil size={11} />
                  </button>
                  <button
                    type="button"
                    disabled={idx === 0}
                    aria-label="章节上移"
                    title="上移"
                    onClick={() =>
                      onRunCommand({
                        type: 'move_node',
                        volumeId: volume.id,
                        nodeId: chapter.id,
                        direction: 'up',
                      })
                    }
                    className="h-5 w-5 rounded flex items-center justify-center text-muted-foreground hover:bg-background hover:text-foreground disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <ArrowUp size={11} />
                  </button>
                  <button
                    type="button"
                    disabled={idx === total - 1}
                    aria-label="章节下移"
                    title="下移"
                    onClick={() =>
                      onRunCommand({
                        type: 'move_node',
                        volumeId: volume.id,
                        nodeId: chapter.id,
                        direction: 'down',
                      })
                    }
                    className="h-5 w-5 rounded flex items-center justify-center text-muted-foreground hover:bg-background hover:text-foreground disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <ArrowDown size={11} />
                  </button>
                  <button
                    type="button"
                    aria-label={`删除章节「${chapter.title}」`}
                    title="移除文件夹"
                    onClick={() =>
                      onRequestDelete({
                        id: chapter.id,
                        title: chapter.title,
                        isChapter: true,
                      })
                    }
                    className="h-5 w-5 rounded flex items-center justify-center text-muted-foreground hover:bg-destructive/10 hover:text-destructive cursor-pointer"
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              )}
            </div>

            {!isChapterCollapsed && (
              <DroppableContainer
                id={`chapter:${volume.id}:${chapter.id}`}
                data={{
                  kind: 'chapter',
                  volumeId: volume.id,
                  chapterId: chapter.id,
                }}
                className={
                  isFlatTree
                    ? 'ml-3.5 border-l border-border/55 pl-1.5 space-y-0.5 min-h-[20px]'
                    : 'pl-2 space-y-0.5 min-h-[24px]'
                }
              >
                <SortableContext
                  items={chapter.children.map((c) => c.id)}
                  strategy={verticalListSortingStrategy}
                >
                  {chapter.children.length === 0 ? (
                    <p className="px-2 py-1 text-[12px] text-muted-foreground/70">
                      空文件夹
                    </p>
                  ) : (
                    chapter.children.map((child, childIdx) =>
                      renderLeafRow(
                        child,
                        childIdx,
                        chapter.children.length,
                        chapter.id,
                      ),
                    )
                  )}
                </SortableContext>
              </DroppableContainer>
            )}
          </div>
        )}
      </SortableRow>
    );
  };

  const VolumeFolderIcon = isCollapsed ? Folder : FolderOpen;

  return (
    <section
      data-testid={`book-checklist-section-${volume.id}`}
      className={
        isFlatTree
          ? 'space-y-0.5'
          : 'rounded-xl border border-border/70 bg-card/60 overflow-hidden'
      }
    >
      <div
        className={
          isFlatTree
            ? 'group flex h-7 items-center justify-between gap-1 rounded-md px-1 transition-colors hover:bg-[var(--surface-hover)]'
            : 'px-2.5 py-2 flex items-center justify-between gap-1.5 bg-[var(--surface-subtle)]/60'
        }
      >
        <button
          type="button"
          onClick={onToggleCollapse}
          className="flex items-center gap-1 min-w-0 flex-1 text-left cursor-pointer"
        >
          {isCollapsed ? (
            <ChevronRight size={13} className="text-muted-foreground shrink-0" />
          ) : (
            <ChevronDown size={13} className="text-muted-foreground shrink-0" />
          )}
          {isFlatTree && (
            <VolumeFolderIcon
              size={13}
              className="text-muted-foreground shrink-0"
              aria-hidden="true"
            />
          )}
          <span className="truncate text-[12px] font-medium text-foreground/90">
            {sectionLabel}
          </span>
          <span className="text-[12px] text-muted-foreground/80 tabular-nums">
            {itemCount}
          </span>
        </button>

        <div
          className={`flex items-center gap-0.5 shrink-0 ${
            isFlatTree
              ? '[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-within:opacity-100 transition-opacity'
              : ''
          }`}
        >
          {!isLineageSection && (
            <button
              type="button"
              data-testid={`book-add-chapter-btn-${volume.id}`}
              onClick={() => {
                if (isCollapsed) onToggleCollapse();
                setAddingChapter(true);
              }}
              title={`在「${sectionLabel}」中新建文件夹（章节）`}
              aria-label={`在「${sectionLabel}」中新建文件夹`}
              className={
                isFlatTree
                  ? 'h-5 w-5 rounded flex items-center justify-center text-muted-foreground hover:bg-background hover:text-foreground cursor-pointer transition-colors'
                  : 'h-6 px-1.5 rounded text-[12px] text-muted-foreground hover:bg-background hover:text-foreground inline-flex items-center gap-0.5 cursor-pointer transition-colors'
              }
            >
              <FolderPlus size={12} />
              {!isFlatTree && <span>章节</span>}
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              isLineageSection
                ? onRequestAddLineage(volume)
                : onRequestAddArticle(volume)
            }
            title={`向「${sectionLabel}」添加${isLineageSection ? '世系' : '谱文'}`}
            aria-label={`向「${sectionLabel}」添加${isLineageSection ? '世系' : '谱文'}`}
            className={
              isFlatTree
                ? 'h-5 w-5 rounded flex items-center justify-center text-muted-foreground hover:bg-background hover:text-foreground cursor-pointer transition-colors'
                : 'h-6 px-1.5 rounded text-[12px] text-muted-foreground hover:bg-background hover:text-foreground inline-flex items-center gap-0.5 cursor-pointer transition-colors'
            }
          >
            <Plus size={12} />
            {!isFlatTree && <span>添加</span>}
          </button>
        </div>
      </div>

      {!isCollapsed && (
        <DroppableContainer
          id={`section:${volume.id}`}
          data={{ kind: 'section', volumeId: volume.id }}
          className={
            isFlatTree
              ? 'ml-2.5 border-l border-border/55 pl-1.5 py-0.5 space-y-0.5'
              : 'p-1.5 space-y-1'
          }
        >
          {addingChapter && (
            <div className="flex items-center gap-1 rounded-md border border-primary/40 bg-background px-2 py-1">
              <input
                type="text"
                autoFocus
                value={newChapterTitle}
                onChange={(e) => setNewChapterTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleConfirmAddChapter();
                  if (e.key === 'Escape') {
                    setAddingChapter(false);
                    setNewChapterTitle('');
                  }
                }}
                placeholder="输入文件夹（章节）名，回车创建"
                aria-label="新建章节名称"
                className="flex-1 min-w-0 text-[12px] bg-transparent text-foreground placeholder:text-muted-foreground/70 focus:outline-none"
              />
              <button
                type="button"
                aria-label="确认创建章节"
                onClick={handleConfirmAddChapter}
                className="h-5 w-5 rounded flex items-center justify-center text-primary hover:bg-primary/10 cursor-pointer"
              >
                <Check size={12} />
              </button>
              <button
                type="button"
                aria-label="取消创建章节"
                onClick={() => {
                  setAddingChapter(false);
                  setNewChapterTitle('');
                }}
                className="h-5 w-5 rounded flex items-center justify-center text-muted-foreground hover:bg-muted cursor-pointer"
              >
                <X size={12} />
              </button>
            </div>
          )}

          <SortableContext
            items={volume.items.map((n) => n.id)}
            strategy={verticalListSortingStrategy}
          >
            {volume.items.length === 0 ? (
              <p className="px-2 py-1 text-[12px] text-muted-foreground/70">
                暂无内容
              </p>
            ) : (
              volume.items.map((node: CatalogNode, idx: number) =>
                node.nodeType === 'chapter'
                  ? renderChapterNode(node, idx, volume.items.length)
                  : renderLeafRow(node, idx, volume.items.length),
              )
            )}
          </SortableContext>
        </DroppableContainer>
      )}
    </section>
  );
};
