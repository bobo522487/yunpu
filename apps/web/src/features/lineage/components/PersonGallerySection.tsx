import React, { useId, useRef, useState } from 'react';
import { ImagePlus, Trash2, UserCheck } from 'lucide-react';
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
  onUploadFile: (file: File) => Promise<unknown>;
  onSetAsAvatar: (item: PersonMediaLinkItem) => Promise<unknown>;
  onDeleteLink: (linkId: string) => Promise<unknown>;
}

export const PersonGallerySection: React.FC<PersonGallerySectionProps> = ({
  projectId,
  items,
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

  const handleRemove = async () => {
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
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        void handleFiles(e.dataTransfer.files);
      }}
      className={cn(
        'px-5 py-3.5 transition-colors',
        dragging && 'bg-[var(--surface-active)]',
      )}
    >
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <h3 className="text-[13px] font-semibold text-foreground">照片</h3>
        <button
          type="button"
          disabled={uploading}
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[12.5px] font-medium text-primary hover:bg-[var(--surface-active)] transition-colors cursor-pointer disabled:opacity-50"
        >
          <ImagePlus size={13} aria-hidden="true" />
          <span>{uploading ? '上传中' : '上传'}</span>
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

      {items.length === 0 ? (
        <div className="text-[12.5px] text-placeholder py-0.5">暂无</div>
      ) : (
        <div className="grid grid-cols-4 gap-2">
          {items.map((item) => {
            const src = resolveSrc(item);
            return (
              <button
                key={item.link.id}
                type="button"
                onClick={() => setActiveItem(item)}
                aria-label="预览照片"
                className="group relative aspect-square rounded-md overflow-hidden border border-border bg-[var(--surface-subtle)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <img
                  src={src}
                  alt={item.asset.title || ''}
                  loading="lazy"
                  className="w-full h-full object-cover"
                />
                {item.link.role === 'avatar' && (
                  <span className="absolute bottom-1 left-1 px-1 py-0.5 rounded bg-black/65 text-white text-[10px] leading-none">
                    肖像
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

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
              title={activeItem.asset.title || '照片'}
              onClose={() => setActiveItem(null)}
            />
            <ModalBody className="flex items-center justify-center bg-[var(--surface-subtle)]">
              <img
                src={resolveSrc(activeItem)}
                alt={activeItem.asset.title || ''}
                className="max-h-[60vh] max-w-full rounded object-contain"
              />
            </ModalBody>
            <ModalFooter className="justify-between">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={acting}
                onClick={() => void handleRemove()}
                className="text-destructive hover:text-destructive hover:bg-destructive/10"
              >
                <Trash2 size={14} aria-hidden="true" />
                <span>移除</span>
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
                    {activeItem.link.role === 'avatar' ? '当前肖像' : '设为肖像'}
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
