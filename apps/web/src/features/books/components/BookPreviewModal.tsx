import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronLeft,
  ChevronRight,
  FileCheck2,
  History,
  LayoutTemplate,
  Printer,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FormSelect } from '@/components/ui/form-select';
import { generateProofHtmlDocument } from '../bookCompiler';
import {
  formatBanxinPageNumber,
  formatBanxinText,
  formatPageNumberLabel,
  toChineseNumeral,
} from '../bookFormat';
import type { BookTemplatePreset } from '../domain/bookTemplates';
import type {
  BookEdition,
  BookLayoutConfig,
  BookRecord,
  CompiledPage,
} from '../types';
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
  const [zoomPct, setZoomPct] = useState(100);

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
  const safePageIndex = Math.min(
    Math.max(0, activePageIndex),
    Math.max(0, pages.length - 1),
  );
  const currentPage: CompiledPage | null = pages[safePageIndex] ?? null;

  const proofHtml = useMemo(() => {
    if (!open || displayMode !== 'proof') return '';
    return generateProofHtmlDocument(book, edition, 'proof');
  }, [open, displayMode, book, edition]);

  if (!open) return null;

  const layout = book.layoutConfig;
  const isThread = layout.bindingStyle === 'thread';
  const resolvedBookTitle = book.headerName || book.bookName;
  const resolvedVolume = book.volumeNo || '卷一';

  const currentBanxinText = formatBanxinText({
    bookName: resolvedBookTitle,
    volumeNo: resolvedVolume,
    pageNo: currentPage?.pageNo ?? 1,
    hallName: resolvedHall,
    showHeaderName: layout.showHeaderName,
    showHallName: layout.showHallName,
    pageNumberStyle: layout.pageNumberStyle,
  });

  const currentPageCode =
    layout.pageNumberStyle === 'arabic'
      ? String(currentPage?.pageNo ?? 1).padStart(3, '0')
      : formatBanxinPageNumber(currentPage?.pageNo ?? 1);

  const fontCss =
    layout.fontFamily === 'kai'
      ? "'Kaiti SC', 'STKaiti', 'KaiTi', serif"
      : layout.fontFamily === 'fangsong'
        ? "'FangSong', 'STFangsong', serif"
        : layout.fontFamily === 'hei'
          ? "'PingFang SC', 'Microsoft YaHei', sans-serif"
          : "'Noto Serif SC', 'Songti SC', 'SimSun', serif";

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

          {/* Preview Mode Toggle */}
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

          {/* Layout Controls */}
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
        <main className="flex-1 min-w-0 min-h-0 flex flex-col bg-[var(--surface-subtle)] overflow-hidden">
          {displayMode === 'proof' ? (
            <div className="flex-1 min-h-0 flex flex-col">
              <div className="h-8 px-4 border-b border-border bg-background/80 flex items-center justify-between text-[11px] text-muted-foreground shrink-0">
                <span>印刷同源校样（与导出 PDF 谱书完全一致）</span>
                <span className="font-medium text-foreground/80">
                  版心示例：{currentBanxinText}
                </span>
              </div>
              <iframe
                title="印刷预览（与谱书 PDF 同源）"
                srcDoc={proofHtml}
                className="flex-1 w-full border-0 bg-[#f3f1ec]"
              />
            </div>
          ) : (
            <>
              <div className="flex-1 min-h-0 relative overflow-auto p-6 flex items-start justify-center">
                <button
                  type="button"
                  disabled={safePageIndex <= 0}
                  onClick={() => setActivePageIndex((i) => Math.max(0, i - 1))}
                  title="上一页"
                  aria-label="上一页"
                  className="sticky top-1/2 -translate-y-1/2 left-2 mr-4 w-10 h-10 rounded-full border border-border bg-card shadow-sm hover:border-primary hover:text-primary disabled:opacity-35 disabled:cursor-not-allowed flex items-center justify-center transition-colors cursor-pointer shrink-0 z-10"
                >
                  <ChevronLeft size={18} />
                </button>

                {currentPage && (
                  <div
                    style={{
                      width: `${Math.round((560 * zoomPct) / 100)}px`,
                      fontFamily: fontCss,
                    }}
                    className="shrink-0 transition-[width] duration-150"
                  >
                    <article
                      style={zoomPct !== 100 ? { zoom: zoomPct / 100 } : undefined}
                      className="w-[560px] min-h-[790px] bg-[#fffdf8] dark:bg-card text-[#1f1a14] dark:text-foreground border border-[#cfc8ba] dark:border-border shadow-[0_8px_30px_-8px_rgba(0,0,0,0.12)] p-7 flex flex-col box-border"
                    >
                      {currentPage.type === 'cover' ? (
                        <div className="flex-1 border-[3px] border-double border-[#2b2118] dark:border-foreground/60 p-10 flex flex-col items-center justify-between text-center">
                          <div className="text-[13px] tracking-[0.35em] text-[#6b5c4d] dark:text-muted-foreground">
                            {resolvedHall || '家族正谱'} · {resolvedVolume}
                          </div>
                          <h1
                            className="text-[34px] font-bold tracking-[0.28em] py-10"
                            style={{
                              writingMode: isThread ? 'vertical-rl' : 'horizontal-tb',
                            }}
                          >
                            {book.bookName}
                          </h1>
                          <div className="text-[13px] tracking-[0.15em] text-[#4b3f35] dark:text-muted-foreground">
                            {book.editor || '家族编委会'} 编修
                            {book.compilationDate ? ` · ${book.compilationDate}` : ''}
                          </div>
                        </div>
                      ) : isThread ? (
                        <div
                          className={`flex-1 flex ${
                            layout.borderStyle === 'double'
                              ? 'border-y-[4px] border-r-[4px] border-l border-double border-[#111827] dark:border-foreground/70'
                              : layout.borderStyle === 'single'
                                ? 'border border-[#111827] dark:border-foreground/70'
                                : ''
                          }`}
                        >
                          <aside
                            aria-label="古籍版心"
                            title={currentBanxinText}
                            className="w-11 border-r border-[#111827] dark:border-foreground/60 flex flex-col items-stretch justify-between bg-white dark:bg-card shrink-0"
                          >
                            <div className="bg-[#111827] dark:bg-foreground px-1 py-3 min-h-[155px] flex items-center justify-center">
                              <div
                                className="w-full h-full min-h-[115px] bg-white dark:bg-card flex items-center justify-center py-2.5"
                                style={{
                                  clipPath:
                                    'polygon(50% 0%, 100% 10%, 100% 90%, 50% 100%, 0% 90%, 0% 10%)',
                                }}
                              >
                                <span
                                  className="text-[15px] font-bold tracking-[0.2em] text-[#111827] dark:text-foreground leading-none"
                                  style={{
                                    writingMode: 'vertical-rl',
                                    textOrientation: 'upright',
                                  }}
                                >
                                  {layout.showHeaderName ? resolvedBookTitle : ''}
                                </span>
                              </div>
                            </div>
                            <div className="flex-1 flex flex-col items-center justify-between py-3.5 px-1">
                              <div className="flex flex-col items-center gap-2.5">
                                <span
                                  className="text-[14px] font-bold tracking-[0.18em] text-[#111827] dark:text-foreground"
                                  style={{
                                    writingMode: 'vertical-rl',
                                    textOrientation: 'upright',
                                  }}
                                >
                                  {layout.showHeaderName ? resolvedVolume : ''}
                                </span>
                                {(currentPage.title || currentPage.eyebrowTitle) && (
                                  <span
                                    className="text-[12px] font-medium tracking-[0.18em] text-[#111827] dark:text-foreground max-h-[150px] overflow-hidden"
                                    style={{
                                      writingMode: 'vertical-rl',
                                      textOrientation: 'upright',
                                      fontFamily:
                                        "'Noto Serif SC', 'Songti SC', 'SimSun', serif",
                                    }}
                                  >
                                    {currentPage.title || currentPage.eyebrowTitle}
                                  </span>
                                )}
                              </div>
                              <span
                                className="text-[11px] tracking-[0.15em] text-[#111827] dark:text-foreground"
                                style={{
                                  writingMode: 'vertical-rl',
                                  textOrientation: 'upright',
                                }}
                              >
                                {currentPageCode}
                              </span>
                            </div>
                            <div className="bg-[#111827] dark:bg-foreground px-1 py-3 min-h-[125px] flex items-center justify-center">
                              <div
                                className="w-full h-full min-h-[92px] bg-white dark:bg-card flex items-center justify-center py-2"
                                style={{
                                  clipPath:
                                    'polygon(50% 0%, 100% 10%, 100% 90%, 50% 100%, 0% 90%, 0% 10%)',
                                }}
                              >
                                <span
                                  className="text-[15px] font-bold tracking-[0.2em] text-[#111827] dark:text-foreground leading-none"
                                  style={{
                                    writingMode: 'vertical-rl',
                                    textOrientation: 'upright',
                                  }}
                                >
                                  {layout.showHallName ? resolvedHall : ''}
                                </span>
                              </div>
                            </div>
                          </aside>
                          <div className="flex-1 p-6 min-w-0">
                            <BookLivePageBody
                              page={currentPage}
                              pageNumberStyle={layout.pageNumberStyle}
                            />
                          </div>
                        </div>
                      ) : (
                        <div
                          className={`flex-1 flex flex-col p-6 ${
                            layout.borderStyle === 'double'
                              ? 'border-[3px] border-double border-[#2b2118] dark:border-foreground/60'
                              : layout.borderStyle === 'single'
                                ? 'border border-[#2b2118] dark:border-foreground/60'
                                : ''
                          }`}
                        >
                          <div className="flex items-center justify-between text-[11px] text-[#6b5c4d] dark:text-muted-foreground border-b border-current/30 pb-2 mb-4">
                            <span>
                              {layout.showHeaderName
                                ? `${resolvedBookTitle} ${resolvedVolume}`
                                : ''}
                            </span>
                            <span>{currentPage.eyebrowTitle}</span>
                            <span>{layout.showHallName ? resolvedHall : ''}</span>
                          </div>
                          <div className="flex-1">
                            <BookLivePageBody
                              page={currentPage}
                              pageNumberStyle={layout.pageNumberStyle}
                            />
                          </div>
                          <div className="text-center text-[11px] text-[#6b5c4d] dark:text-muted-foreground pt-3 mt-3 border-t border-current/15">
                            {formatPageNumberLabel(
                              currentPage.pageNo,
                              layout.pageNumberStyle,
                            )}
                          </div>
                        </div>
                      )}
                    </article>
                  </div>
                )}

                <button
                  type="button"
                  disabled={safePageIndex >= pages.length - 1}
                  onClick={() =>
                    setActivePageIndex((i) => Math.min(pages.length - 1, i + 1))
                  }
                  title="下一页"
                  aria-label="下一页"
                  className="sticky top-1/2 -translate-y-1/2 right-2 ml-4 w-10 h-10 rounded-full border border-border bg-card shadow-sm hover:border-primary hover:text-primary disabled:opacity-35 disabled:cursor-not-allowed flex items-center justify-center transition-colors cursor-pointer shrink-0 z-10"
                >
                  <ChevronRight size={18} />
                </button>
              </div>

              <div className="h-9 px-4 border-t border-border bg-background flex items-center justify-between gap-3 text-[12px] text-muted-foreground shrink-0 select-none">
                <span className="tabular-nums">
                  第 {safePageIndex + 1} / {pages.length} 页 · 版心：{currentBanxinText}
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-[11px]">缩放</span>
                  <input
                    type="range"
                    min={60}
                    max={140}
                    step={5}
                    value={zoomPct}
                    onChange={(e) => setZoomPct(Number(e.target.value))}
                    className="w-24 h-1.5 accent-primary cursor-pointer"
                  />
                  <span className="w-10 text-center tabular-nums font-medium text-foreground">
                    {zoomPct}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setZoomPct(100)}
                    className="px-2 py-0.5 rounded border border-border hover:border-primary hover:text-primary text-[11px] cursor-pointer"
                  >
                    重置
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoomPct(90)}
                    className="px-2 py-0.5 rounded border border-border hover:border-primary hover:text-primary text-[11px] cursor-pointer"
                  >
                    适应宽度
                  </button>
                </div>
              </div>
            </>
          )}
        </main>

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

const BookLivePageBody: React.FC<{
  page: CompiledPage;
  pageNumberStyle: 'chinese' | 'arabic';
}> = ({ page, pageNumberStyle }) => {
  if (page.type === 'toc') {
    const entries = page.tocEntries || [];
    return (
      <div>
        <h2 className="text-[18px] font-bold border-b border-current/40 pb-2 mb-4">
          谱书总目
        </h2>
        {entries.length === 0 ? (
          <p className="text-[13px] opacity-60">
            在目录编排中添加谱文或谱系后，此处自动生成页码总目。
          </p>
        ) : (
          <div className="space-y-1.5 text-[13px]">
            {entries.map((t, i) => (
              <div
                key={i}
                style={{ paddingLeft: t.level === 2 ? '18px' : '0' }}
                className="flex items-center justify-between py-1 border-b border-dashed border-current/20"
              >
                <span className="truncate">{t.title}</span>
                <span className="tabular-nums shrink-0 ml-3">
                  {formatPageNumberLabel(t.pageNo, pageNumberStyle)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (page.type === 'article') {
    return (
      <div>
        <h2 className="text-[18px] font-bold mb-3">{page.title || ''}</h2>
        <div
          className="text-[13px] leading-[1.9] space-y-2 [&_p]:indent-6"
          dangerouslySetInnerHTML={{ __html: page.contentHtml || '' }}
        />
      </div>
    );
  }

  if (page.type === 'lineage_index') {
    const rows = page.indexRows || [];
    return (
      <div>
        <h2 className="text-[17px] font-bold mb-3">
          {page.title || '族丁检索表'}
        </h2>
        <table className="w-full border-collapse text-[12px]">
          <thead>
            <tr className="border-b border-current/50">
              <th className="text-left py-1.5">世次</th>
              <th className="text-left py-1.5">谱名</th>
              <th className="text-left py-1.5">父讳</th>
              <th className="text-right py-1.5">页码</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="border-b border-current/15">
                <td className="py-1">第{toChineseNumeral(r.generation)}世</td>
                <td className="py-1 font-semibold">{r.name}</td>
                <td className="py-1">{r.fatherName}</td>
                <td className="py-1 text-right tabular-nums">P.{r.pageRef}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (page.type === 'lineage_tree') {
    const items = page.treePersons || [];
    const minGen = items.reduce(
      (min, tp) => Math.min(min, tp.generation),
      items[0]?.generation || 1,
    );
    return (
      <div>
        <h2 className="text-[17px] font-bold mb-3">{page.title || '吊线图'}</h2>
        <div className="space-y-1 text-[12px]">
          {items.map((tp, i) => (
            <div
              key={i}
              style={{
                marginLeft: `${Math.max(0, (tp.generation - minGen) * 14)}px`,
              }}
            >
              <span className="text-[#8c2d25] dark:text-primary">
                [{toChineseNumeral(tp.generation)}世]
              </span>{' '}
              <strong>{tp.name}</strong> {tp.rank ? `(${tp.rank})` : ''}
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (page.type === 'lineage_table') {
    const items = page.lineageEntries || [];
    return (
      <div>
        <h2 className="text-[17px] font-bold mb-3">{page.title || '谱系表'}</h2>
        <div className="space-y-2.5">
          {items.map((e) => (
            <div
              key={e.id}
              className="pb-2 border-b border-dashed border-current/20"
            >
              <div className="font-bold text-[13px]">
                [第{toChineseNumeral(e.generation)}世] {e.name}{' '}
                {e.fatherName ? `（${e.fatherName}之子）` : ''}
              </div>
              <div className="text-[12px] opacity-80 mt-0.5 leading-relaxed">
                {e.summaryText}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return null;
};
