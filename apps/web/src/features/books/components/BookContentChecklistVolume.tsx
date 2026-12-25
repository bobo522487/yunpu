import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  FilePlus,
  FileText,
  FolderPlus,
  GitFork,
  GripVertical,
  Pencil,
  Plus,
  Settings2,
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
import type { LineageSubSegmentRanges } from '../domain/bookStructureBlueprint';
import type {
  CatalogChapterNode,
  CatalogLeafNode,
  CatalogLineageNode,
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
  activePreviewPages?: number[];
  activeItemKey: string | null;
  onRunCommand: (command: BookCatalogCommand) => void;
  onSelectLeaf: (nodeId: string, pageNo: number) => void;
  onRequestAddArticle: (volume: CatalogVolume, chapter?: CatalogChapterNode) => void;
  onRequestAddLineage: (volume: CatalogVolume) => void;
  onOpenLineageSettings: (node: CatalogLineageNode) => void;
  onRequestDelete: (target: { id: string; title: string; isChapter?: boolean }) => void;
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
  activePreviewPages = [],
  activeItemKey,
  onRunCommand,
  onSelectLeaf,
  onRequestAddArticle,
  onRequestAddLineage,
  onOpenLineageSettings,
  onRequestDelete,
}) => {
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
    const isActivePage = activeItemKey === `node:${node.id}`;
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
            className={`group rounded-lg border px-2 py-1.5 transition-colors ${
              isActivePage
                ? 'border-primary/40 bg-primary/5'
                : 'border-transparent hover:border-border/80 hover:bg-muted/45'
            }`}
          >
            <div className="flex items-center gap-1.5">
            <button
              type="button"
              {...handleProps}
              aria-label={`拖拽排序「${title}」`}
              title="拖拽调整顺序"
              className="h-6 w-4 shrink-0 flex items-center justify-center rounded text-muted-foreground/50 hover:text-foreground cursor-grab active:cursor-grabbing"
            >
              <GripVertical size={12} />
            </button>

            <button
              type="button"
              aria-current={isActivePage ? 'true' : undefined}
              onClick={() => {
                if (jumpRange) onSelectLeaf(node.id, jumpRange.start);
              }}
              disabled={!jumpRange}
              title={
                jumpRange
                  ? pageLabel
                    ? `点击跳转到「${title}」（${pageLabel}）预览`
                    : `点击跳转到「${title}」预览`
                  : title
              }
              className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
            >
              <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-background border border-border/70 text-primary">
                {node.nodeType === 'lineage' ? (
                  <GitFork size={13} />
                ) : node.nodeType === 'system' ? (
                  <Sparkles size={13} />
                ) : (
                  <FileText size={13} />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-medium text-foreground">
                  {title}
                </span>
                {issueLabel && (
                  <span className="block truncate text-[12px] text-amber-700 dark:text-amber-300">
                    {issueLabel}
                  </span>
                )}
              </span>
              {pageLabel && (
                <span className="shrink-0 rounded bg-muted/80 px-1.5 py-0.5 text-[12px] font-mono tabular-nums text-muted-foreground">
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
                className="h-6 w-6 rounded flex items-center justify-center text-muted-foreground hover:bg-background hover:text-foreground disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
              >
                <ArrowUp size={12} />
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
                className="h-6 w-6 rounded flex items-center justify-center text-muted-foreground hover:bg-background hover:text-foreground disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
              >
                <ArrowDown size={12} />
              </button>
              {node.nodeType === 'lineage' && (
                <button
                  type="button"
                  aria-label="世系范围设置"
                  title="世系范围设置"
                  onClick={() => onOpenLineageSettings(node)}
                  className="h-6 w-6 rounded flex items-center justify-center text-muted-foreground hover:bg-background hover:text-foreground cursor-pointer"
                >
                  <Settings2 size={12} />
                </button>
              )}
              <button
                type="button"
                aria-label={`移出「${title}」`}
                title="从本谱书移出（不影响原内容）"
                onClick={() => onRequestDelete({ id: node.id, title })}
                className="h-6 w-6 rounded flex items-center justify-center text-muted-foreground hover:bg-destructive/10 hover:text-destructive cursor-pointer"
              >
                <Trash2 size={12} />
              </button>
            </div>
            </div>
            {subItems.length > 0 && (
              <div className="mt-1.5 pl-12 flex flex-wrap items-center gap-1.5">
                {subItems.map((sub) => {
                  const subPageLabel = formatCatalogPageRange(sub.range.printed);
                  const isSubActive = activePreviewPages.some(
                    (p) =>
                      p >= sub.range.physical.start &&
                      p <= sub.range.physical.end,
                  );
                  return (
                    <button
                      key={sub.key}
                      type="button"
                      data-testid={`book-checklist-lineage-sub-${node.id}-${sub.key}`}
                      onClick={() =>
                        onSelectLeaf(node.id, sub.range.physical.start)
                      }
                      title={
                        subPageLabel
                          ? `跳转到「${title} · ${sub.label}」（${subPageLabel}）`
                          : `跳转到「${title} · ${sub.label}」`
                      }
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] transition-colors cursor-pointer ${
                        isSubActive
                          ? 'border-primary/45 bg-primary/10 text-primary font-medium'
                          : 'border-border/70 bg-background/80 text-muted-foreground hover:border-primary/35 hover:text-foreground'
                      }`}
                    >
                      <span>{sub.label}</span>
                      {subPageLabel && (
                        <span className="font-mono tabular-nums opacity-85">
                          {subPageLabel}
                        </span>
                      )}
                    </button>
                  );
                })}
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
            className="rounded-lg border border-border/60 bg-muted/25 p-1.5 space-y-1"
          >
            <div className="group flex items-center gap-1 px-1 py-0.5">
              <button
                type="button"
                {...handleProps}
                aria-label={`拖拽排序章节「${chapter.title}」`}
                title="拖拽调整章节顺序"
                className="h-6 w-4 shrink-0 flex items-center justify-center rounded text-muted-foreground/50 hover:text-foreground cursor-grab active:cursor-grabbing"
              >
                <GripVertical size={12} />
              </button>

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
                  onDoubleClick={() => {
                    setEditingChapterId(chapter.id);
                    setEditingChapterTitle(chapter.title);
                  }}
                  title="双击重命名章节"
                  className="flex-1 min-w-0 text-left truncate text-[12px] font-semibold text-foreground/85 hover:text-foreground cursor-text"
                >
                  {chapter.title}
                </button>
              )}

              {!isEditing && (
                <div className="flex items-center gap-0.5 shrink-0 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
                  <button
                    type="button"
                    aria-label={`向「${chapter.title}」添加谱文`}
                    title="向本章节添加谱文"
                    onClick={() => onRequestAddArticle(volume, chapter)}
                    className="h-6 w-6 rounded flex items-center justify-center text-muted-foreground hover:bg-background hover:text-foreground cursor-pointer"
                  >
                    <FilePlus size={12} />
                  </button>
                  <button
                    type="button"
                    aria-label={`重命名章节「${chapter.title}」`}
                    title="重命名章节"
                    onClick={() => {
                      setEditingChapterId(chapter.id);
                      setEditingChapterTitle(chapter.title);
                    }}
                    className="h-6 w-6 rounded flex items-center justify-center text-muted-foreground hover:bg-background hover:text-foreground cursor-pointer"
                  >
                    <Pencil size={12} />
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
                    className="h-6 w-6 rounded flex items-center justify-center text-muted-foreground hover:bg-background hover:text-foreground disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <ArrowUp size={12} />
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
                    className="h-6 w-6 rounded flex items-center justify-center text-muted-foreground hover:bg-background hover:text-foreground disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <ArrowDown size={12} />
                  </button>
                  <button
                    type="button"
                    aria-label={`删除章节「${chapter.title}」`}
                    title="移除章节"
                    onClick={() =>
                      onRequestDelete({
                        id: chapter.id,
                        title: chapter.title,
                        isChapter: true,
                      })
                    }
                    className="h-6 w-6 rounded flex items-center justify-center text-muted-foreground hover:bg-destructive/10 hover:text-destructive cursor-pointer"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              )}
            </div>

            <DroppableContainer
              id={`chapter:${volume.id}:${chapter.id}`}
              data={{
                kind: 'chapter',
                volumeId: volume.id,
                chapterId: chapter.id,
              }}
              className="pl-2 space-y-0.5 min-h-[24px]"
            >
              <SortableContext
                items={chapter.children.map((c) => c.id)}
                strategy={verticalListSortingStrategy}
              >
                {chapter.children.length === 0 ? (
                  <p className="px-2 py-1.5 text-[11px] text-muted-foreground/70">
                    拖拽谱文至此，或点右上角图标添加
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
          </div>
        )}
      </SortableRow>
    );
  };

  return (
    <section
      data-testid={`book-checklist-section-${volume.id}`}
      className="rounded-xl border border-border/70 bg-card/60 overflow-hidden"
    >
      <div className="px-2.5 py-2 flex items-center justify-between gap-1.5 bg-[var(--surface-subtle)]/60">
        <button
          type="button"
          onClick={onToggleCollapse}
          className="flex items-center gap-1.5 min-w-0 text-left cursor-pointer"
        >
          {isCollapsed ? (
            <ChevronRight size={14} className="text-muted-foreground shrink-0" />
          ) : (
            <ChevronDown size={14} className="text-muted-foreground shrink-0" />
          )}
          <span className="text-[12px] font-semibold text-foreground">
            {sectionLabel}
          </span>
          <span className="text-[12px] text-muted-foreground tabular-nums">
            ({itemCount})
          </span>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          {!isLineageSection && (
            <button
              type="button"
              data-testid={`book-add-chapter-btn-${volume.id}`}
              onClick={() => {
                if (isCollapsed) onToggleCollapse();
                setAddingChapter(true);
              }}
              title={`在「${sectionLabel}」中新建章节`}
              className="h-6 px-1.5 rounded text-[12px] text-muted-foreground hover:bg-background hover:text-foreground inline-flex items-center gap-0.5 cursor-pointer transition-colors"
            >
              <FolderPlus size={12} />
              <span>章节</span>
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
            className="h-6 px-1.5 rounded text-[12px] text-muted-foreground hover:bg-background hover:text-foreground inline-flex items-center gap-0.5 cursor-pointer transition-colors"
          >
            <Plus size={12} />
            <span>添加</span>
          </button>
        </div>
      </div>

      {!isCollapsed && (
        <DroppableContainer
          id={`section:${volume.id}`}
          data={{ kind: 'section', volumeId: volume.id }}
          className="p-1.5 space-y-1"
        >
          {addingChapter && (
            <div className="flex items-center gap-1 rounded-lg border border-primary/40 bg-background px-2 py-1">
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
                placeholder="输入章节名称，回车创建"
                aria-label="新建章节名称"
                className="flex-1 min-w-0 text-[12px] bg-transparent text-foreground placeholder:text-muted-foreground/70 focus:outline-none"
              />
              <button
                type="button"
                aria-label="确认创建章节"
                onClick={handleConfirmAddChapter}
                className="h-6 w-6 rounded flex items-center justify-center text-primary hover:bg-primary/10 cursor-pointer"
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
                className="h-6 w-6 rounded flex items-center justify-center text-muted-foreground hover:bg-muted cursor-pointer"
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
              <p className="px-2 py-2 text-[12px] text-muted-foreground/75">
                暂无内容，点击右上角「添加」收录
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
