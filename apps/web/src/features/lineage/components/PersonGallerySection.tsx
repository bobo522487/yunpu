import React, { useId, useRef, useState } from 'react';
import { ChevronDown, ImagePlus, Trash2, Upload, UserCheck } from 'lucide-react';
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
  collapsed: boolean;
  onToggleCollapse: () => void;
  onUploadFile: (file: File) => Promise<unknown>;
  onSetAsAvatar: (item: PersonMediaLinkItem) => Promise<unknown>;
  onDeleteLink: (linkId: string) => Promise<unknown>;
}

const ACCEPTED_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

export const PersonGallerySection: React.FC<PersonGallerySectionProps> = ({
  projectId,
  items,
  collapsed,
  onToggleCollapse,
  onUploadFile,
  onSetAsAvatar,
  onDeleteLink,
}) => {
  const lightboxTitleId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dragDepthRef = useRef(0);
  const [pendingCount, setPendingCount] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [activeItem, setActiveItem] = useState<PersonMediaLinkItem | null>(
    null,
  );
  const [acting, setActing] = useState(false);

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList).filter(
      (f) => !f.type || ACCEPTED_TYPES.has(f.type),
    );
    if (files.length === 0) return;

    setPendingCount((c) => c + files.length);
    for (const file of files) {
      try {
        await onUploadFile(file);
      } finally {
        setPendingCount((c) => Math.max(0, c - 1));
      }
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
        void handleFiles(e.dataTransfer.files);
      }}
      className="px-5 py-3.5 relative"
    >
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          aria-expanded={!collapsed}
          onClick={onToggleCollapse}
          className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-foreground hover:text-primary transition-colors cursor-pointer"
        >
          <ChevronDown
            size={14}
            aria-hidden="true"
            className={cn(
              'text-muted-foreground transition-transform duration-[var(--motion-fast)]',
              collapsed ? '-rotate-90' : '',
            )}
          />
          <span>照片</span>
          {collapsed && items.length > 0 && (
            <span className="text-[11.5px] font-mono font-normal text-muted-foreground tabular-nums">
              {items.length}
            </span>
          )}
        </button>

        {!collapsed && (
          <>
            <button
              type="button"
              disabled={pendingCount > 0}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[12.5px] font-medium text-primary hover:bg-[var(--surface-active)] transition-colors cursor-pointer disabled:opacity-50"
            >
              <ImagePlus size={13} aria-hidden="true" />
              <span>{pendingCount > 0 ? '上传中' : '上传'}</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/png,image/jpeg,image/webp,image/gif"
              onChange={(e) => {
                void handleFiles(e.target.files);
                e.target.value = '';
              }}
              className="hidden"
            />
          </>
        )}
      </div>

      <div
        data-state={collapsed ? 'closed' : 'open'}
        className="yp-accordion-grid"
      >
        <div className="yp-accordion-inner">
          <div className="mt-2.5 relative">
            {dragging && (
              <div className="absolute inset-0 z-10 rounded-lg border-2 border-dashed border-primary bg-card/90 backdrop-blur-[1px] flex items-center justify-center gap-1.5 text-[13px] font-medium text-primary pointer-events-none">
                <Upload size={15} aria-hidden="true" />
                <span>松开上传</span>
              </div>
            )}

            {items.length === 0 && pendingCount === 0 ? (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full py-4 px-3 rounded-lg border border-dashed border-border/80 hover:border-primary/60 hover:bg-[var(--surface-subtle)] text-[12.5px] text-muted-foreground transition-colors cursor-pointer"
              >
                拖拽或点击上传图片
              </button>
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
                {Array.from({ length: pendingCount }).map((_, idx) => (
                  <div
                    key={`pending-${idx}`}
                    aria-label="上传中"
                    className="aspect-square rounded-md border border-border bg-muted/60 animate-pulse"
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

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
