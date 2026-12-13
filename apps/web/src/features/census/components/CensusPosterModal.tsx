import React, { useEffect, useState } from 'react';
import { Copy, Download, QrCode, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import type { CensusTaskDto, CensusTaskQrDto } from '../api';
import { useCensusTaskQrQuery } from '../queries';
import {
  downloadDataUrl,
  renderCensusPosterDataUrl,
  sanitizePosterFilename,
} from '../poster';

interface CensusPosterModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: string;
  familyName: string;
  hallName?: string | null;
  task: CensusTaskDto | null;
  initialQr?: CensusTaskQrDto | null;
  passcodePlain?: string | null;
}

export const CensusPosterModal: React.FC<CensusPosterModalProps> = ({
  open,
  onOpenChange,
  projectId,
  familyName,
  hallName,
  task,
  initialQr,
  passcodePlain,
}) => {
  const qrQuery = useCensusTaskQrQuery(
    projectId,
    task?.id ?? null,
    open && Boolean(task) && !initialQr,
  );
  const qrData = initialQr ?? qrQuery.data ?? null;

  const [posterUrl, setPosterUrl] = useState<string | null>(null);
  const [rendering, setRendering] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !task || !qrData) {
      setPosterUrl(null);
      return;
    }
    let cancelled = false;
    setRendering(true);
    setRenderError(null);

    renderCensusPosterDataUrl({
      familyName,
      hallName,
      task,
      qr: qrData,
      passcodePlain,
    })
      .then((url) => {
        if (!cancelled) {
          setPosterUrl(url);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRenderError('采丁海报合成失败，请稍后重试');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setRendering(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [open, task, qrData, familyName, hallName, passcodePlain]);

  const handleDownload = () => {
    if (!posterUrl || !task) return;
    downloadDataUrl(posterUrl, sanitizePosterFilename(`${familyName}-${task.title}`));
    toast.success('采丁海报已保存为 PNG 图片');
  };

  const handleCopy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`已复制${label}`);
    } catch {
      toast.error(`复制${label}失败，请手动复制`);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className='sm:max-w-[520px]'>
        <DialogHeader>
          <DialogTitle className='flex items-center gap-2'>
            <QrCode className='h-5 w-5 text-primary' />
            采丁海报与扫码链接
          </DialogTitle>
          <DialogDescription>
            下载海报发送至家族微信群或朋友圈，族人使用微信扫一扫或手机相机识别即可直接在线登记家庭信息。
          </DialogDescription>
        </DialogHeader>

        {task && (
          <div className='space-y-4'>
            <div className='flex justify-center rounded-xl border border-border bg-muted/30 p-4'>
              {qrQuery.isPending || rendering ? (
                <Skeleton className='h-[420px] w-[280px] rounded-lg' />
              ) : renderError || qrQuery.isError ? (
                <div className='flex h-[260px] flex-col items-center justify-center gap-2 text-center text-sm text-muted-foreground'>
                  <p>{renderError ?? '获取小程序码失败，请重试'}</p>
                  {qrQuery.isError && (
                    <Button
                      size='sm'
                      variant='outline'
                      onClick={() => void qrQuery.refetch()}
                    >
                      重新获取
                    </Button>
                  )}
                </div>
              ) : posterUrl ? (
                <img
                  src={posterUrl}
                  alt={`${task.title} 采丁海报`}
                  className='max-h-[440px] w-auto rounded-lg border border-border/70 shadow-md'
                />
              ) : null}
            </div>

            <div className='rounded-lg border border-border bg-card px-3.5 py-2.5 text-xs space-y-1.5'>
              <div className='flex items-center justify-between gap-2'>
                <span className='text-muted-foreground'>任务编号</span>
                <div className='flex items-center gap-1.5'>
                  <code className='rounded bg-muted px-1.5 py-0.5 font-mono text-foreground'>
                    {task.code}
                  </code>
                  <Button
                    type='button'
                    variant='ghost'
                    size='sm'
                    className='h-6 px-1.5 text-xs'
                    onClick={() => void handleCopy(task.code, '任务编号')}
                  >
                    <Copy className='h-3.5 w-3.5' />
                  </Button>
                </div>
              </div>

              {passcodePlain ? (
                <div className='flex items-center justify-between gap-2'>
                  <span className='text-muted-foreground'>填报口令（仅本次明文显示）</span>
                  <div className='flex items-center gap-1.5'>
                    <code className='rounded bg-amber-500/10 px-1.5 py-0.5 font-mono font-semibold text-amber-800 dark:text-amber-300'>
                      {passcodePlain}
                    </code>
                    <Button
                      type='button'
                      variant='ghost'
                      size='sm'
                      className='h-6 px-1.5 text-xs'
                      onClick={() => void handleCopy(passcodePlain, '填报口令')}
                    >
                      <Copy className='h-3.5 w-3.5' />
                    </Button>
                  </div>
                </div>
              ) : task.hasPasscode ? (
                <div className='flex items-center gap-1.5 text-muted-foreground'>
                  <ShieldCheck className='h-3.5 w-3.5 text-primary' />
                  已启用口令保护（服务端仅存哈希；如需变更请在编辑任务中重置）
                </div>
              ) : null}

              {qrData && qrData.mode === 'h5' && (
                <div className='flex items-center justify-between gap-2 pt-0.5'>
                  <span className='shrink-0 text-muted-foreground'>填报短链</span>
                  <div className='flex min-w-0 items-center gap-1.5'>
                    <code className='truncate rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-foreground'>
                      {qrData.qrUrl}
                    </code>
                    <Button
                      type='button'
                      variant='ghost'
                      size='sm'
                      className='h-6 shrink-0 px-1.5 text-xs'
                      onClick={() => void handleCopy(qrData.qrUrl, '采丁链接')}
                    >
                      <Copy className='h-3.5 w-3.5' />
                    </Button>
                  </div>
                </div>
              )}

              {qrData && qrData.mode !== 'miniprogram' && qrData.mode !== 'h5' && (
                <div className='rounded-md border border-amber-500/30 bg-amber-500/10 p-2.5 text-amber-800 dark:text-amber-300 space-y-1'>
                  <p className='font-medium'>
                    当前为降级普通二维码（非微信小程序太阳码）
                  </p>
                  <p className='text-[11px] leading-relaxed'>
                    {qrData.fallbackReason ||
                      '微信太阳码生成未就绪，已自动生成普通链接二维码用于预览。'}
                  </p>
                  <div className='flex items-center justify-between gap-2 pt-0.5'>
                    <code className='truncate rounded bg-background/70 px-1.5 py-0.5 font-mono text-[11px] text-foreground'>
                      {qrData.qrUrl}
                    </code>
                    <Button
                      type='button'
                      variant='ghost'
                      size='sm'
                      className='h-6 shrink-0 px-1.5 text-xs'
                      onClick={() => void handleCopy(qrData.qrUrl, '采丁链接')}
                    >
                      <Copy className='h-3.5 w-3.5' />
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        <DialogFooter>
          <Button
            type='button'
            variant='outline'
            onClick={() => onOpenChange(false)}
          >
            关闭
          </Button>
          <Button
            type='button'
            onClick={handleDownload}
            disabled={!posterUrl || rendering}
            className='gap-1.5'
          >
            <Download className='h-4 w-4' />
            下载采丁海报 PNG
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
