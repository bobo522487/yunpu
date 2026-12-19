import React, { useCallback, useEffect, useId, useMemo, useState } from 'react';
import type { FolderDto, MediaAssetDto } from '@yunpu/shared';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Button } from '@/components/ui/button';
import {
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalShell,
} from '@/components/ui/modal';
import {
  DEFAULT_ACCEPTED_IMAGE_TYPES,
  DEFAULT_MAX_IMAGE_BYTES,
  validateImageFiles,
} from '@/components/ui/image-upload-utils';
import {
  createFolderRequest,
  deleteFolderRequest,
  updateFolderRequest,
} from '../../lineage/api';
import {
  deleteArticleMediaAssetRequest,
  fetchArticleMediaLibrary,
  updateArticleMediaAssetRequest,
  uploadArticleAssetRequest,
} from '../api';
import {
  ArticleImageFolderSidebar,
  type ArticleImageFolderFilter,
} from './ArticleImageFolderSidebar';
import {
  ArticleImageGalleryPane,
  type ArticleImageUploadingTile,
} from './ArticleImageGalleryPane';

export interface ArticleImageLibraryModalProps {
  open: boolean;
  projectId: string;
  onClose: () => void;
  onInsertAssets: (assets: MediaAssetDto[]) => void;
}

export const ArticleImageLibraryModal: React.FC<ArticleImageLibraryModalProps> = ({
  open,
  projectId,
  onClose,
  onInsertAssets,
}) => {
  const titleId = useId();

  const [loading, setLoading] = useState(false);
  const [folders, setFolders] = useState<FolderDto[]>([]);
  const [assets, setAssets] = useState<MediaAssetDto[]>([]);
  const [activeFilter, setActiveFilter] = useState<ArticleImageFolderFilter>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);
  const [uploadingTiles, setUploadingTiles] = useState<ArticleImageUploadingTile[]>([]);

  // Folder create / rename / delete state
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [pendingDeleteFolder, setPendingDeleteFolder] = useState<FolderDto | null>(null);

  // Asset move / delete state
  const [movingAssetId, setMovingAssetId] = useState<string | null>(null);
  const [pendingDeleteAsset, setPendingDeleteAsset] = useState<MediaAssetDto | null>(null);

  const loadLibrary = useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    try {
      const data = await fetchArticleMediaLibrary(projectId);
      setFolders(data.folders);
      setAssets(data.assets);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '加载图片库失败');
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    if (!open) return;
    setSelectedIds([]);
    setMovingAssetId(null);
    setCreatingFolder(false);
    setRenamingFolderId(null);
    void loadLibrary();
  }, [open, loadLibrary]);

  const ungroupedCount = useMemo(
    () => assets.filter((a) => !a.folderId).length,
    [assets],
  );

  const folderCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const asset of assets) {
      if (asset.folderId) {
        map.set(asset.folderId, (map.get(asset.folderId) ?? 0) + 1);
      }
    }
    return map;
  }, [assets]);

  const visibleAssets = useMemo(() => {
    if (activeFilter === 'all') return assets;
    if (activeFilter === 'ungrouped') return assets.filter((a) => !a.folderId);
    return assets.filter((a) => a.folderId === activeFilter);
  }, [assets, activeFilter]);

  const activeFolderLabel = useMemo(() => {
    if (activeFilter === 'all') return '全部图片';
    if (activeFilter === 'ungrouped') return '未分组';
    return folders.find((f) => f.id === activeFilter)?.name ?? '全部图片';
  }, [activeFilter, folders]);

  const targetUploadFolderId =
    activeFilter === 'all' || activeFilter === 'ungrouped' ? null : activeFilter;

  const handleUploadFiles = useCallback(
    async (incoming: FileList | File[] | null) => {
      if (!incoming || incoming.length === 0 || !projectId) return;
      const { accepted, rejected } = validateImageFiles(Array.from(incoming), {
        acceptedTypes: DEFAULT_ACCEPTED_IMAGE_TYPES,
        maxFileBytes: DEFAULT_MAX_IMAGE_BYTES,
      });

      for (const r of rejected) {
        toast.error(`${r.fileName}：${r.reason}`);
      }
      if (accepted.length === 0) return;

      const batch: Array<{ tile: ArticleImageUploadingTile; file: File }> = accepted.map(
        (file, idx) => ({
          file,
          tile: {
            id: `up-${Date.now()}-${idx}`,
            name: file.name.replace(/\.[^.]+$/, ''),
            previewUrl: URL.createObjectURL(file),
          },
        }),
      );

      setUploadingTiles((prev) => [...batch.map((b) => b.tile), ...prev]);

      await Promise.all(
        batch.map(async ({ file, tile }) => {
          try {
            const res = await uploadArticleAssetRequest(
              projectId,
              file,
              file.type || 'image/png',
              {
                folderId: targetUploadFolderId,
                title: tile.name,
              },
            );
            if (res.asset) {
              setAssets((prev) => {
                const exists = prev.some((a) => a.id === res.asset!.id);
                if (exists) {
                  return prev.map((a) => (a.id === res.asset!.id ? res.asset! : a));
                }
                return [res.asset!, ...prev];
              });
              setSelectedIds((prev) =>
                prev.includes(res.asset!.id) ? prev : [...prev, res.asset!.id],
              );
            }
          } catch (err) {
            toast.error(
              err instanceof Error
                ? `${file.name} 上传失败：${err.message}`
                : `${file.name} 上传失败`,
            );
          } finally {
            URL.revokeObjectURL(tile.previewUrl);
            setUploadingTiles((prev) => prev.filter((t) => t.id !== tile.id));
          }
        }),
      );
    },
    [projectId, targetUploadFolderId],
  );

  const handleCreateFolder = async () => {
    const trimmed = newFolderName.trim();
    if (!trimmed || !projectId) {
      setCreatingFolder(false);
      setNewFolderName('');
      return;
    }
    try {
      const { folder } = await createFolderRequest(projectId, {
        name: trimmed,
        kind: 'media',
        seq: folders.length,
      });
      setFolders((prev) => [...prev, folder]);
      setActiveFilter(folder.id);
      setCreatingFolder(false);
      setNewFolderName('');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '新建分组失败');
    }
  };

  const handleCommitRename = async (folderId: string) => {
    const trimmed = renameDraft.trim();
    setRenamingFolderId(null);
    if (!trimmed || !projectId) return;
    try {
      const { folder } = await updateFolderRequest(projectId, folderId, {
        name: trimmed,
      });
      setFolders((prev) => prev.map((f) => (f.id === folderId ? folder : f)));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '重命名分组失败');
    }
  };

  const handleDeleteFolder = async (folder: FolderDto) => {
    if (!projectId) return;
    try {
      await deleteFolderRequest(projectId, folder.id);
      setFolders((prev) => prev.filter((f) => f.id !== folder.id));
      setAssets((prev) =>
        prev.map((a) => (a.folderId === folder.id ? { ...a, folderId: null } : a)),
      );
      if (activeFilter === folder.id) {
        setActiveFilter('all');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '删除分组失败');
    } finally {
      setPendingDeleteFolder(null);
    }
  };

  const handleMoveAsset = async (assetId: string, nextFolderId: string | null) => {
    setMovingAssetId(null);
    if (!projectId) return;
    try {
      const { asset } = await updateArticleMediaAssetRequest(projectId, assetId, {
        folderId: nextFolderId,
      });
      setAssets((prev) => prev.map((a) => (a.id === assetId ? asset : a)));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '移动图片失败');
    }
  };

  const handleDeleteAsset = async (asset: MediaAssetDto) => {
    if (!projectId) return;
    try {
      await deleteArticleMediaAssetRequest(projectId, asset.id);
      setAssets((prev) => prev.filter((a) => a.id !== asset.id));
      setSelectedIds((prev) => prev.filter((id) => id !== asset.id));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '删除图片失败');
    } finally {
      setPendingDeleteAsset(null);
    }
  };

  const toggleSelect = (assetId: string) => {
    setSelectedIds((prev) =>
      prev.includes(assetId)
        ? prev.filter((id) => id !== assetId)
        : [...prev, assetId],
    );
  };

  const handleConfirmInsert = () => {
    const selectedAssets = selectedIds
      .map((id) => assets.find((a) => a.id === id))
      .filter((a): a is MediaAssetDto => Boolean(a));
    if (selectedAssets.length === 0) return;
    onInsertAssets(selectedAssets);
    onClose();
  };

  return (
    <>
      <ModalShell
        open={open}
        onClose={onClose}
        size="xl"
        zIndexClass="z-[96]"
        ariaLabelledBy={titleId}
      >
        <ModalHeader
          titleId={titleId}
          title="谱文图片库"
          onClose={onClose}
        />

        <ModalBody className="p-0 flex h-[500px] min-h-0 overflow-hidden">
          <ArticleImageFolderSidebar
            folders={folders}
            totalAssetCount={assets.length}
            ungroupedCount={ungroupedCount}
            folderCountMap={folderCountMap}
            activeFilter={activeFilter}
            creatingFolder={creatingFolder}
            newFolderName={newFolderName}
            renamingFolderId={renamingFolderId}
            renameDraft={renameDraft}
            onSelectFilter={setActiveFilter}
            onStartCreateFolder={() => {
              setCreatingFolder(true);
              setNewFolderName('');
            }}
            onNewFolderNameChange={setNewFolderName}
            onCommitCreateFolder={() => void handleCreateFolder()}
            onCancelCreateFolder={() => {
              setCreatingFolder(false);
              setNewFolderName('');
            }}
            onStartRenameFolder={(folder) => {
              setRenamingFolderId(folder.id);
              setRenameDraft(folder.name);
            }}
            onRenameDraftChange={setRenameDraft}
            onCommitRenameFolder={(folderId) => void handleCommitRename(folderId)}
            onCancelRenameFolder={() => setRenamingFolderId(null)}
            onRequestDeleteFolder={setPendingDeleteFolder}
          />

          <ArticleImageGalleryPane
            projectId={projectId}
            activeFolderLabel={activeFolderLabel}
            loading={loading}
            dragging={dragging}
            folders={folders}
            visibleAssets={visibleAssets}
            uploadingTiles={uploadingTiles}
            selectedIds={selectedIds}
            movingAssetId={movingAssetId}
            onSetDragging={setDragging}
            onUploadFiles={(incoming) => void handleUploadFiles(incoming)}
            onToggleSelect={toggleSelect}
            onDoubleClickAsset={(asset) => {
              onInsertAssets([asset]);
              onClose();
            }}
            onToggleMoveMenu={(assetId) =>
              setMovingAssetId((prev) => (prev === assetId ? null : assetId))
            }
            onMoveAsset={(assetId, nextFolderId) =>
              void handleMoveAsset(assetId, nextFolderId)
            }
            onRequestDeleteAsset={setPendingDeleteAsset}
          />
        </ModalBody>

        <ModalFooter className="justify-between">
          <span className="text-[12px] text-muted-foreground">
            点击选择图片，双击直接插入，或将本地图片拖入右侧上传
          </span>
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              取消
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={selectedIds.length === 0}
              onClick={handleConfirmInsert}
            >
              {selectedIds.length > 0
                ? `插入到谱文 (${selectedIds.length})`
                : '插入到谱文'}
            </Button>
          </div>
        </ModalFooter>
      </ModalShell>

      <ConfirmDialog
        open={Boolean(pendingDeleteFolder)}
        onOpenChange={(isOpen) => {
          if (!isOpen) setPendingDeleteFolder(null);
        }}
        title="删除图片分组"
        desc={`确定删除分组「${pendingDeleteFolder?.name ?? ''}」吗？分组内的图片将自动移入「未分组」，不会被删除。`}
        cancelBtnText="取消"
        confirmText="删除分组"
        destructive
        handleConfirm={() => {
          if (pendingDeleteFolder) {
            void handleDeleteFolder(pendingDeleteFolder);
          }
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingDeleteAsset)}
        onOpenChange={(isOpen) => {
          if (!isOpen) setPendingDeleteAsset(null);
        }}
        title="删除图片素材"
        desc={`确定从图片库中移除「${pendingDeleteAsset?.title || '该图片'}」吗？`}
        cancelBtnText="取消"
        confirmText="删除"
        destructive
        handleConfirm={() => {
          if (pendingDeleteAsset) {
            void handleDeleteAsset(pendingDeleteAsset);
          }
        }}
      />
    </>
  );
};
