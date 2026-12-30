import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, ExternalLink, RefreshCw } from 'lucide-react';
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

/**
 * 微信扫码内联面板（ADR-0222）：挂载在「微信登录 / 微信注册」服务商按钮下方，
 * 采用 NocoDB 认证页的细描边表面样式；未注册扫码自动建号。
 */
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
    <div
      className="yp-auth-scene mt-2 flex flex-col items-center gap-3 rounded-xl px-4 py-5"
      style={{
        background: 'var(--auth-surface)',
        boxShadow: 'var(--auth-shadow-border)',
      }}
    >
      <div
        className="relative flex h-[176px] w-[176px] items-center justify-center overflow-hidden rounded-lg border bg-white p-2"
        style={{ borderColor: '#e7e7e9' }}
      >
        {phase === 'loading' ? (
          <div
            aria-label="正在生成微信登录二维码"
            className="h-full w-full animate-pulse rounded-md bg-muted"
          />
        ) : phase === 'error' ? (
          <div className="flex flex-col items-center gap-2.5 px-2 text-center">
            <p className="yp-auth-error leading-snug">
              {errMsg || '二维码加载失败'}
            </p>
            <button
              type="button"
              onClick={() => void loadQr()}
              className="yp-auth-link flex items-center gap-1 text-[12px] font-medium"
            >
              <RefreshCw size={13} aria-hidden="true" />
              重试
            </button>
          </div>
        ) : (
          <>
            <WechatQrImage qr={qr} alt="微信扫码登录二维码" />

            {phase === 'scanned' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-white/95 p-3">
                <CheckCircle2
                  size={26}
                  className="text-emerald-600"
                  aria-hidden="true"
                />
                <p className="text-[13px] font-medium text-foreground">
                  请在微信中确认
                </p>
              </div>
            )}

            {phase === 'expired' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-white/95 p-3">
                <p className="text-[13px] font-medium text-foreground">
                  二维码已过期
                </p>
                <button
                  type="button"
                  onClick={() => void loadQr()}
                  className="yp-auth-link flex items-center gap-1 text-[12px] font-medium"
                >
                  <RefreshCw size={13} aria-hidden="true" />
                  刷新二维码
                </button>
              </div>
            )}
          </>
        )}
      </div>

      <p
        className="m-0 text-[13px] font-medium"
        style={{ color: 'var(--auth-ink-2)' }}
      >
        微信扫一扫
      </p>

      {qr?.qrFallback && qr.shortCode && (phase === 'pending' || phase === 'scanned') && (
        <WechatShortCodeHint shortCode={qr.shortCode} actionLabel="登录" />
      )}

      {qr?.mode === 'live' && phase === 'pending' && (
        <a
          href={qr.qrUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="yp-auth-link inline-flex items-center gap-1.5 text-[12px] font-medium"
        >
          打开授权页
          <ExternalLink size={12} aria-hidden="true" />
        </a>
      )}

      {qr?.mode === 'dev' && (phase === 'pending' || phase === 'scanned') && (
        <div
          className="w-full space-y-2 rounded-lg border border-dashed px-3 py-2.5"
          style={{ borderColor: 'var(--auth-ink-3)' }}
        >
          <div className="text-[11px]" style={{ color: 'var(--auth-ink-3)' }}>
            本地开发联调
          </div>
          <div className="flex items-center justify-center gap-2">
            {phase === 'pending' && (
              <button
                type="button"
                disabled={devBusy}
                onClick={() => void handleDevAction('scan')}
                className="yp-auth-link text-[12px] font-medium"
              >
                模拟扫码
              </button>
            )}
            <button
              type="button"
              disabled={devBusy}
              onClick={() => void handleDevAction('confirm')}
              className="yp-auth-link text-[12px] font-medium"
            >
              {devBusy ? '确认中…' : '模拟确认'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
