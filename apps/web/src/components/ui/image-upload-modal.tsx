import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { ImagePlus, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalShell,
} from '@/components/ui/modal';
import {
  RejectedFilesBanner,
  UploadProgressBar,
  UploadQueueContent,
} from './image-upload-content';
import {
  DEFAULT_ACCEPTED_IMAGE_TYPES,
  DEFAULT_MAX_IMAGE_BYTES,
  formatMaxMbLabel,
} from './image-upload-utils';
import { useImageUploadQueue } from './use-image-upload-queue';

export { DEFAULT_ACCEPTED_IMAGE_TYPES, DEFAULT_MAX_IMAGE_BYTES };
const DEFAULT_CONCURRENCY = 3;

export interface ImageUploadTaggingOption {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

export interface ImageUploadModalProps {
  open: boolean;
  onClose: () => void;
  /** Target entity label shown in header, e.g. person display name */
  targetLabel?: string;
  /** Custom modal heading; defaults to "上传照片" */
  title?: string;
  /** Optional checkbox extension slot for non-person contexts */
  taggingOption?: ImageUploadTaggingOption;
  /** Files pre-seeded when modal is opened via external drag-drop */
  initialFiles?: File[];
  /** Upload handler for a single validated image file */
  onUploadFile: (file: File) => Promise<unknown>;
  /** Maximum file size in bytes (defaults to 5MB, matching backend MAX_MEDIA_BYTES) */
  maxFileBytes?: number;
  /** Maximum concurrent uploads (defaults to 3) */
  concurrency?: number;
  /** Allowed image MIME types */
  acceptedTypes?: readonly string[];
}

export const ImageUploadModal: React.FC<ImageUploadModalProps> = ({
  open,
  onClose,
  targetLabel,
  title = '上传照片',
  taggingOption,
  initialFiles,
  onUploadFile,
  maxFileBytes = DEFAULT_MAX_IMAGE_BYTES,
  concurrency = DEFAULT_CONCURRENCY,
  acceptedTypes = DEFAULT_ACCEPTED_IMAGE_TYPES,
}) => {
  const titleId = useId();
  const taggingCheckboxId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dragDepthRef = useRef(0);

  const [dragging, setDragging] = useState(false);
  const [confirmingCancel, setConfirmingCancel] = useState(false);

  const handleFilesAccepted = useCallback(() => {
    setConfirmingCancel(false);
  }, []);

  const {
    items,
    rejectedNotices,
    totalCount,
    successCount,
    errorCount,
    activeCount,
    isUploading,
    progressPercent,
    allSucceeded,
    enqueueFiles,
    handleRetryOne,
    handleRetryAllFailed,
    handleRemoveOne,
    cancelQueue,
    clearRejectedNotices,
  } = useImageUploadQueue({
    open,
    initialFiles,
    onUploadFile,
    maxFileBytes,
    concurrency,
    acceptedTypes,
    onFilesAccepted: handleFilesAccepted,
  });

  const acceptAttr = useMemo(() => acceptedTypes.join(','), [acceptedTypes]);
  const maxMbLabel = useMemo(
    () => formatMaxMbLabel(maxFileBytes),
    [maxFileBytes],
  );

  // Reset local modal UI state whenever the modal opens or closes
  useEffect(() => {
    dragDepthRef.current = 0;
    setDragging(false);
    setConfirmingCancel(false);
  }, [open]);

  const handleRequestClose = useCallback(() => {
    if (isUploading) {
      setConfirmingCancel(true);
      return;
    }
    onClose();
  }, [isUploading, onClose]);

  const handleForceCancel = () => {
    cancelQueue();
    setConfirmingCancel(false);
    onClose();
  };

  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current += 1;
    setDragging(true);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = 0;
    setDragging(false);
    enqueueFiles(e.dataTransfer.files);
  };

  const openFilePicker = () => {
    fileInputRef.current?.click();
  };

  const subtitleNode = taggingOption ? (
    <label
      htmlFor={taggingCheckboxId}
      className="inline-flex items-center gap-2 text-[13px] text-muted-foreground cursor-pointer select-none"
    >
      <input
        id={taggingCheckboxId}
        type="checkbox"
        checked={taggingOption.checked}
        onChange={(e) => taggingOption.onChange(e.target.checked)}
        className="h-3.5 w-3.5 rounded border-border accent-primary cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
      <span>{taggingOption.label}</span>
    </label>
  ) : targetLabel ? (
    <span>
      所有上传的照片将关联至{' '}
      <strong className="font-medium text-foreground">{targetLabel}</strong>
    </span>
  ) : undefined;

  return (
    <ModalShell
      open={open}
      onClose={handleRequestClose}
      size="xl"
      zIndexClass="z-[98]"
      ariaLabelledBy={titleId}
      closeOnBackdrop={!isUploading}
      closeOnEsc={!isUploading}
      data-testid="image-upload-modal"
    >
      <ModalHeader
        titleId={titleId}
        title={title}
        subtitle={subtitleNode}
        icon={
          <div className="w-9 h-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
            <ImagePlus size={18} aria-hidden="true" />
          </div>
        }
        onClose={handleRequestClose}
      />

      {totalCount > 0 && (
        <UploadProgressBar
          totalCount={totalCount}
          successCount={successCount}
          errorCount={errorCount}
          isUploading={isUploading}
          allSucceeded={allSucceeded}
          progressPercent={progressPercent}
          onRetryAllFailed={handleRetryAllFailed}
        />
      )}

      {rejectedNotices.length > 0 && (
        <RejectedFilesBanner
          notices={rejectedNotices}
          onDismiss={clearRejectedNotices}
        />
      )}

      {/* 隐藏文件选择器 */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={acceptAttr}
        data-testid="image-upload-file-input"
        onChange={(e) => {
          enqueueFiles(e.target.files);
          e.target.value = '';
        }}
        className="hidden"
      />

      {/* 主区域：空态拖拽区 / 缩略图队列网格 */}
      <ModalBody className="relative min-h-[300px] flex flex-col">
        <div
          onDragEnter={handleDragEnter}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className="relative flex-1 flex flex-col"
        >
          {dragging && items.length > 0 && (
            <div className="absolute inset-0 z-20 rounded-xl border-2 border-dashed border-primary bg-card/90 backdrop-blur-[2px] flex flex-col items-center justify-center gap-2 text-primary pointer-events-none">
              <Upload size={24} aria-hidden="true" />
              <span className="text-[14px] font-medium">松开即可加入上传队列</span>
            </div>
          )}

          <UploadQueueContent
            items={items}
            dragging={dragging}
            maxMbLabel={maxMbLabel}
            onOpenFilePicker={openFilePicker}
            onRemoveOne={handleRemoveOne}
            onRetryOne={handleRetryOne}
          />
        </div>
      </ModalBody>

      <ModalFooter className="justify-between">
        {confirmingCancel ? (
          <>
            <p className="text-[13px] text-destructive font-medium">
              仍有 {activeCount} 张照片正在上传，确认取消剩余队列？
            </p>
            <div className="flex items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setConfirmingCancel(false)}
              >
                继续上传
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={handleForceCancel}
              >
                确认取消
              </Button>
            </div>
          </>
        ) : (
          <>
            <span className="text-[12px] text-muted-foreground">
              {items.length > 0
                ? '可继续拖入或按 Ctrl+V 粘贴更多照片'
                : '单次可选择多张照片并发上传'}
            </span>
            <div className="flex items-center gap-2.5 shrink-0">
              <Button
                type="button"
                variant="outline"
                onClick={handleRequestClose}
              >
                取消
              </Button>
              <Button
                type="button"
                disabled={isUploading}
                onClick={onClose}
                data-testid="upload-done-btn"
              >
                {isUploading ? '上传中…' : '完成'}
              </Button>
            </div>
          </>
        )}
      </ModalFooter>
    </ModalShell>
  );
};
