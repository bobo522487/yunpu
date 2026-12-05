import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { FolderDto, MediaAssetDto } from '@yunpu/shared';
import { toast } from 'sonner';
import {
  Check,
  Folder,
  FolderInput,
  FolderOpen,
  ImagePlus,
  Images,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { isImeComposingEvent } from '@/lib/ime';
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
  articleAssetUrl,
  deleteArticleMediaAssetRequest,
  fetchArticleMediaLibrary,
  updateArticleMediaAssetRequest,
  uploadArticleAssetRequest,
} from '../api';

export interface ArticleImageLibraryModalProps {
  open: boolean;
  projectId: string;
  onClose: () => void;
  onInsertAssets: (assets: MediaAssetDto[]) => void;
}

type FolderFilter = 'all' | 'ungrouped' | string;

interface UploadingTile {
  id: string;
  name: string;
  previewUrl: string;
}

export function extractAssetFileName(objectKey: string): string {
  return objectKey.split('/').pop() ?? objectKey;
}

export const ArticleImageLibraryModal: React.FC<ArticleImageLibraryModalProps> = ({
  open,
  projectId,
  onClose,
  onInsertAssets,
}) => {
  const titleId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isImeComposingRef = useRef(false);
  const dragDepthRef = useRef(0);

  const [loading, setLoading] = useState(false);
  const [folders, setFolders] = useState<FolderDto[]>([]);
  const [assets, setAssets] = useState<MediaAssetDto[]>([]);
  const [activeFilter, setActiveFilter] = useState<FolderFilter>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);
  const [uploadingTiles, setUploadingTiles] = useState<UploadingTile[]>([]);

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

      const batch: Array<{ tile: UploadingTile; file: File }> = accepted.map(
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
          {/* Left: Folder Grouping Sidebar (reusing public.folder kind='media') */}
          <aside className="w-52 shrink-0 border-r border-border bg-[var(--surface-subtle)]/40 flex flex-col min-h-0 select-none">
            <div className="px-3 py-2.5 border-b border-border/70 flex items-center justify-between gap-2 shrink-0">
              <span className="text-[12px] font-semibold text-muted-foreground">
                图片分组
              </span>
              <button
                type="button"
                onClick={() => {
                  setCreatingFolder(true);
                  setNewFolderName('');
                }}
                title="新建图片分组"
                aria-label="新建图片分组"
                className="w-6 h-6 rounded hover:bg-muted text-muted-foreground hover:text-primary flex items-center justify-center transition-colors cursor-pointer"
              >
                <Plus size={14} />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-0.5">
              {/* Built-in system views */}
              <button
                type="button"
                onClick={() => setActiveFilter('all')}
                className={`w-full h-8 px-2 rounded-md text-[12px] flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                  activeFilter === 'all'
                    ? 'bg-primary/10 text-primary font-semibold'
                    : 'text-foreground/85 hover:bg-muted'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Images size={14} className="shrink-0" />
                  <span className="truncate">全部图片</span>
                </span>
                <span className="text-[11px] font-mono opacity-70 tabular-nums">
                  {assets.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveFilter('ungrouped')}
                className={`w-full h-8 px-2 rounded-md text-[12px] flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                  activeFilter === 'ungrouped'
                    ? 'bg-primary/10 text-primary font-semibold'
                    : 'text-foreground/85 hover:bg-muted'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Folder size={14} className="shrink-0" />
                  <span className="truncate">未分组</span>
                </span>
                <span className="text-[11px] font-mono opacity-70 tabular-nums">
                  {ungroupedCount}
                </span>
              </button>

              {folders.length > 0 && (
                <div className="my-1.5 h-px bg-border/60" />
              )}

              {/* Project media folders */}
              {folders.map((folder) => {
                const isActive = activeFilter === folder.id;
                const isRenaming = renamingFolderId === folder.id;
                const count = folderCountMap.get(folder.id) ?? 0;

                return (
                  <div
                    key={folder.id}
                    className={`group h-8 px-2 rounded-md text-[12px] flex items-center justify-between gap-1 transition-colors ${
                      isActive
                        ? 'bg-primary/10 text-primary font-semibold'
                        : 'text-foreground/85 hover:bg-muted'
                    }`}
                  >
                    {isRenaming ? (
                      <Input
                        autoFocus
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        onCompositionStart={() => {
                          isImeComposingRef.current = true;
                        }}
                        onCompositionEnd={() => {
                          isImeComposingRef.current = false;
                        }}
                        onBlur={() => {
                          if (isImeComposingRef.current) return;
                          void handleCommitRename(folder.id);
                        }}
                        onKeyDown={(e) => {
                          if (isImeComposingEvent(e, isImeComposingRef.current)) return;
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleCommitRename(folder.id);
                          } else if (e.key === 'Escape') {
                            setRenamingFolderId(null);
                          }
                        }}
                        className="h-6 text-[12px] px-1.5"
                      />
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => setActiveFilter(folder.id)}
                          className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer"
                        >
                          {isActive ? (
                            <FolderOpen size={14} className="shrink-0" />
                          ) : (
                            <Folder size={14} className="shrink-0" />
                          )}
                          <span className="truncate">{folder.name}</span>
                        </button>
                        <div className="flex items-center gap-0.5 shrink-0">
                          <span className="text-[11px] font-mono opacity-70 tabular-nums group-hover:hidden">
                            {count}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingFolderId(folder.id);
                              setRenameDraft(folder.name);
                            }}
                            title="重命名分组"
                            aria-label="重命名分组"
                            className="hidden group-hover:flex w-5 h-5 rounded hover:bg-background/80 text-muted-foreground hover:text-foreground items-center justify-center cursor-pointer"
                          >
                            <Pencil size={11} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingDeleteFolder(folder)}
                            title="删除分组"
                            aria-label="删除分组"
                            className="hidden group-hover:flex w-5 h-5 rounded hover:bg-background/80 text-muted-foreground hover:text-destructive items-center justify-center cursor-pointer"
                          >
                            <Trash2 size={11} />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}

              {/* Inline New Folder Input */}
              {creatingFolder && (
                <div className="pt-1 px-0.5">
                  <Input
                    autoFocus
                    placeholder="输入分组名称后回车"
                    value={newFolderName}
                    onChange={(e) => setNewFolderName(e.target.value)}
                    onCompositionStart={() => {
                      isImeComposingRef.current = true;
                    }}
                    onCompositionEnd={() => {
                      isImeComposingRef.current = false;
                    }}
                    onBlur={() => {
                      if (isImeComposingRef.current) return;
                      void handleCreateFolder();
                    }}
                    onKeyDown={(e) => {
                      if (isImeComposingEvent(e, isImeComposingRef.current)) return;
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleCreateFolder();
                      } else if (e.key === 'Escape') {
                        setCreatingFolder(false);
                        setNewFolderName('');
                      }
                    }}
                    className="h-7 text-[12px] px-2"
                  />
                </div>
              )}
            </div>
          </aside>

          {/* Right: Direct Gallery + Drag-and-Drop Upload Area (PersonGallerySection UX) */}
          <div
            className="flex-1 min-w-0 flex flex-col min-h-0 relative bg-background"
            onDragEnter={(e) => {
              e.preventDefault();
              dragDepthRef.current += 1;
              setDragging(true);
            }}
            onDragOver={(e) => {
              e.preventDefault();
            }}
            onDragLeave={(e) => {
              e.preventDefault();
              dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
              if (dragDepthRef.current === 0) setDragging(false);
            }}
            onDrop={(e) => {
              e.preventDefault();
              dragDepthRef.current = 0;
              setDragging(false);
              if (e.dataTransfer.files?.length) {
                void handleUploadFiles(e.dataTransfer.files);
              }
            }}
          >
            {/* Hidden multi-file input (no nested second upload modal!) */}
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept={DEFAULT_ACCEPTED_IMAGE_TYPES.join(',')}
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) {
                  void handleUploadFiles(e.target.files);
                }
                e.target.value = '';
              }}
            />

            {/* Right Pane Header */}
            <div className="px-4 py-2.5 border-b border-border/70 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-[13px] font-semibold text-foreground truncate">
                  {activeFolderLabel}
                </span>
                <span className="text-[11px] text-muted-foreground tabular-nums">
                  ({visibleAssets.length})
                </span>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
                className="h-7 gap-1.5 text-[12px]"
              >
                <ImagePlus size={13} />
                <span>上传图片</span>
              </Button>
            </div>

            {/* Drag-Drop Overlay */}
            {dragging && (
              <div className="absolute inset-3 z-20 rounded-xl border-2 border-dashed border-primary bg-card/90 backdrop-blur-[1px] flex flex-col items-center justify-center gap-1.5 text-primary pointer-events-none">
                <Upload size={22} />
                <span className="text-[13px] font-medium">
                  松开上传至「{activeFolderLabel}」
                </span>
                <span className="text-[11px] text-muted-foreground">
                  支持 PNG / JPG / WebP / GIF，单张不超过 5MB
                </span>
              </div>
            )}

            {/* Gallery Grid */}
            <div className="flex-1 min-h-0 overflow-y-auto p-4">
              {loading && visibleAssets.length === 0 && uploadingTiles.length === 0 ? (
                <div className="h-full flex items-center justify-center text-muted-foreground gap-2 text-[13px]">
                  <Loader2 size={16} className="animate-spin" />
                  <span>正在加载图片库...</span>
                </div>
              ) : visibleAssets.length === 0 && uploadingTiles.length === 0 ? (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full h-full min-h-[260px] rounded-xl border-2 border-dashed border-border/80 hover:border-primary/60 hover:bg-[var(--surface-subtle)]/60 flex flex-col items-center justify-center gap-2 text-muted-foreground transition-colors cursor-pointer"
                >
                  <Upload size={22} className="text-primary/75" />
                  <span className="text-[13px] font-medium text-foreground">
                    拖拽图片到此处，或点击上传
                  </span>
                  <span className="text-[11px]">
                    支持 PNG / JPG / WebP / GIF，单张不超过 5MB
                  </span>
                </button>
              ) : (
                <div className="grid grid-cols-4 gap-3">
                  {/* Inline uploading progress tiles */}
                  {uploadingTiles.map((tile) => (
                    <div
                      key={tile.id}
                      className="rounded-lg border border-primary/40 bg-card overflow-hidden flex flex-col"
                    >
                      <div className="relative aspect-square bg-[var(--surface-subtle)]">
                        <img
                          src={tile.previewUrl}
                          alt={tile.name}
                          className="w-full h-full object-cover opacity-50"
                        />
                        <div className="absolute inset-0 flex items-center justify-center">
                          <Loader2 size={18} className="animate-spin text-primary" />
                        </div>
                      </div>
                      <div className="px-2 py-1 text-[11px] text-muted-foreground truncate">
                        上传中...
                      </div>
                    </div>
                  ))}

                  {/* Existing project article-assets */}
                  {visibleAssets.map((asset) => {
                    const fileName = extractAssetFileName(asset.objectKey);
                    const src = articleAssetUrl(projectId, fileName);
                    const isSelected = selectedIds.includes(asset.id);
                    const label = asset.title || fileName;

                    return (
                      <div
                        key={asset.id}
                        className={`group relative rounded-lg border transition-all bg-card overflow-visible flex flex-col ${
                          isSelected
                            ? 'border-primary ring-2 ring-primary/25'
                            : 'border-border hover:border-primary/60'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => toggleSelect(asset.id)}
                          onDoubleClick={() => {
                            onInsertAssets([asset]);
                            onClose();
                          }}
                          className="relative aspect-square w-full overflow-hidden rounded-t-[7px] bg-[var(--surface-subtle)] cursor-pointer focus-visible:outline-none"
                        >
                          <img
                            src={src}
                            alt={label}
                            loading="lazy"
                            className="w-full h-full object-cover"
                          />
                          {/* Selection Check Badge */}
                          <span
                            className={`absolute top-1.5 left-1.5 w-5 h-5 rounded-full border flex items-center justify-center transition-all ${
                              isSelected
                                ? 'bg-primary border-primary text-primary-foreground shadow-xs'
                                : 'bg-black/35 border-white/70 text-transparent opacity-0 group-hover:opacity-100'
                            }`}
                          >
                            <Check size={12} />
                          </span>
                        </button>

                        {/* Hover Actions: Move to Folder / Delete */}
                        <div className="absolute top-1.5 right-1.5 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                          <div className="relative">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setMovingAssetId((prev) =>
                                  prev === asset.id ? null : asset.id,
                                );
                              }}
                              title="移至分组"
                              aria-label="移至分组"
                              className="w-6 h-6 rounded bg-black/55 hover:bg-black/75 text-white flex items-center justify-center cursor-pointer"
                            >
                              <FolderInput size={12} />
                            </button>
                            {movingAssetId === asset.id && (
                              <div className="absolute right-0 top-full mt-1 w-32 rounded-lg border border-border bg-card shadow-lg py-1 z-30 text-foreground">
                                <button
                                  type="button"
                                  onClick={() => void handleMoveAsset(asset.id, null)}
                                  className={`w-full px-2.5 py-1.5 text-left text-[11px] hover:bg-muted cursor-pointer ${
                                    !asset.folderId ? 'text-primary font-medium' : ''
                                  }`}
                                >
                                  未分组
                                </button>
                                {folders.map((f) => (
                                  <button
                                    key={f.id}
                                    type="button"
                                    onClick={() => void handleMoveAsset(asset.id, f.id)}
                                    className={`w-full px-2.5 py-1.5 text-left text-[11px] hover:bg-muted truncate cursor-pointer ${
                                      asset.folderId === f.id
                                        ? 'text-primary font-medium'
                                        : ''
                                    }`}
                                  >
                                    {f.name}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setPendingDeleteAsset(asset);
                            }}
                            title="删除图片"
                            aria-label="删除图片"
                            className="w-6 h-6 rounded bg-black/55 hover:bg-destructive text-white flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>

                        <div
                          title={label}
                          className="px-2 py-1 text-[11px] text-foreground/80 truncate border-t border-border/50"
                        >
                          {label}
                        </div>
                      </div>
                    );
                  })}

                  {/* Inline "+ 添加图片" Tile inside existing gallery */}
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="aspect-square rounded-lg border border-dashed border-border hover:border-primary/60 hover:bg-[var(--surface-subtle)]/70 flex flex-col items-center justify-center gap-1 text-muted-foreground hover:text-primary transition-colors cursor-pointer"
                  >
                    <Plus size={18} />
                    <span className="text-[11px]">添加图片</span>
                  </button>
                </div>
              )}
            </div>
          </div>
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
