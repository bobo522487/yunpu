import React, { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { FileText } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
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
import { SidebarCreateButton } from '@/components/layout/sidebar-create-button';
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
import {
  FolderMoreMenuContent,
  LeafMoreMenuContent,
} from './TreeNodeMoreMenu';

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
    isFolder?: boolean;
    articleCount?: number;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const { data: books = [] } = useBooksQuery(canWrite ? activeProjectId : '');

  const rawSelectedId = selectedNodeIdByProject[activeProjectId];
  const activeNodeId =
    rawSelectedId && articlesById.has(rawSelectedId)
      ? rawSelectedId
      : findFirstArticleId(treeItems) || '';

  const folderOptions = useMemo(
    () =>
      Array.from(foldersById.values())
        .sort((a, b) => a.seq - b.seq)
        .map((folder) => ({ id: folder.id, name: folder.name })),
    [foldersById],
  );

  const handleSelect = (item: FlattenedItem) => {
    if (item.type === 'folder') return;
    selectNode(activeProjectId, String(item.id));
  };

  const handleToggleFolderCollapse = (folderId: string) => {
    if (!activeProjectId) return;
    setFolderCollapsed(activeProjectId, folderId, !collapsedFolders[folderId]);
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

  const handleMoveArticleToFolder = async (
    articleId: string,
    targetFolderId: string | null,
  ) => {
    if (!activeProjectId) return;
    const doc = articlesById.get(articleId);
    if (!doc || (doc.folderId ?? null) === targetFolderId) return;
    setActionError(null);
    try {
      const siblingCount = Array.from(articlesById.values()).filter(
        (item) => (item.folderId ?? null) === targetFolderId,
      ).length;
      await updateArticleRequest(activeProjectId, articleId, {
        folderId: targetFolderId,
        seq: siblingCount,
        version: doc.version,
      });
      if (targetFolderId) {
        setFolderCollapsed(activeProjectId, targetFolderId, false);
      }
      await invalidateArticlesDirectory(queryClient, activeProjectId);
    } catch (err) {
      setActionError(errorMessage(err));
    }
  };

  const handleCreateFolderAndMoveArticle = async (articleId: string) => {
    if (!activeProjectId) return;
    const doc = articlesById.get(articleId);
    if (!doc) return;
    setActionError(null);
    try {
      const newFolderId = await addFolder();
      if (!newFolderId) return;
      await updateArticleRequest(activeProjectId, articleId, {
        folderId: newFolderId,
        seq: 0,
        version: doc.version,
      });
      setFolderCollapsed(activeProjectId, newFolderId, false);
      await invalidateArticlesDirectory(queryClient, activeProjectId);
    } catch (err) {
      setActionError(errorMessage(err));
    }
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

  const handleRemoveNode = (id: string) => {
    setActionError(null);
    if (foldersById.has(id)) {
      const folder = foldersById.get(id);
      let articleCount = 0;
      for (const doc of articlesById.values()) {
        if (doc.folderId === id) articleCount += 1;
      }
      setPendingDelete({
        id,
        title: folder?.name || '该文件夹',
        isFolder: true,
        articleCount,
        description:
          articleCount > 0
            ? `该文件夹内包含 ${articleCount} 篇谱文。删除文件夹后，夹内谱文不会丢失，将自动移至根目录并保留正文。确认删除？`
            : '确认删除该空文件夹？删除后不可恢复。',
      });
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
        <NocoFolderIcon size={16} tinted className="text-foreground/75" />
      ) : (
        <NocoFolderOpenIcon size={16} tinted className="text-foreground/75" />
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
                <SidebarCreateButton data-testid="article-tree-create-btn" />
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
                  <NocoFolderIcon size={15} className="text-muted-foreground" />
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
              onCollapse={handleToggleFolderCollapse}
              onSelect={handleSelect}
              draggable={canWrite}
              onRename={canWrite ? (id, name) => {
                setActionError(null);
                void renameNode(id, name).catch((err) =>
                  setActionError(errorMessage(err)),
                );
              } : undefined}
              onAdd={canWrite ? (id) => openCreateModal(id) : undefined}
              renderMenuContent={
                canWrite
                  ? (item, { startEditing }) => {
                      const itemId = String(item.id);
                      if (item.type === 'folder') {
                        return (
                          <FolderMoreMenuContent
                            onExpandAll={handleExpandAllFolders}
                            onCollapseAll={handleCollapseAllFolders}
                            onRename={startEditing}
                            onDelete={() => handleRemoveNode(itemId)}
                          />
                        );
                      }
                      const doc = articlesById.get(itemId);
                      return (
                        <LeafMoreMenuContent
                          idLabel="谱文 ID"
                          itemId={itemId}
                          entityNoun="谱文"
                          onRename={startEditing}
                          editAction={{
                            label: '编辑属性',
                            onClick: () => openEditModal(itemId),
                          }}
                          onDuplicate={() => {
                            setActionError(null);
                            void duplicateNode(itemId).catch((err) =>
                              setActionError(errorMessage(err)),
                            );
                          }}
                          folders={folderOptions}
                          currentFolderId={doc?.folderId ?? null}
                          onMoveToFolder={(targetFolderId) => {
                            void handleMoveArticleToFolder(itemId, targetFolderId);
                          }}
                          onCreateFolderAndMove={() => {
                            void handleCreateFolderAndMoveArticle(itemId);
                          }}
                          onDelete={() => handleRemoveNode(itemId)}
                        />
                      );
                    }
                  : undefined
              }
              renderIcon={renderIcon}
              collapsible
              removable={canWrite}
              indicator
              canHaveChildren={(item) => item.type === 'folder'}
              validateParent={(item, parentId) => {
                if (item.type === 'folder') {
                  return parentId === null;
                }
                return parentId === null || foldersById.has(String(parentId));
              }}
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
            const deletingFolder = pendingDelete.isFolder;
            const movedCount = pendingDelete.articleCount ?? 0;
            void removeNode(pendingDelete.id)
              .then(() => {
                if (deletingFolder && movedCount > 0) {
                  toast.success(`已删除文件夹，${movedCount} 篇谱文已移至根目录`);
                }
              })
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
