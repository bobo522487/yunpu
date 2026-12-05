import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  DndContext,
  PointerSensor,
  KeyboardSensor,
  closestCenter,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BookMarked,
  ChevronDown,
  ChevronUp,
  FilePlus2,
  FileText,
  FolderOpen,
  FolderPlus,
  GitFork,
  GripVertical,
  LayoutTemplate,
  Link2,
  ListTree,
  Pencil,
  Settings2,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FormSelect } from '@/components/ui/form-select';
import ConfirmDialog from '../../dashboard/components/ConfirmDialog';
import type { LineageGraphIndex } from '../../lineage/domain/lineageGraphIndex';
import { getPersonGeneration } from '../../lineage/utils/personDisplay';
import type { BookArticleAuditIssue } from '../domain/bookArticleAudit';
import {
  BOOK_CATALOG_PRESETS,
  hasAnyCatalogItems,
  isPlaceholderArticleNode,
  SYSTEM_NODE_META,
  type BookCatalogPreset,
} from '../domain/bookCatalogPresets';
import type {
  BookRecord,
  CatalogArticleNode,
  CatalogChapterNode,
  CatalogLeafNode,
  CatalogLineageNode,
  CatalogNode,
  CatalogSectionCode,
  CatalogSystemNode,
  DescendantScope,
  SystemBookNodeKind,
} from '../types';
import { LineageSettingsModal } from './LineageSettingsModal';

export const SECTION_META: Record<
  CatalogSectionCode,
  { title: string; tips: string }
> = {
  preface: {
    title: '卷首',
    tips: '（如扉页、前言、序、凡例、编修名录等）',
  },
  body: {
    title: '正文目录',
    tips: '（如源流考证、字辈谱、人物志、艺文录、祠墓志等）',
  },
  lineage: {
    title: '谱系目录',
    tips: '（添加谱系表、吊线图、谱系分支等）',
  },
  appendix: {
    title: '附录',
    tips: '（如照片图版、捐赠名录、后记、付印事项登记等）',
  },
};

const SECTION_ORDER: CatalogSectionCode[] = [
  'preface',
  'body',
  'lineage',
  'appendix',
];

const SYSTEM_KINDS: SystemBookNodeKind[] = ['zibei', 'title_page', 'colophon'];

export interface BookCatalogWorkbenchProps {
  projectId: string;
  book: BookRecord;
  activeSection: CatalogSectionCode;
  onSelectSection: (section: CatalogSectionCode) => void;
  auditIssues?: BookArticleAuditIssue[];
  pageRanges?: Record<string, { start: number; end: number }>;
  generationWords?: string[];
  graphIndexByChart: Record<string, LineageGraphIndex>;
  onToggleSectionCollapsed: (section: CatalogSectionCode) => void;
  onToggleChapterCollapsed?: (
    section: CatalogSectionCode,
    chapterId: string,
  ) => void;
  onAddChapter?: (section: CatalogSectionCode, title: string) => void;
  onRenameChapter?: (chapterId: string, title: string) => void;
  onUpdateChapterMeta?: (
    chapterId: string,
    updates: { inToc?: boolean; pageBreakBefore?: boolean },
  ) => void;
  onAddSystemNode?: (
    section: CatalogSectionCode,
    kind: SystemBookNodeKind,
    chapterId?: string,
  ) => void;
  onUpdateSystemNode?: (
    nodeId: string,
    updates: Partial<
      Pick<CatalogSystemNode, 'displayTitle' | 'inToc' | 'pageBreakBefore'>
    >,
  ) => void;
  onApplyPreset?: (presetId: BookCatalogPreset['id']) => void;
  onCreateArticleForPlaceholder?: (node: CatalogArticleNode) => void;
  onUpdateArticleRef: (
    nodeId: string,
    updates: {
      displayTitle?: string;
      sourceArticleId?: string;
      sourceTitle?: string;
      inToc?: boolean;
      pageBreakBefore?: boolean;
    },
  ) => void;
  onRequestReplaceArticle: (node: CatalogArticleNode) => void;
  onUpdateLineageRef: (
    nodeId: string,
    updates: Partial<Omit<CatalogLineageNode, 'id' | 'nodeType'>>,
  ) => void;
  onRequestPickLineageStart: (node: CatalogLineageNode) => void;
  onRequestPickLineageEnd: (node: CatalogLineageNode) => void;
  onMoveNode: (
    section: CatalogSectionCode,
    parentChapterId: string | undefined,
    nodeId: string,
    direction: 'up' | 'down',
  ) => void;
  onReorderNode?: (
    sourceNodeId: string,
    targetSectionCode: CatalogSectionCode,
    targetChapterId: string | undefined,
    targetIndex: number,
  ) => void;
  onRemoveNode: (nodeId: string) => void;
}

interface InlineEditableTextProps {
  value: string;
  placeholder?: string;
  onCommit: (nextValue: string) => void;
}

const InlineEditableText: React.FC<InlineEditableTextProps> = ({
  value,
  placeholder = '点击设置',
  onCommit,
}) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);

  const startEdit = () => {
    setDraft(value);
    setEditing(true);
  };

  const commit = () => {
    const trimmed = draft.trim();
    if (trimmed && trimmed !== value) {
      onCommit(trimmed);
    }
    setEditing(false);
  };

  if (editing) {
    return (
      <input
        type="text"
        value={draft}
        autoFocus
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
          if (e.key === 'Escape') setEditing(false);
        }}
        className="h-6 px-1.5 rounded border border-primary bg-background text-[13px] text-foreground focus:outline-none min-w-[120px] max-w-[260px]"
      />
    );
  }

  return (
    <button
      type="button"
      onClick={startEdit}
      className="group/edit inline-flex items-center gap-1 text-[13px] font-medium text-foreground hover:text-primary transition-colors cursor-pointer text-left truncate max-w-full"
      title="点击修改"
    >
      <span className="truncate">{value || placeholder}</span>
      <Pencil
        size={12}
        className="text-muted-foreground/70 group-hover/edit:text-primary shrink-0"
      />
    </button>
  );
};

function formatPageRange(range?: { start: number; end: number }): string | null {
  if (!range) return null;
  if (range.start === range.end) return `P.${range.start}`;
  return `P.${range.start}–${range.end}`;
}

interface SortableWrapperProps {
  id: string;
  data: {
    sectionCode: CatalogSectionCode;
    parentChapterId?: string;
    nodeType: CatalogNode['nodeType'];
    index: number;
  };
  children: (handleProps: React.HTMLAttributes<HTMLButtonElement>) => React.ReactNode;
}

const SortableRow: React.FC<SortableWrapperProps> = ({ id, data, children }) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id, data });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.55 : 1,
  };

  return (
    <div ref={setNodeRef} style={style}>
      {children({
        ...attributes,
        ...listeners,
      })}
    </div>
  );
};

interface DroppableContainerProps {
  id: string;
  data: {
    kind: 'section' | 'chapter';
    sectionCode: CatalogSectionCode;
    chapterId?: string;
  };
  className?: string;
  children: React.ReactNode;
}

const DroppableContainer: React.FC<DroppableContainerProps> = ({
  id,
  data,
  className = '',
  children,
}) => {
  const { setNodeRef, isOver } = useDroppable({ id, data });
  return (
    <div
      ref={setNodeRef}
      className={`${className} ${
        isOver ? 'ring-1 ring-primary/50 bg-[var(--surface-active)]/35 rounded-lg' : ''
      }`}
    >
      {children}
    </div>
  );
};

export const BookCatalogWorkbench: React.FC<BookCatalogWorkbenchProps> = ({
  projectId,
  book,
  activeSection,
  onSelectSection,
  auditIssues = [],
  pageRanges = {},
  generationWords = [],
  graphIndexByChart,
  onToggleSectionCollapsed,
  onToggleChapterCollapsed,
  onAddChapter,
  onRenameChapter,
  onUpdateChapterMeta,
  onAddSystemNode,
  onUpdateSystemNode,
  onApplyPreset,
  onCreateArticleForPlaceholder,
  onUpdateArticleRef,
  onRequestReplaceArticle,
  onUpdateLineageRef,
  onRequestPickLineageStart,
  onRequestPickLineageEnd,
  onMoveNode,
  onReorderNode,
  onRemoveNode,
}) => {
  const [settingsNode, setSettingsNode] = useState<CatalogLineageNode | null>(
    null,
  );
  const [deleteTarget, setDeleteTarget] = useState<{
    id: string;
    title: string;
  } | null>(null);
  const [pendingPreset, setPendingPreset] = useState<BookCatalogPreset | null>(
    null,
  );
  const [openMenu, setOpenMenu] = useState<'preset' | 'system' | null>(null);
  const menuWrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!openMenu) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuWrapRef.current && !menuWrapRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [openMenu]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const issueByArticleId = useMemo(
    () => new Map(auditIssues.map((issue) => [issue.sourceArticleId, issue])),
    [auditIssues],
  );

  const resolveMemberGeneration = (chartId: string, personId?: string) => {
    if (!personId) return null;
    const idx = graphIndexByChart[`${projectId}::${chartId}`];
    if (!idx) return null;
    return getPersonGeneration(personId, idx);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    if (!onReorderNode) return;
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const activeData = active.data.current as
      | {
          sectionCode: CatalogSectionCode;
          parentChapterId?: string;
          nodeType: CatalogNode['nodeType'];
          index: number;
        }
      | undefined;
    if (!activeData) return;

    const overData = over.data.current as
      | {
          kind?: 'section' | 'chapter';
          sectionCode: CatalogSectionCode;
          chapterId?: string;
          parentChapterId?: string;
          nodeType?: CatalogNode['nodeType'];
          index?: number;
        }
      | undefined;
    if (!overData) return;

    // 1. Dropped onto an empty/container droppable (section or chapter)
    if (overData.kind === 'section') {
      const targetSec = book.sections[overData.sectionCode];
      onReorderNode(
        String(active.id),
        overData.sectionCode,
        undefined,
        targetSec.items.length,
      );
      return;
    }
    if (overData.kind === 'chapter') {
      if (activeData.nodeType === 'chapter') return;
      const targetSec = book.sections[overData.sectionCode];
      const targetCh = targetSec.items.find(
        (n) => n.id === overData.chapterId && n.nodeType === 'chapter',
      ) as CatalogChapterNode | undefined;
      onReorderNode(
        String(active.id),
        overData.sectionCode,
        overData.chapterId,
        targetCh ? targetCh.children.length : 0,
      );
      return;
    }

    // 2. Dropped onto another sortable node
    if (activeData.nodeType === 'chapter') {
      // Chapters always live at top level of a section
      const targetIndex =
        overData.parentChapterId
          ? book.sections[overData.sectionCode].items.findIndex(
              (n) => n.id === overData.parentChapterId,
            )
          : (overData.index ?? 0);
      onReorderNode(
        String(active.id),
        overData.sectionCode,
        undefined,
        Math.max(0, targetIndex),
      );
      return;
    }

    // Leaf node dropped onto a chapter header -> append inside that chapter
    if (overData.nodeType === 'chapter') {
      const targetCh = book.sections[overData.sectionCode].items.find(
        (n) => n.id === String(over.id) && n.nodeType === 'chapter',
      ) as CatalogChapterNode | undefined;
      onReorderNode(
        String(active.id),
        overData.sectionCode,
        String(over.id),
        targetCh ? targetCh.children.length : 0,
      );
      return;
    }

    // Leaf node dropped onto another leaf node
    onReorderNode(
      String(active.id),
      overData.sectionCode,
      overData.parentChapterId,
      overData.index ?? 0,
    );
  };

  const handleChoosePreset = (preset: BookCatalogPreset) => {
    setOpenMenu(null);
    if (!onApplyPreset) return;
    if (hasAnyCatalogItems(book.sections)) {
      setPendingPreset(preset);
    } else {
      onApplyPreset(preset.id);
    }
  };

  const renderPageBadge = (nodeId: string) => {
    const label = formatPageRange(pageRanges[nodeId]);
    if (!label) return null;
    return (
      <span
        title="实时编译页码区间"
        className="px-1.5 py-0.5 rounded bg-muted/80 text-[11px] font-mono text-muted-foreground tabular-nums shrink-0"
      >
        {label}
      </span>
    );
  };

  const renderTocToggle = (
    inToc: boolean,
    onToggle: () => void,
    disabled?: boolean,
  ) => (
    <button
      type="button"
      disabled={disabled}
      onClick={onToggle}
      title={inToc ? '已计入总目（点击排除）' : '未计入总目（点击加入总目）'}
      aria-label={inToc ? '取消计入总目' : '计入总目'}
      aria-pressed={inToc}
      className={`px-1.5 h-6 rounded text-[11px] inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0 disabled:opacity-35 ${
        inToc
          ? 'bg-primary/10 text-primary hover:bg-primary/15'
          : 'text-muted-foreground hover:text-foreground hover:bg-background'
      }`}
    >
      <ListTree size={11} />
      <span className="hidden sm:inline">{inToc ? '进总目' : '不进目'}</span>
    </button>
  );

  const renderArticleCard = (
    sectionCode: CatalogSectionCode,
    node: CatalogArticleNode,
    index: number,
    total: number,
    parentChapterId?: string,
  ) => {
    const isPlaceholder = isPlaceholderArticleNode(node);
    const issue = !isPlaceholder
      ? issueByArticleId.get(node.sourceArticleId)
      : undefined;
    const inToc = node.inToc !== false;

    return (
      <SortableRow
        key={node.id}
        id={node.id}
        data={{
          sectionCode,
          parentChapterId,
          nodeType: 'article',
          index,
        }}
      >
        {(handleProps) => (
          <div
            className={`group rounded-lg border px-3 py-2.5 flex items-start gap-2.5 transition-colors ${
              isPlaceholder
                ? 'border-dashed border-border bg-background/60 hover:border-primary/40'
                : 'border-border/80 bg-[var(--surface-subtle)]/70 hover:bg-[var(--surface-hover)]/65 hover:border-border'
            }`}
          >
            {onReorderNode && (
              <button
                type="button"
                aria-label="拖拽排序"
                title="拖拽调整顺序或拖入章节"
                className="mt-1 text-muted-foreground/50 hover:text-foreground cursor-grab active:cursor-grabbing shrink-0"
                {...handleProps}
              >
                <GripVertical size={14} />
              </button>
            )}

            <div className="mt-0.5 w-6 h-6 rounded-md bg-background border border-border/80 flex items-center justify-center text-primary shrink-0">
              <FileText size={13} />
            </div>

            <div className="flex-1 min-w-0 space-y-1.5">
              <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                <span className="text-[12px] text-muted-foreground shrink-0">
                  谱文标题：
                </span>
                <InlineEditableText
                  value={node.displayTitle}
                  onCommit={(next) =>
                    onUpdateArticleRef(node.id, {
                      displayTitle: next,
                      sourceArticleId: node.sourceArticleId,
                      sourceTitle: node.sourceTitle,
                    })
                  }
                />
                {isPlaceholder && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-500/12 text-amber-700 dark:text-amber-400 text-[10px] font-medium shrink-0">
                    待关联
                  </span>
                )}
                {renderPageBadge(node.id)}
              </div>

              {isPlaceholder ? (
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => onRequestReplaceArticle(node)}
                    className="inline-flex items-center gap-1 h-6 px-2 rounded border border-border bg-card text-[11px] font-medium text-foreground hover:border-primary/50 hover:text-primary transition-colors cursor-pointer"
                  >
                    <Link2 size={11} />
                    <span>关联已有谱文</span>
                  </button>
                  {onCreateArticleForPlaceholder && (
                    <button
                      type="button"
                      onClick={() => onCreateArticleForPlaceholder(node)}
                      className="inline-flex items-center gap-1 h-6 px-2 rounded bg-primary/10 text-[11px] font-medium text-primary hover:bg-primary/15 transition-colors cursor-pointer"
                    >
                      <FilePlus2 size={11} />
                      <span>按范文模板新建并挂载</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-[12px] text-muted-foreground shrink-0">
                    引用谱文：
                  </span>
                  <button
                    type="button"
                    onClick={() => onRequestReplaceArticle(node)}
                    title="点击从右侧替换引用谱文"
                    className="inline-flex items-center gap-1 text-[13px] text-primary hover:underline underline-offset-2 truncate cursor-pointer min-w-0"
                  >
                    <span className="truncate">{node.sourceTitle}</span>
                    <Link2 size={13} className="shrink-0" />
                  </button>
                  {issue && (
                    <span
                      title="原谱文已删除，请替换引用"
                      className="inline-flex items-center gap-0.5 text-[11px] text-amber-600 dark:text-amber-400 shrink-0"
                    >
                      <AlertTriangle size={12} />
                      已删
                    </span>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center gap-0.5 shrink-0 opacity-80 group-hover:opacity-100 transition-opacity">
              {sectionCode !== 'preface' &&
                renderTocToggle(inToc, () =>
                  onUpdateArticleRef(node.id, { inToc: !inToc }),
                )}
              <button
                type="button"
                disabled={index === 0}
                onClick={() =>
                  onMoveNode(sectionCode, parentChapterId, node.id, 'up')
                }
                title="上移"
                aria-label="上移条目"
                className="w-6 h-6 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-background disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
              >
                <ArrowUp size={13} />
              </button>
              <button
                type="button"
                disabled={index === total - 1}
                onClick={() =>
                  onMoveNode(sectionCode, parentChapterId, node.id, 'down')
                }
                title="下移"
                aria-label="下移条目"
                className="w-6 h-6 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-background disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
              >
                <ArrowDown size={13} />
              </button>
              <button
                type="button"
                onClick={() =>
                  setDeleteTarget({ id: node.id, title: node.displayTitle })
                }
                title="删除"
                aria-label={`删除 ${node.displayTitle}`}
                className="w-6 h-6 rounded-md flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 cursor-pointer"
              >
                <Trash2 size={13} />
              </button>
            </div>
          </div>
        )}
      </SortableRow>
    );
  };

  const renderSystemCard = (
    sectionCode: CatalogSectionCode,
    node: CatalogSystemNode,
    index: number,
    total: number,
    parentChapterId?: string,
  ) => {
    const meta = SYSTEM_NODE_META[node.kind];
    const inToc = node.inToc !== false;
    const liveHint =
      node.kind === 'zibei'
        ? generationWords.length > 0
          ? `已同步 ${generationWords.length} 个字辈：${generationWords.slice(0, 8).join(' ')}${generationWords.length > 8 ? '…' : ''}`
          : '尚未配置字辈，可在「谱系」页设置后自动同步'
        : meta.description;

    return (
      <SortableRow
        key={node.id}
        id={node.id}
        data={{
          sectionCode,
          parentChapterId,
          nodeType: 'system',
          index,
        }}
      >
        {(handleProps) => (
          <div className="group rounded-lg border border-emerald-500/30 bg-emerald-500/[0.04] hover:border-emerald-500/50 px-3 py-2.5 flex items-start gap-2.5 transition-colors">
            {onReorderNode && (
              <button
                type="button"
                aria-label="拖拽排序"
                title="拖拽调整顺序或拖入章节"
                className="mt-1 text-muted-foreground/50 hover:text-foreground cursor-grab active:cursor-grabbing shrink-0"
                {...handleProps}
              >
                <GripVertical size={14} />
              </button>
            )}

            <div className="mt-0.5 w-6 h-6 rounded-md bg-emerald-500/12 border border-emerald-500/25 flex items-center justify-center text-emerald-700 dark:text-emerald-400 shrink-0">
              <Sparkles size={13} />
            </div>

            <div className="flex-1 min-w-0 space-y-1">
              <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-[10px] font-semibold shrink-0">
                  {meta.badgeLabel}
                </span>
                <InlineEditableText
                  value={node.displayTitle}
                  onCommit={(next) =>
                    onUpdateSystemNode?.(node.id, { displayTitle: next })
                  }
                />
                {renderPageBadge(node.id)}
              </div>
              <p className="text-[12px] text-muted-foreground truncate">
                {liveHint}
              </p>
            </div>

            <div className="flex items-center gap-0.5 shrink-0 opacity-80 group-hover:opacity-100 transition-opacity">
              {sectionCode !== 'preface' &&
                renderTocToggle(inToc, () =>
                  onUpdateSystemNode?.(node.id, { inToc: !inToc }),
                )}
              <button
                type="button"
                disabled={index === 0}
                onClick={() =>
                  onMoveNode(sectionCode, parentChapterId, node.id, 'up')
                }
                title="上移"
                aria-label="上移活数据块"
                className="w-6 h-6 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-background disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
              >
                <ArrowUp size={13} />
              </button>
              <button
                type="button"
                disabled={index === total - 1}
                onClick={() =>
                  onMoveNode(sectionCode, parentChapterId, node.id, 'down')
                }
                title="下移"
                aria-label="下移活数据块"
                className="w-6 h-6 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-background disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
              >
                <ArrowDown size={13} />
              </button>
              <button
                type="button"
                onClick={() =>
                  setDeleteTarget({ id: node.id, title: node.displayTitle })
                }
                title="删除"
                aria-label={`删除 ${node.displayTitle}`}
                className="w-6 h-6 rounded-md flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 cursor-pointer"
              >
                <Trash2 size={13} />
              </button>
            </div>
          </div>
        )}
      </SortableRow>
    );
  };

  const renderLineageCard = (
    sectionCode: CatalogSectionCode,
    node: CatalogLineageNode,
    index: number,
    total: number,
    parentChapterId?: string,
  ) => {
    const startGen = resolveMemberGeneration(node.chartId, node.startMemberId);
    const endGen = resolveMemberGeneration(node.chartId, node.endMemberId);
    const showEndPicker =
      node.descendantScope === 'member' ||
      node.descendantScope === 'member_inclusive';
    const showGenerationsInput = node.descendantScope === 'generations';

    return (
      <SortableRow
        key={node.id}
        id={node.id}
        data={{
          sectionCode,
          parentChapterId,
          nodeType: 'lineage',
          index,
        }}
      >
        {(handleProps) => (
          <div className="group rounded-lg border border-border/80 bg-[var(--surface-subtle)]/70 hover:bg-[var(--surface-hover)]/50 hover:border-border px-3 py-3 transition-colors">
            <div className="flex items-start gap-2.5">
              {onReorderNode && (
                <button
                  type="button"
                  aria-label="拖拽排序"
                  title="拖拽调整顺序或拖入章节"
                  className="mt-1 text-muted-foreground/50 hover:text-foreground cursor-grab active:cursor-grabbing shrink-0"
                  {...handleProps}
                >
                  <GripVertical size={14} />
                </button>
              )}

              <div className="mt-0.5 w-6 h-6 rounded-md bg-background border border-border/80 flex items-center justify-center text-primary shrink-0">
                <GitFork size={13} />
              </div>

              <div className="flex-1 min-w-0 space-y-2">
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
                  <div className="flex items-center gap-1 min-w-0">
                    <span className="text-[12px] text-muted-foreground shrink-0">
                      谱系标题：
                    </span>
                    <InlineEditableText
                      value={node.totalTitle}
                      onCommit={(next) =>
                        onUpdateLineageRef(node.id, { totalTitle: next })
                      }
                    />
                  </div>
                  <div className="flex items-center gap-1 min-w-0">
                    <span className="text-[12px] text-muted-foreground shrink-0">
                      支目标题：
                    </span>
                    <InlineEditableText
                      value={node.eyebrowTitle}
                      onCommit={(next) =>
                        onUpdateLineageRef(node.id, { eyebrowTitle: next })
                      }
                    />
                  </div>
                  {renderPageBadge(node.id)}
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px]">
                  <div className="flex items-center gap-1 min-w-0">
                    <span className="text-muted-foreground shrink-0">
                      起始族人：
                    </span>
                    <button
                      type="button"
                      onClick={() => onRequestPickLineageStart(node)}
                      title="点击从右侧谱系分支重新选择起始族人"
                      className="inline-flex items-center gap-1 text-primary hover:underline underline-offset-2 font-medium cursor-pointer"
                    >
                      <span>
                        {startGen ? `[${startGen}世] ` : ''}
                        {node.startMemberName}
                      </span>
                      <Link2 size={12} />
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <span className="text-muted-foreground shrink-0">
                      后代显示：
                    </span>
                    <FormSelect
                      value={node.descendantScope}
                      onValueChange={(nextScope) =>
                        onUpdateLineageRef(node.id, {
                          descendantScope: nextScope as DescendantScope,
                          ...(nextScope === 'generations' && !node.maxGenerations
                            ? { maxGenerations: 5 }
                            : {}),
                        })
                      }
                      options={[
                        { value: 'all', label: '显示全部后代' },
                        { value: 'member', label: '直到某位族人（不含）' },
                        {
                          value: 'member_inclusive',
                          label: '直到某位族人（包含）',
                        },
                        { value: 'generations', label: '按世数截断' },
                      ]}
                      className="h-7 min-w-[152px] text-[12px] px-2 bg-background"
                    />
                  </div>

                  {showEndPicker && (
                    <div className="flex items-center gap-1">
                      <span className="text-muted-foreground shrink-0">
                        结束族人：
                      </span>
                      <button
                        type="button"
                        onClick={() => onRequestPickLineageEnd(node)}
                        className="inline-flex items-center gap-1 px-2 h-7 rounded border border-border bg-background text-[12px] text-primary hover:border-primary/50 cursor-pointer"
                      >
                        <span>
                          {node.endMemberName
                            ? `${endGen ? `[${endGen}世] ` : ''}${node.endMemberName}`
                            : '点击选择族人'}
                        </span>
                        <Link2 size={12} />
                      </button>
                    </div>
                  )}

                  {showGenerationsInput && (
                    <div className="flex items-center gap-1.5">
                      <span className="text-muted-foreground">最多显示</span>
                      <input
                        type="number"
                        min={1}
                        max={50}
                        value={node.maxGenerations ?? 5}
                        onChange={(e) => {
                          const n = Math.max(
                            1,
                            Math.min(50, Number(e.target.value) || 1),
                          );
                          onUpdateLineageRef(node.id, { maxGenerations: n });
                        }}
                        className="w-14 h-7 px-2 rounded border border-border bg-background text-[12px] text-foreground tabular-nums focus:outline-none focus:border-primary"
                      />
                      <span className="text-muted-foreground">世</span>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-border/50">
                  <div className="flex flex-wrap items-center gap-4 text-[12px]">
                    <label className="inline-flex items-center gap-1.5 text-foreground cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={node.indexConfig.enabled}
                        onChange={(e) =>
                          onUpdateLineageRef(node.id, {
                            indexConfig: {
                              ...node.indexConfig,
                              enabled: e.target.checked,
                            },
                          })
                        }
                        className="h-3.5 w-3.5 accent-primary cursor-pointer"
                      />
                      <span>检索表</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-foreground cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={node.diaoxianConfig.enabled}
                        onChange={(e) =>
                          onUpdateLineageRef(node.id, {
                            diaoxianConfig: {
                              ...node.diaoxianConfig,
                              enabled: e.target.checked,
                            },
                          })
                        }
                        className="h-3.5 w-3.5 accent-primary cursor-pointer"
                      />
                      <span>吊线图</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-foreground cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={node.shixiConfig.enabled}
                        onChange={(e) =>
                          onUpdateLineageRef(node.id, {
                            shixiConfig: {
                              ...node.shixiConfig,
                              enabled: e.target.checked,
                            },
                          })
                        }
                        className="h-3.5 w-3.5 accent-primary cursor-pointer"
                      />
                      <span>谱系表</span>
                    </label>
                  </div>

                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setSettingsNode(node)}
                    className="h-7 px-2 gap-1 text-[12px] text-muted-foreground hover:text-primary"
                  >
                    <Settings2 size={13} />
                    更多设置
                  </Button>
                </div>
              </div>

              <div className="flex items-center gap-0.5 shrink-0 opacity-80 group-hover:opacity-100 transition-opacity">
                <button
                  type="button"
                  disabled={index === 0}
                  onClick={() =>
                    onMoveNode(sectionCode, parentChapterId, node.id, 'up')
                  }
                  title="上移"
                  aria-label="上移谱系条目"
                  className="w-6 h-6 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-background disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                >
                  <ArrowUp size={13} />
                </button>
                <button
                  type="button"
                  disabled={index === total - 1}
                  onClick={() =>
                    onMoveNode(sectionCode, parentChapterId, node.id, 'down')
                  }
                  title="下移"
                  aria-label="下移谱系条目"
                  className="w-6 h-6 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-background disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                >
                  <ArrowDown size={13} />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setDeleteTarget({ id: node.id, title: node.totalTitle })
                  }
                  title="删除"
                  aria-label={`删除 ${node.totalTitle}`}
                  className="w-6 h-6 rounded-md flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 cursor-pointer"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          </div>
        )}
      </SortableRow>
    );
  };

  const renderLeafNode = (
    sectionCode: CatalogSectionCode,
    node: CatalogLeafNode,
    index: number,
    total: number,
    parentChapterId?: string,
  ) => {
    if (node.nodeType === 'article') {
      return renderArticleCard(sectionCode, node, index, total, parentChapterId);
    }
    if (node.nodeType === 'system') {
      return renderSystemCard(sectionCode, node, index, total, parentChapterId);
    }
    return renderLineageCard(sectionCode, node, index, total, parentChapterId);
  };

  const renderNode = (
    sectionCode: CatalogSectionCode,
    node: CatalogNode,
    index: number,
    total: number,
  ) => {
    if (node.nodeType === 'chapter') {
      const ch = node as CatalogChapterNode;
      const chCollapsed = Boolean(ch.collapsed);
      const chInToc = ch.inToc !== false;
      const childIds = ch.children.map((c) => c.id);

      return (
        <SortableRow
          key={ch.id}
          id={ch.id}
          data={{
            sectionCode,
            nodeType: 'chapter',
            index,
          }}
        >
          {(handleProps) => (
            <div className="rounded-lg border border-border/85 bg-card/80 overflow-hidden">
              <div className="px-3 py-2 bg-[var(--surface-subtle)]/75 border-b border-border/50 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                  {onReorderNode && (
                    <button
                      type="button"
                      aria-label="拖拽章节"
                      title="拖拽调整章节顺序"
                      className="text-muted-foreground/50 hover:text-foreground cursor-grab active:cursor-grabbing shrink-0"
                      {...handleProps}
                    >
                      <GripVertical size={14} />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onToggleChapterCollapsed?.(sectionCode, ch.id)}
                    aria-label={chCollapsed ? '展开章节' : '折叠章节'}
                    className="text-muted-foreground hover:text-foreground cursor-pointer shrink-0"
                  >
                    {chCollapsed ? (
                      <ChevronDown size={14} />
                    ) : (
                      <ChevronUp size={14} />
                    )}
                  </button>
                  <FolderOpen size={14} className="text-primary/85 shrink-0" />
                  <InlineEditableText
                    value={ch.title}
                    onCommit={(next) => onRenameChapter?.(ch.id, next)}
                  />
                  <span className="text-[11px] text-muted-foreground font-normal tabular-nums shrink-0">
                    ({ch.children.length})
                  </span>
                  {renderPageBadge(ch.id)}
                </div>

                <div className="flex items-center gap-0.5 shrink-0">
                  {sectionCode !== 'preface' &&
                    renderTocToggle(chInToc, () =>
                      onUpdateChapterMeta?.(ch.id, { inToc: !chInToc }),
                    )}
                  <button
                    type="button"
                    disabled={index === 0}
                    onClick={() => onMoveNode(sectionCode, undefined, ch.id, 'up')}
                    title="上移章节"
                    aria-label="上移章节"
                    className="w-6 h-6 rounded flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-background disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                  >
                    <ArrowUp size={13} />
                  </button>
                  <button
                    type="button"
                    disabled={index === total - 1}
                    onClick={() =>
                      onMoveNode(sectionCode, undefined, ch.id, 'down')
                    }
                    title="下移章节"
                    aria-label="下移章节"
                    className="w-6 h-6 rounded flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-background disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                  >
                    <ArrowDown size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget({ id: ch.id, title: ch.title })}
                    title={ch.children.length > 0 ? '请先移出章内条目后再删除' : '删除空章节'}
                    aria-label={`删除章节 ${ch.title}`}
                    className="w-6 h-6 rounded flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 cursor-pointer"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>

              {!chCollapsed && (
                <DroppableContainer
                  id={`chapter::${sectionCode}::${ch.id}`}
                  data={{ kind: 'chapter', sectionCode, chapterId: ch.id }}
                  className="p-2.5 space-y-2"
                >
                  <SortableContext
                    items={childIds}
                    strategy={verticalListSortingStrategy}
                  >
                    {ch.children.length === 0 ? (
                      <div className="rounded-md border border-dashed border-border/75 py-3 px-3 text-center text-[11px] text-muted-foreground">
                        可将下方谱文、谱系或活数据块拖拽至此章内
                      </div>
                    ) : (
                      ch.children.map((child, cIdx) =>
                        renderLeafNode(
                          sectionCode,
                          child,
                          cIdx,
                          ch.children.length,
                          ch.id,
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
    }

    return renderLeafNode(sectionCode, node, index, total);
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={handleDragEnd}
    >
      <div className="flex-1 min-w-0 overflow-y-auto px-5 py-4 space-y-4">
        {/* 顶部编排工具条：标准目录骨架预设 + 活数据块快捷插入 */}
        {(onApplyPreset || onAddSystemNode) && (
          <div
            ref={menuWrapRef}
            className="flex flex-wrap items-center justify-between gap-2 pb-1"
          >
            <div className="flex items-center gap-2 text-[12px] text-muted-foreground">
              <BookMarked size={14} className="text-primary shrink-0" />
              <span>支持拖拽排序与跨章归类；右侧实时回显成书页码</span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {onApplyPreset && (
                <div className="relative">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setOpenMenu((prev) => (prev === 'preset' ? null : 'preset'))
                    }
                    className="h-8 px-2.5 gap-1.5 text-[12px]"
                  >
                    <LayoutTemplate size={13} />
                    <span>套用目录骨架</span>
                    <ChevronDown size={12} className="opacity-70" />
                  </Button>

                  {openMenu === 'preset' && (
                    <div className="absolute right-0 top-full mt-1.5 w-[310px] rounded-xl border border-border bg-popover text-popover-foreground shadow-xl p-1.5 z-40 space-y-1">
                      {BOOK_CATALOG_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => handleChoosePreset(preset)}
                          className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-[var(--surface-hover)] transition-colors cursor-pointer space-y-0.5"
                        >
                          <div className="text-[12px] font-semibold text-foreground">
                            {preset.name}
                          </div>
                          <div className="text-[11px] text-muted-foreground leading-relaxed">
                            {preset.description}
                          </div>
                          <div className="text-[10px] text-primary font-medium pt-0.5">
                            {preset.summary}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {onAddSystemNode && (
                <div className="relative">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setOpenMenu((prev) => (prev === 'system' ? null : 'system'))
                    }
                    className="h-8 px-2.5 gap-1.5 text-[12px]"
                  >
                    <Sparkles size={13} className="text-emerald-600 dark:text-emerald-400" />
                    <span>插入活数据块</span>
                    <ChevronDown size={12} className="opacity-70" />
                  </Button>

                  {openMenu === 'system' && (
                    <div className="absolute right-0 top-full mt-1.5 w-[270px] rounded-xl border border-border bg-popover text-popover-foreground shadow-xl p-1.5 z-40 space-y-1">
                      <div className="px-2.5 py-1 text-[11px] text-muted-foreground">
                        插入至当前选中的「{SECTION_META[activeSection].title}」
                      </div>
                      {SYSTEM_KINDS.map((kind) => {
                        const meta = SYSTEM_NODE_META[kind];
                        return (
                          <button
                            key={kind}
                            type="button"
                            onClick={() => {
                              onAddSystemNode(activeSection, kind);
                              setOpenMenu(null);
                            }}
                            className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-[var(--surface-hover)] transition-colors cursor-pointer space-y-0.5"
                          >
                            <div className="text-[12px] font-semibold text-foreground">
                              {meta.defaultTitle}
                            </div>
                            <div className="text-[11px] text-muted-foreground">
                              {meta.description}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {SECTION_ORDER.map((code) => {
          const section = book.sections[code];
          const meta = SECTION_META[code];
          const isActive = activeSection === code;
          const isCollapsed = Boolean(section.collapsed);
          const itemIds = section.items.map((n) => n.id);

          return (
            <section
              key={code}
              onClick={() => onSelectSection(code)}
              className={`rounded-xl border bg-card transition-colors ${
                isActive
                  ? 'border-primary/45 ring-1 ring-primary/15 shadow-2xs'
                  : 'border-border/80 hover:border-border'
              }`}
            >
              {/* 部类标题栏 */}
              <div className="px-4 py-3 flex items-center justify-between gap-3 border-b border-border/60">
                <div className="flex items-baseline gap-2 min-w-0 flex-wrap">
                  <h2
                    className={`text-[14px] font-semibold tracking-tight ${
                      isActive ? 'text-primary' : 'text-foreground'
                    }`}
                  >
                    {meta.title}
                  </h2>
                  <span className="text-[12px] text-muted-foreground truncate">
                    {meta.tips}
                  </span>
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    {section.items.length} 项
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {onAddChapter && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectSection(code);
                        onAddChapter(code, '新建编章');
                      }}
                      className="inline-flex items-center gap-1 px-2 h-6 rounded-md border border-border/80 bg-background text-[11px] font-medium text-muted-foreground hover:text-primary hover:border-primary/45 transition-colors cursor-pointer"
                    >
                      <FolderPlus size={12} />
                      <span>新建章</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleSectionCollapsed(code);
                    }}
                    className="inline-flex items-center gap-1 text-[12px] text-muted-foreground hover:text-foreground transition-colors cursor-pointer shrink-0"
                  >
                    <span>{isCollapsed ? '展开' : '收起'}</span>
                    {isCollapsed ? (
                      <ChevronDown size={14} />
                    ) : (
                      <ChevronUp size={14} />
                    )}
                  </button>
                </div>
              </div>

              {/* 条目卡片流 */}
              {!isCollapsed && (
                <DroppableContainer
                  id={`section::${code}`}
                  data={{ kind: 'section', sectionCode: code }}
                  className="p-3.5 space-y-2.5"
                >
                  <SortableContext
                    items={itemIds}
                    strategy={verticalListSortingStrategy}
                  >
                    {section.items.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-border/80 bg-[var(--surface-subtle)]/40 py-6 px-4 text-center text-[12px] text-muted-foreground">
                        暂无条目，可从右侧「
                        {code === 'lineage' ? '谱系分支' : '谱文'}
                        」直接点选加入，或点击右上角「新建章」/「套用目录骨架」
                      </div>
                    ) : (
                      section.items.map((node, idx) =>
                        renderNode(code, node, idx, section.items.length),
                      )
                    )}
                  </SortableContext>
                </DroppableContainer>
              )}
            </section>
          );
        })}

        <LineageSettingsModal
          open={Boolean(settingsNode)}
          node={settingsNode}
          onClose={() => setSettingsNode(null)}
          onSave={(updates) => {
            if (!settingsNode) return;
            onUpdateLineageRef(settingsNode.id, updates);
            setSettingsNode(null);
          }}
        />

        <ConfirmDialog
          open={Boolean(deleteTarget)}
          title={`移出「${deleteTarget?.title ?? ''}」`}
          description="仅从当前谱书目录中移除该条目，不会删除原始谱文或谱系人物。"
          confirmLabel="确认移除"
          danger
          onConfirm={() => {
            if (deleteTarget) onRemoveNode(deleteTarget.id);
            setDeleteTarget(null);
          }}
          onCancel={() => setDeleteTarget(null)}
        />

        <ConfirmDialog
          open={Boolean(pendingPreset)}
          title={`套用「${pendingPreset?.name ?? ''}」`}
          description="将按所选宗谱体例重置「卷首 / 正文 / 附录」目录骨架（已配置的谱系分支会自动保留），不会删除任何已有谱文内容。"
          confirmLabel="确认套用"
          onConfirm={() => {
            if (pendingPreset && onApplyPreset) {
              onApplyPreset(pendingPreset.id);
            }
            setPendingPreset(null);
          }}
          onCancel={() => setPendingPreset(null)}
        />
      </div>
    </DndContext>
  );
};
