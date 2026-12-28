import React, { useEffect, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import QRCode from 'qrcode';
import type { WechatQrInit } from '../api';

interface WechatQrImageProps {
  qr: WechatQrInit | null;
  alt: string;
}

/**
 * 统一渲染微信扫码图：
 * - 有服务端返回的太阳码（qrImageDataUrl）时直接展示；
 * - 否则使用前端 qrcode 库将 qrUrl 编码为真实可扫描的标准二维码（支持个人小程序免认证降级与本地联调）。
 */
export const WechatQrImage: React.FC<WechatQrImageProps> = ({ qr, alt }) => {
  const [rendered, setRendered] = useState<{
    url: string;
    dataUrl: string;
  } | null>(null);

  const targetUrl = !qr?.qrImageDataUrl && qr?.qrUrl ? qr.qrUrl : null;

  useEffect(() => {
    if (!targetUrl) return;
    let cancelled = false;
    void QRCode.toDataURL(targetUrl, {
      width: 320,
      margin: 1,
      errorCorrectionLevel: 'M',
    })
      .then((dataUrl) => {
        if (!cancelled) {
          setRendered({ url: targetUrl, dataUrl });
        }
      })
      .catch(() => {
        // 极端情况下忽略编码失败，等待用户刷新
      });
    return () => {
      cancelled = true;
    };
  }, [targetUrl]);

  const src =
    qr?.qrImageDataUrl ||
    (targetUrl && rendered?.url === targetUrl ? rendered.dataUrl : null);

  if (!src) {
    return (
      <div
        aria-label={alt}
        className="w-full h-full rounded-lg bg-muted animate-pulse"
      />
    );
  }

  return (
    <img src={src} alt={alt} className="w-full h-full object-contain" />
  );
};

interface WechatShortCodeHintProps {
  shortCode: string;
  actionLabel: '登录' | '绑定';
}

export const WechatShortCodeHint: React.FC<WechatShortCodeHintProps> = ({
  shortCode,
  actionLabel,
}) => {
  const [copied, setCopied] = useState(false);

  const formatted =
    shortCode.length === 6
      ? `${shortCode.slice(0, 3)} ${shortCode.slice(3)}`
      : shortCode;

  const handleCopy = () => {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return;
    void navigator.clipboard.writeText(shortCode).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    });
  };

  return (
    <div className="w-full rounded-lg border border-border bg-[var(--surface-subtle)] px-3 py-2.5 space-y-1.5">
      <div className="flex items-center justify-center gap-2">
        <span className="text-[11px] text-muted-foreground">
          小程序 6 位{actionLabel}口令
        </span>
        <span className="font-mono text-[16px] font-semibold tracking-wider text-foreground">
          {formatted}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          aria-label="复制 6 位口令"
          className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[11px] text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
        >
          {copied ? (
            <>
              <Check size={12} className="text-emerald-600" aria-hidden="true" />
              已复制
            </>
          ) : (
            <>
              <Copy size={12} aria-hidden="true" />
              复制
            </>
          )}
        </button>
      </div>
      <p className="text-[11px] text-muted-foreground leading-relaxed">
        打开「天天族谱」微信小程序 → 点「扫一扫」识别上方二维码，或直接输入此 6 位口令完成{actionLabel}
      </p>
    </div>
  );
};
