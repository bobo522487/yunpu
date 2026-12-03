import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Pencil, ScrollText, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { ArticleMetaInput } from '../types';

export interface ArticleMetaModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  initialValue?: Partial<ArticleMetaInput>;
  onClose: () => void;
  onSubmit: (values: ArticleMetaInput) => void;
}

export const ArticleMetaModal: React.FC<ArticleMetaModalProps> = ({
  open,
  mode,
  initialValue,
  onClose,
  onSubmit,
}) => {
  const [title, setTitle] = useState('');
  const [titleError, setTitleError] = useState('');

  useEffect(() => {
    if (!open) return;
    setTitleError('');
    setTitle(initialValue?.title ?? '');
  }, [open, initialValue]);

  useEffect(() => {
    if (!open) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) {
      setTitleError('请输入谱文标题');
      return;
    }
    onSubmit({
      title: trimmed,
      ...(mode === 'create'
        ? {
            templateId: 'blank',
            docType: 'custom',
          }
        : {}),
    });
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="articleMetaModalTitle"
    >
      <div
        className="fixed inset-0 bg-black/45 backdrop-blur-xs"
        onClick={onClose}
      />
      <div className="relative z-10 w-full max-w-[420px] rounded-xl border border-border bg-card shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-border flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
              {mode === 'create' ? (
                <ScrollText size={16} />
              ) : (
                <Pencil size={15} />
              )}
            </div>
            <h2
              id="articleMetaModalTitle"
              className="text-[15px] font-semibold text-foreground"
            >
              {mode === 'create' ? '新建谱文' : '重命名谱文'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭弹窗"
            className="w-7 h-7 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted flex items-center justify-center transition-colors cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="articleTitleInput" className="text-[13px]">
              谱文标题
            </Label>
            <Input
              id="articleTitleInput"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (titleError) setTitleError('');
              }}
              placeholder="例如：重修谱序、凡例、姓氏源流……"
              autoFocus
              maxLength={100}
            />
            {titleError && (
              <p className="text-[12px] text-destructive">{titleError}</p>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              取消
            </Button>
            <Button type="submit" size="sm">
              {mode === 'create' ? '创建并开始撰写' : '保存'}
            </Button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
};
