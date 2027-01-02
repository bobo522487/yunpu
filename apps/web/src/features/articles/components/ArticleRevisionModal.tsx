import React, { useEffect, useMemo, useState } from 'react';
import { BookmarkPlus, History, RotateCcw, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { ModalShell } from '@/components/ui/modal';
import { useAuthStore } from '../../auth/useAuthStore';
import { useArticleActions, useArticleRevisionsQuery } from '../queries';
import {
  diffArticleParagraphs,
  type ArticleBlockDiff,
} from '../domain/articleDiff';
import type { ArticleDocument, ArticleRevision } from '../types';

const EMPTY_REVISIONS: ArticleRevision[] = [];

type RevisionFilter = 'all' | 'manual';

export interface ArticleRevisionModalProps {
  open: boolean;
  onClose: () => void;
  projectId: string;
  article: ArticleDocument;
  readOnly?: boolean;
  onFlushPendingSave?: () => void;
}

export const ArticleRevisionModal: React.FC<ArticleRevisionModalProps> = ({
  open,
  onClose,
  projectId,
  article,
  readOnly = false,
  onFlushPendingSave,
}) => {
  const { data: revisions = EMPTY_REVISIONS } = useArticleRevisionsQuery(
    projectId,
    article.id,
    open,
  );
  const { recordRevision, restoreRevision } = useArticleActions(projectId);

  const [filter, setFilter] = useState<RevisionFilter>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);

  const visibleRevisions = useMemo(() => {
    const ordered = [...revisions].reverse();
    if (filter === 'manual') {
      return ordered.filter((r) => (r.kind ?? 'manual') === 'manual');
    }
    return ordered;
  }, [revisions, filter]);

  useEffect(() => {
    if (!open) return;
    if (
      selectedId &&
      visibleRevisions.some((item) => item.id === selectedId)
    ) {
      return;
    }
    setSelectedId(visibleRevisions[0]?.id ?? null);
  }, [open, visibleRevisions, selectedId]);

  const selected = useMemo(
    () => visibleRevisions.find((r) => r.id === selectedId) ?? null,
    [visibleRevisions, selectedId],
  );

  const diff = useMemo(() => {
    if (!selected?.contentJson || !article.contentJson) return [];
    return diffArticleParagraphs(selected.contentJson, article.contentJson);
  }, [selected, article.contentJson]);

  const handleRecordManual = async () => {
    if (readOnly || recording) return;
    setRecording(true);
    try {
      onFlushPendingSave?.();
      const authorName =
        useAuthStore.getState().user?.name || '家族编委会';
      await recordRevision(article.id, '手动记入修订', authorName);
      toast.success('已记入手动修订快照');
    } catch {
      toast.error('记入修订失败，请稍后重试');
    } finally {
      setRecording(false);
    }
  };

  const handleRestore = () => {
    if (!selected || readOnly) return;
    onFlushPendingSave?.();
    const authorName =
      useAuthStore.getState().user?.name || '家族编委会';
    void restoreRevision(article.id, selected.id, authorName);
    onClose();
  };

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      size="2xl"
      zIndexClass="z-[96]"
      ariaLabelledBy="articleRevisionModalTitle"
      data-testid="article-revision-modal"
    >
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-border shrink-0 gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <h3
            id="articleRevisionModalTitle"
            className="text-[15px] font-semibold text-foreground flex items-center gap-2 shrink-0"
          >
            <History size={16} className="text-primary shrink-0" />
            修订历史
          </h3>
          <div
            role="tablist"
            aria-label="修订筛选"
            className="inline-flex items-center rounded-md border border-border bg-muted/40 p-0.5 text-[11.5px]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'all'}
              onClick={() => setFilter('all')}
              className={`rounded px-2 py-0.5 transition-colors cursor-pointer ${
                filter === 'all'
                  ? 'bg-background text-foreground shadow-xs font-medium'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              全部版本
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'manual'}
              onClick={() => setFilter('manual')}
              className={`rounded px-2 py-0.5 transition-colors cursor-pointer ${
                filter === 'manual'
                  ? 'bg-background text-foreground shadow-xs font-medium'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              仅看手动修订
            </button>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {!readOnly && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={recording}
              className="h-7 gap-1.5 text-[12px]"
              onClick={() => void handleRecordManual()}
            >
              <BookmarkPlus size={13} />
              {recording ? '记入中…' : '记入手动修订'}
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-7 w-7 rounded-full"
            onClick={onClose}
            aria-label="关闭"
          >
            <X size={15} />
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-[260px_1fr] min-h-[360px] max-h-[70vh]">
        <aside className="border-b md:border-b-0 md:border-r border-border overflow-y-auto p-2 space-y-1">
          {visibleRevisions.length === 0 ? (
            <p className="text-[12px] text-muted-foreground px-2 py-4">
              {filter === 'manual' ? '尚无手动修订记录' : '尚无修订记录'}
            </p>
          ) : (
            visibleRevisions.map((rev) => {
              const isAuto = rev.kind === 'auto';
              return (
                <button
                  key={rev.id}
                  type="button"
                  onClick={() => setSelectedId(rev.id)}
                  className={`w-full text-left rounded-lg px-3 py-2 transition-colors cursor-pointer ${
                    rev.id === selectedId
                      ? 'bg-primary/10 border border-primary/25'
                      : 'hover:bg-muted/60 border border-transparent'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[12px] font-medium text-foreground truncate">
                      {rev.summary || `版本 ${rev.version}`}
                    </p>
                    <span
                      className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                        isAuto
                          ? 'bg-muted text-muted-foreground'
                          : 'bg-primary/12 text-primary'
                      }`}
                    >
                      {isAuto ? '自动快照' : '手动修订'}
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-0.5 truncate">
                    {rev.createdAt} · {rev.authorName}
                  </p>
                </button>
              );
            })
          )}
        </aside>

        <div className="flex flex-col min-h-0 overflow-hidden">
          {!selected ? (
            <div className="flex items-center justify-center p-8 text-[13px] text-muted-foreground flex-1">
              请选择一条修订
            </div>
          ) : (
            <>
              <div className="px-4 py-3 border-b border-border shrink-0 flex items-center justify-between gap-3">
                <p className="text-[12px] text-muted-foreground min-w-0 truncate">
                  对比版本 {selected.version}（
                  {selected.kind === 'auto' ? '自动快照' : '手动修订'}
                  ）与当前正文（删除红 / 新增绿）
                </p>
                {!readOnly && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="shrink-0 h-8 gap-1.5"
                    onClick={handleRestore}
                  >
                    <RotateCcw size={13} />
                    回滚到此版本
                  </Button>
                )}
              </div>
              <div className="flex-1 overflow-y-auto p-4 space-y-2">
                {diff.length === 0 ? (
                  <p className="text-[12px] text-muted-foreground">
                    段落内容无差异
                  </p>
                ) : (
                  diff.map((item, index) => (
                    <DiffLine key={`${index}-${item.kind}`} item={item} />
                  ))
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </ModalShell>
  );
};

function DiffLine({ item }: { item: ArticleBlockDiff }) {
  if (item.kind === 'same') {
    return (
      <p className="text-[13px] text-foreground/80 leading-relaxed whitespace-pre-wrap">
        {item.text || '（空段）'}
      </p>
    );
  }
  const colorClass =
    item.kind === 'removed'
      ? 'text-red-600 dark:text-red-400 bg-red-500/10'
      : 'text-emerald-700 dark:text-emerald-400 bg-emerald-500/10';
  const prefix = item.kind === 'removed' ? '−' : '+';
  return (
    <p
      className={`text-[13px] leading-relaxed whitespace-pre-wrap rounded px-2 py-1 ${colorClass}`}
    >
      <span className="font-mono text-[11px] mr-1.5 opacity-70">{prefix}</span>
      {item.text || '（空段）'}
    </p>
  );
}