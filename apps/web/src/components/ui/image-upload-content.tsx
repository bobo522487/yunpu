import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Plus,
  RotateCw,
  Upload,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '../../lib/utils';
import { formatFileSize } from './image-upload-utils';
import type {
  RejectedFileNotice,
  UploadQueueItem,
} from './use-image-upload-queue';

export interface UploadProgressBarProps {
  totalCount: number;
  successCount: number;
  errorCount: number;
  isUploading: boolean;
  allSucceeded: boolean;
  progressPercent: number;
  onRetryAllFailed: () => void;
}

export const UploadProgressBar: React.FC<UploadProgressBarProps> = ({
  totalCount,
  successCount,
  errorCount,
  isUploading,
  allSucceeded,
  progressPercent,
  onRetryAllFailed,
}) => (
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
          <span className="text-muted-foreground text-[12px]">上传中…</span>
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
          onClick={onRetryAllFailed}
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
);

export interface RejectedFilesBannerProps {
  notices: RejectedFileNotice[];
  onDismiss: () => void;
}

export const RejectedFilesBanner: React.FC<RejectedFilesBannerProps> = ({
  notices,
  onDismiss,
}) => (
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
        {notices.slice(0, 3).map((notice) => (
          <p key={notice.id} className="truncate">
            <span className="font-medium">{notice.fileName}</span>：
            {notice.reason}
          </p>
        ))}
        {notices.length > 3 && (
          <p className="text-destructive/80">
            另有 {notices.length - 3} 个文件未通过校验
          </p>
        )}
      </div>
    </div>
    <button
      type="button"
      onClick={onDismiss}
      aria-label="关闭校验提示"
      className="p-0.5 rounded hover:bg-destructive/15 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring shrink-0"
    >
      <X size={14} />
    </button>
  </div>
);

export interface UploadQueueContentProps {
  items: UploadQueueItem[];
  dragging: boolean;
  maxMbLabel: string;
  onOpenFilePicker: () => void;
  onRemoveOne: (id: string) => void;
  onRetryOne: (id: string) => void;
}

export const UploadQueueContent: React.FC<UploadQueueContentProps> = ({
  items,
  dragging,
  maxMbLabel,
  onOpenFilePicker,
  onRemoveOne,
  onRetryOne,
}) => {
  if (items.length === 0) {
    return (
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
          onClick={onOpenFilePicker}
          data-testid="upload-select-files-btn"
        >
          选择文件
        </Button>

        <p className="mt-4 text-[12px] text-muted-foreground">
          支持 PNG、JPG、WebP、GIF · 单张不超过 {maxMbLabel} · 支持 Ctrl+V 粘贴
        </p>
      </div>
    );
  }

  return (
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
            item.status === 'error' ? 'border-destructive/60' : 'border-border',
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
              onClick={() => onRemoveOne(item.id)}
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
                onClick={() => onRetryOne(item.id)}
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
        onClick={onOpenFilePicker}
        data-testid="upload-add-more-btn"
        className="aspect-square rounded-lg border-2 border-dashed border-border/80 hover:border-primary/60 hover:bg-[var(--surface-subtle)] text-muted-foreground hover:text-primary transition-colors flex flex-col items-center justify-center gap-1.5 p-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Plus size={22} aria-hidden="true" />
        <span className="text-[12px] font-medium">继续添加照片</span>
      </button>
    </div>
  );
};
