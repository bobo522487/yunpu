import React, { useCallback, useEffect, useRef, useState } from 'react';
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
import { WechatQrImage, WechatShortCodeHint } from './WechatQrCodeView';

interface WechatQrPanelProps {
  inviteToken?: string;
  onAuthenticated: (payload: SignInPayload) => void;
}

type QrPhase = 'loading' | 'pending' | 'scanned' | 'expired' | 'error';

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
          });
        }
      } catch {
        // 忽略单次轮询网络抖动，等待下一次重试
      }
    }, 2000);

    return () => window.clearInterval(timer);
  }, [qr, phase, onAuthenticated]);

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
            <WechatQrImage qr={qr} alt="微信扫码登录二维码" />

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
          {qr?.qrFallback
            ? '请打开「天天族谱」微信小程序扫码登录'
            : '请使用微信「扫一扫」登录'}
        </p>
        <p className="text-[12px] text-muted-foreground">
          首次扫码将自动创建天天族谱账号并进入工作区
        </p>
      </div>

      {qr?.qrFallback && qr.shortCode && (phase === 'pending' || phase === 'scanned') && (
        <WechatShortCodeHint shortCode={qr.shortCode} actionLabel="登录" />
      )}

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
