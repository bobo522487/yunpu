import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, ExternalLink, RefreshCw, Smartphone } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { errorMessage } from '../../../lib/api';
import {
  createWechatQrRequest,
  pollWechatQrRequest,
  triggerWechatDevActionRequest,
  type SignInPayload,
  type WechatQrInit,
} from '../api';

interface WechatQrPanelProps {
  inviteToken?: string;
  onAuthenticated: (payload: SignInPayload) => void;
}

type QrPhase = 'loading' | 'pending' | 'scanned' | 'expired' | 'error';

/**
 * 基于 ticket 确定性生成视觉清晰的定位码 SVG（无外网 CDN 依赖，离线/本地联调同样完整呈现）。
 * 生产接入微信开放平台时同步展示直接拉起微信授权页按钮。
 */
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

export const WechatQrPanel: React.FC<WechatQrPanelProps> = ({
  inviteToken,
  onAuthenticated,
}) => {
  const [qr, setQr] = useState<WechatQrInit | null>(null);
  const [phase, setPhase] = useState<QrPhase>('loading');
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [devBusy, setDevBusy] = useState(false);
  const mountedRef = useRef(true);

  const loadQr = useCallback(async () => {
    setPhase('loading');
    setErrMsg(null);
    try {
      const data = await createWechatQrRequest(inviteToken);
      if (!mountedRef.current) return;
      setQr(data);
      setPhase('pending');
    } catch (error) {
      if (!mountedRef.current) return;
      setErrMsg(errorMessage(error));
      setPhase('error');
    }
  }, [inviteToken]);

  useEffect(() => {
    mountedRef.current = true;
    void loadQr();
    return () => {
      mountedRef.current = false;
    };
  }, [loadQr]);

  useEffect(() => {
    if (!qr || (phase !== 'pending' && phase !== 'scanned')) return;

    const timer = window.setInterval(async () => {
      try {
        const res = await pollWechatQrRequest(qr.ticket);
        if (!mountedRef.current) return;
        if (res.status === 'scanned') {
          setPhase('scanned');
        } else if (res.status === 'expired') {
          setPhase('expired');
        } else if (res.status === 'confirmed' && res.auth) {
          onAuthenticated({
            user: res.auth.user,
            defaultOrganization: res.auth.defaultOrganization,
            onboarding: Boolean(res.auth.onboarding),
          });
        }
      } catch {
        // 忽略单次轮询网络抖动，等待下一次重试
      }
    }, 2000);

    return () => window.clearInterval(timer);
  }, [qr, phase, onAuthenticated]);

  const matrix = useMemo(
    () => buildDeterministicMatrix(qr?.ticket || 'yunpu-wechat-qr'),
    [qr?.ticket],
  );

  const handleDevAction = async (action: 'scan' | 'confirm') => {
    if (!qr || devBusy) return;
    setDevBusy(true);
    try {
      const res = await triggerWechatDevActionRequest(qr.ticket, action);
      if (!mountedRef.current) return;
      if (res.status === 'scanned') {
        setPhase('scanned');
      } else if (res.status === 'expired') {
        setPhase('expired');
      } else if (res.status === 'confirmed') {
        // 立即触发一次轮询以消费票据并签发会话 Cookie
        const polled = await pollWechatQrRequest(qr.ticket);
        if (!mountedRef.current) return;
        if (polled.status === 'confirmed' && polled.auth) {
          onAuthenticated({
            user: polled.auth.user,
            defaultOrganization: polled.auth.defaultOrganization,
            onboarding: Boolean(polled.auth.onboarding),
          });
        }
      }
    } catch (error) {
      if (!mountedRef.current) return;
      setErrMsg(errorMessage(error));
    } finally {
      if (mountedRef.current) setDevBusy(false);
    }
  };

  return (
    <div className="flex flex-col items-center text-center space-y-4 py-1">
      <div className="relative w-[196px] h-[196px] rounded-xl border border-border bg-white p-3.5 shadow-[var(--shadow-control)] flex items-center justify-center overflow-hidden">
        {phase === 'loading' ? (
          <div
            aria-label="正在生成微信登录二维码"
            className="w-full h-full rounded-lg bg-muted animate-pulse"
          />
        ) : phase === 'error' ? (
          <div className="space-y-2.5 px-2">
            <p className="text-[12px] text-destructive leading-snug">
              {errMsg || '二维码加载失败'}
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void loadQr()}
            >
              <RefreshCw size={13} className="mr-1.5" aria-hidden="true" />
              重试
            </Button>
          </div>
        ) : (
          <>
{qr?.qrImageDataUrl ? (
              <img
                src={qr.qrImageDataUrl}
                alt="微信小程序扫码登录码"
                className="w-full h-full object-contain"
              />
            ) : (
              <svg
              role="img"
              aria-label="微信扫码登录二维码"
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
              <div className="absolute inset-0 bg-background/92 backdrop-blur-[2px] flex flex-col items-center justify-center p-4 gap-2">
                <CheckCircle2
                  size={30}
                  className="text-emerald-600 dark:text-emerald-400"
                  aria-hidden="true"
                />
                <p className="text-[13px] font-medium text-foreground">
                  已扫码成功
                </p>
                <p className="text-[12px] text-muted-foreground">
                  请在微信中点击确认登录
                </p>
              </div>
            )}

            {phase === 'expired' && (
              <div className="absolute inset-0 bg-background/90 backdrop-blur-[2px] flex flex-col items-center justify-center p-4 gap-2.5">
                <p className="text-[13px] font-medium text-foreground">
                  二维码已过期
                </p>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => void loadQr()}
                  className="cursor-pointer"
                >
                  <RefreshCw size={13} className="mr-1.5" aria-hidden="true" />
                  刷新二维码
                </Button>
              </div>
            )}
          </>
        )}
      </div>

      <div className="space-y-1">
        <p className="text-[14px] font-medium text-foreground flex items-center justify-center gap-1.5">
          <Smartphone size={15} className="text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          请使用微信「扫一扫」登录
        </p>
        <p className="text-[12px] text-muted-foreground">
          首次扫码将自动创建云谱账号并进入工作区
        </p>
      </div>

      {qr?.mode === 'live' && phase === 'pending' && (
        <a
          href={qr.qrUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-[12px] text-primary hover:underline font-medium"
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
                disabled={devBusy}
                onClick={() => void handleDevAction('scan')}
                className="h-8 text-xs cursor-pointer"
              >
                模拟扫码
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              disabled={devBusy}
              onClick={() => void handleDevAction('confirm')}
              className="h-8 text-xs cursor-pointer"
            >
              {devBusy ? '正在确认...' : '模拟微信确认登录'}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};
