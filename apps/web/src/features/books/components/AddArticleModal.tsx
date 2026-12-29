import React, { useMemo, useState } from 'react';
import { Link } from '@tanstack/react-router';
import {
  ArrowUpRight,
  Check,
  FileText,
  FolderOpen,
  Search,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ModalFooter, ModalHeader, ModalShell } from '@/components/ui/modal';
import type { TreeItem } from '../../../components/common/Tree/types';
import type { ArticleDocument } from '../../articles/types';
import { collectReferencedArticleIds } from '../domain/bookCatalog';
import type { BookRecord } from '../types';

export interface SelectedBookArticle {
  sourceArticleId: string;
  sourceTitle: string;
}

export interface AddArticleModalProps {
  open: boolean;
  projectId: string;
  book: BookRecord;
  targetSectionTitle: string;
  articleTree?: TreeItem[];
  articlesByKey: Record<string, ArticleDocument>;
  onClose: () => void;
  onConfirm: (articles: SelectedBookArticle[]) => void;
}

interface ArticleGroup {
  id: string;
  name: string;
  articles: SelectedBookArticle[];
}

function collectFolderArticles(
  items: TreeItem[] | undefined,
  resolveDoc: (id: string) => ArticleDocument | undefined,
  acc: SelectedBookArticle[] = [],
): SelectedBookArticle[] {
  if (!items) return acc;
  for (const item of items) {
    if (item.type === 'folder') {
      collectFolderArticles(item.children, resolveDoc, acc);
    } else {
      const id = String(item.id);
      const title =
        resolveDoc(id)?.title ?? String(item.data?.name ?? '未命名谱文');
      acc.push({ sourceArticleId: id, sourceTitle: title });
    }
  }
  return acc;
}

/**
 * 添加谱文弹窗（ADR-0108 / ADR-0196）：按文件夹分组多选谱文，支持搜索、整夹全选与直达谱文库新建。
 */
export const AddArticleModal: React.FC<AddArticleModalProps> = ({
  open,
  projectId,
  book,
  targetSectionTitle,
  articleTree,
  articlesByKey,
  onClose,
  onConfirm,
}) => {
  const [keyword, setKeyword] = useState('');
  const [selectedMap, setSelectedMap] = useState<
    Record<string, SelectedBookArticle>
  >({});

  const handleClose = () => {
    setKeyword('');
    setSelectedMap({});
    onClose();
  };

  const resolveDoc = useMemo(() => {
    const prefix = `${projectId}::`;
    return (id: string) => articlesByKey[`${prefix}${id}`] ?? articlesByKey[id];
  }, [articlesByKey, projectId]);

  const referencedIds = useMemo(
    () => collectReferencedArticleIds(book.sections),
    [book.sections],
  );

  const groups = useMemo<ArticleGroup[]>(() => {
    const result: ArticleGroup[] = [];
    const rootArticles: SelectedBookArticle[] = [];

    if (articleTree && articleTree.length > 0) {
      for (const item of articleTree) {
        if (item.type === 'folder') {
          const arts = collectFolderArticles(item.children, resolveDoc);
          if (arts.length > 0) {
            result.push({
              id: String(item.id),
              name: String(item.data?.name ?? '未命名文件夹'),
              articles: arts,
            });
          }
        } else {
          const id = String(item.id);
          rootArticles.push({
            sourceArticleId: id,
            sourceTitle:
              resolveDoc(id)?.title ?? String(item.data?.name ?? '未命名谱文'),
          });
        }
      }
      if (rootArticles.length > 0) {
        result.unshift({
          id: '__ungrouped__',
          name: '未分组谱文',
          articles: rootArticles,
        });
      }
      return result;
    }

    const prefix = `${projectId}::`;
    const flat: SelectedBookArticle[] = [];
    for (const [key, doc] of Object.entries(articlesByKey)) {
      if (key.startsWith(prefix) || !key.includes('::')) {
        flat.push({ sourceArticleId: doc.id, sourceTitle: doc.title });
      }
    }
    flat.sort((a, b) => a.sourceTitle.localeCompare(b.sourceTitle, 'zh-CN'));
    if (flat.length > 0) {
      result.push({ id: '__all__', name: '全部谱文', articles: flat });
    }
    return result;
  }, [articleTree, articlesByKey, projectId, resolveDoc]);

  const filteredGroups = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    if (!kw) return groups;
    const out: ArticleGroup[] = [];
    for (const group of groups) {
      if (group.name.toLowerCase().includes(kw)) {
        out.push(group);
        continue;
      }
      const matched = group.articles.filter((a) =>
        a.sourceTitle.toLowerCase().includes(kw),
      );
      if (matched.length > 0) {
        out.push({ ...group, articles: matched });
      }
    }
    return out;
  }, [groups, keyword]);

  const selectedList = Object.values(selectedMap);

  const toggleArticle = (art: SelectedBookArticle) => {
    if (referencedIds.has(art.sourceArticleId)) return;
    setSelectedMap((prev) => {
      if (prev[art.sourceArticleId]) {
        const next = { ...prev };
        delete next[art.sourceArticleId];
        return next;
      }
      return { ...prev, [art.sourceArticleId]: art };
    });
  };

  const toggleGroup = (group: ArticleGroup) => {
    const selectable = group.articles.filter(
      (a) => !referencedIds.has(a.sourceArticleId),
    );
    if (selectable.length === 0) return;
    const allSelected = selectable.every(
      (a) => Boolean(selectedMap[a.sourceArticleId]),
    );
    setSelectedMap((prev) => {
      const next = { ...prev };
      for (const a of selectable) {
        if (allSelected) {
          delete next[a.sourceArticleId];
        } else {
          next[a.sourceArticleId] = a;
        }
      }
      return next;
    });
  };

  const handleSubmit = () => {
    const nextSelected = selectedList.filter(
      (a) => !referencedIds.has(a.sourceArticleId),
    );
    if (nextSelected.length === 0) return;
    onConfirm(nextSelected);
    handleClose();
  };

  return (
    <ModalShell
      open={open}
      onClose={handleClose}
      size="lg"
      zIndexClass="z-[95]"
      ariaLabel={`添加谱文至${targetSectionTitle}`}
      className="max-h-[85vh] flex flex-col"
    >
      <ModalHeader
        title={`添加谱文 · ${targetSectionTitle}`}
        onClose={handleClose}
      />

      <div className="px-5 py-3 border-b border-border/70 shrink-0">
        <div className="relative">
          <Search
            size={14}
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="text"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="搜索谱文"
            aria-label="搜索谱文"
            data-modal-autofocus="true"
            className="yp-touch-target h-9 pl-8 pr-8 text-[13px]"
          />
          {keyword && (
            <button
              type="button"
              onClick={() => setKeyword('')}
              aria-label="清空搜索"
              className="yp-touch-target absolute right-2 top-1/2 -translate-y-1/2 inline-flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X size={13} />
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-5 py-3 space-y-3 max-h-[52vh]">
        {filteredGroups.length === 0 ? (
          <div className="py-12 text-center space-y-2.5 text-[13px] text-muted-foreground">
            <p>
              {keyword.trim()
                ? '未找到匹配的谱文或文件夹'
                : '当前家族暂无谱文，可先前往谱文库撰写'}
            </p>
            {!keyword.trim() && (
              <Link
                to="/projects/$projectId/articles"
                params={{ projectId }}
                search={{ fromBook: book.id }}
                onClick={handleClose}
                className="inline-flex items-center gap-1 text-[12px] font-medium text-primary hover:underline"
              >
                <span>前往谱文库新建</span>
                <ArrowUpRight size={13} aria-hidden />
              </Link>
            )}
          </div>
        ) : (
          filteredGroups.map((group) => {
            const selectableArticles = group.articles.filter(
              (a) => !referencedIds.has(a.sourceArticleId),
            );
            const selectedCount = selectableArticles.filter(
              (a) => Boolean(selectedMap[a.sourceArticleId]),
            ).length;
            const allSelected =
              selectableArticles.length > 0 &&
              selectedCount === selectableArticles.length;
            const groupDisabled = selectableArticles.length === 0;

            return (
              <div
                key={group.id}
                className="rounded-lg border border-border/80 bg-[var(--surface-subtle)]/50 overflow-hidden"
              >
                <div className="px-3 py-2 bg-[var(--surface-subtle)] border-b border-border/60 flex items-center justify-between gap-2">
                  <label
                    className={`inline-flex items-center gap-2 text-[13px] font-medium text-foreground select-none min-w-0 ${
                      groupDisabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={allSelected}
                      disabled={groupDisabled}
                      onChange={() => toggleGroup(group)}
                      className="h-4 w-4 accent-primary cursor-pointer disabled:cursor-not-allowed shrink-0"
                    />
                    <FolderOpen
                      size={14}
                      className="text-primary/85 shrink-0"
                    />
                    <span className="truncate">{group.name}</span>
                  </label>
                  <span className="text-[12px] text-muted-foreground tabular-nums shrink-0">
                    {selectedCount > 0
                      ? `已选 ${selectedCount}/${selectableArticles.length}`
                      : `${group.articles.length} 篇`}
                  </span>
                </div>

                <div className="divide-y divide-border/50">
                  {group.articles.map((art) => {
                    const inBook = referencedIds.has(art.sourceArticleId);
                    const checked = !inBook && Boolean(selectedMap[art.sourceArticleId]);
                    return (
                      <label
                        key={art.sourceArticleId}
                        aria-disabled={inBook || undefined}
                        className={`flex items-center justify-between gap-2 px-3 py-2 text-[13px] transition-colors ${
                          inBook
                            ? 'cursor-not-allowed opacity-60 text-muted-foreground'
                            : checked
                              ? 'cursor-pointer bg-primary/[0.06] text-foreground'
                              : 'cursor-pointer hover:bg-[var(--surface-hover)]/60 text-foreground'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={inBook}
                            onChange={() => toggleArticle(art)}
                            className="h-4 w-4 accent-primary cursor-pointer disabled:cursor-not-allowed shrink-0"
                          />
                          <FileText
                            size={13}
                            className="text-muted-foreground shrink-0"
                          />
                          <span className="truncate">{art.sourceTitle}</span>
                        </div>
                        {inBook && (
                          <span className="inline-flex items-center gap-0.5 text-[12px] text-emerald-600 dark:text-emerald-400 shrink-0">
                            <Check size={11} />
                            <span>已入册</span>
                          </span>
                        )}
                      </label>
                    );
                  })}
                </div>
              </div>
            );
          })
        )}
      </div>

      <ModalFooter className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-[12px] text-muted-foreground tabular-nums shrink-0">
            已选 {selectedList.length} 篇谱文
          </span>
          <Link
            to="/projects/$projectId/articles"
            params={{ projectId }}
            search={{ fromBook: book.id }}
            onClick={handleClose}
            data-testid="add-article-create-link"
            className="inline-flex items-center gap-0.5 text-[12px] font-medium text-primary hover:underline truncate"
          >
            <span>新建谱文并去写作</span>
            <ArrowUpRight size={12} aria-hidden />
          </Link>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleClose}
            className="yp-touch-target h-8 px-3 text-[12px]"
          >
            取消
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={selectedList.length === 0}
            onClick={handleSubmit}
            className="yp-touch-target h-8 px-3.5 text-[12px]"
          >
            添加至谱书
          </Button>
        </div>
      </ModalFooter>
    </ModalShell>
  );
};
