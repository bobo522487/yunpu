import React from 'react';
import {
  AlertTriangle,
  FileText,
  GripVertical,
  Link2,
} from 'lucide-react';
import type { BookArticleAuditIssue } from '../domain/bookArticleAudit';
import {
  isPlaceholderArticleNode,
  type BookCatalogCommand,
} from '../domain/bookCatalog';
import type { CatalogArticleNode, CatalogSectionCode } from '../types';
import { SortableRow } from './CatalogDnd';
import {
  CatalogItemActions,
  CatalogPageBadge,
  CatalogTocToggle,
  InlineEditableText,
} from './CatalogToolbar';

export interface CatalogArticleCardProps {
  sectionCode: CatalogSectionCode;
  node: CatalogArticleNode;
  index: number;
  total: number;
  parentChapterId?: string;
  pageRanges: Record<string, { start: number; end: number }>;
  issue?: BookArticleAuditIssue;
  onCommand: (command: BookCatalogCommand) => void;
  onRequestReplaceArticle: (node: CatalogArticleNode) => void;
  onRequestDelete: (id: string, title: string) => void;
}

export const CatalogArticleCard: React.FC<CatalogArticleCardProps> = ({
  sectionCode,
  node,
  index,
  total,
  parentChapterId,
  pageRanges,
  issue,
  onCommand,
  onRequestReplaceArticle,
  onRequestDelete,
}) => {
  const isPlaceholder = isPlaceholderArticleNode(node);
  const inToc = node.inToc !== false;

  return (
    <SortableRow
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
          <button
            type="button"
            aria-label="拖拽排序"
            title="拖拽调整顺序或拖入章节"
            className="yp-touch-target mt-1 text-muted-foreground/50 hover:text-foreground cursor-grab active:cursor-grabbing shrink-0 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            {...handleProps}
          >
            <GripVertical size={14} />
          </button>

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
                  onCommand({
                    type: 'update_article_ref',
                    nodeId: node.id,
                    updates: {
                      displayTitle: next,
                      sourceArticleId: node.sourceArticleId,
                      sourceTitle: node.sourceTitle,
                    },
                  })
                }
              />
              {isPlaceholder && (
                <span className="px-1.5 py-0.5 rounded bg-amber-500/12 text-amber-700 dark:text-amber-400 text-[12px] font-medium shrink-0">
                  待关联
                </span>
              )}
              <CatalogPageBadge nodeId={node.id} pageRanges={pageRanges} />
            </div>

            {isPlaceholder ? (
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => onRequestReplaceArticle(node)}
                  className="yp-touch-target inline-flex items-center gap-1 h-6 px-2 rounded border border-border bg-card text-[12px] font-medium text-foreground hover:border-primary/50 hover:text-primary transition-colors cursor-pointer"
                >
                  <Link2 size={11} />
                  <span>关联已有谱文</span>
                </button>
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
                {!isPlaceholder && issue && (
                  <span
                    title="原谱文已删除，请替换引用"
                    className="inline-flex items-center gap-0.5 text-[12px] text-amber-600 dark:text-amber-400 shrink-0"
                  >
                    <AlertTriangle size={12} />
                    已删
                  </span>
                )}
              </div>
            )}
          </div>

          <CatalogItemActions
            index={index}
            total={total}
            moveUpLabel="上移条目"
            moveDownLabel="下移条目"
            deleteLabel={`删除 ${node.displayTitle}`}
            deleteTitle="删除"
            extra={
              sectionCode !== 'preface' ? (
                <CatalogTocToggle
                  inToc={inToc}
                  onToggle={() =>
                    onCommand({
                      type: 'update_article_ref',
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
