import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ImagePlus,
  Loader2,
  Plus,
  RotateCw,
  Upload,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalShell,
} from '@/components/ui/modal';
import { cn } from '../../lib/utils';
import {
  DEFAULT_ACCEPTED_IMAGE_TYPES,
  DEFAULT_MAX_IMAGE_BYTES,
  formatFileSize,
  formatMaxMbLabel,
  validateImageFiles,
} from './image-upload-utils';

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

type UploadStatus = 'queued' | 'uploading' | 'success' | 'error';

interface UploadQueueItem {
  id: string;
  file: File;
  previewUrl: string;
  status: UploadStatus;
  errorMessage?: string;
}

interface RejectedFileNotice {
  id: string;
  fileName: string;
  reason: string;
}

let itemSeq = 0;
function nextId(prefix: string): string {
  itemSeq += 1;
  return `${prefix}-${Date.now()}-${itemSeq}`;
}

function extractErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim()) {
    return error.message.trim();
  }
  if (typeof error === 'string' && error.trim()) {
    return error.trim();
  }
  return '上传失败，请重试';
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
  const inFlightRef = useRef(0);
  const sessionRef = useRef(0);
  const cancelledRef = useRef(false);
  const previewUrlsRef = useRef<Set<string>>(new Set());
  const onUploadFileRef = useRef(onUploadFile);
  onUploadFileRef.current = onUploadFile;

  const [items, setItems] = useState<UploadQueueItem[]>([]);
  const [rejectedNotices, setRejectedNotices] = useState<RejectedFileNotice[]>(
    [],
  );
  const [dragging, setDragging] = useState(false);
  const [confirmingCancel, setConfirmingCancel] = useState(false);

  const acceptAttr = useMemo(() => acceptedTypes.join(','), [acceptedTypes]);
  const maxMbLabel = useMemo(
    () => formatMaxMbLabel(maxFileBytes),
    [maxFileBytes],
  );

  const revokePreview = useCallback((url: string) => {
    if (previewUrlsRef.current.has(url)) {
      previewUrlsRef.current.delete(url);
      URL.revokeObjectURL(url);
    }
  }, []);

  const revokeAllPreviews = useCallback(() => {
    for (const url of previewUrlsRef.current) {
      URL.revokeObjectURL(url);
    }
    previewUrlsRef.current.clear();
  }, []);

  // Cleanup all object URLs on unmount
  useEffect(() => {
    return () => {
      revokeAllPreviews();
    };
  }, [revokeAllPreviews]);

  const enqueueFiles = useCallback(
    (incoming: File[] | FileList | null) => {
      if (!incoming || incoming.length === 0) return;
      const { accepted, rejected } = validateImageFiles(Array.from(incoming), {
        acceptedTypes,
        maxFileBytes,
      });

      const notices: RejectedFileNotice[] = rejected.map((r) => ({
        id: nextId('rej'),
        fileName: r.fileName,
        reason: r.reason,
      }));
      const validItems: UploadQueueItem[] = accepted.map((file) => {
        const previewUrl = URL.createObjectURL(file);
        previewUrlsRef.current.add(previewUrl);
        return {
          id: nextId('img'),
          file,
          previewUrl,
          status: 'queued',
        };
      });

      if (notices.length > 0) {
        setRejectedNotices((prev) => [...notices, ...prev]);
      }
      if (validItems.length > 0) {
        cancelledRef.current = false;
        setConfirmingCancel(false);
        setItems((prev) => [...prev, ...validItems]);
      }
    },
    [acceptedTypes, maxFileBytes],
  );

  // Reset state whenever the modal opens or closes
  useEffect(() => {
    if (open) {
      sessionRef.current += 1;
      cancelledRef.current = false;
      inFlightRef.current = 0;
      dragDepthRef.current = 0;
      setDragging(false);
      setConfirmingCancel(false);
      setRejectedNotices([]);
      setItems([]);
      revokeAllPreviews();

      if (initialFiles && initialFiles.length > 0) {
        enqueueFiles(initialFiles);
      }
    } else {
      sessionRef.current += 1;
      cancelledRef.current = true;
      inFlightRef.current = 0;
      dragDepthRef.current = 0;
      setDragging(false);
      setConfirmingCancel(false);
      setRejectedNotices([]);
      setItems([]);
      revokeAllPreviews();
    }
  }, [open, initialFiles, enqueueFiles, revokeAllPreviews]);

  // Clipboard paste support (Ctrl/Cmd + V) while modal is open
  useEffect(() => {
    if (!open) return;
    const handlePaste = (e: ClipboardEvent) => {
      const clipboardItems = e.clipboardData?.items;
      if (!clipboardItems || clipboardItems.length === 0) return;
      const files: File[] = [];
      for (const item of Array.from(clipboardItems)) {
        if (item.kind === 'file') {
          const file = item.getAsFile();
          if (file) files.push(file);
        }
      }
      if (files.length > 0) {
        e.preventDefault();
        enqueueFiles(files);
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [open, enqueueFiles]);

  // Concurrent upload scheduler (default 3 in-flight)
  useEffect(() => {
    if (!open || cancelledRef.current) return;
    const availableSlots = Math.max(0, concurrency - inFlightRef.current);
    if (availableSlots === 0) return;

    const nextBatch = items
      .filter((item) => item.status === 'queued')
      .slice(0, availableSlots);
    if (nextBatch.length === 0) return;

    const currentSession = sessionRef.current;
    const batchIds = new Set(nextBatch.map((item) => item.id));
    inFlightRef.current += nextBatch.length;

    setItems((prev) =>
      prev.map((item) =>
        batchIds.has(item.id)
          ? { ...item, status: 'uploading', errorMessage: undefined }
          : item,
      ),
    );

    for (const entry of nextBatch) {
      void (async () => {
        try {
          await onUploadFileRef.current(entry.file);
          if (sessionRef.current !== currentSession) return;
          inFlightRef.current = Math.max(0, inFlightRef.current - 1);
          setItems((prev) =>
            prev.map((item) =>
              item.id === entry.id
                ? { ...item, status: 'success', errorMessage: undefined }
                : item,
            ),
          );
        } catch (err) {
          if (sessionRef.current !== currentSession) return;
          inFlightRef.current = Math.max(0, inFlightRef.current - 1);
          const msg = extractErrorMessage(err);
          setItems((prev) =>
            prev.map((item) =>
              item.id === entry.id
                ? { ...item, status: 'error', errorMessage: msg }
                : item,
            ),
          );
        }
      })();
    }
  }, [open, items, concurrency]);

  const totalCount = items.length;
  const successCount = items.filter((i) => i.status === 'success').length;
  const errorCount = items.filter((i) => i.status === 'error').length;
  const activeCount = items.filter(
    (i) => i.status === 'queued' || i.status === 'uploading',
  ).length;
  const isUploading = activeCount > 0;
  const progressPercent =
    totalCount === 0
      ? 0
      : Math.round(((successCount + errorCount) / totalCount) * 100);
  const allSucceeded = totalCount > 0 && successCount === totalCount;

  const handleRetryOne = (id: string) => {
    cancelledRef.current = false;
    setItems((prev) =>
      prev.map((item) =>
        item.id === id
          ? { ...item, status: 'queued', errorMessage: undefined }
          : item,
      ),
    );
  };

  const handleRetryAllFailed = () => {
    cancelledRef.current = false;
    setItems((prev) =>
      prev.map((item) =>
        item.status === 'error'
          ? { ...item, status: 'queued', errorMessage: undefined }
          : item,
      ),
    );
  };

  const handleRemoveOne = (id: string) => {
    setItems((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target) revokePreview(target.previewUrl);
      return prev.filter((item) => item.id !== id);
    });
  };

  const handleRequestClose = useCallback(() => {
    if (isUploading) {
      setConfirmingCancel(true);
      return;
    }
    onClose();
  }, [isUploading, onClose]);

  const handleForceCancel = () => {
    cancelledRef.current = true;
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

      {/* 整体上传进度条 */}
      {totalCount > 0 && (
        <div
          data-testid="upload-progress-bar"
          className="px-6 py-3 border-b border-border bg-[var(--surface-subtle)]/70 shrink-0"
        >
          <div className="flex items-center justify-between gap-3 text-[13px]">
            <div className="flex items-center gap-2 min-w-0">
              {isUploading ? (
                <Loader2
                  size={15}
                  aria-hidden="true"
                  className="text-primary animate-spin shrink-0"
                />
              ) : errorCount > 0 ? (
                <AlertCircle
                  size={15}
                  aria-hidden="true"
                  className="text-destructive shrink-0"
                />
              ) : (
                <CheckCircle2
                  size={15}
                  aria-hidden="true"
                  className="text-emerald-600 dark:text-emerald-400 shrink-0"
                />
              )}
              <span className="font-medium text-foreground tabular-nums">
                已上传 {successCount}/{totalCount}
              </span>
              {isUploading && (
                <span className="text-muted-foreground text-[12px]">
                  上传中…
                </span>
              )}
              {!isUploading && errorCount > 0 && (
                <span className="text-destructive text-[12px] tabular-nums">
                  {errorCount} 张失败
                </span>
              )}
              {allSucceeded && (
                <span className="text-emerald-600 dark:text-emerald-400 text-[12px]">
                  全部完成
                </span>
              )}
            </div>

            {!isUploading && errorCount > 0 && (
              <button
                type="button"
                onClick={handleRetryAllFailed}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[12px] font-medium text-primary hover:bg-[var(--surface-active)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring shrink-0"
              >
                <RotateCw size={12} aria-hidden="true" />
                <span>重试失败项</span>
              </button>
            )}
          </div>

          <div
            role="progressbar"
            aria-label="整体上传进度"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progressPercent}
            className="mt-2 h-1.5 w-full rounded-full bg-border/80 overflow-hidden"
          >
            <div
              style={{ width: `${progressPercent}%` }}
              className={cn(
                'h-full rounded-full transition-[width] duration-300 ease-out',
                errorCount > 0 && !isUploading
                  ? 'bg-amber-500'
                  : allSucceeded
                    ? 'bg-emerald-600 dark:bg-emerald-500'
                    : 'bg-primary',
              )}
            />
          </div>
        </div>
      )}

      {/* 客户端前置校验错误汇总条 */}
      {rejectedNotices.length > 0 && (
        <div
          role="alert"
          data-testid="upload-rejected-banner"
          className="px-6 py-2.5 border-b border-destructive/20 bg-destructive/8 text-destructive text-[12px] flex items-start justify-between gap-3 shrink-0"
        >
          <div className="flex items-start gap-2 min-w-0">
            <AlertCircle
              size={14}
              aria-hidden="true"
              className="shrink-0 mt-0.5"
            />
            <div className="min-w-0 space-y-0.5">
              {rejectedNotices.slice(0, 3).map((notice) => (
                <p key={notice.id} className="truncate">
                  <span className="font-medium">{notice.fileName}</span>：
                  {notice.reason}
                </p>
              ))}
              {rejectedNotices.length > 3 && (
                <p className="text-destructive/80">
                  另有 {rejectedNotices.length - 3} 个文件未通过校验
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setRejectedNotices([])}
            aria-label="关闭校验提示"
            className="p-0.5 rounded hover:bg-destructive/15 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring shrink-0"
          >
            <X size={14} />
          </button>
        </div>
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
      <ModalBody
        className="relative min-h-[300px] flex flex-col"
      >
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

          {items.length === 0 ? (
            <div
              data-testid="upload-dropzone"
              className={cn(
                'flex-1 min-h-[260px] rounded-xl border-2 border-dashed transition-colors px-6 py-10 flex flex-col items-center justify-center text-center',
                dragging
                  ? 'border-primary bg-primary/[0.05]'
                  : 'border-border/80 bg-[var(--surface-subtle)]/50 hover:border-primary/50 hover:bg-[var(--surface-subtle)]',
              )}
            >
              <div
                className={cn(
                  'w-14 h-14 rounded-2xl border flex items-center justify-center transition-colors shadow-xs',
                  dragging
                    ? 'bg-primary/10 border-primary/40 text-primary'
                    : 'bg-card border-border text-primary',
                )}
              >
                <Upload size={24} aria-hidden="true" />
              </div>

              <p className="mt-4 text-[15px] font-medium text-foreground">
                {dragging ? '松开鼠标开始上传' : '将照片拖曳至此'}
              </p>

              <span className="my-2 text-[12px] text-muted-foreground">或</span>

              <Button
                type="button"
                onClick={openFilePicker}
                data-testid="upload-select-files-btn"
              >
                选择文件
              </Button>

              <p className="mt-4 text-[12px] text-muted-foreground">
                支持 PNG、JPG、WebP、GIF · 单张不超过 {maxMbLabel} · 支持 Ctrl+V 粘贴
              </p>
            </div>
          ) : (
            <div
              data-testid="upload-queue-grid"
              className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3"
            >
              {items.map((item) => (
                <div
                  key={item.id}
                  data-testid={`upload-item-${item.status}`}
                  className={cn(
                    'group relative aspect-square rounded-lg overflow-hidden border bg-[var(--surface-subtle)] transition-colors',
                    item.status === 'error'
                      ? 'border-destructive/60'
                      : 'border-border',
                  )}
                >
                  <img
                    src={item.previewUrl}
                    alt={item.file.name}
                    className={cn(
                      'w-full h-full object-cover transition-opacity',
                      item.status === 'uploading' || item.status === 'queued'
                        ? 'opacity-70'
                        : item.status === 'error'
                          ? 'opacity-45'
                          : 'opacity-100',
                    )}
                  />

                  {/* 右上角移除按钮（上传中隐藏以避免状态竞争） */}
                  {item.status !== 'uploading' && (
                    <button
                      type="button"
                      onClick={() => handleRemoveOne(item.id)}
                      aria-label={`移除 ${item.file.name}`}
                      className={cn(
                        'absolute top-1.5 right-1.5 z-10 w-6 h-6 rounded-full bg-black/65 text-white flex items-center justify-center transition-opacity cursor-pointer hover:bg-black/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        item.status === 'error'
                          ? 'opacity-100'
                          : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100',
                      )}
                    >
                      <X size={13} />
                    </button>
                  )}

                  {/* 状态遮罩 / 徽章 */}
                  {item.status === 'queued' && (
                    <div className="absolute inset-0 bg-black/25 flex items-center justify-center">
                      <span className="px-2 py-0.5 rounded-full bg-black/70 text-white text-[11px] font-medium">
                        等待上传
                      </span>
                    </div>
                  )}

                  {item.status === 'uploading' && (
                    <div className="absolute inset-0 bg-black/30 flex flex-col items-center justify-center gap-1.5">
                      <Loader2
                        size={20}
                        aria-hidden="true"
                        className="text-white animate-spin"
                      />
                      <span className="px-2 py-0.5 rounded-full bg-black/65 text-white text-[11px] font-medium">
                        上传中
                      </span>
                    </div>
                  )}

                  {item.status === 'success' && (
                    <div
                      aria-label="已上传"
                      className="absolute top-1.5 left-1.5 w-6 h-6 rounded-full bg-emerald-600 text-white flex items-center justify-center shadow-xs"
                    >
                      <CheckCircle2 size={14} aria-hidden="true" />
                    </div>
                  )}

                  {item.status === 'error' && (
                    <div className="absolute inset-0 bg-black/55 p-2 flex flex-col items-center justify-center gap-1.5 text-center">
                      <AlertCircle
                        size={18}
                        aria-hidden="true"
                        className="text-red-300 shrink-0"
                      />
                      <span className="text-[11px] leading-tight text-white line-clamp-2">
                        {item.errorMessage || '上传失败'}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRetryOne(item.id)}
                        className="mt-0.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white text-foreground text-[11px] font-medium hover:bg-white/90 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <RotateCw size={11} aria-hidden="true" />
                        <span>重试</span>
                      </button>
                    </div>
                  )}

                  {/* 底部文件名与大小（成功或悬停时展示） */}
                  {item.status !== 'error' && (
                    <div className="absolute inset-x-0 bottom-0 px-2 py-1.5 bg-gradient-to-t from-black/70 via-black/35 to-transparent opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
                      <p className="text-[11px] leading-tight text-white truncate">
                        {item.file.name}
                      </p>
                      <p className="text-[10px] leading-tight text-white/75 tabular-nums">
                        {formatFileSize(item.file.size)}
                      </p>
                    </div>
                  )}
                </div>
              ))}

              {/* 末尾「继续添加照片」卡片 */}
              <button
                type="button"
                onClick={openFilePicker}
                data-testid="upload-add-more-btn"
                className="aspect-square rounded-lg border-2 border-dashed border-border/80 hover:border-primary/60 hover:bg-[var(--surface-subtle)] text-muted-foreground hover:text-primary transition-colors flex flex-col items-center justify-center gap-1.5 p-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Plus size={22} aria-hidden="true" />
                <span className="text-[12px] font-medium">继续添加照片</span>
              </button>
            </div>
          )}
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
