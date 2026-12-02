import React, { useId, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  ImagePlus,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalShell,
} from '@/components/ui/modal';
import { cn } from '../../../lib/utils';
import { projectMediaUrl, type PersonMediaLinkItem } from '../api';

interface PersonGallerySectionProps {
  projectId: string;
  items: PersonMediaLinkItem[];
  loading?: boolean;
  expanded: boolean;
  onToggleExpand: () => void;
  onUploadFile: (file: File) => Promise<unknown>;
  onSetAsAvatar: (item: PersonMediaLinkItem) => Promise<unknown>;
  onDeleteLink: (linkId: string) => Promise<unknown>;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const PersonGallerySection: React.FC<PersonGallerySectionProps> = ({
  projectId,
  items,
  loading = false,
  expanded,
  onToggleExpand,
  onUploadFile,
  onSetAsAvatar,
  onDeleteLink,
}) => {
  const lightboxTitleId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [activeItem, setActiveItem] = useState<PersonMediaLinkItem | null>(
    null,
  );
  const [acting, setActing] = useState(false);

  const handleFiles = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      await onUploadFile(file);
    } finally {
      setUploading(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    void handleFiles(e.dataTransfer.files);
  };

  const resolveSrc = (item: PersonMediaLinkItem) => {
    const fileName =
      item.asset.objectKey.split('/').pop() ?? item.asset.objectKey;
    return projectMediaUrl(projectId, fileName);
  };

  const handleSetAvatar = async () => {
    if (!activeItem) return;
    setActing(true);
    try {
      await onSetAsAvatar(activeItem);
      setActiveItem(null);
    } finally {
      setActing(false);
    }
  };

  const handleRemoveFromLightbox = async () => {
    if (!activeItem) return;
    setActing(true);
    try {
      await onDeleteLink(activeItem.link.id);
      setActiveItem(null);
    } finally {
      setActing(false);
    }
  };

  return (
    <section
      data-testid="section-card-gallery"
      className="px-5 py-4"
    >
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          aria-expanded={expanded}
          onClick={onToggleExpand}
          className="flex items-center gap-1.5 text-left py-1 rounded text-[14px] font-semibold text-foreground hover:text-primary transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span>人物图集</span>
          <span className="text-[12px] font-mono font-medium text-muted-foreground tabular-nums">
            ({items.length})
          </span>
          {expanded ? (
            <ChevronUp
              size={14}
              className="text-muted-foreground"
              aria-hidden="true"
            />
          ) : (
            <ChevronDown
              size={14}
              className="text-muted-foreground"
              aria-hidden="true"
            />
          )}
        </button>

        <button
          type="button"
          disabled={uploading}
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[13px] font-semibold text-primary hover:bg-[var(--surface-active)] transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
        >
          <ImagePlus size={14} aria-hidden="true" />
          <span>{uploading ? '上传中...' : '上传图片'}</span>
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          onChange={(e) => {
            void handleFiles(e.target.files);
            e.target.value = '';
          }}
          className="hidden"
        />
      </div>

      {expanded && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className={cn(
            'mt-3 rounded-lg transition-colors',
            dragging &&
              'ring-2 ring-primary/50 bg-[var(--surface-active)] p-2 -m-2',
          )}
        >
          {loading ? (
            <p className="text-[12.5px] text-muted-foreground">加载中...</p>
          ) : items.length === 0 ? (
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="w-full py-5 px-4 rounded-lg border border-dashed border-border hover:border-primary/60 hover:bg-[var(--surface-subtle)] text-center transition-colors cursor-pointer"
            >
              <ImagePlus
                size={20}
                className="mx-auto text-muted-foreground mb-1.5"
                aria-hidden="true"
              />
              <div className="text-[13px] font-medium text-foreground">
                点击或拖拽老照片、合影至此上传
              </div>
              <div className="text-[11.5px] text-muted-foreground mt-0.5">
                仅支持 PNG / JPEG / WEBP / GIF，单张不超过 5MB
              </div>
            </button>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              {items.map((item) => {
                const src = resolveSrc(item);
                const isAvatar = item.link.role === 'avatar';
                return (
                  <div
                    key={item.link.id}
                    className="group relative aspect-square rounded-lg overflow-hidden border border-border bg-[var(--surface-subtle)]"
                  >
                    <button
                      type="button"
                      onClick={() => setActiveItem(item)}
                      aria-label={`预览图片 ${item.asset.title || ''}`}
                      className="w-full h-full block cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <img
                        src={src}
                        alt={item.asset.title || '人物图集照片'}
                        loading="lazy"
                        className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                      />
                    </button>
                    {isAvatar && (
                      <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-black/65 text-white text-[10px] font-medium leading-none pointer-events-none">
                        肖像
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 灯箱预览弹窗 */}
      <ModalShell
        open={Boolean(activeItem)}
        onClose={() => setActiveItem(null)}
        size="xl"
        zIndexClass="z-[98]"
        ariaLabelledBy={lightboxTitleId}
      >
        {activeItem && (
          <>
            <ModalHeader
              titleId={lightboxTitleId}
              title={activeItem.asset.title || '照片预览'}
              subtitle={`${activeItem.asset.mimeType} · ${formatFileSize(activeItem.asset.sizeBytes)}`}
              onClose={() => setActiveItem(null)}
            />
            <ModalBody className="flex items-center justify-center bg-[var(--surface-subtle)]">
              <img
                src={resolveSrc(activeItem)}
                alt={activeItem.asset.title || '人物图集照片预览'}
                className="max-h-[60vh] max-w-full rounded-md object-contain"
              />
            </ModalBody>
            <ModalFooter className="justify-between">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={acting}
                onClick={() => void handleRemoveFromLightbox()}
                className="text-destructive hover:text-destructive hover:bg-destructive/10"
              >
                <Trash2 size={14} aria-hidden="true" />
                <span>解除关联</span>
              </Button>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setActiveItem(null)}
                >
                  关闭
                </Button>
                <Button
                  type="button"
                  disabled={acting || activeItem.link.role === 'avatar'}
                  onClick={() => void handleSetAvatar()}
                >
                  <UserCheck size={14} aria-hidden="true" />
                  <span>
                    {activeItem.link.role === 'avatar' ? '已是当前肖像' : '设为肖像'}
                  </span>
                </Button>
              </div>
            </ModalFooter>
          </>
        )}
      </ModalShell>
    </section>
  );
};
