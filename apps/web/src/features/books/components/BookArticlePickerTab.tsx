import { Input } from '@/components/ui/input';
import React, { useDeferredValue, useMemo } from 'react';
import {
  Check,
  FileText,
  Folder,
  FolderOpen,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { Tree } from '../../../components/common/Tree/Tree';
import type { FlattenedItem, TreeItem } from '../../../components/common/Tree/types';
import type { ArticleDocument } from '../../articles/types';
import {
  applyArticleFolderCollapsed,
  setCollapsedFolder,
  toggleCollapsedFolder,
} from '../domain/articlePickerCollapse';
import { collectReferencedArticleIds } from '../domain/bookCatalog';
import type { BookRecord } from '../types';

function collectFolderArticles(
  items: TreeItem[] | undefined,
  resolveDoc: (id: string) => ArticleDocument | undefined,
  acc: Array<{ sourceArticleId: string; sourceTitle: string }> = [],
): Array<{ sourceArticleId: string; sourceTitle: string }> {
  if (!items) return acc;
  for (const item of items) {
    if (item.type === 'folder') {
      collectFolderArticles(item.children, resolveDoc, acc);
    } else {
      const id = String(item.id);
      const doc = resolveDoc(id);
      const title = doc?.title ?? String(item.data?.name ?? '未命名谱文');
      acc.push({ sourceArticleId: id, sourceTitle: title });
    }
  }
  return acc;
}

function filterArticleTree(
  items: TreeItem[],
  keyword: string,
  resolveDoc: (id: string) => ArticleDocument | undefined,
): TreeItem[] {
  const kw = keyword.trim().toLowerCase();
  if (!kw) return items;
  const out: TreeItem[] = [];
  for (const item of items) {
    if (item.type === 'folder') {
      const folderName = String(item.data?.name ?? '').toLowerCase();
      if (folderName.includes(kw)) {
        out.push(item);
      } else {
        const filteredChildren = filterArticleTree(
          item.children ?? [],
          keyword,
          resolveDoc,
        );
        if (filteredChildren.length > 0) {
          out.push({ ...item, children: filteredChildren });
        }
      }
    } else {
      const id = String(item.id);
      const title = (
        resolveDoc(id)?.title ?? String(item.data?.name ?? '')
      ).toLowerCase();
      if (title.includes(kw)) {
        out.push(item);
      }
    }
  }
  return out;
}

export interface BookArticlePickerTabProps {
  projectId: string;
  book: BookRecord;
  articleTree?: TreeItem[];
  articlesByKey: Record<string, ArticleDocument>;
  isReplacingArticle: boolean;
  actionLabel: string;
  articleKeyword: string;
  onArticleKeywordChange: (value: string) => void;
  collapsedArticleFolders: Record<string, boolean>;
  onCollapsedArticleFoldersChange: React.Dispatch<
    React.SetStateAction<Record<string, boolean>>
  >;
  onPickArticle: (article: {
    sourceArticleId: string;
    sourceTitle: string;
  }) => void;
  onPickArticleFolder?: (payload: {
    folderId: string;
    folderName: string;
    articles: Array<{ sourceArticleId: string; sourceTitle: string }>;
  }) => void;
}

export const BookArticlePickerTab: React.FC<BookArticlePickerTabProps> = ({
  projectId,
  book,
  articleTree,
  articlesByKey,
  isReplacingArticle,
  actionLabel,
  articleKeyword,
  onArticleKeywordChange,
  collapsedArticleFolders,
  onCollapsedArticleFoldersChange,
  onPickArticle,
  onPickArticleFolder,
}) => {
  const deferredArticleKeyword = useDeferredValue(articleKeyword);

  const referencedArticleIds = useMemo(
    () => collectReferencedArticleIds(book.sections),
    [book.sections],
  );

  const projectArticles = useMemo(() => {
    const prefix = `${projectId}::`;
    const list: ArticleDocument[] = [];
    for (const [key, doc] of Object.entries(articlesByKey)) {
      if (key.startsWith(prefix) || !key.includes('::')) {
        list.push(doc);
      }
    }
    const kw = deferredArticleKeyword.trim().toLowerCase();
    return list
      .filter((doc) => !kw || doc.title.toLowerCase().includes(kw))
      .sort((a, b) => a.title.localeCompare(b.title, 'zh-CN'));
  }, [articlesByKey, projectId, deferredArticleKeyword]);

  const resolveArticleDoc = useMemo(() => {
    const prefix = `${projectId}::`;
    return (articleId: string): ArticleDocument | undefined =>
      articlesByKey[`${prefix}${articleId}`] ?? articlesByKey[articleId];
  }, [articlesByKey, projectId]);

  const effectiveArticleTree = useMemo(() => {
    const isSearching = deferredArticleKeyword.trim().length > 0;
    if (articleTree && articleTree.length > 0) {
      const filtered = filterArticleTree(
        articleTree,
        deferredArticleKeyword,
        resolveArticleDoc,
      );
      return applyArticleFolderCollapsed(
        filtered,
        collapsedArticleFolders,
        isSearching,
      );
    }
    return projectArticles.map<TreeItem>((doc) => ({
      id: doc.id,
      type: 'article',
      children: [],
      data: { name: doc.title },
    }));
  }, [
    articleTree,
    deferredArticleKeyword,
    resolveArticleDoc,
    projectArticles,
    collapsedArticleFolders,
  ]);

  const renderArticleTreeIcon = (item: FlattenedItem) => {
    if (item.type === 'folder') {
      return item.collapsed ? (
        <Folder size={15} className="text-primary/85" />
      ) : (
        <FolderOpen size={15} className="text-primary/85" />
      );
    }
    return <FileText size={14} className="text-primary/80" />;
  };

  const toggleArticleFolder = (folderId: string) => {
    const isSearching = deferredArticleKeyword.trim().length > 0;
    onCollapsedArticleFoldersChange((prev) =>
      isSearching
        ? setCollapsedFolder(prev, folderId, true)
        : toggleCollapsedFolder(prev, folderId),
    );
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <div className="p-3 border-b border-border/70 shrink-0">
        <div className="relative">
          <Search
            size={13}
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="text"
            value={articleKeyword}
            onChange={(e) => onArticleKeywordChange(e.target.value)}
            placeholder="搜索谱文或文件夹"
            aria-label="搜索谱文或文件夹"
            className="yp-touch-target w-full h-8 pl-7 pr-7 rounded-md border border-border bg-background text-[12px] text-foreground placeholder:text-muted-foreground/75 focus:outline-none focus:border-primary/60 focus:ring-2 focus:ring-primary/15 transition-colors"
          />
          {articleKeyword && (
            <button
              type="button"
              onClick={() => onArticleKeywordChange('')}
              aria-label="清空谱文搜索"
              className="yp-touch-target absolute right-2 top-1/2 -translate-y-1/2 inline-flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X size={12} />
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-1.5 py-2">
        {effectiveArticleTree.length === 0 ? (
          <div className="py-12 text-center text-[12px] text-muted-foreground">
            {deferredArticleKeyword.trim()
              ? '未找到匹配的谱文或文件夹'
              : '当前家族暂无谱文，可先前往「谱文」模块撰写'}
          </div>
        ) : (
          <Tree
            items={effectiveArticleTree}
            onItemsChange={() => {
              /* 折叠由 onCollapse 拥有；选择器只读，不回写整树 */
            }}
            onCollapse={(id) => toggleArticleFolder(id)}
            onSelect={(item) => {
              if (item.type === 'folder') {
                toggleArticleFolder(String(item.id));
              }
            }}
            draggable={false}
            collapsible
            canHaveChildren={(item) => item.type === 'folder'}
            renderIcon={renderArticleTreeIcon}
            alwaysShowActions
            renderActions={(item) => {
              const id = String(item.id);
              if (item.type === 'folder') {
                const folderName = String(item.data?.name ?? '未命名文件夹');
                const folderArticles = collectFolderArticles(
                  item.children,
                  resolveArticleDoc,
                );
                const canAddFolder =
                  !isReplacingArticle && Boolean(onPickArticleFolder);
                return (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[12px] text-muted-foreground tabular-nums">
                      {folderArticles.length} 篇
                    </span>
                    {canAddFolder && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onPickArticleFolder?.({
                            folderId: id,
                            folderName,
                            articles: folderArticles,
                          });
                        }}
                        title="作为编章加入当前分节，并带入夹内全部谱文"
                        className="yp-touch-target h-6 px-2 rounded text-[12px] font-medium text-primary bg-primary/10 hover:bg-primary hover:text-primary-foreground transition-colors cursor-pointer shrink-0 inline-flex items-center gap-0.5"
                      >
                        <Plus size={11} />
                        <span>整夹</span>
                      </button>
                    )}
                  </div>
                );
              }

              const doc = resolveArticleDoc(id);
              const title =
                doc?.title ?? String(item.data?.name ?? '未命名谱文');
              const isReferenced = referencedArticleIds.has(id);
              return (
                <div className="flex items-center gap-1.5 shrink-0">
                  {isReferenced && (
                    <span
                      title="已入册"
                      className="inline-flex items-center gap-0.5 text-[12px] text-emerald-600 dark:text-emerald-400 shrink-0"
                    >
                      <Check size={10} />
                      <span>已入册</span>
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onPickArticle({
                        sourceArticleId: id,
                        sourceTitle: title,
                      });
                    }}
                    className="yp-touch-target h-6 px-2 rounded text-[12px] font-medium text-primary bg-primary/10 hover:bg-primary hover:text-primary-foreground transition-colors cursor-pointer shrink-0 inline-flex items-center gap-0.5"
                  >
                    <Plus size={11} />
                    <span>{actionLabel}</span>
                  </button>
                </div>
              );
            }}
          />
        )}
      </div>
    </div>
  );
};
