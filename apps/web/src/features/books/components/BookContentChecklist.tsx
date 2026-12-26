import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import {
  AlertTriangle,
  BookCheck,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FilePlus,
  GitFork,
  ListOrdered,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  RotateCw,
  Search,
  Settings,
  Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import type { TreeItem } from '../../../components/common/Tree/types';
import type { ArticleDocument } from '../../articles/types';
import ConfirmDialog from '../../dashboard/components/ConfirmDialog';
import type { PersonDto } from '../../lineage/api';
import type { LineageGraphIndex } from '../../lineage/domain/lineageGraphIndex';
import {
  auditBookLineages,
  collectExistingChartIds,
  type BookArticleAuditIssue,
} from '../domain/bookArticleAudit';
import { formatCatalogPageRange } from '../bookFormat';
import { countFamilyBookableAssets } from '../domain/bookAutoAssemble';
import {
  classifyBookFixedParts,
  computeLineageSubSegmentRanges,
} from '../domain/bookStructureBlueprint';
import {
  resolveFollowLeafNodeId,
  resolveSingleActiveChecklistKey,
  type ChecklistPageEntry,
} from '../domain/bookChecklistSelection';
import {
  getCatalogVolumes,
  resolveCatalogDropCommand,
  type BookCatalogCommand,
  type CatalogDragSource,
  type CatalogDropTarget,
} from '../domain/bookCatalog';
import {
  matchesChecklistItemKey,
  resolveTargetFromChecklistKey,
  type BookWorkspaceTarget,
} from '../domain/bookWorkspaceSelection';
import type { BookSaveEntry } from '../queries';
import type {
  BookRecord,
  CatalogChapterNode,
  CatalogVolume,
  CompiledPage,
} from '../types';
import { AddArticleModal } from './AddArticleModal';
import { AddLineageModal } from './AddLineageModal';
import { BookContentChecklistVolume } from './BookContentChecklistVolume';

export interface BookContentChecklistProps {
  projectId: string;
  book: BookRecord;
  auditIssues?: BookArticleAuditIssue[];
  compiledPages?: CompiledPage[];
  pageRanges: Record<string, { start: number; end: number }>;
  physicalPageRanges?: Record<string, { start: number; end: number }>;
  activePreviewPages?: number[];
  /** 编辑态下锁定的选中清单项 key（优先于翻页联动高亮） */
  selectedTargetKey?: string | null;
  lockHighlightToSelection?: boolean;
  lineageTree: TreeItem[];
  personsByChart: Record<string, PersonDto[]>;
  graphIndexByChart: Record<string, LineageGraphIndex>;
  articleTree: TreeItem[];
  articlesByKey: Record<string, ArticleDocument>;
  dispatchCatalogCommand: (
    bookId: string,
    command: BookCatalogCommand,
  ) => { blockedReason?: string };
  onSyncAllFamilyContent: () => void;
  onJumpToPage: (pageNo: number) => void;
  onSelectTarget?: (target: BookWorkspaceTarget, physicalPage?: number) => void;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  isGlobalSettingsActive?: boolean;
  onOpenGlobalSettings?: () => void;
  totalPages?: number;
  publishedEditionSeq?: number | null;
  saveState?: BookSaveEntry;
  onRetrySave?: () => void;
  onResetSave?: () => void;
  onOpenBuildModal?: () => void;
  /** 顶栏已承载全书设置与制作导出时，隐藏清单内重复按钮，仅在有异常或未同步项时显示静默提示条（ADR-0196） */
  hideGlobalActions?: boolean;
}

interface ArticleModalTarget {
  volume: CatalogVolume;
  chapterId?: string;
  chapterTitle?: string;
}

/**
 * 一体化谱书内容编排清单（ADR-0173 / ADR-0176）：
 * - 首尾固定展示「封面」（封面/内页/扉页正反）与「封底」（内页/封底），不计页码、点击直达预览；
 * - 中段提供卷首/正文/世系/附录编排，支持新建/重命名章节、拖拽排序、上下微调与双向高亮联动。
 */
export const BookContentChecklist: React.FC<BookContentChecklistProps> = ({
  projectId,
  book,
  auditIssues = [],
  compiledPages = [],
  pageRanges,
  physicalPageRanges,
  activePreviewPages = [],
  selectedTargetKey = null,
  lockHighlightToSelection = false,
  lineageTree,
  personsByChart,
  graphIndexByChart,
  articleTree,
  articlesByKey,
  dispatchCatalogCommand,
  onSyncAllFamilyContent,
  onJumpToPage,
  onSelectTarget,
  collapsed = false,
  onToggleCollapse,
  isGlobalSettingsActive = false,
  onOpenGlobalSettings,
  totalPages,
  publishedEditionSeq = null,
  saveState,
  onRetrySave,
  onResetSave,
  onOpenBuildModal,
  hideGlobalActions = false,
}) => {
  const volumes = useMemo(
    () => getCatalogVolumes(book.sections),
    [book.sections],
  );
  const familyCounts = useMemo(
    () => countFamilyBookableAssets({ articleTree, lineageTree }),
    [articleTree, lineageTree],
  );
  const unsyncedFamilyCount = useMemo(() => {
    const refArticles = new Set<string>();
    const refCharts = new Set<string>();
    for (const vol of volumes) {
      for (const item of vol.items) {
        const leaves = item.nodeType === 'chapter' ? item.children : [item];
        for (const leaf of leaves) {
          if (leaf.nodeType === 'article') refArticles.add(leaf.sourceArticleId);
          else if (leaf.nodeType === 'lineage') refCharts.add(leaf.chartId);
        }
      }
    }
    return (
      Math.max(0, familyCounts.articleCount - refArticles.size) +
      Math.max(0, familyCounts.chartCount - refCharts.size)
    );
  }, [volumes, familyCounts]);
  const issueByArticleId = useMemo(
    () => new Map(auditIssues.map((i) => [i.sourceArticleId, i])),
    [auditIssues],
  );
  const lineageIssueByNodeId = useMemo(() => {
    const existingChartIds = collectExistingChartIds(lineageTree);
    const issues = auditBookLineages(
      projectId,
      book,
      existingChartIds,
      personsByChart,
    );
    return new Map(issues.map((i) => [i.nodeId, i]));
  }, [projectId, book, lineageTree, personsByChart]);

  const [collapsedSections, setCollapsedSections] = useState<
    Record<string, boolean>
  >({});
  const [articleModalTarget, setArticleModalTarget] =
    useState<ArticleModalTarget | null>(null);
  const [lineageModalTarget, setLineageModalTarget] =
    useState<CatalogVolume | null>(null);
  const [pendingDelete, setPendingDelete] = useState<{
    id: string;
    title: string;
    isChapter?: boolean;
  } | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const [selectedItemState, setSelectedItemState] = useState<{
    bookId: string;
    key: string;
  } | null>(null);
  const selectedItemKey =
    selectedItemState?.bookId === book.id ? selectedItemState.key : null;
  const pendingFollowRef = useRef<{
    nodeId: string;
    fromSections: BookRecord['sections'];
  } | null>(null);

  const {
    coverItems: coverBindingItems,
    titlePageItems: titleBindingItems,
    tocInfo: tocBindingInfo,
    indexInfo: indexBindingInfo,
    backCoverItems: backBindingItems,
  } = useMemo(() => classifyBookFixedParts(compiledPages), [compiledPages]);

  const lineageSubRanges = useMemo(
    () => computeLineageSubSegmentRanges(compiledPages),
    [compiledPages],
  );

  const checklistPageEntries = useMemo<ChecklistPageEntry[]>(() => {
    const entries: ChecklistPageEntry[] = [];
    for (const item of coverBindingItems) {
      entries.push({
        key: `binding:${item.key}`,
        start: item.physicalPage,
        end: item.physicalPage,
      });
    }
    for (const item of titleBindingItems) {
      entries.push({
        key: `binding:${item.key}`,
        start: item.physicalPage,
        end: item.physicalPage,
      });
    }
    const appendVolumeEntries = (volume: CatalogVolume) => {
      for (const item of volume.items) {
        const leaves = item.nodeType === 'chapter' ? item.children : [item];
        for (const leaf of leaves) {
          const sub =
            leaf.nodeType === 'lineage' ? lineageSubRanges[leaf.id] : undefined;
          if (sub && (sub.tree || sub.table)) {
            if (sub.tree) {
              entries.push({
                key: `node:${leaf.id}:tree`,
                start: sub.tree.physical.start,
                end: sub.tree.physical.end,
              });
            }
            if (sub.table) {
              entries.push({
                key: `node:${leaf.id}:table`,
                start: sub.table.physical.start,
                end: sub.table.physical.end,
              });
            }
            continue;
          }
          const range = physicalPageRanges?.[leaf.id] ?? pageRanges[leaf.id];
          if (range) {
            entries.push({
              key: `node:${leaf.id}`,
              start: range.start,
              end: range.end,
            });
          }
        }
      }
    };
    for (const volume of volumes) {
      if (volume.id === 'preface') appendVolumeEntries(volume);
    }
    if (tocBindingInfo) {
      entries.push({
        key: 'binding:toc',
        start: tocBindingInfo.startPhysicalPage,
        end: tocBindingInfo.endPhysicalPage,
      });
    }
    for (const volume of volumes) {
      if (volume.id === 'body') appendVolumeEntries(volume);
    }
    if (indexBindingInfo) {
      entries.push({
        key: 'binding:index',
        start: indexBindingInfo.startPhysicalPage,
        end: indexBindingInfo.endPhysicalPage,
      });
    }
    for (const volume of volumes) {
      if (volume.id !== 'preface' && volume.id !== 'body') {
        appendVolumeEntries(volume);
      }
    }
    for (const item of backBindingItems) {
      entries.push({
        key: `binding:${item.key}`,
        start: item.physicalPage,
        end: item.physicalPage,
      });
    }
    return entries;
  }, [
    coverBindingItems,
    titleBindingItems,
    tocBindingInfo,
    indexBindingInfo,
    lineageSubRanges,
    backBindingItems,
    volumes,
    physicalPageRanges,
    pageRanges,
  ]);

  const activeItemKey = useMemo(() => {
    if (lockHighlightToSelection) {
      return selectedTargetKey;
    }
    if (
      (selectedTargetKey === 'binding:toc' && !tocBindingInfo) ||
      (selectedTargetKey === 'binding:index' && !indexBindingInfo)
    ) {
      return selectedTargetKey;
    }
    return resolveSingleActiveChecklistKey({
      selectedKey: selectedItemKey,
      activePreviewPages,
      entries: checklistPageEntries,
    });
  }, [
    lockHighlightToSelection,
    selectedTargetKey,
    tocBindingInfo,
    indexBindingInfo,
    selectedItemKey,
    activePreviewPages,
    checklistPageEntries,
  ]);

  useEffect(() => {
    const pending = pendingFollowRef.current;
    if (!pending || pending.fromSections === book.sections) return;
    pendingFollowRef.current = null;
    const range =
      physicalPageRanges?.[pending.nodeId] ?? pageRanges[pending.nodeId];
    if (range) {
      onJumpToPage(range.start);
    }
  }, [book.sections, physicalPageRanges, pageRanges, onJumpToPage]);

  const totalItems = useMemo(
    () =>
      volumes.reduce(
        (sum, v) =>
          sum +
          v.items.reduce(
            (s, n) => s + (n.nodeType === 'chapter' ? n.children.length : 1),
            0,
          ),
        0,
      ),
    [volumes],
  );

  const selectAndJump = (itemKey: string, pageNo: number) => {
    setSelectedItemState({ bookId: book.id, key: itemKey });
    if (onSelectTarget) {
      onSelectTarget(
        resolveTargetFromChecklistKey(itemKey, book),
        pageNo >= 1 ? pageNo : undefined,
      );
    } else if (pageNo >= 1) {
      onJumpToPage(pageNo);
    }
  };

  const runCommand = (command: BookCatalogCommand) => {
    const res = dispatchCatalogCommand(book.id, command);
    if (res?.blockedReason) {
      toast.warning(res.blockedReason);
      return;
    }
    if (command.type === 'move_node' || command.type === 'reorder_node') {
      const movedId =
        command.type === 'move_node' ? command.nodeId : command.sourceNodeId;
      const followLeafId = resolveFollowLeafNodeId(volumes, movedId);
      if (followLeafId) {
        setSelectedItemState({ bookId: book.id, key: `node:${followLeafId}` });
        pendingFollowRef.current = {
          nodeId: followLeafId,
          fromSections: book.sections,
        };
      }
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over) return;
    const activeData = active.data.current as
      | Omit<CatalogDragSource, 'id'>
      | undefined;
    const overData = over.data.current as
      | Omit<CatalogDropTarget, 'id'>
      | undefined;
    if (!activeData || !overData) return;

    const command = resolveCatalogDropCommand(
      book.sections,
      { id: String(active.id), ...activeData },
      { id: String(over.id), ...overData },
    );
    if (command) runCommand(command);
  };

  const toggleSection = (id: string) => {
    setCollapsedSections((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const defaultBodyVolume =
    volumes.find((v) => v.id === 'body') ?? volumes[0] ?? null;
  const defaultLineageVolume =
    volumes.find((v) => v.id === 'lineage') ?? volumes[0] ?? null;

  if (collapsed) {
    return (
      <aside
        data-testid="book-content-checklist"
        data-collapsed="true"
        className="w-10 shrink-0 h-full min-h-0 bg-background border-r border-border/80 flex flex-col items-center justify-between py-2.5 select-none"
      >
        <div className="flex flex-col items-center gap-1.5">
          {onToggleCollapse && (
            <button
              type="button"
              data-testid="book-checklist-expand-btn"
              onClick={onToggleCollapse}
              title="展开目录"
              aria-label="展开目录"
              className="yp-touch-target h-8 w-8 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
            >
              <PanelLeftOpen size={16} />
            </button>
          )}
          {!hideGlobalActions && onOpenGlobalSettings && (
            <button
              type="button"
              data-testid="book-global-settings-btn"
              aria-pressed={isGlobalSettingsActive}
              onClick={onOpenGlobalSettings}
              title="谱书设置"
              aria-label="谱书设置"
              className={`yp-touch-target h-8 w-8 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
                isGlobalSettingsActive
                  ? 'bg-primary/10 text-primary'
                  : 'text-muted-foreground hover:text-foreground hover:bg-muted'
              }`}
            >
              <Settings size={15} />
            </button>
          )}
        </div>
        {!hideGlobalActions && onOpenBuildModal && (
          <button
            type="button"
            data-testid="book-publish-open-btn"
            onClick={onOpenBuildModal}
            title="制作谱书"
            aria-label="制作谱书"
            className="yp-touch-target h-8 w-8 rounded-md bg-primary text-primary-foreground hover:bg-primary/90 flex items-center justify-center transition-colors cursor-pointer"
          >
            <BookCheck size={15} />
          </button>
        )}
      </aside>
    );
  }

  return (
    <aside
      data-testid="book-content-checklist"
      className="flex flex-col h-full min-h-0 bg-background border-r border-border/80"
    >
      {/* 清单顶栏：标题 + 全局设置 + 收起 + 快速添加 */}
      <div className="px-2.5 py-2 border-b border-border/70 flex items-center justify-between gap-1 shrink-0">
        <div className="flex items-center gap-1 min-w-0">
          <span className="text-[13px] font-semibold text-foreground truncate">
            谱书内容
          </span>
          <span className="rounded-full bg-muted px-1.5 py-0.5 text-[12px] font-medium text-muted-foreground tabular-nums">
            {totalItems}
          </span>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="book-sync-all-content-btn"
            onClick={onSyncAllFamilyContent}
            title="同步全族"
            aria-label="同步全族"
            className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground"
          >
            <RefreshCw size={13} />
          </Button>
          {defaultBodyVolume && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="book-quick-add-article-btn"
              onClick={() =>
                setArticleModalTarget({ volume: defaultBodyVolume })
              }
              title="添加谱文"
              aria-label="添加谱文"
              className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground"
            >
              <FilePlus size={13} />
            </Button>
          )}
          {defaultLineageVolume && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="book-quick-add-lineage-btn"
              onClick={() => setLineageModalTarget(defaultLineageVolume)}
              title="添加世系"
              aria-label="添加世系"
              className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground"
            >
              <GitFork size={13} />
            </Button>
          )}
          {!hideGlobalActions && onOpenGlobalSettings && (
            <button
              type="button"
              data-testid="book-global-settings-btn"
              aria-pressed={isGlobalSettingsActive}
              onClick={onOpenGlobalSettings}
              title="谱书设置"
              aria-label="谱书设置"
              className={`yp-touch-target h-7 w-7 rounded-md inline-flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                isGlobalSettingsActive
                  ? 'bg-primary/10 text-primary'
                  : 'text-muted-foreground hover:text-foreground hover:bg-accent'
              }`}
            >
              <Settings size={13} />
            </button>
          )}
          {onToggleCollapse && (
            <button
              type="button"
              data-testid="book-checklist-collapse-btn"
              onClick={onToggleCollapse}
              title="收起目录"
              aria-label="收起目录"
              className="yp-touch-target h-7 w-7 rounded-md inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-accent transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <PanelLeftClose size={14} />
            </button>
          )}
        </div>
      </div>

      {/* 主体：封面 + 编排四段（可拖拽/章节管理）+ 封底 */}
      <div className="flex-1 min-h-0 overflow-y-auto px-3 py-3 space-y-3">
        {/* 固定装帧页：封面（封一、封二）与扉页（正面、反面）拆分呈现（ADR-0186） */}
        {[
          {
            id: '__front_matter__',
            testId: 'book-checklist-front-matter',
            title: '封面',
            items: coverBindingItems,
          },
          {
            id: '__title_page__',
            testId: 'book-checklist-title-page',
            title: '扉页',
            items: titleBindingItems,
          },
        ]
          .filter((group) => group.items.length > 0)
          .map((group) => (
            <section
              key={group.id}
              data-testid={group.testId}
              className="rounded-xl border border-border/70 bg-card/60 overflow-hidden"
            >
              <div className="px-2.5 py-2 flex items-center justify-between gap-2 bg-[var(--surface-subtle)]/60">
                <button
                  type="button"
                  onClick={() => toggleSection(group.id)}
                  className="flex items-center gap-1.5 min-w-0 text-left cursor-pointer"
                >
                  {collapsedSections[group.id] ? (
                    <ChevronRight
                      size={14}
                      className="text-muted-foreground shrink-0"
                    />
                  ) : (
                    <ChevronDown
                      size={14}
                      className="text-muted-foreground shrink-0"
                    />
                  )}
                  <span className="text-[12px] font-semibold text-foreground">
                    {group.title}
                  </span>
                  <span className="text-[12px] text-muted-foreground tabular-nums">
                    ({group.items.length})
                  </span>
                </button>
              </div>
              {!collapsedSections[group.id] && (
                <div className="p-1.5 space-y-0.5">
                  {group.items.map((item) => {
                    const itemKey = `binding:${item.key}`;
                    const isActive = matchesChecklistItemKey(itemKey, activeItemKey);
                    return (
                      <button
                        key={item.key}
                        type="button"
                        data-testid={`book-checklist-binding-${item.key}`}
                        aria-current={isActive ? 'true' : undefined}
                        onClick={() => selectAndJump(itemKey, item.physicalPage)}
                        className={`w-full flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors cursor-pointer ${
                          isActive
                            ? 'border-primary/40 bg-primary/5'
                            : 'border-transparent hover:border-border/80 hover:bg-muted/45'
                        }`}
                      >
                        <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-background border border-border/70 text-primary">
                          <BookOpen size={13} />
                        </span>
                        <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-foreground">
                          {item.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          ))}

        {totalItems === 0 ? (
          <div
            data-testid="book-checklist-empty-guide"
            className="rounded-xl border border-dashed border-border bg-[var(--surface-subtle)]/70 p-4 text-center space-y-3 my-4"
          >
            <div className="w-10 h-10 mx-auto rounded-xl bg-primary/10 text-primary flex items-center justify-center">
              <BookOpen size={18} />
            </div>
            {familyCounts.totalCount > 0 ? (
              <>
                <div className="space-y-1">
                  <p className="text-[14px] font-semibold text-foreground">
                    一键装入全族内容
                  </p>
                  <p className="text-[12px] text-muted-foreground leading-relaxed">
                    检测到家族已有 {familyCounts.articleCount} 篇谱文、
                    {familyCounts.chartCount} 个世系，点一下立刻排成完整谱书。
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  data-testid="book-empty-auto-assemble-btn"
                  onClick={onSyncAllFamilyContent}
                  className="yp-touch-target gap-1.5"
                >
                  <Sparkles size={14} />
                  <span>一键自动成书</span>
                </Button>
              </>
            ) : (
              <>
                <div className="space-y-1">
                  <p className="text-[14px] font-semibold text-foreground">
                    先录入族人或谱文，再自动成书
                  </p>
                  <p className="text-[12px] text-muted-foreground leading-relaxed">
                    当前家族还没有录入世系和谱文。录好后回到这里，点一下就能生成精美家谱。
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <Link
                    to="/projects/$projectId/lineage"
                    params={{ projectId }}
                    className="yp-touch-target inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-[12px] font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
                  >
                    <GitFork size={13} />
                    <span>去录入世系</span>
                  </Link>
                  <Link
                    to="/projects/$projectId/articles"
                    params={{ projectId }}
                    className="yp-touch-target inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-[12px] font-medium text-foreground hover:bg-accent transition-colors"
                  >
                    <FilePlus size={13} />
                    <span>去写第一篇谱文</span>
                  </Link>
                </div>
              </>
            )}
          </div>
        ) : (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
          >
            {(() => {
              const prefaceVolumes = volumes.filter((v) => v.id === 'preface');
              const bodyVolumes = volumes.filter((v) => v.id === 'body');
              const lineageAndAfterVolumes = volumes.filter(
                (v) => v.id !== 'preface' && v.id !== 'body',
              );
              const renderVolume = (volume: CatalogVolume) => (
                <BookContentChecklistVolume
                  key={volume.id}
                  volume={volume}
                  isCollapsed={Boolean(collapsedSections[volume.id])}
                  onToggleCollapse={() => toggleSection(volume.id)}
                  issueByArticleId={issueByArticleId}
                  lineageIssueByNodeId={lineageIssueByNodeId}
                  pageRanges={pageRanges}
                  physicalPageRanges={physicalPageRanges}
                  lineageSubRanges={lineageSubRanges}
                  activeItemKey={activeItemKey}
                  onRunCommand={runCommand}
                  onSelectLeaf={(nodeId, pageNo, subKey) =>
                    selectAndJump(
                      subKey ? `node:${nodeId}:${subKey}` : `node:${nodeId}`,
                      pageNo,
                    )
                  }
                  onRequestAddArticle={(vol, chapter?: CatalogChapterNode) =>
                    setArticleModalTarget({
                      volume: vol,
                      chapterId: chapter?.id,
                      chapterTitle: chapter?.title,
                    })
                  }
                  onRequestAddLineage={(vol) => setLineageModalTarget(vol)}
                  onSelectChapter={(vol, chapter) =>
                    onSelectTarget?.({
                      kind: 'chapter',
                      volumeId: vol.id,
                      chapterId: chapter.id,
                    })
                  }
                  onRequestDelete={setPendingDelete}
                />
              );
              const indexPageLabel = formatCatalogPageRange(
                indexBindingInfo?.printedRange,
              );
              return (
                <>
                  {prefaceVolumes.map(renderVolume)}
                  <section
                    data-testid="book-checklist-toc"
                    className="rounded-xl border border-border/70 bg-card/60 overflow-hidden"
                  >
                    <div className="px-2.5 py-2 flex items-center justify-between gap-2 bg-[var(--surface-subtle)]/60">
                      <button
                        type="button"
                        onClick={() => toggleSection('__toc__')}
                        className="flex items-center gap-1.5 min-w-0 text-left cursor-pointer"
                      >
                        {collapsedSections.__toc__ ? (
                          <ChevronRight
                            size={14}
                            className="text-muted-foreground shrink-0"
                          />
                        ) : (
                          <ChevronDown
                            size={14}
                            className="text-muted-foreground shrink-0"
                          />
                        )}
                        <span className="text-[12px] font-semibold text-foreground">
                          目录
                        </span>
                        <span className="text-[12px] text-muted-foreground tabular-nums">
                          ({tocBindingInfo?.count ?? 0})
                        </span>
                      </button>
                    </div>
                    {!collapsedSections.__toc__ && (
                      <div className="p-1.5 space-y-0.5">
                        <button
                          type="button"
                          data-testid="book-checklist-binding-toc"
                          aria-current={
                            activeItemKey === 'binding:toc' ? 'true' : undefined
                          }
                          onClick={() =>
                            selectAndJump(
                              'binding:toc',
                              tocBindingInfo?.startPhysicalPage ?? 0,
                            )
                          }
                          className={`w-full flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors cursor-pointer ${
                            activeItemKey === 'binding:toc'
                              ? 'border-primary/40 bg-primary/5'
                              : 'border-transparent hover:border-border/80 hover:bg-muted/45'
                          }`}
                        >
                          <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-background border border-border/70 text-primary">
                            <ListOrdered size={13} />
                          </span>
                          <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-foreground">
                            目录（自动生成）
                          </span>
                          {!tocBindingInfo && (
                            <span className="shrink-0 rounded bg-muted/80 px-1.5 py-0.5 text-[12px] text-muted-foreground">
                              已隐藏
                            </span>
                          )}
                        </button>
                      </div>
                    )}
                  </section>
                  {bodyVolumes.map(renderVolume)}
                  <section
                    data-testid="book-checklist-index"
                    className="rounded-xl border border-border/70 bg-card/60 overflow-hidden"
                  >
                    <div className="px-2.5 py-2 flex items-center justify-between gap-2 bg-[var(--surface-subtle)]/60">
                      <button
                        type="button"
                        onClick={() => toggleSection('__index__')}
                        className="flex items-center gap-1.5 min-w-0 text-left cursor-pointer"
                      >
                        {collapsedSections.__index__ ? (
                          <ChevronRight
                            size={14}
                            className="text-muted-foreground shrink-0"
                          />
                        ) : (
                          <ChevronDown
                            size={14}
                            className="text-muted-foreground shrink-0"
                          />
                        )}
                        <span className="text-[12px] font-semibold text-foreground">
                          索引
                        </span>
                        <span className="text-[12px] text-muted-foreground tabular-nums">
                          ({indexBindingInfo?.count ?? 0})
                        </span>
                      </button>
                    </div>
                    {!collapsedSections.__index__ && (
                      <div className="p-1.5 space-y-0.5">
                        <button
                          type="button"
                          data-testid="book-checklist-binding-index"
                          aria-current={
                            activeItemKey === 'binding:index'
                              ? 'true'
                              : undefined
                          }
                          onClick={() =>
                            selectAndJump(
                              'binding:index',
                              indexBindingInfo?.startPhysicalPage ?? 0,
                            )
                          }
                          className={`w-full flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors cursor-pointer ${
                            activeItemKey === 'binding:index'
                              ? 'border-primary/40 bg-primary/5'
                              : 'border-transparent hover:border-border/80 hover:bg-muted/45'
                          }`}
                        >
                          <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-background border border-border/70 text-primary">
                            <Search size={13} />
                          </span>
                          <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-foreground">
                            检索表
                          </span>
                          {indexPageLabel ? (
                            <span className="shrink-0 rounded bg-muted/80 px-1.5 py-0.5 text-[12px] font-mono tabular-nums text-muted-foreground">
                              {indexPageLabel}
                            </span>
                          ) : !indexBindingInfo ? (
                            <span className="shrink-0 rounded bg-muted/80 px-1.5 py-0.5 text-[12px] text-muted-foreground">
                              已隐藏
                            </span>
                          ) : null}
                        </button>
                      </div>
                    )}
                  </section>
                  {lineageAndAfterVolumes.map(renderVolume)}
                </>
              );
            })()}
          </DndContext>
        )}

        {/* 固定装帧页：内页（封三）、封底（封四） */}
        {backBindingItems.length > 0 && (
          <section
            data-testid="book-checklist-back-matter"
            className="rounded-xl border border-border/70 bg-card/60 overflow-hidden"
          >
            <div className="px-2.5 py-2 flex items-center justify-between gap-2 bg-[var(--surface-subtle)]/60">
              <button
                type="button"
                onClick={() => toggleSection('__back_matter__')}
                className="flex items-center gap-1.5 min-w-0 text-left cursor-pointer"
              >
                {collapsedSections.__back_matter__ ? (
                  <ChevronRight
                    size={14}
                    className="text-muted-foreground shrink-0"
                  />
                ) : (
                  <ChevronDown
                    size={14}
                    className="text-muted-foreground shrink-0"
                  />
                )}
                <span className="text-[12px] font-semibold text-foreground">
                  封底
                </span>
                <span className="text-[12px] text-muted-foreground tabular-nums">
                  ({backBindingItems.length})
                </span>
              </button>
            </div>
            {!collapsedSections.__back_matter__ && (
              <div className="p-1.5 space-y-0.5">
                {backBindingItems.map((item) => {
                  const itemKey = `binding:${item.key}`;
                  const isActive = matchesChecklistItemKey(itemKey, activeItemKey);
                  return (
                    <button
                      key={item.key}
                      type="button"
                      data-testid={`book-checklist-binding-${item.key}`}
                      aria-current={isActive ? 'true' : undefined}
                      onClick={() => selectAndJump(itemKey, item.physicalPage)}
                      className={`w-full flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors cursor-pointer ${
                        isActive
                          ? 'border-primary/40 bg-primary/5'
                          : 'border-transparent hover:border-border/80 hover:bg-muted/45'
                      }`}
                    >
                      <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-background border border-border/70 text-primary">
                        <BookOpen size={13} />
                      </span>
                      <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-foreground">
                        {item.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </div>

      {/* 静默异常/增量提醒条（ADR-0196）：仅存在审计异常或未入册新内容时出现 */}
      {hideGlobalActions &&
        (auditIssues.length > 0 || (totalItems > 0 && unsyncedFamilyCount > 0)) && (
          <div
            data-testid="book-checklist-notice-bar"
            className={`shrink-0 border-t px-3 py-2 flex items-center justify-between gap-2 text-[12px] ${
              auditIssues.length > 0
                ? 'border-amber-500/30 bg-amber-500/8 text-amber-800 dark:text-amber-300'
                : 'border-border/75 bg-[var(--surface-subtle)]/80 text-muted-foreground'
            }`}
          >
            {auditIssues.length > 0 ? (
              <>
                <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                  <AlertTriangle size={13} className="shrink-0" aria-hidden />
                  <span className="truncate tabular-nums">
                    {auditIssues.length} 处谱文引用异常
                  </span>
                </span>
                {onOpenBuildModal && (
                  <button
                    type="button"
                    onClick={onOpenBuildModal}
                    className="shrink-0 font-medium underline underline-offset-2 hover:opacity-80 cursor-pointer"
                  >
                    检查
                  </button>
                )}
              </>
            ) : (
              <>
                <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                  <Sparkles size={13} className="text-primary shrink-0" aria-hidden />
                  <span className="truncate tabular-nums">
                    {unsyncedFamilyCount} 项新内容未入册
                  </span>
                </span>
                <button
                  type="button"
                  onClick={onSyncAllFamilyContent}
                  className="shrink-0 font-medium text-primary hover:underline cursor-pointer"
                >
                  同步
                </button>
              </>
            )}
          </div>
        )}

      {/* 固定底栏：独立使用时保留（ADR-0190 兼容） */}
      {!hideGlobalActions && onOpenBuildModal && (
        <div
          data-testid="book-checklist-footer"
          className="shrink-0 border-t border-border/80 bg-card/90 px-3 py-2.5 space-y-2"
        >
          {(totalPages !== undefined ||
            publishedEditionSeq != null ||
            saveState?.status === 'saving' ||
            saveState?.status === 'error') && (
            <div className="flex items-center justify-between gap-2 text-[12px] min-h-[20px]">
              <div className="flex items-center gap-1.5 min-w-0">
                {totalPages !== undefined && (
                  <span className="text-muted-foreground tabular-nums shrink-0">
                    共 {totalPages} 页
                  </span>
                )}
                {publishedEditionSeq != null && (
                  <button
                    type="button"
                    data-testid="book-published-status-pill"
                    onClick={onOpenBuildModal}
                    className="yp-touch-target inline-flex items-center gap-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 px-1.5 py-0.5 text-[12px] font-medium text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/15 transition-colors cursor-pointer tabular-nums whitespace-nowrap shrink-0"
                  >
                    <CheckCircle2 size={11} aria-hidden />
                    <span>#{publishedEditionSeq}</span>
                  </button>
                )}
              </div>
              {saveState?.status === 'saving' && (
                <span
                  data-testid="book-save-status"
                  role="status"
                  aria-live="polite"
                  className="text-muted-foreground shrink-0"
                >
                  保存中…
                </span>
              )}
              {saveState?.status === 'error' && (
                <span
                  data-testid="book-save-status"
                  role="status"
                  aria-live="polite"
                  title={saveState.error}
                  className="inline-flex items-center gap-1 font-medium text-destructive shrink-0"
                >
                  <span>保存失败</span>
                  {onRetrySave && (
                    <button
                      type="button"
                      onClick={onRetrySave}
                      className="yp-touch-target inline-flex items-center gap-0.5 h-5 px-1.5 rounded border border-destructive/40 hover:bg-destructive/10 cursor-pointer"
                    >
                      <RotateCw size={10} /> 重试
                    </button>
                  )}
                  {onResetSave && (
                    <button
                      type="button"
                      onClick={onResetSave}
                      className="yp-touch-target inline-flex items-center h-5 px-1.5 rounded border border-border hover:bg-muted cursor-pointer text-foreground"
                    >
                      刷新
                    </button>
                  )}
                </span>
              )}
            </div>
          )}
          <Button
            type="button"
            size="sm"
            data-testid="book-publish-open-btn"
            onClick={onOpenBuildModal}
            className="yp-touch-target w-full h-9 gap-1.5 text-[13px]"
          >
            <BookCheck size={15} aria-hidden />
            <span>制作谱书</span>
          </Button>
        </div>
      )}

      {/* 添加谱文弹窗 */}
      <AddArticleModal
        open={Boolean(articleModalTarget)}
        projectId={projectId}
        targetSectionTitle={
          articleModalTarget?.chapterTitle
            ? `${articleModalTarget.volume.title} · ${articleModalTarget.chapterTitle}`
            : (articleModalTarget?.volume.title ?? '正文')
        }
        book={book}
        articleTree={articleTree}
        articlesByKey={articlesByKey}
        onClose={() => setArticleModalTarget(null)}
        onConfirm={(selectedArticles) => {
          if (!articleModalTarget || selectedArticles.length === 0) return;
          runCommand({
            type: 'add_articles',
            volumeId: articleModalTarget.volume.id,
            chapterId: articleModalTarget.chapterId,
            articles: selectedArticles,
          });
          setArticleModalTarget(null);
        }}
      />

      {/* 添加世系弹窗 */}
      <AddLineageModal
        open={Boolean(lineageModalTarget)}
        projectId={projectId}
        lineageTree={lineageTree}
        personsByChart={personsByChart}
        graphIndexByChart={graphIndexByChart}
        onClose={() => setLineageModalTarget(null)}
        onConfirm={(payload) => {
          if (!lineageModalTarget) return;
          runCommand({
            type: 'add_lineage_ref',
            volumeId: lineageModalTarget.id,
            payload,
          });
          setLineageModalTarget(null);
        }}
      />

      {/* 移出确认弹窗 */}
      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title={
          pendingDelete?.isChapter
            ? `移除章节「${pendingDelete.title}」`
            : `移出「${pendingDelete?.title ?? ''}」`
        }
        description={
          pendingDelete?.isChapter
            ? '仅移除本章节分组及其目录编排，不会删除原谱文数据。'
            : '仅从本谱书目录移出，不会删除原谱文或世系数据。'
        }
        confirmLabel={pendingDelete?.isChapter ? '确认移除' : '确认移出'}
        danger
        onConfirm={() => {
          if (pendingDelete) {
            runCommand({ type: 'remove_node', nodeId: pendingDelete.id });
          }
          setPendingDelete(null);
        }}
        onCancel={() => setPendingDelete(null)}
      />
    </aside>
  );
};
