import React from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  FolderOpen,
  FolderPlus,
  GripVertical,
  Trash2,
} from 'lucide-react';
import type { LineageGraphIndex } from '../../lineage/domain/lineageGraphIndex';
import type { BookArticleAuditIssue } from '../domain/bookArticleAudit';
import {
  isPlaceholderArticleNode,
  type BookCatalogCommand,
} from '../domain/bookCatalog';
import type {
  CatalogArticleNode,
  CatalogChapterNode,
  CatalogLeafNode,
  CatalogLineageNode,
  CatalogNode,
  CatalogVolume,
} from '../types';
import { CatalogArticleCard } from './CatalogArticleCard';
import {
  DroppableContainer,
  SortableContext,
  SortableRow,
  verticalListSortingStrategy,
} from './CatalogDnd';
import { CatalogLineageCard } from './CatalogLineageCard';
import { CatalogSystemCard } from './CatalogSystemCard';
import {
  CatalogPageBadge,
  CatalogTocToggle,
  InlineEditableText,
} from './CatalogToolbar';

export interface CatalogSectionProps {
  projectId: string;
  volume: CatalogVolume;
  volumeIndex: number;
  volumeTotal: number;
  isActive: boolean;
  pageRanges: Record<string, { start: number; end: number }>;
  generationWords: string[];
  graphIndexByChart: Record<string, LineageGraphIndex>;
  issueByArticleId: Map<string, BookArticleAuditIssue>;
  onSelectVolume: (volumeId: string) => void;
  onCommand: (command: BookCatalogCommand) => void;
  onRequestReplaceArticle: (node: CatalogArticleNode) => void;
  onRequestPickLineageStart: (node: CatalogLineageNode) => void;
  onRequestPickLineageEnd: (node: CatalogLineageNode) => void;
  onOpenSettings: (node: CatalogLineageNode) => void;
  onRequestDelete: (id: string, title: string) => void;
  onRequestDeleteVolume: (volume: CatalogVolume) => void;
}

export const CatalogSection: React.FC<CatalogSectionProps> = ({
  projectId,
  volume,
  volumeIndex,
  volumeTotal,
  isActive,
  pageRanges,
  generationWords,
  graphIndexByChart,
  issueByArticleId,
  onSelectVolume,
  onCommand,
  onRequestReplaceArticle,
  onRequestPickLineageStart,
  onRequestPickLineageEnd,
  onOpenSettings,
  onRequestDelete,
  onRequestDeleteVolume,
}) => {
  const volumeId = volume.id;
  const sectionItems = volume.items;
  const isCollapsed = Boolean(volume.collapsed);
  const itemIds = sectionItems.map((n) => n.id);

  const renderLeafNode = (
    node: CatalogLeafNode,
    index: number,
    total: number,
    parentChapterId?: string,
  ) => {
    if (node.nodeType === 'article') {
      const isPlaceholder = isPlaceholderArticleNode(node);
      return (
        <CatalogArticleCard
          key={node.id}
          volumeId={volumeId}
          node={node}
          index={index}
          total={total}
          parentChapterId={parentChapterId}
          pageRanges={pageRanges}
          issue={
            isPlaceholder
              ? undefined
              : issueByArticleId.get(node.sourceArticleId)
          }
          onCommand={onCommand}
          onRequestReplaceArticle={onRequestReplaceArticle}
          onRequestDelete={onRequestDelete}
        />
      );
    }
    if (node.nodeType === 'system') {
      return (
        <CatalogSystemCard
          key={node.id}
          volumeId={volumeId}
          node={node}
          index={index}
          total={total}
          parentChapterId={parentChapterId}
          pageRanges={pageRanges}
          generationWords={generationWords}
          onCommand={onCommand}
          onRequestDelete={onRequestDelete}
        />
      );
    }
    return (
      <CatalogLineageCard
        key={node.id}
        projectId={projectId}
        volumeId={volumeId}
        node={node}
        index={index}
        total={total}
        parentChapterId={parentChapterId}
        pageRanges={pageRanges}
        graphIndexByChart={graphIndexByChart}
        onCommand={onCommand}
        onRequestPickLineageStart={onRequestPickLineageStart}
        onRequestPickLineageEnd={onRequestPickLineageEnd}
        onOpenSettings={onOpenSettings}
        onRequestDelete={onRequestDelete}
      />
    );
  };

  const renderNode = (node: CatalogNode, index: number, total: number) => {
    if (node.nodeType !== 'chapter') {
      return renderLeafNode(node, index, total);
    }
    const ch = node as CatalogChapterNode;
    const chCollapsed = Boolean(ch.collapsed);
    const chInToc = ch.inToc !== false;
    const childIds = ch.children.map((c) => c.id);

    return (
      <SortableRow
        key={ch.id}
        id={ch.id}
        data={{
          volumeId,
          nodeType: 'chapter',
          index,
        }}
      >
        {(handleProps) => (
          <div className="rounded-lg border border-border/85 bg-card/80 overflow-hidden">
            <div className="px-3 py-2 bg-[var(--surface-subtle)]/75 border-b border-border/50 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                <button
                  type="button"
                  aria-label="拖拽章节"
                  title="拖拽调整章节顺序"
                  className="yp-touch-target text-muted-foreground/50 hover:text-foreground cursor-grab active:cursor-grabbing shrink-0 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  {...handleProps}
                >
                  <GripVertical size={14} />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onCommand({
                      type: 'toggle_chapter_collapsed',
                      volumeId,
                      chapterId: ch.id,
                    })
                  }
                  aria-label={chCollapsed ? '展开章节' : '折叠章节'}
                  className="yp-touch-target text-muted-foreground hover:text-foreground cursor-pointer shrink-0 inline-flex items-center justify-center rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
                  onCommit={(next) =>
                    onCommand({
                      type: 'rename_chapter',
                      chapterId: ch.id,
                      title: next,
                    })
                  }
                />
                <span className="text-[12px] text-muted-foreground font-normal tabular-nums shrink-0">
                  ({ch.children.length})
                </span>
                <CatalogPageBadge nodeId={ch.id} pageRanges={pageRanges} />
              </div>

              <div className="flex items-center gap-0.5 shrink-0">
                <CatalogTocToggle
                  inToc={chInToc}
                  onToggle={() =>
                    onCommand({
                      type: 'update_chapter_meta',
                      chapterId: ch.id,
                      inToc: !chInToc,
                    })
                  }
                />
                <button
                  type="button"
                  disabled={index === 0}
                  onClick={() =>
                    onCommand({
                      type: 'move_node',
                      volumeId,
                      parentChapterId: undefined,
                      nodeId: ch.id,
                      direction: 'up',
                    })
                  }
                  title="上移章节"
                  aria-label="上移章节"
                  className="yp-touch-target w-6 h-6 rounded flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-background disabled:opacity-30 disabled:pointer-events-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <ArrowUp size={13} />
                </button>
                <button
                  type="button"
                  disabled={index === total - 1}
                  onClick={() =>
                    onCommand({
                      type: 'move_node',
                      volumeId,
                      parentChapterId: undefined,
                      nodeId: ch.id,
                      direction: 'down',
                    })
                  }
                  title="下移章节"
                  aria-label="下移章节"
                  className="yp-touch-target w-6 h-6 rounded flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-background disabled:opacity-30 disabled:pointer-events-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <ArrowDown size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => onRequestDelete(ch.id, ch.title)}
                  title={
                    ch.children.length > 0
                      ? '请先移出章内条目后再删除'
                      : '删除空章节'
                  }
                  aria-label={`删除章节 ${ch.title}`}
                  className="yp-touch-target w-6 h-6 rounded flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            </div>

            {!chCollapsed && (
              <DroppableContainer
                id={`chapter::${volumeId}::${ch.id}`}
                data={{ kind: 'chapter', volumeId, chapterId: ch.id }}
                className="p-2.5 space-y-2"
              >
                <SortableContext
                  items={childIds}
                  strategy={verticalListSortingStrategy}
                >
                  {ch.children.length === 0 ? (
                    <div className="rounded-md border border-dashed border-border/75 py-3 px-3 text-center text-[12px] text-muted-foreground">
                      拖拽条目至此章
                    </div>
                  ) : (
                    ch.children.map((child, cIdx) =>
                      renderLeafNode(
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
  };

  return (
    <section
      onClick={() => onSelectVolume(volumeId)}
      className={`rounded-xl border bg-card transition-colors ${
        isActive
          ? 'border-primary/45 ring-1 ring-primary/15 shadow-2xs'
          : 'border-border/80 hover:border-border'
      }`}
    >
      {/* 分卷标题栏 */}
      <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-border/60">
        <div className="flex items-center gap-2 min-w-0 flex-wrap">
          <div
            onClick={(e) => {
              e.stopPropagation();
              onSelectVolume(volumeId);
            }}
            className={isActive ? 'text-primary' : 'text-foreground'}
          >
            <InlineEditableText
              value={volume.title}
              onCommit={(next) =>
                onCommand({
                  type: 'rename_volume',
                  volumeId,
                  title: next,
                })
              }
            />
          </div>
          <span className="text-[12px] text-muted-foreground tabular-nums">
            {sectionItems.length} 项
          </span>
          <CatalogPageBadge nodeId={volumeId} pageRanges={pageRanges} />
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelectVolume(volumeId);
              onCommand({
                type: 'add_chapter',
                volumeId,
                title: '新建编章',
              });
            }}
            className="yp-touch-target inline-flex items-center gap-1 px-2 h-6 rounded-md border border-border/80 bg-background text-[12px] font-medium text-muted-foreground hover:text-primary hover:border-primary/45 transition-colors cursor-pointer"
          >
            <FolderPlus size={12} />
            <span>新建章</span>
          </button>

          <button
            type="button"
            disabled={volumeIndex === 0}
            onClick={(e) => { e.stopPropagation(); onCommand({ type: 'reorder_volume', volumeId, direction: 'up' }); }}
            title="上移分卷"
            aria-label={`上移 ${volume.title}`}
            className="yp-touch-target w-6 h-6 rounded flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-background disabled:opacity-30 disabled:pointer-events-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ArrowUp size={13} />
          </button>
          <button
            type="button"
            disabled={volumeIndex === volumeTotal - 1}
            onClick={(e) => { e.stopPropagation(); onCommand({ type: 'reorder_volume', volumeId, direction: 'down' }); }}
            title="下移分卷"
            aria-label={`下移 ${volume.title}`}
            className="yp-touch-target w-6 h-6 rounded flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-background disabled:opacity-30 disabled:pointer-events-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ArrowDown size={13} />
          </button>
          <button
            type="button"
            disabled={volumeTotal <= 1}
            onClick={(e) => { e.stopPropagation(); onRequestDeleteVolume(volume); }}
            title={volumeTotal <= 1 ? '至少保留一卷' : '删除分卷'}
            aria-label={`删除 ${volume.title}`}
            className="yp-touch-target w-6 h-6 rounded flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 disabled:opacity-30 disabled:pointer-events-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Trash2 size={12} />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onCommand({
                type: 'toggle_volume_collapsed',
                volumeId,
              });
            }}
            className="yp-touch-target inline-flex items-center gap-1 ml-1 text-[12px] text-muted-foreground hover:text-foreground transition-colors cursor-pointer shrink-0 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
          id={`section::${volumeId}`}
          data={{ kind: 'section', volumeId }}
          className="p-3.5 space-y-2.5"
        >
          <SortableContext
            items={itemIds}
            strategy={verticalListSortingStrategy}
          >
            {sectionItems.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border/80 bg-[var(--surface-subtle)]/40 py-5 px-4 text-center text-[12px] text-muted-foreground">
                暂无条目，可从右侧加入谱文或谱系
              </div>
            ) : (
              sectionItems.map((node, idx) =>
                renderNode(node, idx, sectionItems.length),
              )
            )}
          </SortableContext>
        </DroppableContainer>
      )}
    </section>
  );
};
