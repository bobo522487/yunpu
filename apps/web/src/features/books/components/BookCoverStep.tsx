import React from 'react';
import { ArrowRight, BookMarked, Pencil, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FormSelect } from '@/components/ui/form-select';
import { BINDING_LABELS } from '../bookFormat';
import type { BookEdition, BookLayoutConfig, BookRecord } from '../types';
import { BookPageViewer } from './BookPageViewer';

export interface BookCoverStepProps {
  book: BookRecord;
  edition: BookEdition;
  resolvedHall: string;
  onLayoutPatch: (patch: Partial<BookLayoutConfig>) => void;
  onEditBookMeta: () => void;
  onPrintPdf: () => void;
  onNextStep: () => void;
}

/** 封面字段级显示开关（ADR-0100/ADR-0101）：key 与 BookLayoutConfig 字段名一致。 */
const COVER_FIELD_SWITCHES = [
  { key: 'showCoverHallName', label: '堂号 / 家族' },
  { key: 'showCoverVolume', label: '卷次' },
  { key: 'showCoverEditor', label: '编修者' },
  { key: 'showCoverCompilationDate', label: '编修年份' },
] as const satisfies ReadonlyArray<{
  key: keyof Pick<
    BookLayoutConfig,
    | 'showCoverHallName'
    | 'showCoverVolume'
    | 'showCoverEditor'
    | 'showCoverCompilationDate'
  >;
  label: string;
}>;

const BINDING_OPTIONS = [
  { value: 'thread', label: BINDING_LABELS.thread },
  { value: 'hardcover', label: BINDING_LABELS.hardcover },
] as const;

/**
 * 谱书生成第一步「选择封面」（ADR-0101）：装帧样式 + 字段级显示开关 + 封面大图。
 * 直接消费 BookWorkspace 传入的 liveEdition（同一份快照），不在组件内二次编译，
 * 保证封面预览与印刷校样、导出 PDF、生成版本时固化的封面完全同源。
 */
export const BookCoverStep: React.FC<BookCoverStepProps> = ({
  book,
  edition,
  resolvedHall,
  onLayoutPatch,
  onEditBookMeta,
  onPrintPdf,
  onNextStep,
}) => {
  const layout = book.layoutConfig;
  const pages = edition.pages ?? [];

  return (
    <div className="flex-1 h-full flex flex-col min-w-0 bg-background overflow-hidden">
      <div className="min-h-11 px-4 py-1.5 border-b border-border bg-card flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <BookMarked size={14} className="text-primary shrink-0" />
          <span className="text-[13px] font-medium text-foreground">
            选择封面
          </span>
          <span className="text-[12px] text-muted-foreground hidden md:inline truncate">
            封面所见即所得 · 与印刷校样、导出 PDF 同源
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onPrintPdf}
            className="yp-touch-target h-8 px-2.5 gap-1.5 text-[12px]"
          >
            <Printer size={13} /> 导出 PDF
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={onNextStep}
            className="yp-touch-target h-8 px-3 gap-1.5 text-[12px]"
          >
            下一步：目录编排 <ArrowRight size={13} />
          </Button>
        </div>
      </div>

      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden">
        <aside
          aria-label="封面设置"
          className="w-full lg:w-[300px] shrink-0 border-b lg:border-b-0 lg:border-r border-border bg-card flex flex-col min-h-0 max-h-[42vh] lg:max-h-none"
        >
          <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-4">
            <section className="space-y-2">
              <h3 className="text-[12px] font-semibold text-foreground">
                封面信息
              </h3>
              <div className="rounded-lg border border-border bg-background p-2.5 space-y-1.5 text-[12px]">
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">谱书名</span>
                  <span className="font-medium text-foreground text-right truncate">
                    {book.bookName}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">堂号</span>
                  <span className="text-foreground text-right truncate">
                    {resolvedHall || '—'}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">卷次</span>
                  <span className="text-foreground">{book.volumeNo || '—'}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">编修者</span>
                  <span className="text-foreground text-right truncate">
                    {book.editor || '—'}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={onEditBookMeta}
                className="yp-touch-target w-full h-8 rounded-md border border-border hover:bg-muted text-[12px] font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Pencil size={12} /> 编辑封面与扉页信息
              </button>
            </section>

            <section className="space-y-2">
              <label className="space-y-1 text-[12px] text-muted-foreground block">
                <span className="font-semibold text-foreground">装帧样式</span>
                <FormSelect
                  size="sm"
                  value={layout.bindingStyle}
                  onValueChange={(v) =>
                    onLayoutPatch({
                      bindingStyle: v as BookLayoutConfig['bindingStyle'],
                    })
                  }
                  className="w-full bg-background"
                  options={BINDING_OPTIONS.map((o) => ({ ...o }))}
                />
              </label>
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                古籍线装为竖排题签，现代精装为横排；切换后封面与正文同步生效。
              </p>
            </section>

            <section
              aria-label="封面字段显示设置"
              className="space-y-2 rounded-lg border border-primary/25 bg-primary/[0.03] p-2.5"
            >
              <h3 className="text-[12px] font-semibold text-foreground inline-flex items-center gap-1.5">
                <BookMarked size={13} className="text-primary shrink-0" />
                封面字段
              </h3>
              <p className="text-[12px] text-muted-foreground leading-relaxed">
                勾选的字段将显示在封面；关闭后封面与印刷版同步隐藏。封面随谱书版本快照固化。
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {COVER_FIELD_SWITCHES.map(({ key, label }) => (
                  <label
                    key={key}
                    className="flex items-center gap-1.5 text-[12px] text-foreground cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={layout[key] !== false}
                      onChange={(e) =>
                        onLayoutPatch({ [key]: e.target.checked })
                      }
                      className="h-3.5 w-3.5 accent-primary"
                    />
                    {label}
                  </label>
                ))}
              </div>
            </section>
          </div>
        </aside>

        <main className="flex-1 min-w-0 min-h-[320px] lg:min-h-0 flex flex-col bg-[var(--surface-subtle)] overflow-hidden">
          <div className="h-8 px-4 border-b border-border bg-background/80 flex items-center justify-between text-[12px] text-muted-foreground shrink-0">
            <span>封面预览 · 所见即所得（与导出 PDF 同源）</span>
            <span className="font-medium text-foreground/80">
              生成谱书版本时固化当前封面
            </span>
          </div>
          <BookPageViewer
            book={book}
            pages={pages}
            layout={layout}
            resolvedHall={resolvedHall}
            activePageIndex={0}
            onPageIndexChange={() => undefined}
            resetKey={`cover-step-${book.id}`}
            keyboardNavigation={false}
            emptyMessage="当前谱书暂无封面页面"
          />
        </main>
      </div>
    </div>
  );
};
