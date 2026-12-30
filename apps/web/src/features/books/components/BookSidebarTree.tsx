import React, { useMemo } from 'react';
import {
  AlertTriangle,
  BookOpen,
  EyeOff,
  FilePlus,
  FileText,
  FolderPlus,
  GitFork,
  LayoutGrid,
  ListOrdered,
  MoreHorizontal,
  Pencil,
  Search,
  Trash2,
} from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  NocoFolderIcon,
  NocoFolderOpenIcon,
} from '@/components/icons/nocodb-tree-icons';
import { Tree } from '@/components/common/Tree/Tree';
import type { FlattenedItem, TreeItem } from '@/components/common/Tree/types';
import type { ArticleDocument } from '../../articles/types';
import type { BookArticleAuditIssue, BookLineageAuditIssue } from '../domain/bookArticleAudit';
import type { BookCatalogCommand } from '../domain/bookCatalog';
import {
  buildBookSidebarTreeItems,
  canBookSidebarItemDrag,
  diffBookSidebarTreeMove,
  getBookSidebarNodeData,
  validateBookSidebarParent,
} from '../domain/bookSidebarTreeModel';
import type { ClassifiedBookFixedParts } from '../domain/bookStructureBlueprint';
import { matchesChecklistItemKey } from '../domain/bookWorkspaceSelection';
import type {
  BookRecord,
  CatalogChapterNode,
  CatalogVolume,
  FixedBookPageKey,
} from '../types';

export interface BookSidebarTreeProps {
  book: BookRecord;
  volumes: readonly CatalogVolume[];
  fixedParts: ClassifiedBookFixedParts;
  hasTocFixedPage: boolean;
  tocHidden?: boolean;
  hasIndexFixedPage: boolean;
  collapsedFolders: Record<string, boolean>;
  onToggleFolderCollapse: (folderId: string) => void;
  onExpandAllFolders: () => void;
  onCollapseAllFolders: () => void;
  activeItemKey: string | null;
  pageRanges: Record<string, { start: number; end: number }>;
  physicalPageRanges?: Record<string, { start: number; end: number }>;
  articlesByKey: Record<string, ArticleDocument>;
  lineageNameById: ReadonlyMap<string, string>;
  issueByArticleId: ReadonlyMap<string, BookArticleAuditIssue>;
  lineageIssueByNodeId: ReadonlyMap<string, BookLineageAuditIssue>;
  onSelectChecklistKey: (key: string, physicalPage?: number) => void;
  onDispatchCommand: (command: BookCatalogCommand) => void;
  onOpenAddArticle: (volume: CatalogVolume, chapter?: CatalogChapterNode) => void;
  onOpenAddLineage: (volume: CatalogVolume) => void;
  onRequestAddCanvasPage?: (volumeId: string) => void;
  onRequestDeleteNode: (target: {
    id: string;
    title: string;
    isChapter?: boolean;
  }) => void;
  onRemoveFixedPage: (pageKey: FixedBookPageKey) => void;
}

/**
 * 谱书编辑态侧边栏内部页面树（ADR-0209）：
 * 与世系、谱文共用同一套 `components/common/Tree/Tree.tsx` 原语，
 * 统一 28px 行高、13px 字号、NocoFolderIcon 无左置箭头、24px 缩进、悬停操作与阴影块拖拽。
 */
export const BookSidebarTree: React.FC<BookSidebarTreeProps> = ({
  volumes,
  fixedParts,
  hasTocFixedPage,
  tocHidden = false,
  hasIndexFixedPage,
  collapsedFolders,
  onToggleFolderCollapse,
  onExpandAllFolders: _onExpandAllFolders,
  onCollapseAllFolders: _onCollapseAllFolders,
  activeItemKey,
  pageRanges,
  physicalPageRanges,
  articlesByKey,
  lineageNameById,
  issueByArticleId,
  lineageIssueByNodeId,
  onSelectChecklistKey,
  onDispatchCommand,
  onOpenAddArticle,
  onOpenAddLineage,
  onRequestAddCanvasPage: _onRequestAddCanvasPage,
  onRequestDeleteNode,
  onRemoveFixedPage,
}) => {
  const volumeById = useMemo(
    () => new Map(volumes.map((v) => [v.id, v])),
    [volumes],
  );

  const chapterById = useMemo(() => {
    const map = new Map<string, { volume: CatalogVolume; chapter: CatalogChapterNode }>();
    for (const volume of volumes) {
      for (const item of volume.items) {
        if (item.nodeType === 'chapter') {
          map.set(item.id, { volume, chapter: item });
        }
      }
    }
    return map;
  }, [volumes]);

  const treeItems = useMemo(
    () =>
      buildBookSidebarTreeItems({
        volumes,
        fixedParts,
        hasTocFixedPage,
        tocHidden,
        hasIndexFixedPage,
        collapsedFolders,
        pageRanges,
        physicalPageRanges,
        articlesByKey,
        lineageNameById,
        issueByArticleId,
        lineageIssueByNodeId,
      }),
    [
      volumes,
      fixedParts,
      hasTocFixedPage,
      tocHidden,
      hasIndexFixedPage,
      collapsedFolders,
      pageRanges,
      physicalPageRanges,
      articlesByKey,
      lineageNameById,
      issueByArticleId,
      lineageIssueByNodeId,
    ],
  );

  const resolvedActiveItemId = useMemo(() => {
    if (!activeItemKey) return null;
    const findMatch = (nodes: readonly TreeItem[]): string | null => {
      for (const node of nodes) {
        const idStr = String(node.id);
        if (matchesChecklistItemKey(idStr, activeItemKey)) {
          return idStr;
        }
        if (node.children?.length) {
          const childMatch = findMatch(node.children);
          if (childMatch) return childMatch;
        }
      }
      return null;
    };
    return findMatch(treeItems) ?? activeItemKey;
  }, [treeItems, activeItemKey]);

  const handleTreeChange = (nextItems: TreeItem[]) => {
    const command = diffBookSidebarTreeMove(treeItems, nextItems);
    if (command) {
      onDispatchCommand(command);
    }
  };

  const handleSelect = (item: FlattenedItem) => {
    const data = getBookSidebarNodeData(item);
    if (!data) return;
    if (
      data.kind === 'binding_folder' ||
      data.kind === 'volume_folder' ||
      data.kind === 'chapter_folder'
    ) {
      return;
    }
    onSelectChecklistKey(String(item.id), data.physicalPage);
  };

  const handleRename = (id: string, nextName: string) => {
    const trimmed = nextName.trim();
    if (!trimmed) return;
    if (id.startsWith('chapter:')) {
      const parts = id.split(':');
      const chapterId = parts[2];
      if (chapterId) {
        onDispatchCommand({
          type: 'rename_chapter',
          chapterId,
          title: trimmed,
        });
      }
      return;
    }
    if (id.startsWith('node:')) {
      const nodeId = id.slice('node:'.length);
      const findNodeType = (nodes: readonly TreeItem[]): string | undefined => {
        for (const n of nodes) {
          if (String(n.id) === id) {
            return getBookSidebarNodeData(n as FlattenedItem)?.leafNodeType;
          }
          if (n.children?.length) {
            const found = findNodeType(n.children);
            if (found) return found;
          }
        }
        return undefined;
      };
      const leafType = findNodeType(treeItems);
      if (leafType === 'canvas_page') {
        onDispatchCommand({
          type: 'update_canvas_page',
          nodeId,
          updates: { displayTitle: trimmed },
        });
      } else if (leafType === 'lineage') {
        onDispatchCommand({
          type: 'update_lineage_ref',
          nodeId,
          updates: { totalTitle: trimmed },
        });
      } else {
        onDispatchCommand({
          type: 'update_article_ref',
          nodeId,
          updates: { displayTitle: trimmed },
        });
      }
    }
  };

  const handleAdd = (id: string) => {
    if (id.startsWith('vol:')) {
      const vol = volumeById.get(id.slice('vol:'.length));
      if (vol) onOpenAddArticle(vol);
      return;
    }
    if (id.startsWith('chapter:')) {
      const chapterId = id.split(':')[2];
      const entry = chapterId ? chapterById.get(chapterId) : undefined;
      if (entry) onOpenAddArticle(entry.volume, entry.chapter);
    }
  };

  const renderIcon = (item: FlattenedItem) => {
    const data = getBookSidebarNodeData(item);
    if (!data) return <FileText size={15} />;

    if (
      data.kind === 'binding_folder' ||
      data.kind === 'volume_folder' ||
      data.kind === 'chapter_folder'
    ) {
      return item.collapsed ? (
        <NocoFolderIcon size={16} tinted />
      ) : (
        <NocoFolderOpenIcon size={16} tinted />
      );
    }

    if (data.kind === 'fixed_page') {
      if (data.fixedPageKey === 'toc') {
        return (
          <ListOrdered
            size={15}
            className={data.isHiddenFixed ? 'opacity-45' : undefined}
          />
        );
      }
      if (data.fixedPageKey === 'index') return <Search size={15} />;
      return <BookOpen size={15} />;
    }

    if (data.leafNodeType === 'lineage') return <GitFork size={15} />;
    if (data.leafNodeType === 'canvas_page') return <LayoutGrid size={15} />;
    return <FileText size={15} />;
  };

  const renderTrailing = (item: FlattenedItem) => {
    const data = getBookSidebarNodeData(item);
    if (!data) return null;
    if (
      data.kind === 'binding_folder' ||
      data.kind === 'volume_folder' ||
      data.kind === 'chapter_folder'
    ) {
      return null;
    }
    const showTocHiddenIcon =
      data.fixedPageKey === 'toc' && Boolean(data.isHiddenFixed);
    if (!data.hasIssue && !data.pageRangeLabel && !showTocHiddenIcon) return null;

    return (
      <>
        {data.hasIssue && (
          <span title={data.issueTooltip || '引用异常'} className="text-amber-600">
            <AlertTriangle size={13} aria-hidden="true" />
          </span>
        )}
        {showTocHiddenIcon && (
          <span
            title="已设置为无目录"
            data-testid="book-sidebar-toc-hidden-icon"
            className="inline-flex items-center text-muted-foreground/75"
          >
            <EyeOff size={13} aria-label="无目录" />
          </span>
        )}
        {!showTocHiddenIcon && data.pageRangeLabel && (
          <span className="text-[12px] font-mono tabular-nums text-muted-foreground/75">
            {data.pageRangeLabel}
          </span>
        )}
      </>
    );
  };

  return (
    <div data-testid="book-sidebar-unified-tree" className="py-0.5">
      <Tree
        items={treeItems}
        onItemsChange={handleTreeChange}
        activeId={resolvedActiveItemId}
        onCollapse={onToggleFolderCollapse}
        onSelect={handleSelect}
        onRename={handleRename}
        onAdd={handleAdd}
        collapsible
        indicator
        draggable
        canDragItem={canBookSidebarItemDrag}
        canHaveChildren={(item) => item.type === 'folder'}
        canAdd={(item) =>
          item.type === 'folder' &&
          getBookSidebarNodeData(item)?.kind !== 'binding_folder'
        }
        validateParent={validateBookSidebarParent}
        getRowTestId={(item) => getBookSidebarNodeData(item)?.testId}
        renderIcon={renderIcon}
        renderTrailing={renderTrailing}
        hideTrailingOnHover
        renderActions={(item, helpers) => {
          const data = getBookSidebarNodeData(item);
          if (!data) return null;
          const startEditing = helpers?.startEditing;

          const iconBtnClass =
            'yp-touch-target flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-black/5 hover:text-foreground dark:hover:bg-white/10 transition-colors';
          const dangerBtnClass =
            'yp-touch-target flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors';

          if (data.kind === 'binding_folder') {
            if (!data.fixedPageKey) return null;
            const fpKey = data.fixedPageKey;
            return (
              <>
                <button
                  type="button"
                  aria-label="移出本册"
                  title="移出本册"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemoveFixedPage(fpKey);
                  }}
                  className={dangerBtnClass}
                >
                  <Trash2 size={13} aria-hidden="true" />
                </button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      aria-label="更多操作"
                      title="更多操作"
                      className={iconBtnClass}
                    >
                      <MoreHorizontal size={15} aria-hidden="true" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-40">
                    <DropdownMenuItem
                      variant="destructive"
                      onClick={() => onRemoveFixedPage(fpKey)}
                      className="cursor-pointer gap-2 text-[13px]"
                    >
                      <Trash2 size={14} />
                      <span>移出本册</span>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </>
            );
          }

          if (data.kind === 'volume_folder' && data.volumeId) {
            const vol = volumeById.get(data.volumeId);
            if (!vol) return null;
            return (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label="更多操作"
                    title="更多操作"
                    className={iconBtnClass}
                  >
                    <MoreHorizontal size={15} aria-hidden="true" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-44">
                  <DropdownMenuItem
                    onClick={() => onOpenAddArticle(vol)}
                    className="cursor-pointer gap-2 text-[13px]"
                  >
                    <FilePlus size={14} className="text-muted-foreground" />
                    <span>添加谱文</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => onOpenAddLineage(vol)}
                    className="cursor-pointer gap-2 text-[13px]"
                  >
                    <GitFork size={14} className="text-muted-foreground" />
                    <span>添加世系</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() =>
                      onDispatchCommand({
                        type: 'add_chapter',
                        volumeId: vol.id,
                        title: '新建章节',
                      })
                    }
                    className="cursor-pointer gap-2 text-[13px]"
                  >
                    <FolderPlus size={14} className="text-muted-foreground" />
                    <span>添加文件夹</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            );
          }

          if (data.kind === 'chapter_folder' && data.chapterId) {
            const chapterId = data.chapterId;
            return (
              <>
                <button
                  type="button"
                  aria-label="移除章节"
                  title="移除章节"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRequestDeleteNode({
                      id: chapterId,
                      title: data.name,
                      isChapter: true,
                    });
                  }}
                  className={dangerBtnClass}
                >
                  <Trash2 size={13} aria-hidden="true" />
                </button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      aria-label="更多操作"
                      title="更多操作"
                      className={iconBtnClass}
                    >
                      <MoreHorizontal size={15} aria-hidden="true" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-40">
                    {startEditing && (
                      <DropdownMenuItem
                        onClick={startEditing}
                        className="cursor-pointer gap-2 text-[13px]"
                      >
                        <Pencil size={14} className="text-muted-foreground" />
                        <span>重命名</span>
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem
                      variant="destructive"
                      onClick={() =>
                        onRequestDeleteNode({
                          id: chapterId,
                          title: data.name,
                          isChapter: true,
                        })
                      }
                      className="cursor-pointer gap-2 text-[13px]"
                    >
                      <Trash2 size={14} />
                      <span>移除章节</span>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </>
            );
          }

          if (data.kind === 'fixed_page' && data.fixedPageKey) {
            const fpKey = data.fixedPageKey;
            return (
              <>
                <button
                  type="button"
                  aria-label="移出本册"
                  title="移出本册"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemoveFixedPage(fpKey);
                  }}
                  className={dangerBtnClass}
                >
                  <Trash2 size={13} aria-hidden="true" />
                </button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      aria-label="更多操作"
                      title="更多操作"
                      className={iconBtnClass}
                    >
                      <MoreHorizontal size={15} aria-hidden="true" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-40">
                    <DropdownMenuItem
                      variant="destructive"
                      onClick={() => onRemoveFixedPage(fpKey)}
                      className="cursor-pointer gap-2 text-[13px]"
                    >
                      <Trash2 size={14} />
                      <span>移出本册</span>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </>
            );
          }

          if (data.kind === 'content_node' && data.sourceNodeId) {
            const sourceNodeId = data.sourceNodeId;
            return (
              <>
                <button
                  type="button"
                  aria-label="移出本册"
                  title="移出本册"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRequestDeleteNode({
                      id: sourceNodeId,
                      title: data.name,
                    });
                  }}
                  className={dangerBtnClass}
                >
                  <Trash2 size={13} aria-hidden="true" />
                </button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      aria-label="更多操作"
                      title="更多操作"
                      className={iconBtnClass}
                    >
                      <MoreHorizontal size={15} aria-hidden="true" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-40">
                    {startEditing && (
                      <DropdownMenuItem
                        onClick={startEditing}
                        className="cursor-pointer gap-2 text-[13px]"
                      >
                        <Pencil size={14} className="text-muted-foreground" />
                        <span>重命名</span>
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem
                      variant="destructive"
                      onClick={() =>
                        onRequestDeleteNode({
                          id: sourceNodeId,
                          title: data.name,
                        })
                      }
                      className="cursor-pointer gap-2 text-[13px]"
                    >
                      <Trash2 size={14} />
                      <span>移出本册</span>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </>
            );
          }

          return null;
        }}
      />
    </div>
  );
};
