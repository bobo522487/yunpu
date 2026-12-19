import React, { useRef } from 'react';
import type { FolderDto, MediaAssetDto } from '@yunpu/shared';
import {
  Check,
  FolderInput,
  ImagePlus,
  Loader2,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DEFAULT_ACCEPTED_IMAGE_TYPES } from '@/components/ui/image-upload-utils';
import { extractAssetFileName } from '../domain/articleAssetUtils';
import { articleAssetUrl } from '../api';

export interface ArticleImageUploadingTile {
  id: string;
  name: string;
  previewUrl: string;
}

interface ArticleImageGalleryPaneProps {
  projectId: string;
  activeFolderLabel: string;
  loading: boolean;
  dragging: boolean;
  folders: FolderDto[];
  visibleAssets: MediaAssetDto[];
  uploadingTiles: ArticleImageUploadingTile[];
  selectedIds: string[];
  movingAssetId: string | null;
  onSetDragging: (dragging: boolean) => void;
  onUploadFiles: (incoming: FileList | File[] | null) => void;
  onToggleSelect: (assetId: string) => void;
  onDoubleClickAsset: (asset: MediaAssetDto) => void;
  onToggleMoveMenu: (assetId: string) => void;
  onMoveAsset: (assetId: string, nextFolderId: string | null) => void;
  onRequestDeleteAsset: (asset: MediaAssetDto) => void;
}

export const ArticleImageGalleryPane: React.FC<ArticleImageGalleryPaneProps> = ({
  projectId,
  activeFolderLabel,
  loading,
  dragging,
  folders,
  visibleAssets,
  uploadingTiles,
  selectedIds,
  movingAssetId,
  onSetDragging,
  onUploadFiles,
  onToggleSelect,
  onDoubleClickAsset,
  onToggleMoveMenu,
  onMoveAsset,
  onRequestDeleteAsset,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragDepthRef = useRef(0);

  return (
  <div
    className="flex-1 min-w-0 flex flex-col min-h-0 relative bg-background"
    onDragEnter={(e) => {
      e.preventDefault();
      dragDepthRef.current += 1;
      onSetDragging(true);
    }}
    onDragOver={(e) => {
      e.preventDefault();
    }}
    onDragLeave={(e) => {
      e.preventDefault();
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (dragDepthRef.current === 0) onSetDragging(false);
    }}
    onDrop={(e) => {
      e.preventDefault();
      dragDepthRef.current = 0;
      onSetDragging(false);
      if (e.dataTransfer.files?.length) {
        onUploadFiles(e.dataTransfer.files);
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
          onUploadFiles(e.target.files);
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
                  onClick={() => onToggleSelect(asset.id)}
                  onDoubleClick={() => onDoubleClickAsset(asset)}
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
                        onToggleMoveMenu(asset.id);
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
                          onClick={() => onMoveAsset(asset.id, null)}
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
                            onClick={() => onMoveAsset(asset.id, f.id)}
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
                      onRequestDeleteAsset(asset);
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
  );
};
