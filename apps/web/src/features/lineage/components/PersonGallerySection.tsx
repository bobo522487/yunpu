import React, { useId, useRef, useState } from 'react';
import { ImagePlus, Trash2, Upload, UserCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ImageUploadModal } from '@/components/ui/image-upload-modal';
import {
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalShell,
} from '@/components/ui/modal';
import { projectMediaUrl, type PersonMediaLinkItem } from '../api';
import { PersonSectionCard } from './PersonSectionCard';

interface PersonGallerySectionProps {
  projectId: string;
  personName?: string;
  items: PersonMediaLinkItem[];
  loading?: boolean;
  errorMessage?: string | null;
  actionError?: string | null;
  onRetry?: () => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onUploadFile: (file: File) => Promise<unknown>;
  onSetAsAvatar: (item: PersonMediaLinkItem) => Promise<unknown>;
  onDeleteLink: (linkId: string) => Promise<{ ok: boolean } | boolean | unknown>;
  eventLabelById?: ReadonlyMap<string, string>;
  readOnly?: boolean;
}

export const PersonGallerySection: React.FC<PersonGallerySectionProps> = ({
  projectId,
  personName,
  items,
  loading = false,
  errorMessage = null,
  actionError = null,
  onRetry,
  collapsed,
  onToggleCollapse,
  onUploadFile,
  onSetAsAvatar,
  onDeleteLink,
  eventLabelById,
  readOnly = false,
}) => {
  const lightboxTitleId = useId();
  const dragDepthRef = useRef(0);
  const [dragging, setDragging] = useState(false);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [initialUploadFiles, setInitialUploadFiles] = useState<
    File[] | undefined
  >(undefined);
  const [activeItem, setActiveItem] = useState<PersonMediaLinkItem | null>(
    null,
  );
  const [confirmCascadeDelete, setConfirmCascadeDelete] = useState(false);
  const [acting, setActing] = useState(false);

  const openLightbox = (item: PersonMediaLinkItem) => {
    setConfirmCascadeDelete(false);
    setActiveItem(item);
  };

  const closeLightbox = () => {
    setConfirmCascadeDelete(false);
    setActiveItem(null);
  };

  const activeLinkedEventLabels = (() => {
    const ids = activeItem?.linkedEventIds ?? [];
    if (ids.length === 0) return [];
    const labels: string[] = [];
    for (const id of ids) {
      const label = eventLabelById?.get(id) ?? '相关事件';
      if (!labels.includes(label)) labels.push(label);
    }
    return labels;
  })();

  const openUploadModal = (files?: File[]) => {
    setInitialUploadFiles(files && files.length > 0 ? files : undefined);
    setUploadModalOpen(true);
  };

  const closeUploadModal = () => {
    setUploadModalOpen(false);
    setInitialUploadFiles(undefined);
  };

  const resolveSrc = (item: PersonMediaLinkItem) => {
    const fileName =
      item.asset.objectKey.split('/').pop() ?? item.asset.objectKey;
    return projectMediaUrl(projectId, fileName);
  };

  const handleSetAvatar = async () => {
    if (!activeItem || acting) return;
    setActing(true);
    try {
      const result = await onSetAsAvatar(activeItem);
      if (result !== null && result !== false) {
        setActiveItem(null);
      }
    } catch {
      // Error state is handled by PersonDetail
    } finally {
      setActing(false);
    }
  };

  const handleRemove = async (confirmed = false) => {
    if (!activeItem || acting) return;
    if (activeLinkedEventLabels.length > 0 && !confirmed) {
      setConfirmCascadeDelete(true);
      return;
    }
    setActing(true);
    try {
      const result = await onDeleteLink(activeItem.link.id);
      const ok =
        typeof result === 'object' && result !== null && 'ok' in result
          ? Boolean((result as { ok?: boolean }).ok)
          : result !== false && result !== null;
      if (ok) {
        closeLightbox();
      }
    } catch {
      // Error state is handled by PersonDetail
    } finally {
      setActing(false);
    }
  };

  if (readOnly && !loading && !errorMessage && items.length === 0) {
    return null;
  }

  const uploadAction = !readOnly ? (
    <button
      type="button"
      onClick={() => openUploadModal()}
      className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[13px] font-medium text-primary hover:bg-[var(--surface-active)] transition-colors duration-[var(--motion-fast)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <ImagePlus size={13} aria-hidden="true" />
      <span>上传</span>
    </button>
  ) : undefined;

  return (
    <>
      <PersonSectionCard
        testId="section-card-gallery"
        title="照片"
        collapsed={collapsed}
        onToggleCollapse={onToggleCollapse}
        collapsedCount={items.length}
        actions={uploadAction}
        onDragEnter={
          readOnly
            ? undefined
            : (e) => {
                e.preventDefault();
                dragDepthRef.current += 1;
                setDragging(true);
              }
        }
        onDragOver={
          readOnly
            ? undefined
            : (e) => {
                e.preventDefault();
              }
        }
        onDragLeave={
          readOnly
            ? undefined
            : (e) => {
                e.preventDefault();
                dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
                if (dragDepthRef.current === 0) setDragging(false);
              }
        }
        onDrop={
          readOnly
            ? undefined
            : (e) => {
                e.preventDefault();
                dragDepthRef.current = 0;
                setDragging(false);
                const dropped = Array.from(e.dataTransfer.files);
                if (dropped.length > 0) {
                  openUploadModal(dropped);
                }
              }
        }
      >
        <div className="relative">
          {dragging && (
            <div className="absolute inset-0 z-10 rounded-lg border-2 border-dashed border-primary bg-card/90 backdrop-blur-[1px] flex items-center justify-center gap-1.5 text-[13px] font-medium text-primary pointer-events-none">
              <Upload size={15} aria-hidden="true" />
              <span>松开上传</span>
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="mb-2.5 rounded-md border border-destructive/25 bg-destructive/10 px-3 py-2 text-[12px] text-destructive flex items-center justify-between gap-2"
            >
              <span>照片加载失败：{errorMessage}</span>
              {onRetry && (
                <button
                  type="button"
                  disabled={loading}
                  onClick={onRetry}
                  className="shrink-0 font-medium underline hover:no-underline cursor-pointer disabled:opacity-50"
                >
                  {loading ? '重试中…' : '重试'}
                </button>
              )}
            </div>
          )}

          {items.length === 0 ? (
            loading ? (
              <div className="grid grid-cols-4 gap-2" aria-label="正在加载照片">
                <div className="aspect-square rounded-md bg-[var(--surface-subtle)] animate-pulse" />
                <div className="aspect-square rounded-md bg-[var(--surface-subtle)] animate-pulse" />
              </div>
            ) : errorMessage ? null : readOnly ? (
              <div className="text-[14px] text-placeholder py-0.5">暂无照片</div>
            ) : (
              <button
                type="button"
                onClick={() => openUploadModal()}
                className="w-full py-4 px-3 rounded-lg border border-dashed border-border/80 hover:border-primary/60 hover:bg-[var(--surface-subtle)] text-[13px] text-muted-foreground transition-colors duration-[var(--motion-fast)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                拖拽或点击上传图片
              </button>
            )
          ) : (
            <div className="grid grid-cols-4 gap-2">
              {items.map((item) => {
                const src = resolveSrc(item);
                return (
                  <button
                    key={item.link.id}
                    type="button"
                    onClick={() => openLightbox(item)}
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
                      <span className="absolute bottom-1 left-1 px-1 py-0.5 rounded bg-black/65 text-white text-[12px] leading-none">
                        肖像
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </PersonSectionCard>

      <ImageUploadModal
        open={uploadModalOpen}
        onClose={closeUploadModal}
        targetLabel={personName}
        initialFiles={initialUploadFiles}
        onUploadFile={onUploadFile}
      />

      <ModalShell
        open={Boolean(activeItem)}
        onClose={closeLightbox}
        size="xl"
        zIndexClass="z-[98]"
        ariaLabelledBy={lightboxTitleId}
      >
        {activeItem && (
          <>
            <ModalHeader
              titleId={lightboxTitleId}
              title={activeItem.asset.title || '照片'}
              onClose={closeLightbox}
            />
            <ModalBody className="flex flex-col items-center justify-center gap-3 bg-[var(--surface-subtle)]">
              <img
                src={resolveSrc(activeItem)}
                alt={activeItem.asset.title || ''}
                className="max-h-[60vh] max-w-full rounded object-contain"
              />
              {activeLinkedEventLabels.length > 0 && (
                <div className="w-full flex flex-wrap items-center gap-1.5 text-[12px] text-muted-foreground">
                  <span>关联事件：</span>
                  {activeLinkedEventLabels.map((label) => (
                    <span
                      key={label}
                      className="inline-flex items-center rounded-full border border-border bg-card px-2 py-0.5 text-[12px] text-foreground"
                    >
                      {label}
                    </span>
                  ))}
                </div>
              )}
              {confirmCascadeDelete && activeLinkedEventLabels.length > 0 && (
                <div
                  role="alert"
                  className="w-full rounded-md border border-destructive/25 bg-destructive/10 px-3 py-2 text-[12px] text-destructive"
                >
                  该照片正被「{activeLinkedEventLabels.join('、')}」引用，删除后将一并移除事件引用。
                </div>
              )}
              {actionError && (
                <div
                  role="alert"
                  className="w-full rounded-md border border-destructive/25 bg-destructive/10 px-3 py-2 text-[12px] text-destructive"
                >
                  {actionError}
                </div>
              )}
            </ModalBody>
            <ModalFooter
              className={readOnly ? 'justify-end' : 'justify-between'}
            >
              {!readOnly &&
                (confirmCascadeDelete ? (
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      disabled={acting}
                      onClick={() => void handleRemove(true)}
                    >
                      确认删除
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={acting}
                      onClick={() => setConfirmCascadeDelete(false)}
                    >
                      取消
                    </Button>
                  </div>
                ) : (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={acting}
                    onClick={() => void handleRemove(false)}
                    className="text-destructive hover:text-destructive hover:bg-destructive/10"
                  >
                    <Trash2 size={14} aria-hidden="true" />
                    <span>移除</span>
                  </Button>
                ))}
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={closeLightbox}
                >
                  关闭
                </Button>
                {!readOnly && (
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
                )}
              </div>
            </ModalFooter>
          </>
        )}
      </ModalShell>
    </>
  );
};
