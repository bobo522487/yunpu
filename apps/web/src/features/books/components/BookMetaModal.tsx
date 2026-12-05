import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BookOpen, ChevronDown, ChevronRight, Pencil, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { sanitizeVolumeNo } from '../bookFormat';
import type { BookMetaInput } from '../types';
import { HelpTipButton } from './HelpTipButton';

interface BookMetaModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  initialValue?: Partial<BookMetaInput>;
  onClose: () => void;
  onSubmit: (values: BookMetaInput) => void;
}

export const BookMetaModal: React.FC<BookMetaModalProps> = ({
  open,
  mode,
  initialValue,
  onClose,
  onSubmit,
}) => {
  const [bookName, setBookName] = useState('');
  const [headerName, setHeaderName] = useState('');
  const [hallName, setHallName] = useState('');
  const [volumeNo, setVolumeNo] = useState('');
  const [editor, setEditor] = useState('');
  const [compilationDate, setCompilationDate] = useState('');
  const [showPublishing, setShowPublishing] = useState(false);
  const [junwang, setJunwang] = useState('');
  const [editionRound, setEditionRound] = useState('');
  const [publisher, setPublisher] = useState('');
  const [archiveCode, setArchiveCode] = useState('');
  const [issueDate, setIssueDate] = useState('');
  const [editorialBoard, setEditorialBoard] = useState('');
  const [errors, setErrors] = useState<{
    bookName?: string;
    headerName?: string;
  }>({});
  const isComposingRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setBookName(initialValue?.bookName ?? '');
    setHeaderName(initialValue?.headerName ?? '');
    setHallName(initialValue?.hallName ?? '');
    setVolumeNo(initialValue?.volumeNo ?? '卷一');
    setEditor(initialValue?.editor ?? '');
    setCompilationDate(
      initialValue?.compilationDate || new Date().toISOString().slice(0, 10)
    );
    const pub = initialValue?.publishingMeta;
    setJunwang(pub?.junwang ?? '');
    setEditionRound(pub?.editionRound ?? '');
    setPublisher(pub?.publisher ?? '');
    setArchiveCode(pub?.archiveCode ?? '');
    setIssueDate(pub?.issueDate ?? '');
    setEditorialBoard(pub?.editorialBoard ?? '');
    setShowPublishing(
      Boolean(
        pub?.junwang ||
          pub?.editionRound ||
          pub?.publisher ||
          pub?.archiveCode ||
          pub?.issueDate ||
          pub?.editorialBoard,
      ),
    );
  }, [open, initialValue]);

  useEffect(() => {
    if (!open) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onEsc);
    return () => document.removeEventListener('keydown', onEsc);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors: { bookName?: string; headerName?: string } = {};
    if (!bookName.trim()) nextErrors.bookName = '请输入谱书名称';
    if (!headerName.trim()) nextErrors.headerName = '请输入谱眉名称';
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    onSubmit({
      bookName: bookName.trim(),
      headerName: headerName.trim(),
      hallName: hallName.trim(),
      volumeNo: sanitizeVolumeNo(volumeNo),
      editor: editor.trim(),
      compilationDate:
        compilationDate || new Date().toISOString().slice(0, 10),
      publishingMeta: {
        junwang: junwang.trim() || undefined,
        editionRound: editionRound.trim() || undefined,
        publisher: publisher.trim() || undefined,
        archiveCode: archiveCode.trim() || undefined,
        issueDate: issueDate.trim() || undefined,
        editorialBoard: editorialBoard.trim() || undefined,
      },
    });
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bookMetaModalTitle"
    >
      <div
        className="fixed inset-0 bg-black/45 backdrop-blur-xs"
        onClick={onClose}
      />

      <div className="relative z-10 w-full max-w-[480px] rounded-xl border border-border bg-card text-card-foreground shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-border bg-card">
          <h3
            id="bookMetaModalTitle"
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
              {mode === 'create' ? '新建谱书' : '修改谱书信息'}
            </span>
          </h3>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-7 w-7 rounded-full shrink-0"
            onClick={onClose}
            aria-label="关闭弹窗"
          >
            <X size={15} />
          </Button>
        </div>

        <form onSubmit={handleSubmit} noValidate>
          <div className="p-6 space-y-4 max-h-[70vh] overflow-y-auto">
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
                value={bookName}
                onChange={(e) => {
                  const val = e.target.value;
                  setBookName(val);
                  if (mode === 'create' && !headerName) {
                    setHeaderName(val);
                  }
                  if (errors.bookName) {
                    setErrors((prev) => ({ ...prev, bookName: undefined }));
                  }
                }}
                className={
                  errors.bookName
                    ? 'border-destructive focus-visible:border-destructive'
                    : ''
                }
              />
              {errors.bookName && (
                <p className="text-[12px] text-destructive">{errors.bookName}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label
                htmlFor="bookMetaHeader"
                className="flex items-center gap-1.5"
              >
                <span>谱眉名称</span>
                <span className="text-destructive">*</span>
                <HelpTipButton tipKey="book-header" />
              </Label>
              <Input
                id="bookMetaHeader"
                type="text"
                autoComplete="off"
                value={headerName}
                onChange={(e) => {
                  setHeaderName(e.target.value);
                  if (errors.headerName) {
                    setErrors((prev) => ({ ...prev, headerName: undefined }));
                  }
                }}
                className={
                  errors.headerName
                    ? 'border-destructive focus-visible:border-destructive'
                    : ''
                }
              />
              {errors.headerName && (
                <p className="text-[12px] text-destructive">
                  {errors.headerName}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label
                  htmlFor="bookMetaHall"
                  className="flex items-center gap-1.5"
                >
                  <span>堂号</span>
                  <HelpTipButton tipKey="book-hall" />
                </Label>
                <Input
                  id="bookMetaHall"
                  type="text"
                  autoComplete="off"
                  value={hallName}
                  onChange={(e) => setHallName(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label
                  htmlFor="bookMetaVolume"
                  className="flex items-center gap-1.5"
                >
                  <span>卷号</span>
                  <HelpTipButton tipKey="book-volume" />
                </Label>
                <Input
                  id="bookMetaVolume"
                  type="text"
                  autoComplete="off"
                  value={volumeNo}
                  onCompositionStart={() => {
                    isComposingRef.current = true;
                  }}
                  onCompositionEnd={(e) => {
                    isComposingRef.current = false;
                    setVolumeNo(sanitizeVolumeNo(e.currentTarget.value));
                  }}
                  onChange={(e) => {
                    if (isComposingRef.current) {
                      setVolumeNo(e.target.value);
                    } else {
                      setVolumeNo(sanitizeVolumeNo(e.target.value));
                    }
                  }}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="bookMetaEditor" className="block">
                  编者
                </Label>
                <Input
                  id="bookMetaEditor"
                  type="text"
                  autoComplete="off"
                  value={editor}
                  onChange={(e) => setEditor(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="bookMetaDate" className="block">
                  编修日期
                </Label>
                <Input
                  id="bookMetaDate"
                  type="date"
                  value={compilationDate}
                  onChange={(e) => setCompilationDate(e.target.value)}
                  className="tabular-nums"
                />
              </div>
            </div>

            <div className="pt-2 border-t border-border/70">
              <button
                type="button"
                onClick={() => setShowPublishing((v) => !v)}
                className="flex items-center gap-1.5 text-[12px] font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
              >
                {showPublishing ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                <span>出版与编委信息（可选，自动同步至扉页与付印登记）</span>
              </button>
              {showPublishing && (
                <div className="mt-3 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label htmlFor="bookMetaJunwang" className="text-[12px]">郡望</Label>
                      <Input
                        id="bookMetaJunwang"
                        type="text"
                        placeholder="如：颍川郡 / 清河郡"
                        value={junwang}
                        onChange={(e) => setJunwang(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="bookMetaRound" className="text-[12px]">续修届次</Label>
                      <Input
                        id="bookMetaRound"
                        type="text"
                        placeholder="如：第三届续修"
                        value={editionRound}
                        onChange={(e) => setEditionRound(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label htmlFor="bookMetaPublisher" className="text-[12px]">印行 / 编纂单位</Label>
                      <Input
                        id="bookMetaPublisher"
                        type="text"
                        placeholder="如：文祥房宗谱编纂委员会"
                        value={publisher}
                        onChange={(e) => setPublisher(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="bookMetaArchive" className="text-[12px]">存档编号</Label>
                      <Input
                        id="bookMetaArchive"
                        type="text"
                        placeholder="如：YP-2026-001"
                        value={archiveCode}
                        onChange={(e) => setArchiveCode(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="bookMetaIssueDate" className="text-[12px]">颁谱日期</Label>
                    <Input
                      id="bookMetaIssueDate"
                      type="date"
                      value={issueDate}
                      onChange={(e) => setIssueDate(e.target.value)}
                      className="tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="bookMetaBoard" className="text-[12px]">编委会名单</Label>
                    <Textarea
                      id="bookMetaBoard"
                      rows={3}
                      placeholder="每行一位，例如：&#10;主任：陈某某&#10;主编：陈某某"
                      value={editorialBoard}
                      onChange={(e) => setEditorialBoard(e.target.value)}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="px-6 py-3.5 border-t border-border bg-[var(--surface-subtle)] flex gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              className="flex-1 h-9 font-medium"
            >
              取消
            </Button>
            <Button type="submit" className="flex-1 h-9 font-medium">
              {mode === 'create' ? '确认创建' : '保存修改'}
            </Button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
