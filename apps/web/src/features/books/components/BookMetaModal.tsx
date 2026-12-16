import React, { useEffect, useId, useState } from 'react';
import { BookOpen, Pencil, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ModalShell } from '@/components/ui/modal';
import type { BookMetaInput } from '../types';
import { HelpTipButton } from './HelpTipButton';

interface BookMetaModalProps {
  open: boolean;
  mode?: 'create' | 'edit';
  initialValue?: Partial<BookMetaInput>;
  onClose: () => void;
  onSubmit: (values: BookMetaInput) => void;
}

/**
 * 谱书创建（及侧栏快速重命名）轻量弹窗（ADR-0102）。
 * 仅收集必填的谱书名称，其余封面、封底、扉页与版权信息统一在第一步「封面与扉页」中就地配置。
 */
export const BookMetaModal: React.FC<BookMetaModalProps> = ({
  open,
  mode = 'create',
  initialValue,
  onClose,
  onSubmit,
}) => {
  const [bookName, setBookName] = useState('');
  const [error, setError] = useState<string | undefined>(undefined);
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    setError(undefined);
    setBookName(initialValue?.bookName ?? '');
  }, [open, initialValue]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = bookName.trim();
    if (!trimmed) {
      setError('请输入谱书名称');
      return;
    }

    onSubmit({
      bookName: trimmed,
      headerName:
        mode === 'create'
          ? trimmed
          : initialValue?.headerName?.trim() || trimmed,
      hallName: initialValue?.hallName?.trim() ?? '',
      volumeNo: initialValue?.volumeNo?.trim() || '卷一',
      editor: initialValue?.editor?.trim() ?? '',
      compilationDate:
        initialValue?.compilationDate || new Date().toISOString().slice(0, 10),
      ...(initialValue?.publishingMeta
        ? { publishingMeta: initialValue.publishingMeta }
        : {}),
    });
  };

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      size="sm"
      zIndexClass="z-[95]"
      ariaLabelledBy={titleId}
    >
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-border bg-card shrink-0">
        <h3
          id={titleId}
          className="text-[15px] font-semibold text-foreground flex items-center gap-2.5 min-w-0"
        >
          <span className="w-7 h-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
            {mode === 'create' ? (
              <BookOpen className="w-4 h-4" />
            ) : (
              <Pencil className="w-3.5 h-3.5" />
            )}
          </span>
          <span className="truncate">
            {mode === 'create' ? '新建谱书' : '重命名谱书'}
          </span>
        </h3>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="yp-touch-target h-7 w-7 rounded-full shrink-0"
          onClick={onClose}
          aria-label="关闭弹窗"
        >
          <X size={15} />
        </Button>
      </div>

      <form
        onSubmit={handleSubmit}
        noValidate
        className="flex flex-col min-h-0 flex-1"
      >
        <div className="p-6 space-y-3">
          <div className="space-y-1.5">
            <Label
              htmlFor="bookMetaName"
              className="flex items-center gap-1.5"
            >
              <span>谱书名称</span>
              <span className="text-destructive">*</span>
              <HelpTipButton tipKey="book-name" />
            </Label>
            <Input
              id="bookMetaName"
              type="text"
              autoFocus
              autoComplete="off"
              maxLength={40}
              placeholder="例如：桐梓毛台陈氏宗谱"
              value={bookName}
              onChange={(e) => {
                setBookName(e.target.value);
                if (error) setError(undefined);
              }}
              className={
                error
                  ? 'border-destructive focus-visible:border-destructive'
                  : ''
              }
            />
            {error && <p className="text-[12px] text-destructive">{error}</p>}
          </div>

          <p className="text-[12px] text-muted-foreground leading-relaxed">
            创建后可在第一步「封面与扉页」中配置郡望、堂号、卷次、编委与版权信息，内页谱眉简称可在第三步「设置版式」调整。
          </p>
        </div>

        <div className="px-6 py-3.5 border-t border-border bg-[var(--surface-subtle)] flex gap-3">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            className="yp-touch-target flex-1 h-9 font-medium"
          >
            取消
          </Button>
          <Button
            type="submit"
            className="yp-touch-target flex-1 h-9 font-medium"
          >
            {mode === 'create' ? '确认创建' : '保存名称'}
          </Button>
        </div>
      </form>
    </ModalShell>
  );
};
