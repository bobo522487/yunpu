import React, { useMemo, useState } from 'react';
import {
  ChevronsDownUp,
  ChevronsUpDown,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Plus,
} from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Tree } from '../../../components/common/Tree/Tree';
import {
  diffTreeCollapseState,
  diffTreeDirectoryMoves,
} from '../../../components/common/Tree/treePersistence';
import type { FlattenedItem, TreeItem } from '../../../components/common/Tree/types';
import { findItemDeep } from '../../../components/common/Tree/utilities';
import { useActiveProject } from '../../../hooks/useActiveProject';
import { errorMessage } from '../../../lib/api';
import { useArticleStore } from '../../../store/useArticleStore';
import { findFirstArticleId } from '../../articles/articleData';
import { getArticleTemplate } from '../../articles/domain/articleTemplates';
import { updateArticleRequest } from '../../articles/api';
import {
  invalidateArticlesDirectory,
  useArticleActions,
  useProjectArticlesSnapshot,
} from '../../articles/queries';
import type { ArticleMetaInput } from '../../articles/types';
import { ArticleMetaModal } from '../../articles/components/ArticleMetaModal';
import {
  findBooksReferencingArticle,
  formatBookReferenceWarning,
} from '../../books/domain/bookArticleAudit';
import { useBooksQuery } from '../../books/queries';
import ConfirmDialog from '../../dashboard/components/ConfirmDialog';
import { updateFolderRequest } from '../../lineage/api';

interface ArticleModalState {
  open: boolean;
  mode: 'create' | 'edit';
  parentId?: string;
  articleId?: string;
  initialValue?: Partial<ArticleMetaInput>;
}

const EMPTY_COLLAPSED: Record<string, boolean> = {};

export const ArticleTreePanel: React.FC = () => {
  const queryClient = useQueryClient();
  const {
    projectId: activeProjectId,
    project: activeProject,
    articleSeedContext: seedContext,
    canWrite,
  } = useActiveProject();

  const selectedNodeIdByProject = useArticleStore(
    (s) => s.selectedNodeIdByProject,
  );
  const collapsedFolders = useArticleStore(
    (s) => s.collapsedFoldersByProject[activeProjectId] ?? EMPTY_COLLAPSED,
  );
  const selectNode = useArticleStore((s) => s.selectNode);
  const setFolderCollapsed = useArticleStore((s) => s.setFolderCollapsed);
  const setCollapsedFolders = useArticleStore((s) => s.setCollapsedFolders);

  const {
    articleTree: treeItems,
    articlesById,
    foldersById,
    isLoading,
  } = useProjectArticlesSnapshot(activeProjectId);
  const {
    addFolder,
    addArticle,
    updateArticleMeta,
    renameNode,
    duplicateNode,
    removeNode,
  } = useArticleActions(activeProjectId);

  const [actionError, setActionError] = useState<string | null>(null);
  const [modalState, setModalState] = useState<ArticleModalState>({
    open: false,
    mode: 'create',
  });
  const [pendingDelete, setPendingDelete] = useState<{
    id: string;
    title: string;
    description: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const { data: books = [] } = useBooksQuery(canWrite ? activeProjectId : '');

  const activeNodeId =
    selectedNodeIdByProject[activeProjectId] ??
    (findFirstArticleId(treeItems) || String(treeItems[0]?.id || ''));

  const handleSelect = (item: FlattenedItem) => {
    if (item.type === 'folder' && activeNodeId === String(item.id)) {
      setFolderCollapsed(activeProjectId, String(item.id), !item.collapsed);
    }
    selectNode(activeProjectId, String(item.id));
  };

  const handleExpandAllFolders = () => {
    if (!activeProjectId) return;
    setCollapsedFolders(activeProjectId, {});
  };

  const handleCollapseAllFolders = () => {
    if (!activeProjectId) return;
    const next: Record<string, boolean> = {};
    for (const folderId of foldersById.keys()) {
      next[folderId] = true;
    }
    setCollapsedFolders(activeProjectId, next);
  };

  const openCreateModal = (parentId?: string) => {
    setModalState({
      open: true,
      mode: 'create',
      parentId,
      initialValue: {
        title: '',
        subtitle: '',
        author: activeProject?.hallName
          ? `${activeProject.hallName}编委会`
          : '家族编委会',
      },
    });
  };

  const openEditModal = (articleId: string) => {
    const node = findItemDeep(treeItems, articleId);
    const doc = articlesById.get(articleId);
    setModalState({
      open: true,
      mode: 'edit',
      articleId,
      initialValue: {
        title: doc?.title || node?.data?.name || '',
        subtitle: doc?.subtitle || '',
        author: doc?.author || '',
        status: doc?.status,
        privacy: doc?.privacy,
      },
    });
  };

  const handleModalSubmit = async (values: ArticleMetaInput) => {
    setActionError(null);
    try {
      if (modalState.mode === 'create') {
        const template = values.templateId
          ? getArticleTemplate(values.templateId)
          : undefined;
        await addArticle(modalState.parentId, {
          ...values,
          docType: template?.docType ?? values.docType ?? 'custom',
          contentHtml: template
            ? template.buildContent(seedContext)
            : values.contentHtml,
        });
      } else if (modalState.articleId) {
        await updateArticleMeta(modalState.articleId, values);
      }
      setModalState((prev) => ({ ...prev, open: false }));
    } catch (err) {
      setActionError(errorMessage(err));
    }
  };

  const handleTreeChange = async (nextItems: TreeItem[]) => {
    if (!activeProjectId) return;

    const { changed: collapseChanged, nextCollapsed } = diffTreeCollapseState(
      nextItems,
      collapsedFolders,
    );
    if (collapseChanged) {
      setCollapsedFolders(activeProjectId, nextCollapsed);
    }
    if (!canWrite) return;

    const { folderSeqUpdates, leafMoveUpdates } = diffTreeDirectoryMoves(
      nextItems,
      foldersById,
      articlesById,
    );
    const updates: Promise<unknown>[] = [
      ...folderSeqUpdates.map((u) =>
        updateFolderRequest(activeProjectId, u.id, { seq: u.seq }),
      ),
      ...leafMoveUpdates.map((u) =>
        updateArticleRequest(activeProjectId, u.id, {
          folderId: u.folderId,
          seq: u.seq,
          version: u.version,
        }),
      ),
    ];

    if (updates.length > 0) {
      setActionError(null);
      try {
        await Promise.all(updates);
        await invalidateArticlesDirectory(queryClient, activeProjectId);
      } catch (err) {
        setActionError(errorMessage(err));
        await invalidateArticlesDirectory(queryClient, activeProjectId);
      }
    }
  };

  const renderIcon = (item: FlattenedItem) => {
    if (item.type === 'folder') {
      return item.collapsed ? (
        <Folder size={15} className="text-foreground/75" />
      ) : (
        <FolderOpen size={15} className="text-foreground/75" />
      );
    }
    return (
      <FileText
        size={15}
        className="text-muted-foreground group-data-[active=true]:text-primary"
      />
    );
  };

  const folderLabel = useMemo(
    () => (isLoading && treeItems.length === 0 ? '正在加载谱文目录...' : '暂无谱文目录'),
    [isLoading, treeItems.length],
  );

  return (
    <>
      <div
        className="flex-1 min-h-0 flex flex-col overflow-hidden select-none"
        data-testid="article-tree-panel"
      >
        {/* NocoDB-aligned full-width "+ 新建" action dropdown */}
        {canWrite && (
          <div className="px-2.5 pt-2.5 pb-1.5 shrink-0">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  data-testid="article-tree-create-btn"
                  className="flex h-8 w-full cursor-pointer items-center gap-2 rounded-lg border border-border/70 bg-background/80 px-2.5 text-[13px] font-semibold text-foreground transition-colors hover:bg-[var(--surface-hover)] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <Plus size={16} className="shrink-0 text-primary" />
                  <span>新建</span>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-48">
                <DropdownMenuItem
                  onClick={() => openCreateModal()}
                  className="cursor-pointer gap-2 text-[13px]"
                >
                  <FileText size={14} className="text-muted-foreground" />
                  <span>新建谱文</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => {
                    setActionError(null);
                    void addFolder().catch((err) => setActionError(errorMessage(err)));
                  }}
                  className="cursor-pointer gap-2 text-[13px]"
                >
                  <FolderPlus size={14} className="text-muted-foreground" />
                  <span>新建文件夹</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )}

        {actionError && (
          <div className="mx-2.5 mb-2 rounded-md border border-destructive/40 bg-destructive/10 px-2.5 py-1.5 text-[11px] text-destructive">
            {actionError}
          </div>
        )}

        {/* Draggable Tree */}
        <div className={`flex-1 overflow-y-auto px-2 pb-3 ${canWrite ? '' : 'pt-2'}`}>
          {treeItems.length > 0 ? (
            <Tree
              items={treeItems}
              onItemsChange={(next) => {
                void handleTreeChange(next);
              }}
              activeId={activeNodeId}
              onSelect={handleSelect}
              draggable={canWrite}
              onEdit={canWrite ? openEditModal : undefined}
              editLabel="编辑属性"
              canEdit={canWrite ? (item) => item.type === 'article' : undefined}
              onRename={canWrite ? (id, name) => {
                setActionError(null);
                void renameNode(id, name).catch((err) =>
                  setActionError(errorMessage(err)),
                );
              } : undefined}
              onRemove={canWrite ? (id) => {
                setActionError(null);
                if (foldersById.has(id)) {
                  void removeNode(id).catch((err) =>
                    setActionError(errorMessage(err)),
                  );
                  return;
                }
                const title = articlesById.get(id)?.title || '该谱文';
                const warning = formatBookReferenceWarning(
                  findBooksReferencingArticle(id, books),
                );
                setPendingDelete({
                  id,
                  title,
                  description: warning || '删除后不可恢复。',
                });
              } : undefined}
              onAdd={canWrite ? (id) => openCreateModal(id) : undefined}
              onDuplicate={canWrite ? (id) => {
                setActionError(null);
                void duplicateNode(id).catch((err) =>
                  setActionError(errorMessage(err)),
                );
              } : undefined}
              getExtraMenuItems={(item) => {
                if (item.type !== 'folder') return [];
                return [
                  {
                    key: 'expand-all',
                    label: '展开全部',
                    icon: <ChevronsUpDown size={13} className="text-muted-foreground" />,
                    onClick: handleExpandAllFolders,
                  },
                  {
                    key: 'collapse-all',
                    label: '收起全部',
                    icon: <ChevronsDownUp size={13} className="text-muted-foreground" />,
                    onClick: handleCollapseAllFolders,
                  },
                ];
              }}
              renderIcon={renderIcon}
              collapsible
              removable={canWrite}
              indicator
              canHaveChildren={(item) => item.type === 'folder'}
            />
          ) : (
            <div className="px-3 py-8 text-center space-y-2">
              <p className="text-[12px] text-muted-foreground">{folderLabel}</p>
              {!isLoading && canWrite && (
                <button
                  type="button"
                  onClick={() => openCreateModal()}
                  className="text-[12px] font-medium text-primary hover:underline cursor-pointer"
                >
                  + 新建首篇谱文
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {canWrite && (
        <ArticleMetaModal
          open={modalState.open}
          mode={modalState.mode}
          initialValue={modalState.initialValue}
          onClose={() => setModalState((prev) => ({ ...prev, open: false }))}
          onSubmit={(values) => {
            void handleModalSubmit(values);
          }}
        />
      )}

      {canWrite && (
        <ConfirmDialog
          open={Boolean(pendingDelete)}
          title={`删除「${pendingDelete?.title ?? ''}」`}
          description={pendingDelete?.description ?? ''}
          confirmLabel={deleting ? '删除中…' : '确认删除'}
          danger
          pending={deleting}
          onCancel={() => {
            if (!deleting) setPendingDelete(null);
          }}
          onConfirm={() => {
            if (!pendingDelete || deleting) return;
            setDeleting(true);
            void removeNode(pendingDelete.id)
              .catch((err) => setActionError(errorMessage(err)))
              .finally(() => {
                setDeleting(false);
                setPendingDelete(null);
              });
          }}
        />
      )}
    </>
  );
};
