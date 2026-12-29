import React from 'react';
import ConfirmDialog from '../../dashboard/components/ConfirmDialog';
import { getRemoveFixedPageDialogCopy } from '../domain/bookCatalog';
import type { FixedBookPageKey } from '../types';

export interface RemoveFixedPageDialogProps {
  pageKey: FixedBookPageKey | null;
  onConfirm: (pageKey: FixedBookPageKey) => void;
  onCancel: () => void;
}

/** 移出固定页二次确认弹窗（明确列出成组一并移出的页面，避免误删）。 */
export const RemoveFixedPageDialog: React.FC<RemoveFixedPageDialogProps> = ({
  pageKey,
  onConfirm,
  onCancel,
}) => {
  const copy = pageKey ? getRemoveFixedPageDialogCopy(pageKey) : null;
  return (
    <ConfirmDialog
      open={Boolean(pageKey)}
      title={copy?.title ?? ''}
      description={copy?.description ?? ''}
      confirmLabel={copy?.confirmLabel ?? '确认移出'}
      danger
      onConfirm={() => {
        if (pageKey) onConfirm(pageKey);
        onCancel();
      }}
      onCancel={onCancel}
    />
  );
};
