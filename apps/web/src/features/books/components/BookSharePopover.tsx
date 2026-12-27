import React, { useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import {
  Check,
  Copy,
  Download,
  Globe,
  Loader2,
  Send,
  Sparkles,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import type { ResolvedBookQrCode } from '../queries';
import type { BookRecord } from '../types';

export interface BookSharePopoverProps {
  projectId: string;
  book: BookRecord;
  publishedSeq: number | null;
  bookQrCode?: ResolvedBookQrCode;
  publishing?: boolean;
  onQuickPublish: () => Promise<void>;
}

/**
 * 谱书「分享」轻量弹窗（ADR-0200，对应 NocoDB Share）：
 * - 已发布态：展示微信小程序码（支持保存）、一键复制在线阅读链接与成员权限管理入口；
 * - 未发布态：提示发布后族人方可在小程序查看，并提供一键发布入口。
 */
export const BookSharePopover: React.FC<BookSharePopoverProps> = ({
  projectId,
  book,
  publishedSeq,
  bookQrCode,
  publishing = false,
  onQuickPublish,
}) => {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const shareUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/projects/${projectId}/books?book=${encodeURIComponent(book.id)}`
      : '';

  const handleCopyLink = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      toast.success('已复制谱书阅读链接');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error('复制失败，请手动复制链接');
    }
  };

  const handleDownloadQr = () => {
    if (!bookQrCode?.resolvedDataUrl) return;
    const link = document.createElement('a');
    link.href = bookQrCode.resolvedDataUrl;
    link.download = `${book.bookName}${book.volumeNo ? `-${book.volumeNo}` : ''}-小程序码.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleManageMembers = () => {
    setOpen(false);
    void navigate({
      to: '/projects/$projectId/settings',
      params: { projectId },
      search: { section: 'members' },
    });
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-testid="book-topbar-share-btn"
          className="yp-touch-target inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-primary/30 bg-primary/5 px-2.5 text-[12px] font-medium text-primary transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Send size={13} aria-hidden="true" />
          <span>分享</span>
        </button>
      </PopoverTrigger>

      <PopoverContent
        align="end"
        sideOffset={8}
        data-testid="book-share-popover"
        className="w-[320px] p-0 overflow-hidden"
      >
        <div className="border-b border-border/80 px-3.5 py-2.5">
          <p className="truncate text-[13px] font-semibold text-foreground">
            分享《{book.bookName}》{book.volumeNo ? ` · ${book.volumeNo}` : ''}
          </p>
          <p className="mt-0.5 text-[12px] text-muted-foreground">
            {publishedSeq != null
              ? `当前小程序线上版本 #${publishedSeq}，家族成员可直接阅览`
              : '尚未发布，当前仅编纂者可见'}
          </p>
        </div>

        <div className="p-3.5 space-y-3">
          {publishedSeq != null ? (
            <>
              {/* 微信小程序码 */}
              {bookQrCode?.resolvedDataUrl && (
                <div className="flex items-center gap-3 rounded-lg border border-border/75 bg-[var(--surface-subtle)] p-2.5">
                  <img
                    src={bookQrCode.resolvedDataUrl}
                    alt="微信小程序码"
                    className="h-20 w-20 shrink-0 rounded-md border border-border bg-white p-1 object-contain"
                  />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <p className="text-[13px] font-medium text-foreground">
                      微信扫码阅读
                    </p>
                    <p className="text-[12px] text-muted-foreground">
                      长按或保存小程序码发给族人
                    </p>
                    <button
                      type="button"
                      onClick={handleDownloadQr}
                      className="yp-touch-target inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-border bg-background px-2 text-[12px] font-medium text-foreground transition-colors hover:bg-accent"
                    >
                      <Download size={12} aria-hidden="true" />
                      <span>保存小程序码</span>
                    </button>
                  </div>
                </div>
              )}

              {/* 复制阅读链接 */}
              <div className="space-y-1.5">
                <p className="text-[12px] font-medium text-muted-foreground">
                  网页阅读链接
                </p>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    readOnly
                    value={shareUrl}
                    aria-label="谱书网页阅读链接"
                    className="h-8 min-w-0 flex-1 rounded-md border border-border bg-background px-2 text-[12px] text-muted-foreground focus:outline-none"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void handleCopyLink()}
                    className="yp-touch-target h-8 shrink-0 gap-1 px-2.5 text-[12px]"
                  >
                    {copied ? (
                      <Check size={13} className="text-primary" aria-hidden="true" />
                    ) : (
                      <Copy size={13} aria-hidden="true" />
                    )}
                    <span>{copied ? '已复制' : '复制'}</span>
                  </Button>
                </div>
              </div>
            </>
          ) : (
            <div className="rounded-lg border border-dashed border-border bg-[var(--surface-subtle)]/70 p-3.5 text-center space-y-2.5">
              <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <Globe size={16} aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <p className="text-[13px] font-medium text-foreground">
                  发布后即可扫码分享
                </p>
                <p className="text-[12px] leading-relaxed text-muted-foreground">
                  发布到小程序后，族人可通过小程序码或家族主页直接阅览本卷谱书。
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                disabled={publishing}
                onClick={() => void onQuickPublish()}
                className="yp-touch-target h-8 w-full gap-1.5 text-[12px]"
              >
                {publishing ? (
                  <Loader2 size={13} className="animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles size={13} aria-hidden="true" />
                )}
                <span>{publishing ? '发布中…' : '立即发布到小程序'}</span>
              </Button>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-border/80 bg-[var(--surface-subtle)]/50 px-3.5 py-2">
          <span className="text-[12px] text-muted-foreground">
            谁可以查看？
          </span>
          <button
            type="button"
            onClick={handleManageMembers}
            className="yp-touch-target inline-flex cursor-pointer items-center gap-1 text-[12px] font-medium text-primary hover:underline"
          >
            <Users size={12} aria-hidden="true" />
            <span>管理家族成员</span>
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
};
