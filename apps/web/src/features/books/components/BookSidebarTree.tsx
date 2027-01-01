import React, { useMemo } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Eye,
  EyeOff,
  FilePlus,
  FileText,
  FolderPlus,
  GitFork,
  LayoutGrid,
  ListOrdered,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  NocoFolderIcon,
  NocoFolderOpenIcon,
} from '@/components/icons/nocodb-tree-icons';
import { Tree } from '@/components/common/Tree/Tree';
import type { FlattenedItem, TreeItem } from '@/components/common/Tree/types';
import type { ArticleDocument } from '../../articles/types';
import type {
  BookArticleAuditIssue,
  BookLineageAuditIssue,
} from '../domain/bookArticleAudit';
import {
  FIXED_SUB_PAGES_BY_GROUP,
  FIXED_SUB_PAGE_LABELS,
  isFixedSubPageEnabled,
  type BookCatalogCommand,
} from '../domain/bookCatalog';
import {
  buildBookSidebarTreeItems,
  canBookSidebarItemDrag,
  diffBookSidebarTreeMove,
  getBookSidebarNodeData,
  validateBookSidebarParent,
  type BookSidebarTreeNodeData,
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
    isVolume?: boolean;
  }) => void;
  onRemoveFixedPage: (pageKey: FixedBookPageKey) => void;
}

/**
 * 谱书侧边栏通用目录树（ADR-0209 / ADR-0236）：
 * - 与世系、谱文共用同一套 `components/common/Tree/Tree.tsx` 原语；
 * - 支持所有节点（固定文件夹、固定页/子页、顶层文件夹、二级文件夹、内容页）统一改名、移除与不计目录开关；
 * - 行内不裸露删除按钮，避免误触；容器悬停显示 `+` 与 `...`，叶子悬停显示 `...`。
 */
export const BookSidebarTree: React.FC<BookSidebarTreeProps> = ({
  book,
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
    const map = new Map<
      string,
      { volume: CatalogVolume; chapter: CatalogChapterNode }
    >();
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
        sections: book.sections,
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
      book.sections,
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

  const findTreeNodeData = (
    nodes: readonly TreeItem[],
    targetId: string,
  ): BookSidebarTreeNodeData | null => {
    for (const n of nodes) {
      if (String(n.id) === targetId) {
        return getBookSidebarNodeData(n);
      }
      if (n.children?.length) {
        const found = findTreeNodeData(n.children, targetId);
        if (found) return found;
      }
    }
    return null;
  };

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
    if (id.startsWith('folder:')) {
      onDispatchCommand({
        type: 'rename_fixed_node',
        key: id,
        label: trimmed,
      });
      return;
    }
    if (id === 'binding:toc' || id === 'binding:index') {
      onDispatchCommand({
        type: 'rename_fixed_node',
        key: id,
        label: trimmed,
      });
      return;
    }
    if (id.startsWith('binding:')) {
      const nodeData = findTreeNodeData(treeItems, id);
      const fixedKey = nodeData?.fixedNodeKey ?? nodeData?.subPageKey;
      if (fixedKey) {
        onDispatchCommand({
          type: 'rename_fixed_node',
          key: fixedKey,
          label: trimmed,
        });
      }
      return;
    }
    if (id.startsWith('vol:')) {
      const volumeId = id.slice('vol:'.length);
      if (volumeId) {
        onDispatchCommand({
          type: 'rename_volume',
          volumeId,
          title: trimmed,
        });
      }
      return;
    }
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
      const leafType = findTreeNodeData(treeItems, id)?.leafNodeType;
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

    if (data.kind === 'binding_folder') {
      return null;
    }

    if (data.kind === 'volume_folder' || data.kind === 'chapter_folder') {
      if (data.inToc === false) {
        return (
          <span
            title="不计入目录"
            data-testid={`book-sidebar-not-in-toc-${String(item.id)}`}
            className="inline-flex items-center text-muted-foreground/65"
          >
            <EyeOff size={13} aria-label="不计入目录" />
          </span>
        );
      }
      return null;
    }

    const showTocHiddenIcon =
      data.fixedPageKey === 'toc' && Boolean(data.isHiddenFixed);
    const showNotInTocIcon =
      !showTocHiddenIcon &&
      data.inToc === false &&
      (data.kind === 'content_node' || data.fixedPageKey === 'index');

    if (
      !data.hasIssue &&
      !data.pageRangeLabel &&
      !showTocHiddenIcon &&
      !showNotInTocIcon
    ) {
      return null;
    }

    return (
      <>
        {data.hasIssue && (
          <span
            title={data.issueTooltip || '引用异常'}
            className="text-amber-600"
          >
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
        {showNotInTocIcon && (
          <span
            title="不计入目录"
            data-testid={`book-sidebar-not-in-toc-${String(item.id)}`}
            className="inline-flex items-center text-muted-foreground/65"
          >
            <EyeOff size={13} aria-label="不计入目录" />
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
        collapsible
        indicator
        draggable
        canDragItem={canBookSidebarItemDrag}
        canHaveChildren={(item) => item.type === 'folder'}
        canAdd={() => false}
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

          if (data.kind === 'binding_folder') {
            if (!data.fixedPageKey) return null;
            const fpKey = data.fixedPageKey;
            const groupSubPages =
              fpKey === 'cover' ||
              fpKey === 'title_page' ||
              fpKey === 'back_cover'
                ? FIXED_SUB_PAGES_BY_GROUP[fpKey]
                : [];
            const missingSubPages = groupSubPages.filter(
              (subKey) => !isFixedSubPageEnabled(book.sections, subKey),
            );
            return (
              <>
                {missingSubPages.length > 0 && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        type="button"
                        aria-label="添加固定页"
                        title="添加固定页"
                        className={iconBtnClass}
                      >
                        <Plus size={15} aria-hidden="true" />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" className="w-44">
                      {missingSubPages.map((subKey) => (
                        <DropdownMenuItem
                          key={subKey}
                          onClick={() =>
                            onDispatchCommand({
                              type: 'add_fixed_sub_page',
                              subPageKey: subKey,
                            })
                          }
                          className="cursor-pointer gap-2 text-[13px]"
                        >
                          <BookOpen
                            size={14}
                            className="text-muted-foreground"
                          />
                          <span>恢复 {FIXED_SUB_PAGE_LABELS[subKey]}</span>
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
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
                    <DropdownMenuSeparator />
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
            const currentlyInToc = data.inToc !== false;
            return (
              <>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      aria-label="添加内容"
                      title="添加内容"
                      className={iconBtnClass}
                    >
                      <Plus size={15} aria-hidden="true" />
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
                          title: '新建文件夹',
                        })
                      }
                      className="cursor-pointer gap-2 text-[13px]"
                    >
                      <FolderPlus size={14} className="text-muted-foreground" />
                      <span>添加子文件夹</span>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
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
                      onClick={() =>
                        onDispatchCommand({
                          type: 'update_volume_meta',
                          volumeId: vol.id,
                          inToc: !currentlyInToc,
                        })
                      }
                      className="cursor-pointer gap-2 text-[13px]"
                    >
                      {currentlyInToc ? (
                        <EyeOff size={14} className="text-muted-foreground" />
                      ) : (
                        <Eye size={14} className="text-muted-foreground" />
                      )}
                      <span>{currentlyInToc ? '不计入目录' : '计入目录'}</span>
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      variant="destructive"
                      onClick={() =>
                        onRequestDeleteNode({
                          id: vol.id,
                          title: data.name,
                          isVolume: true,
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

          if (data.kind === 'chapter_folder' && data.chapterId) {
            const chapterId = data.chapterId;
            const entry = chapterById.get(chapterId);
            const currentlyInToc = data.inToc !== false;
            return (
              <>
                {entry && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        type="button"
                        aria-label="添加内容"
                        title="添加内容"
                        className={iconBtnClass}
                      >
                        <Plus size={15} aria-hidden="true" />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" className="w-40">
                      <DropdownMenuItem
                        onClick={() =>
                          onOpenAddArticle(entry.volume, entry.chapter)
                        }
                        className="cursor-pointer gap-2 text-[13px]"
                      >
                        <FilePlus size={14} className="text-muted-foreground" />
                        <span>添加谱文</span>
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => onOpenAddLineage(entry.volume)}
                        className="cursor-pointer gap-2 text-[13px]"
                      >
                        <GitFork size={14} className="text-muted-foreground" />
                        <span>添加世系</span>
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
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
                      onClick={() =>
                        onDispatchCommand({
                          type: 'update_chapter_meta',
                          chapterId,
                          inToc: !currentlyInToc,
                        })
                      }
                      className="cursor-pointer gap-2 text-[13px]"
                    >
                      {currentlyInToc ? (
                        <EyeOff size={14} className="text-muted-foreground" />
                      ) : (
                        <Eye size={14} className="text-muted-foreground" />
                      )}
                      <span>{currentlyInToc ? '不计入目录' : '计入目录'}</span>
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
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
                      <span>移除文件夹</span>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </>
            );
          }

          if (data.kind === 'fixed_page' && data.fixedPageKey) {
            const fpKey = data.fixedPageKey;
            const subPageKey = data.subPageKey;
            const isIndexPage = fpKey === 'index' && !subPageKey;
            const currentlyInToc = data.inToc !== false;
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
                  {startEditing && (
                    <DropdownMenuItem
                      onClick={startEditing}
                      className="cursor-pointer gap-2 text-[13px]"
                    >
                      <Pencil size={14} className="text-muted-foreground" />
                      <span>重命名</span>
                    </DropdownMenuItem>
                  )}
                  {isIndexPage && (
                    <DropdownMenuItem
                      onClick={() =>
                        onDispatchCommand({
                          type: 'set_fixed_in_toc',
                          key: 'binding:index',
                          inToc: !currentlyInToc,
                        })
                      }
                      className="cursor-pointer gap-2 text-[13px]"
                    >
                      {currentlyInToc ? (
                        <EyeOff size={14} className="text-muted-foreground" />
                      ) : (
                        <Eye size={14} className="text-muted-foreground" />
                      )}
                      <span>{currentlyInToc ? '不计入目录' : '计入目录'}</span>
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    variant="destructive"
                    onClick={() => {
                      if (subPageKey) {
                        onDispatchCommand({
                          type: 'remove_fixed_sub_page',
                          subPageKey,
                        });
                      } else {
                        onRemoveFixedPage(fpKey);
                      }
                    }}
                    className="cursor-pointer gap-2 text-[13px]"
                  >
                    <Trash2 size={14} />
                    <span>移出本册</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            );
          }

          if (data.kind === 'content_node' && data.sourceNodeId) {
            const sourceNodeId = data.sourceNodeId;
            const currentlyInToc = data.inToc !== false;
            const handleToggleInToc = () => {
              if (data.leafNodeType === 'canvas_page') {
                onDispatchCommand({
                  type: 'update_canvas_page',
                  nodeId: sourceNodeId,
                  updates: { inToc: !currentlyInToc },
                });
              } else if (data.leafNodeType === 'lineage') {
                onDispatchCommand({
                  type: 'update_lineage_ref',
                  nodeId: sourceNodeId,
                  updates: { inToc: !currentlyInToc },
                });
              } else {
                onDispatchCommand({
                  type: 'update_article_ref',
                  nodeId: sourceNodeId,
                  updates: { inToc: !currentlyInToc },
                });
              }
            };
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
                    onClick={handleToggleInToc}
                    className="cursor-pointer gap-2 text-[13px]"
                  >
                    {currentlyInToc ? (
                      <EyeOff size={14} className="text-muted-foreground" />
                    ) : (
                      <Eye size={14} className="text-muted-foreground" />
                    )}
                    <span>{currentlyInToc ? '不计入目录' : '计入目录'}</span>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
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
            );
          }

          return null;
        }}
      />
    </div>
  );
};
