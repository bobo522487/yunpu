import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalShell,
} from '@/components/ui/modal';
import type { InviteDelivery, InviteKind } from '../api';

type Props = {
  inviteUrl: string;
  kind?: InviteKind;
  delivery?: InviteDelivery;
  onClose: () => void;
};

/**
 * 邀请链接与微信二维码弹窗（ADR-0074 / DM-INV-01）：
 * 明文 token 只在此处出现一次；链接邀请支持微信直接扫码或下载二维码分享。
 */
const InviteLinkDialog: React.FC<Props> = ({
  inviteUrl,
  kind = 'targeted',
  delivery,
  onClose,
}) => {
  const [copied, setCopied] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(inviteUrl, {
      width: 220,
      margin: 1,
      errorCorrectionLevel: 'M',
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl(null);
      });
    return () => {
      active = false;
    };
  }, [inviteUrl]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // 剪贴板不可用时用户可手动选中复制，输入框已预选。
    }
  };

  const downloadQr = () => {
    if (!qrDataUrl) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = 'yunpu-invite-qr.png';
    link.click();
  };

  const description =
    kind === 'link'
      ? '可将下方链接或二维码直接发送至微信好友或宗亲群。明文链接仅显示这一次，请及时保存或转发。'
      : delivery?.sent
        ? `已通过${delivery.channel === 'sms' ? '短信' : '邮件'}发送邀请通知，也可复制下方链接或扫码转发给受邀人（明文仅显示一次）。`
        : '该链接仅显示这一次，请立即复制或转发二维码给受邀人。';

  return (
    <ModalShell
      open
      onClose={onClose}
      size="md"
      zIndexClass="z-[95]"
      ariaLabel={kind === 'link' ? '微信 / 链接邀请已生成' : '邀请链接已生成'}
    >
      <ModalHeader
        title={kind === 'link' ? '微信 / 链接邀请已生成' : '邀请链接已生成'}
        onClose={onClose}
      />
      <ModalBody className="space-y-4">
        <p className="text-[13px] leading-relaxed text-muted-foreground">
          {description}
        </p>

        {qrDataUrl && (
          <div className="flex flex-col items-center gap-2 rounded-lg border border-border bg-[var(--surface-subtle)] py-4">
            <img
              src={qrDataUrl}
              alt="邀请二维码"
              className="h-[180px] w-[180px] rounded-md bg-white p-2 shadow-xs"
            />
            <span className="text-[12px] text-muted-foreground">
              使用微信扫一扫或手机浏览器扫码加入
            </span>
          </div>
        )}

        <Input
          value={inviteUrl}
          readOnly
          onFocus={(event) => event.currentTarget.select()}
          aria-label="邀请链接"
          className="font-mono text-[13px]"
        />
      </ModalBody>
      <ModalFooter>
        <Button variant="outline" size="sm" onClick={onClose}>
          关闭
        </Button>
        {qrDataUrl && (
          <Button variant="outline" size="sm" onClick={downloadQr}>
            <Download size={14} className="mr-1.5" />
            保存二维码
          </Button>
        )}
        <Button size="sm" onClick={() => void copy()}>
          {copied ? (
            <>
              <Check size={14} className="mr-1.5" />
              已复制
            </>
          ) : (
            <>
              <Copy size={14} className="mr-1.5" />
              复制链接
            </>
          )}
        </Button>
      </ModalFooter>
    </ModalShell>
  );
};

export default InviteLinkDialog;
