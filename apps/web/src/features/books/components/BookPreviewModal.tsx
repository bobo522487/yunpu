import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  FileCheck2,
  History,
  LayoutTemplate,
  Printer,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FormSelect } from '@/components/ui/form-select';
import { formatBanxinText } from '../bookFormat';
import { generateProofHtmlDocument } from '../bookProofHtml';
import type { BookTemplatePreset } from '../domain/bookTemplates';
import type { BookEdition, BookLayoutConfig, BookRecord } from '../types';
import { BookPageViewer, clampPageIndex } from './BookPageViewer';
import { BookRightPanel } from './BookRightPanel';

export interface BookPreviewModalProps {
  open: boolean;
  book: BookRecord;
  edition: BookEdition;
  resolvedHall: string;
  customTemplates: BookTemplatePreset[];
  onClose: () => void;
  onLayoutPatch: (patch: Partial<BookLayoutConfig>) => void;
  onApplyTemplate: (template: BookTemplatePreset) => void;
  onSaveCurrentAsTemplate: (name: string) => void;
  onRenameCustomTemplate: (id: string, name: string) => void;
  onDeleteCustomTemplate: (id: string) => void;
  onOpenEditions: () => void;
  onPrintPdf: () => void;
}

type PreviewDisplayMode = 'pages' | 'proof';

export const BookPreviewModal: React.FC<BookPreviewModalProps> = ({
  open,
  book,
  edition,
  resolvedHall,
  customTemplates,
  onClose,
  onLayoutPatch,
  onApplyTemplate,
  onSaveCurrentAsTemplate,
  onRenameCustomTemplate,
  onDeleteCustomTemplate,
  onOpenEditions,
  onPrintPdf,
}) => {
  const [displayMode, setDisplayMode] = useState<PreviewDisplayMode>('pages');
  const [activePageIndex, setActivePageIndex] = useState(0);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    setActivePageIndex(0);
  }, [book.id]);

  const pages = edition.pages ?? [];
  const safePageIndex = clampPageIndex(activePageIndex, pages.length);

  const proofHtml = useMemo(() => {
    if (!open || displayMode !== 'proof') return '';
    return generateProofHtmlDocument(book, edition, 'proof');
  }, [open, displayMode, book, edition]);

  if (!open) return null;

  const layout = book.layoutConfig;
  const resolvedBookTitle = book.headerName || book.bookName;
  const resolvedVolume = book.volumeNo || '卷一';
  const proofBanxinText =
    displayMode === 'proof'
      ? formatBanxinText({
          bookName: resolvedBookTitle,
          volumeNo: resolvedVolume,
          pageNo: pages[safePageIndex]?.pageNo ?? 1,
          hallName: resolvedHall,
          showHeaderName: layout.showHeaderName,
          showHallName: layout.showHallName,
          pageNumberStyle: layout.pageNumberStyle,
        })
      : '';

  return createPortal(
    <div
      className="fixed inset-0 z-[95] flex flex-col bg-background"
      role="dialog"
      aria-modal="true"
      aria-label="预览与排版"
    >
      {/* Top Preview & Layout Control Bar */}
      <header className="min-h-[52px] px-4 py-2 border-b border-border bg-card flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0 flex-wrap">
          <div className="flex items-center gap-1.5 mr-1 min-w-0">
            <span className="text-[14px] font-semibold text-foreground truncate max-w-[180px]">
              {book.bookName}
            </span>
            {book.volumeNo && (
              <span className="text-[11px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground shrink-0">
                {book.volumeNo}
              </span>
            )}
          </div>

          <div className="h-4 w-px bg-border mx-0.5 hidden sm:block" />

          <div className="inline-flex items-center rounded-md border border-border bg-background p-0.5 shrink-0">
            <button
              type="button"
              onClick={() => setDisplayMode('pages')}
              className={`h-6 px-2.5 rounded text-[12px] font-medium flex items-center gap-1 transition-colors cursor-pointer ${
                displayMode === 'pages'
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <LayoutTemplate size={12} />
              分页浏览
            </button>
            <button
              type="button"
              onClick={() => setDisplayMode('proof')}
              className={`h-6 px-2.5 rounded text-[12px] font-medium flex items-center gap-1 transition-colors cursor-pointer ${
                displayMode === 'proof'
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <FileCheck2 size={12} />
              印刷校样
            </button>
          </div>

          <div className="h-4 w-px bg-border mx-0.5 hidden md:block" />

          <FormSelect
            size="sm"
            value={layout.bindingStyle}
            onValueChange={(v) =>
              onLayoutPatch({
                bindingStyle: v as BookLayoutConfig['bindingStyle'],
              })
            }
            className="w-[96px] bg-background font-medium"
            options={[
              { value: 'thread', label: '古籍线装' },
              { value: 'hardcover', label: '现代精装' },
            ]}
          />
          <FormSelect
            size="sm"
            value={layout.lineageStyle}
            onValueChange={(v) =>
              onLayoutPatch({
                lineageStyle: v as BookLayoutConfig['lineageStyle'],
              })
            }
            className="w-[92px] bg-background font-medium"
            options={[
              { value: 'euler', label: '欧式谱系' },
              { value: 'su', label: '苏式谱系' },
              { value: 'modern_double', label: '现代双栏' },
            ]}
          />
          <FormSelect
            size="sm"
            value={layout.fontFamily}
            onValueChange={(v) =>
              onLayoutPatch({
                fontFamily: v as BookLayoutConfig['fontFamily'],
              })
            }
            className="w-[76px] bg-background font-medium"
            options={[
              { value: 'song', label: '宋体' },
              { value: 'kai', label: '楷体' },
              { value: 'fangsong', label: '仿宋' },
              { value: 'hei', label: '黑体' },
            ]}
          />
          <FormSelect
            size="sm"
            value={layout.fishtailStyle}
            onValueChange={(v) =>
              onLayoutPatch({
                fishtailStyle: v as BookLayoutConfig['fishtailStyle'],
              })
            }
            className="w-[82px] bg-background font-medium"
            options={[
              { value: 'black', label: '黑鱼尾' },
              { value: 'white', label: '白鱼尾' },
              { value: 'double', label: '双鱼尾' },
              { value: 'none', label: '无鱼尾' },
            ]}
          />
          <FormSelect
            size="sm"
            value={layout.pageNumberStyle}
            onValueChange={(v) =>
              onLayoutPatch({
                pageNumberStyle: v as BookLayoutConfig['pageNumberStyle'],
              })
            }
            className="w-[92px] bg-background font-medium"
            options={[
              { value: 'chinese', label: '汉字〇〇一' },
              { value: 'arabic', label: '阿拉伯数字' },
            ]}
          />
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <Button
            size="sm"
            variant="outline"
            onClick={onOpenEditions}
            className="h-7 px-2.5 gap-1 text-[12px]"
          >
            <History size={13} /> 发行版本 ({book.editions?.length ?? 0})
          </Button>
          <Button
            size="sm"
            onClick={onPrintPdf}
            className="h-7 px-3 gap-1 text-[12px]"
          >
            <Printer size={13} /> 导出 PDF
          </Button>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭预览"
            title="关闭预览"
            className="ml-1 w-7 h-7 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground flex items-center justify-center transition-colors cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>
      </header>

      {/* Main Preview Desk + Right Page/Template Panel */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {displayMode === 'proof' ? (
          <main className="flex-1 min-w-0 min-h-0 flex flex-col bg-[var(--surface-subtle)] overflow-hidden">
            <div className="h-8 px-4 border-b border-border bg-background/80 flex items-center justify-between text-[11px] text-muted-foreground shrink-0">
              <span>印刷同源校样（与导出 PDF 谱书完全一致）</span>
              <span className="font-medium text-foreground/80">
                版心示例：{proofBanxinText}
              </span>
            </div>
            <iframe
              title="印刷预览（与谱书 PDF 同源）"
              srcDoc={proofHtml}
              className="flex-1 w-full border-0 bg-[#f3f1ec]"
            />
          </main>
        ) : (
          <BookPageViewer
            book={book}
            pages={pages}
            layout={layout}
            resolvedHall={resolvedHall}
            activePageIndex={safePageIndex}
            onPageIndexChange={setActivePageIndex}
            resetKey={book.id}
            keyboardNavigation={open && displayMode === 'pages'}
          />
        )}

        <BookRightPanel
          bookName={resolvedBookTitle}
          volumeNo={resolvedVolume}
          hallName={resolvedHall}
          layoutConfig={layout}
          pages={pages}
          activePageIndex={safePageIndex}
          customTemplates={customTemplates}
          onSelectPage={(idx) => {
            setActivePageIndex(idx);
            if (displayMode === 'proof') setDisplayMode('pages');
          }}
          onApplyTemplate={onApplyTemplate}
          onSaveCurrentAsTemplate={onSaveCurrentAsTemplate}
          onRenameCustomTemplate={onRenameCustomTemplate}
          onDeleteCustomTemplate={onDeleteCustomTemplate}
        />
      </div>
    </div>,
    document.body,
  );
};
