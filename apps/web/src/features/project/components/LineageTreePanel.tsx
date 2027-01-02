import React, { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Download, FileSpreadsheet, Upload } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { LineageTreeIcon } from '@/components/icons/lineage-tree-icon';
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
import { type FlattenedItem, type TreeItem } from '../../../components/common/Tree/types';
import { findItemDeep } from '../../../components/common/Tree/utilities';
import { useActiveProject } from '../../../hooks/useActiveProject';
import { errorMessage } from '../../../lib/api';
import { downloadBlob } from '../../../lib/browserFileActions';
import {
  findFirstChartId,
  type LineageChartMeta,
  useLineageStore,
} from '../../../store/useLineageStore';
import { invalidateArticlesDirectory } from '../../articles/queries';
import {
  findBooksReferencingLineage,
  formatBookReferenceWarning,
} from '../../books/domain/bookArticleAudit';
import { invalidateBooksList, useBooksQuery } from '../../books/queries';
import ConfirmDialog from '../../dashboard/components/ConfirmDialog';
import { directoryToTreeItems } from '../../lineage/domain/lineageDtoAdapters';
import {
  createFolderRequest,
  createLineageRequest,
  deleteFolderRequest,
  deleteLineageRequest,
  type FolderDto,
  type LineageDto,
  updateFolderRequest,
  exportLineageGedcomRequest,
  type ImportGedcomPayload,
  updateLineageRequest,
} from '../../lineage/api';
import {
  invalidateLineageDirectory,
  invalidateLineageGraph,
  useLineageDirectoryQuery,
} from '../../lineage/queries';
import { parsePlaceText } from '../../place-input';
import { LineageEditorModal } from './LineageEditorModal';
import { LineageGedcomImportModal, type GedcomTargetMode } from './LineageGedcomImportModal';
import { LineageExcelImportModal } from './LineageExcelImportModal';
import {
  FolderMoreMenuContent,
  LeafMoreMenuContent,
} from './TreeNodeMoreMenu';

interface LineageModalState {
  open: boolean;
  mode: 'create' | 'edit';
  parentId?: string;
  chartId?: string;
  version?: number;
  initialValue?: Partial<LineageChartMeta>;
}

const EMPTY_COLLAPSED: Record<string, boolean> = {};

function nextDefaultFolderName(existing: FolderDto[]): string {
  const taken = new Set(existing.map((f) => f.name));
  const base = '新建文件夹';
  if (!taken.has(base)) return base;
  let seq = 2;
  while (taken.has(`${base} ${seq}`)) {
    seq += 1;
  }
  return `${base} ${seq}`;
}

export const LineageTreePanel: React.FC = () => {
  const queryClient = useQueryClient();
  const {
    projectId: activeProjectId,
    project: activeProject,
    surname: projectSurname,
    canWrite,
  } = useActiveProject();

  const selectedNodeIdByProject = useLineageStore(
    (s) => s.selectedNodeIdByProject,
  );
  const collapsedFolders = useLineageStore(
    (s) => s.collapsedFoldersByProject[activeProjectId] ?? EMPTY_COLLAPSED,
  );
  const selectNode = useLineageStore((s) => s.selectNode);
  const setFolderCollapsed = useLineageStore((s) => s.setFolderCollapsed);
  const setCollapsedFolders = useLineageStore((s) => s.setCollapsedFolders);

  const directoryQuery = useLineageDirectoryQuery(activeProjectId);

  const [modalState, setModalState] = useState<LineageModalState>({
    open: false,
    mode: 'create',
  });
  const [modalSaving, setModalSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<{
    id: string;
    title: string;
    description: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const { data: books = [] } = useBooksQuery(canWrite ? activeProjectId : '');
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [gedcomModalOpen, setGedcomModalOpen] = useState(false);
  const [excelModalOpen, setExcelModalOpen] = useState(false);

  useEffect(() => {
    if (!actionNotice) return;
    const timer = setTimeout(() => setActionNotice(null), 5000);
    return () => clearTimeout(timer);
  }, [actionNotice]);

  const folders = useMemo(
    () => directoryQuery.data?.folders ?? [],
    [directoryQuery.data],
  );
  const lineages = useMemo(
    () => directoryQuery.data?.lineages ?? [],
    [directoryQuery.data],
  );

  const folderById = useMemo(
    () => new Map<string, FolderDto>(folders.map((f) => [f.id, f])),
    [folders],
  );
  const lineageById = useMemo(
    () => new Map<string, LineageDto>(lineages.map((l) => [l.id, l])),
    [lineages],
  );

  const treeItems = useMemo(
    () => directoryToTreeItems(folders, lineages, collapsedFolders),
    [folders, lineages, collapsedFolders],
  );

  const rawSelectedId = selectedNodeIdByProject[activeProjectId];
  const activeNodeId =
    rawSelectedId && lineageById.has(rawSelectedId)
      ? rawSelectedId
      : findFirstChartId(treeItems) || '';

  const folderOptions = useMemo(
    () =>
      [...folders]
        .sort((a, b) => a.seq - b.seq)
        .map((folder) => ({ id: folder.id, name: folder.name })),
    [folders],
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
    for (const folderId of folderById.keys()) {
      next[folderId] = true;
    }
    setCollapsedFolders(activeProjectId, next);
  };

  const handleMoveLineageToFolder = async (
    lineageId: string,
    targetFolderId: string | null,
  ) => {
    if (!activeProjectId) return;
    const lin = lineageById.get(lineageId);
    if (!lin || (lin.folderId ?? null) === targetFolderId) return;
    setActionError(null);
    try {
      const siblingCount = lineages.filter(
        (item) => (item.folderId ?? null) === targetFolderId,
      ).length;
      await updateLineageRequest(activeProjectId, lineageId, {
        folderId: targetFolderId,
        seq: siblingCount,
        version: lin.version,
      });
      if (targetFolderId) {
        setFolderCollapsed(activeProjectId, targetFolderId, false);
      }
      await invalidateLineageDirectory(queryClient, activeProjectId);
    } catch (err) {
      setActionError(errorMessage(err));
    }
  };

  const handleCreateFolderAndMoveLineage = async (lineageId: string) => {
    if (!activeProjectId) return;
    const lin = lineageById.get(lineageId);
    if (!lin) return;
    setActionError(null);
    try {
      const { folder } = await createFolderRequest(activeProjectId, {
        name: nextDefaultFolderName(folders),
        kind: 'lineage',
        seq: folders.length,
      });
      await updateLineageRequest(activeProjectId, lineageId, {
        folderId: folder.id,
        seq: 0,
        version: lin.version,
      });
      setFolderCollapsed(activeProjectId, folder.id, false);
      await invalidateLineageDirectory(queryClient, activeProjectId);
    } catch (err) {
      setActionError(errorMessage(err));
    }
  };

  const openCreateModal = (parentId?: string) => {
    setModalError(null);
    setModalState({
      open: true,
      mode: 'create',
      parentId,
      initialValue: {
        name: '',
        surname: projectSurname,
        hallName: activeProject?.hallName || '',
        progenitor: '',
        startGeneration: 1,
        region: null,
      },
    });
  };

  const openEditModal = (chartId: string) => {
    const lin = lineageById.get(chartId);
    const node = findItemDeep(treeItems, chartId);
    if (!lin && !node) return;
    setModalError(null);
    setModalState({
      open: true,
      mode: 'edit',
      chartId,
      version: lin?.version,
      initialValue: {
        name: lin?.name ?? node?.data?.name ?? '',
        surname: lin?.surname ?? projectSurname,
        hallName: lin?.hallName ?? '',
        progenitor: lin?.progenitor ?? '',
        startGeneration: lin?.startGeneration ?? node?.data?.startGeneration ?? 1,
        region: parsePlaceText(lin?.region ?? node?.data?.region) ?? null,
      },
    });
  };

  const handleAddFolder = async () => {
    if (!activeProjectId) return;
    setActionError(null);
    try {
      await createFolderRequest(activeProjectId, {
        name: nextDefaultFolderName(folders),
        kind: 'lineage',
        seq: folders.length,
      });
      await invalidateLineageDirectory(queryClient, activeProjectId);
    } catch (err) {
      setActionError(errorMessage(err));
    }
  };

  const handleModalSubmit = async (values: LineageChartMeta) => {
    if (!activeProjectId) return;
    setModalSaving(true);
    setModalError(null);
    try {
      if (modalState.mode === 'create') {
        const created = await createLineageRequest(activeProjectId, {
          name: values.name,
          folderId: modalState.parentId ?? null,
          surname: values.surname?.trim() || undefined,
          hallName: values.hallName?.trim() || undefined,
          progenitor: values.progenitor?.trim() || undefined,
          startGeneration: values.startGeneration ?? 1,
          region: values.region ?? null,
          seq: lineages.length,
        });
        await invalidateLineageDirectory(queryClient, activeProjectId);
        selectNode(activeProjectId, created.lineage.id);
      } else if (modalState.chartId) {
        const version =
          modalState.version ?? lineageById.get(modalState.chartId)?.version ?? 1;
        await updateLineageRequest(activeProjectId, modalState.chartId, {
          name: values.name,
          surname: values.surname?.trim() || null,
          hallName: values.hallName?.trim() || null,
          progenitor: values.progenitor?.trim() || null,
          startGeneration: values.startGeneration ?? 1,
          region: values.region ?? null,
          version,
        });
        await Promise.all([
          invalidateLineageDirectory(queryClient, activeProjectId),
          invalidateLineageGraph(queryClient, activeProjectId, modalState.chartId),
        ]);
      }
      setModalState((prev) => ({ ...prev, open: false }));
    } catch (err) {
      setModalError(errorMessage(err));
    } finally {
      setModalSaving(false);
    }
  };

  const handleRenameNode = async (id: string, name: string) => {
    const clean = name.trim();
    if (!clean || !activeProjectId) return;
    setActionError(null);
    try {
      if (folderById.has(id)) {
        await updateFolderRequest(activeProjectId, id, { name: clean });
        await invalidateLineageDirectory(queryClient, activeProjectId);
        return;
      }
      const lin = lineageById.get(id);
      if (!lin) return;
      await updateLineageRequest(activeProjectId, id, {
        name: clean,
        version: lin.version,
      });
      await Promise.all([
        invalidateLineageDirectory(queryClient, activeProjectId),
        invalidateLineageGraph(queryClient, activeProjectId, id),
      ]);
    } catch (err) {
      setActionError(errorMessage(err));
    }
  };

  const handleExportGedcom = async (lineageId: string) => {
    if (!activeProjectId) return;
    const lin = lineageById.get(lineageId);
    const lineageName = lin?.name ?? '世系';
    setActionError(null);
    try {
      const dateTag = new Date().toISOString().slice(0, 10);
      const { blob, fileName } = await exportLineageGedcomRequest(
        activeProjectId,
        lineageId,
        `${lineageName}-${dateTag}.ged`,
      );
      downloadBlob(blob, fileName);
      setActionNotice(`已导出「${lineageName}」GEDCOM 7.0 文件`);
    } catch (err) {
      setActionError(`导出 GEDCOM 失败：${errorMessage(err)}`);
    }
  };

  const handleGedcomImportSuccess = (
    result: ImportGedcomPayload,
    mode: GedcomTargetMode,
  ) => {
    if (!activeProjectId) return;
    void Promise.all([
      invalidateLineageDirectory(queryClient, activeProjectId),
      invalidateLineageGraph(queryClient, activeProjectId, result.lineage.id),
    ]);
    const { stats, warnings } = result;
    const warnSuffix =
      warnings.length > 0 ? `，含 ${warnings.length} 条提示` : '';
    if (mode === 'merge') {
      const added = stats.newPersonCount ?? stats.personCount;
      const reused = stats.matchedPersonCount ?? 0;
      setActionNotice(
        `已合并导入「${result.lineage.name}」（新增 ${added} 人、复用 ${reused} 人、新增 ${stats.relationCount} 条关系${warnSuffix}）`,
      );
      return;
    }
    setActionNotice(
      `${mode === 'replace' ? '已覆盖导入' : '已导入世系'}「${result.lineage.name}」（${stats.personCount} 人、${stats.relationCount} 条关系${warnSuffix}）`,
    );
  };

  const handleGedcomFinishAndView = (result: ImportGedcomPayload) => {
    if (activeProjectId) {
      selectNode(activeProjectId, result.lineage.id);
    }
    setGedcomModalOpen(false);
  };

  const executeRemoveNode = async (id: string) => {
    if (!activeProjectId) return;
    setActionError(null);
    try {
      if (folderById.has(id)) {
        await deleteFolderRequest(activeProjectId, id);
        await invalidateLineageDirectory(queryClient, activeProjectId);
      } else {
        await deleteLineageRequest(activeProjectId, id);
        await Promise.all([
          invalidateLineageDirectory(queryClient, activeProjectId),
          invalidateBooksList(queryClient, activeProjectId),
          invalidateArticlesDirectory(queryClient, activeProjectId),
        ]);
      }
    } catch (err) {
      setActionError(errorMessage(err));
    }
  };

  const handleRemoveNode = (id: string) => {
    if (!activeProjectId) return;
    if (folderById.has(id)) {
      const folder = folderById.get(id)!;
      const childLineageCount = (directoryQuery.data?.lineages ?? []).filter(
        (item) => item.folderId === id,
      ).length;
      if (childLineageCount > 0) {
        setPendingDelete({
          id,
          title: folder.name || '该文件夹',
          description: `文件夹内包含 ${childLineageCount} 条世系，删除后这些世系将移至根目录，不会删除其族人数据。`,
        });
        return;
      }
      void executeRemoveNode(id);
      return;
    }
    const title = lineageById.get(id)?.name || '该世系';
    const warning = formatBookReferenceWarning(
      findBooksReferencingLineage(id, books),
    );
    setPendingDelete({
      id,
      title,
      description: warning || '删除后不可恢复。',
    });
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
      folderById,
      lineageById,
    );
    const updates: Promise<unknown>[] = [
      ...folderSeqUpdates.map((u) =>
        updateFolderRequest(activeProjectId, u.id, { seq: u.seq }),
      ),
      ...leafMoveUpdates.map((u) =>
        updateLineageRequest(activeProjectId, u.id, {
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
        await invalidateLineageDirectory(queryClient, activeProjectId);
      } catch (err) {
        setActionError(errorMessage(err));
        await invalidateLineageDirectory(queryClient, activeProjectId);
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
      <LineageTreeIcon
        size={15}
        strokeWidth={1.9}
        className="text-muted-foreground group-data-[active=true]:text-primary"
      />
    );
  };

  return (
    <>
      <div
        className="flex-1 min-h-0 flex flex-col overflow-hidden select-none"
        data-testid="lineage-tree-panel"
      >
        {/* NocoDB-aligned full-width "+ 新建" action dropdown */}
        {canWrite && (
          <div className="px-2.5 pt-2.5 pb-1.5 shrink-0">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SidebarCreateButton data-testid="lineage-tree-create-btn" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-48">
                <DropdownMenuItem
                  onClick={() => openCreateModal()}
                  className="cursor-pointer gap-2 text-[13px]"
                >
                  <LineageTreeIcon size={14} className="text-muted-foreground" />
                  <span>新建世系图</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => void handleAddFolder()}
                  className="cursor-pointer gap-2 text-[13px]"
                >
                  <NocoFolderIcon size={15} className="text-muted-foreground" />
                  <span>新建文件夹</span>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => setExcelModalOpen(true)}
                  className="cursor-pointer gap-2 text-[13px]"
                >
                  <FileSpreadsheet size={14} className="text-emerald-600" />
                  <span>Excel 批量导入</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => setGedcomModalOpen(true)}
                  className="cursor-pointer gap-2 text-[13px]"
                >
                  <Upload size={14} className="text-muted-foreground" />
                  <span>导入 GEDCOM</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )}

        {actionError && (
          <div
            role="alert"
            className="mx-2.5 mb-2 rounded-md border border-destructive/30 bg-destructive/10 px-2.5 py-1.5 text-[11px] text-destructive"
          >
            {actionError}
          </div>
        )}

        {actionNotice && (
          <div
            role="status"
            className="mx-2.5 mb-2 rounded-md border border-primary/30 bg-[var(--surface-active)] px-2.5 py-1.5 text-[11px] text-foreground"
          >
            {actionNotice}
          </div>
        )}

        {/* Flat 1-level Draggable Tree */}
        <div className={`flex-1 overflow-y-auto px-2 pb-3 ${canWrite ? '' : 'pt-2'}`}>
          {directoryQuery.isPending ? (
            <div className="px-3 py-6 text-center text-[12px] text-muted-foreground">
              正在加载世系目录...
            </div>
          ) : treeItems.length === 0 ? (
            <div className="px-2.5 py-6 text-center space-y-2.5">
              <p className="text-[12px] text-muted-foreground">暂无世系图</p>
              {canWrite && (
                <>
                  <button
                    type="button"
                    onClick={() => openCreateModal()}
                    className="w-full h-7 rounded-md bg-primary text-primary-foreground text-[12px] font-medium hover:bg-primary/90 transition-colors cursor-pointer"
                  >
                    新建世系图
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setExcelModalOpen(true);
                    }}
                    className="w-full h-7 rounded-md border border-border bg-card text-foreground text-[12px] font-medium hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                  >
                    Excel 批量导入
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setGedcomModalOpen(true);
                    }}
                    className="w-full h-7 rounded-md border border-border bg-card text-foreground text-[12px] font-medium hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                  >
                    导入 GEDCOM
                  </button>
                </>
              )}
            </div>
          ) : (
            <Tree
              items={treeItems}
              onItemsChange={(next) => void handleTreeChange(next)}
              activeId={activeNodeId}
              onCollapse={handleToggleFolderCollapse}
              onSelect={handleSelect}
              draggable={canWrite}
              onRename={canWrite ? (id, name) => void handleRenameNode(id, name) : undefined}
              onAdd={canWrite ? (id) => openCreateModal(id) : undefined}
              renderIcon={renderIcon}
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
                      const lin = lineageById.get(itemId);
                      return (
                        <LeafMoreMenuContent
                          idLabel="世系 ID"
                          itemId={itemId}
                          entityNoun="世系"
                          onRename={startEditing}
                          editAction={{
                            label: '编辑世系',
                            onClick: () => openEditModal(itemId),
                          }}
                          folders={folderOptions}
                          currentFolderId={lin?.folderId ?? null}
                          onMoveToFolder={(targetFolderId) => {
                            void handleMoveLineageToFolder(itemId, targetFolderId);
                          }}
                          onCreateFolderAndMove={() => {
                            void handleCreateFolderAndMoveLineage(itemId);
                          }}
                          extraActions={[
                            {
                              key: 'export-gedcom',
                              label: '导出 GEDCOM',
                              icon: (
                                <Download
                                  size={14}
                                  className="text-muted-foreground"
                                />
                              ),
                              onClick: () => void handleExportGedcom(itemId),
                            },
                          ]}
                          onDelete={() => handleRemoveNode(itemId)}
                        />
                      );
                    }
                  : undefined
              }
              collapsible
              removable={canWrite}
              indicator
              canHaveChildren={(item) => item.type === 'folder'}
              validateParent={(item, parentId) => {
                if (item.type === 'folder') {
                  return parentId === null;
                }
                return parentId === null || folderById.has(String(parentId));
              }}
            />
          )}
        </div>
      </div>

      {gedcomModalOpen && activeProjectId && (
        <LineageGedcomImportModal
          open
          projectId={activeProjectId}
          availableLineages={lineages}
          defaultTargetLineageId={
            lineageById.has(activeNodeId) ? activeNodeId : lineages[0]?.id
          }
          onBackupLineage={(lineageId) => handleExportGedcom(lineageId)}
          onImportSuccess={handleGedcomImportSuccess}
          onFinishAndView={handleGedcomFinishAndView}
          onClose={() => setGedcomModalOpen(false)}
        />
      )}

      {excelModalOpen && activeProjectId && (
        <LineageExcelImportModal
          open
          projectId={activeProjectId}
          availableLineages={lineages}
          defaultTargetLineageId={
            lineageById.has(activeNodeId) ? activeNodeId : lineages[0]?.id
          }
          onImportSuccess={(result, mode) =>
            handleGedcomImportSuccess(result, mode)
          }
          onFinishAndView={(result) => {
            handleGedcomFinishAndView(result);
            setExcelModalOpen(false);
          }}
          onClose={() => setExcelModalOpen(false)}
        />
      )}

      <LineageEditorModal
        open={modalState.open}
        mode={modalState.mode}
        initialValue={modalState.initialValue}
        saving={modalSaving}
        submitError={modalError}
        onClose={() => setModalState((prev) => ({ ...prev, open: false }))}
        onSubmit={handleModalSubmit}
      />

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
            void executeRemoveNode(pendingDelete.id).finally(() => {
              setDeleting(false);
              setPendingDelete(null);
            });
          }}
        />
      )}
    </>
  );
};
