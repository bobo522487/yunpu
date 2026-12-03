import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AccountRecord } from '@yunpu/shared';
import { CheckCircle2, ExternalLink, RefreshCw, Smartphone } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalShell,
} from '@/components/ui/modal';
import {
  createWechatQrRequest,
  pollWechatQrRequest,
  triggerWechatDevActionRequest,
  type WechatQrInit,
} from '@/features/auth/api';
import { bindAccountWechatRequest } from '@/features/dashboard/api';
import { errorMessage } from '@/lib/api';

interface BindWechatModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: (account: AccountRecord) => void;
}

type BindQrPhase = 'loading' | 'pending' | 'scanned' | 'expired' | 'error';

function buildDeterministicMatrix(seed: string, size = 21): boolean[][] {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const isFinder = (r: number, c: number) => {
    const inTopLeft = r < 7 && c < 7;
    const inTopRight = r < 7 && c >= size - 7;
    const inBottomLeft = r >= size - 7 && c < 7;
    if (!inTopLeft && !inTopRight && !inBottomLeft) return null;
    const lr = r >= size - 7 ? r - (size - 7) : r;
    const lc = c >= size - 7 ? c - (size - 7) : c;
    if (lr === 0 || lr === 6 || lc === 0 || lc === 6) return true;
    if (lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4) return true;
    return false;
  };
  const matrix: boolean[][] = [];
  for (let r = 0; r < size; r++) {
    const row: boolean[] = [];
    for (let c = 0; c < size; c++) {
      const finder = isFinder(r, c);
      if (finder !== null) {
        row.push(finder);
      } else {
        hash ^= (r * 31 + c * 17) & 0xff;
        hash = Math.imul(hash, 16777619);
        row.push((hash >>> 28) % 2 === 0);
      }
    }
    matrix.push(row);
  }
  return matrix;
}

export const BindWechatModal: React.FC<BindWechatModalProps> = ({
  open,
  onClose,
  onSuccess,
}) => {
  const [qr, setQr] = useState<WechatQrInit | null>(null);
  const [phase, setPhase] = useState<BindQrPhase>('loading');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const mountedRef = useRef(true);

  const loadQr = useCallback(async () => {
    setPhase('loading');
    setError(null);
    try {
      const data = await createWechatQrRequest(undefined, 'bind');
      if (!mountedRef.current) return;
      setQr(data);
      setPhase('pending');
    } catch (err) {
      if (!mountedRef.current) return;
      setError(errorMessage(err));
      setPhase('error');
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    if (open) {
      void loadQr();
    } else {
      setQr(null);
      setPhase('loading');
      setError(null);
      setBusy(false);
    }
    return () => {
      mountedRef.current = false;
    };
  }, [open, loadQr]);

  const finalizeBind = useCallback(
    async (ticket: string) => {
      setBusy(true);
      try {
        const updated = await bindAccountWechatRequest(ticket);
        if (!mountedRef.current) return;
        onSuccess(updated);
        onClose();
      } catch (err) {
        if (!mountedRef.current) return;
        setError(errorMessage(err));
        setPhase('error');
      } finally {
        if (mountedRef.current) setBusy(false);
      }
    },
    [onSuccess, onClose],
  );

  useEffect(() => {
    if (!open || !qr || (phase !== 'pending' && phase !== 'scanned')) return;
    const timer = window.setInterval(async () => {
      try {
        const res = await pollWechatQrRequest(qr.ticket);
        if (!mountedRef.current) return;
        if (res.status === 'scanned') {
          setPhase('scanned');
        } else if (res.status === 'expired') {
          setPhase('expired');
        } else if (res.status === 'confirmed') {
          window.clearInterval(timer);
          await finalizeBind(qr.ticket);
        }
      } catch {
        // 忽略单次轮询网络抖动
      }
    }, 2000);
    return () => window.clearInterval(timer);
  }, [open, qr, phase, finalizeBind]);

  const matrix = useMemo(
    () => buildDeterministicMatrix(qr?.ticket || 'yunpu-bind-wechat'),
    [qr?.ticket],
  );

  const handleDevAction = async (action: 'scan' | 'confirm') => {
    if (!qr || busy) return;
    setBusy(true);
    try {
      const res = await triggerWechatDevActionRequest(qr.ticket, action);
      if (!mountedRef.current) return;
      if (res.status === 'scanned') {
        setPhase('scanned');
      } else if (res.status === 'expired') {
        setPhase('expired');
      } else if (res.status === 'confirmed') {
        await finalizeBind(qr.ticket);
      }
    } catch (err) {
      if (!mountedRef.current) return;
      setError(errorMessage(err));
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  };

  return (
    <ModalShell open={open} onClose={onClose} size="sm">
      <ModalHeader
        title="绑定微信账号"
        subtitle="绑定后可直接通过微信「扫一扫」快速登录云谱"
        onClose={onClose}
      />
      <ModalBody className="flex flex-col items-center text-center space-y-4">
        <div className="relative w-[184px] h-[184px] rounded-xl border border-border bg-white p-3 shadow-[var(--shadow-control)] flex items-center justify-center overflow-hidden">
          {phase === 'loading' ? (
            <div className="w-full h-full rounded-lg bg-muted animate-pulse" />
          ) : phase === 'error' ? (
            <div className="space-y-2.5 px-2">
              <p className="text-[12px] text-destructive leading-snug">
                {error || '绑定失败'}
              </p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void loadQr()}
              >
                <RefreshCw size={13} className="mr-1.5" aria-hidden="true" />
                重新生成
              </Button>
            </div>
          ) : (
            <>
{qr?.qrImageDataUrl ? (
              <img
                src={qr.qrImageDataUrl}
                alt="微信小程序扫码绑定码"
                className="w-full h-full object-contain"
              />
            ) : (
              <svg
                role="img"
                aria-label="绑定微信二维码"
                viewBox="0 0 21 21"
                shapeRendering="crispEdges"
                className="w-full h-full"
              >
                <rect width="21" height="21" fill="#ffffff" />
                {matrix.map((row, r) =>
                  row.map((filled, c) =>
                    filled ? (
                      <rect
                        key={`${r}-${c}`}
                        x={c}
                        y={r}
                        width="1"
                        height="1"
                        fill="#111827"
                      />
                    ) : null,
                  ),
                )}
              </svg>
            )}
              {phase === 'scanned' && (
                <div className="absolute inset-0 bg-background/92 backdrop-blur-[2px] flex flex-col items-center justify-center p-4 gap-1.5">
                  <CheckCircle2
                    size={28}
                    className="text-emerald-600 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  <p className="text-[13px] font-medium">已扫码</p>
                  <p className="text-[12px] text-muted-foreground">
                    请在微信中确认绑定
                  </p>
                </div>
              )}
              {phase === 'expired' && (
                <div className="absolute inset-0 bg-background/90 backdrop-blur-[2px] flex flex-col items-center justify-center p-4 gap-2">
                  <p className="text-[13px] font-medium">二维码已过期</p>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => void loadQr()}
                  >
                    <RefreshCw size={13} className="mr-1.5" aria-hidden="true" />
                    刷新
                  </Button>
                </div>
              )}
            </>
          )}
        </div>

        <p className="text-[13px] text-foreground flex items-center gap-1.5">
          <Smartphone
            size={15}
            className="text-emerald-600 dark:text-emerald-400"
            aria-hidden="true"
          />
          使用微信「扫一扫」确认绑定
        </p>

        {qr?.mode === 'live' && phase === 'pending' && (
          <a
            href={qr.qrUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[12px] text-primary hover:underline font-medium"
          >
            在新窗口打开微信授权页
            <ExternalLink size={12} aria-hidden="true" />
          </a>
        )}

        {qr?.mode === 'dev' && (phase === 'pending' || phase === 'scanned') && (
          <div className="w-full rounded-lg border border-dashed border-border bg-[var(--surface-subtle)] px-3 py-2.5 space-y-2">
            <div className="text-[11px] text-muted-foreground">
              本地开发联调模式（未配置 WECHAT_APP_ID）
            </div>
            <div className="flex items-center justify-center gap-2">
              {phase === 'pending' && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void handleDevAction('scan')}
                  className="h-8 text-xs"
                >
                  模拟扫码
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                disabled={busy}
                onClick={() => void handleDevAction('confirm')}
                className="h-8 text-xs"
              >
                {busy ? '正在绑定…' : '模拟确认绑定'}
              </Button>
            </div>
          </div>
        )}
      </ModalBody>
      <ModalFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          关闭
        </Button>
      </ModalFooter>
    </ModalShell>
  );
};
