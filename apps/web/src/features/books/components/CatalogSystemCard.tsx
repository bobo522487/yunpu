import React from 'react';
import { GripVertical, Sparkles } from 'lucide-react';
import { SYSTEM_NODE_META, type BookCatalogCommand } from '../domain/bookCatalog';
import type { CatalogSectionCode, CatalogSystemNode } from '../types';
import { SortableRow } from './CatalogDnd';
import {
  CatalogItemActions,
  CatalogPageBadge,
  CatalogTocToggle,
  InlineEditableText,
} from './CatalogToolbar';

export interface CatalogSystemCardProps {
  sectionCode: CatalogSectionCode;
  node: CatalogSystemNode;
  index: number;
  total: number;
  parentChapterId?: string;
  pageRanges: Record<string, { start: number; end: number }>;
  generationWords: string[];
  onCommand: (command: BookCatalogCommand) => void;
  onRequestDelete: (id: string, title: string) => void;
}

export const CatalogSystemCard: React.FC<CatalogSystemCardProps> = ({
  sectionCode,
  node,
  index,
  total,
  parentChapterId,
  pageRanges,
  generationWords,
  onCommand,
  onRequestDelete,
}) => {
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
          <button
            type="button"
            aria-label="拖拽排序"
            title="拖拽调整顺序或拖入章节"
            className="yp-touch-target mt-1 text-muted-foreground/50 hover:text-foreground cursor-grab active:cursor-grabbing shrink-0 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            {...handleProps}
          >
            <GripVertical size={14} />
          </button>

          <div className="mt-0.5 w-6 h-6 rounded-md bg-emerald-500/12 border border-emerald-500/25 flex items-center justify-center text-emerald-700 dark:text-emerald-400 shrink-0">
            <Sparkles size={13} />
          </div>

          <div className="flex-1 min-w-0 space-y-1">
            <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
              <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-[12px] font-semibold shrink-0">
                {meta.badgeLabel}
              </span>
              <InlineEditableText
                value={node.displayTitle}
                onCommit={(next) =>
                  onCommand({
                    type: 'update_system_node',
                    nodeId: node.id,
                    updates: { displayTitle: next },
                  })
                }
              />
              <CatalogPageBadge nodeId={node.id} pageRanges={pageRanges} />
            </div>
            <p className="text-[12px] text-muted-foreground truncate">
              {liveHint}
            </p>
          </div>

          <CatalogItemActions
            index={index}
            total={total}
            moveUpLabel="上移活数据块"
            moveDownLabel="下移活数据块"
            deleteLabel={`删除 ${node.displayTitle}`}
            deleteTitle="删除"
            extra={
              sectionCode !== 'preface' ? (
                <CatalogTocToggle
                  inToc={inToc}
                  onToggle={() =>
                    onCommand({
                      type: 'update_system_node',
                      nodeId: node.id,
                      updates: { inToc: !inToc },
                    })
                  }
                />
              ) : null
            }
            onMoveUp={() =>
              onCommand({
                type: 'move_node',
                sectionCode,
                parentChapterId,
                nodeId: node.id,
                direction: 'up',
              })
            }
            onMoveDown={() =>
              onCommand({
                type: 'move_node',
                sectionCode,
                parentChapterId,
                nodeId: node.id,
                direction: 'down',
              })
            }
            onDelete={() => onRequestDelete(node.id, node.displayTitle)}
          />
        </div>
      )}
    </SortableRow>
  );
};
