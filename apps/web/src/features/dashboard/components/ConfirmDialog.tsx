import React, { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalShell,
} from '@/components/ui/modal';

type Props = {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  danger?: boolean;
  /** 传入后要求用户输入与其 trim 后完全一致的文本，确认按钮才可用。 */
  confirmTextMatch?: string;
  confirmInputLabel?: string;
  confirmInputPlaceholder?: string;
  /** 提交中：禁用取消/确认按钮并显示加载文案，同时阻止遮罩与 Esc 关闭。 */
  pending?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

/** 破坏性/不可逆操作的确认弹窗（删除项目、移除成员、归档组织、撤销邀请、转移所有权）。 */
const ConfirmDialog: React.FC<Props> = ({
  open,
  title,
  description,
  confirmLabel = '确认',
  danger = true,
  confirmTextMatch,
  confirmInputLabel = '请输入确认文本',
  confirmInputPlaceholder,
  pending = false,
  onConfirm,
  onCancel,
}) => {
  const inputId = useId();
  const titleId = useId();
  const descId = useId();
  const [confirmText, setConfirmText] = useState('');

  const handleCancel = () => {
    setConfirmText('');
    onCancel();
  };

  const handleConfirm = () => {
    setConfirmText('');
    onConfirm();
  };

  const matches =
    confirmTextMatch === undefined ||
    confirmText.trim() === confirmTextMatch.trim();

  return (
    <ModalShell
      open={open}
      onClose={handleCancel}
      size="sm"
      zIndexClass="z-[95]"
      ariaLabelledBy={titleId}
      ariaDescribedBy={descId}
      closeOnBackdrop={!pending}
      closeOnEsc={!pending}
    >
      <ModalHeader
        title={title}
        titleId={titleId}
        onClose={pending ? undefined : handleCancel}
        closeDisabled={pending}
      />
      <ModalBody>
        <p
          id={descId}
          className="text-[14px] leading-relaxed text-muted-foreground"
        >
          {description}
        </p>
        {confirmTextMatch !== undefined && (
          <div className="mt-4 space-y-1.5">
            <Label htmlFor={inputId} className="block">
              {confirmInputLabel}
            </Label>
            <Input
              id={inputId}
              type="text"
              value={confirmText}
              autoFocus
              disabled={pending}
              autoComplete="off"
              placeholder={confirmInputPlaceholder}
              onChange={(e) => setConfirmText(e.target.value)}
            />
            <p className="text-[12px] text-muted-foreground">
              请输入「{confirmTextMatch}」以确认此操作。
            </p>
          </div>
        )}
      </ModalBody>
      <ModalFooter>
        <Button
          variant="outline"
          size="sm"
          disabled={pending}
          onClick={handleCancel}
          className="focus-visible:ring-2 focus-visible:ring-ring"
        >
          取消
        </Button>
        <Button
          variant={danger ? 'destructive' : 'default'}
          size="sm"
          disabled={pending || !matches}
          onClick={handleConfirm}
          className="focus-visible:ring-2 focus-visible:ring-ring"
        >
          {pending ? '处理中...' : confirmLabel}
        </Button>
      </ModalFooter>
    </ModalShell>
  );
};

export default ConfirmDialog;
