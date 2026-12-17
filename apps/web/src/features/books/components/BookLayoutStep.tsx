import React, { useMemo, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Eye } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ModalHeader, ModalShell } from '@/components/ui/modal';
import { PAPER_SIZE_LABELS } from '../bookFormat';
import {
  BOOK_STYLE_PRESETS,
  type BookStylePreset,
} from '../domain/bookLayoutPresets';
import type { BookEdition, BookLayoutConfig, BookRecord } from '../types';
import {
  BookLayoutSettingsPanel,
  type LayoutSettingsSectionId,
} from './BookLayoutSettingsPanel';
import { CompiledPageRenderer, getBookFontStack } from './CompiledPageRenderer';

export interface BookLayoutStepProps {
  book: BookRecord;
  edition: BookEdition;
  resolvedHall: string;
  onLayoutPatch: (patch: Partial<BookLayoutConfig>) => void;
  onUpdateHeaderName?: (headerName: string) => void;
}

const SECTION_PREFERRED_PAGE_TYPE: Record<
  LayoutSettingsSectionId,
  BookEdition['pages'][number]['type'][]
> = {
  general: ['toc', 'article', 'lineage_table'],
  toc: ['toc'],
  header: ['article', 'toc', 'lineage_table'],
  index: ['lineage_index', 'lineage_table'],
  tree: ['lineage_tree', 'lineage_table'],
  table: ['lineage_table', 'article'],
};

/**
 * 第二步「设置版式」步骤模块（ADR-0109）：
 * 左栏三体例预设（欧式 / 苏式 / 现代式）+ 中央六大分组具体设置 + 右侧实时样页预览。
 */
export const BookLayoutStep: React.FC<BookLayoutStepProps> = ({
  book,
  edition,
  resolvedHall,
  onLayoutPatch,
  onUpdateHeaderName,
}) => {
  const layout = book.layoutConfig;
  const pages = edition.pages;
  const [activeSection, setActiveSection] =
    useState<LayoutSettingsSectionId>('general');
  const [manualPageIdx, setManualPageIdx] = useState<number | null>(null);
  const [mobilePreviewOpen, setMobilePreviewOpen] = useState(false);

  const recommendedPageIdx = useMemo(() => {
    const preferred = SECTION_PREFERRED_PAGE_TYPE[activeSection];
    for (const pageType of preferred) {
      const idx = pages.findIndex((p) => p.type === pageType);
      if (idx >= 0) return idx;
    }
    return Math.min(pages.length - 1, Math.max(0, 0));
  }, [pages, activeSection]);

  const safeIdx =
    manualPageIdx !== null
      ? Math.min(Math.max(0, manualPageIdx), Math.max(0, pages.length - 1))
      : recommendedPageIdx;
  const currentPage = pages[safeIdx];

  const handleSelectPreset = (preset: BookStylePreset) => {
    onLayoutPatch(preset.layoutPatch);
  };

  const handleSelectSection = (section: LayoutSettingsSectionId) => {
    setActiveSection(section);
    setManualPageIdx(null);
  };

  const renderPreviewCard = () => (
    <div className="flex-1 min-h-0 flex flex-col bg-[var(--surface-subtle)]">
      <div className="px-3 py-2 border-b border-border bg-card flex items-center justify-between gap-2 shrink-0">
        <span className="text-[12px] font-medium text-foreground truncate">
          {currentPage?.title || currentPage?.eyebrowTitle || '样页预览'}
        </span>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            disabled={safeIdx <= 0}
            onClick={() => setManualPageIdx(Math.max(0, safeIdx - 1))}
            aria-label="上一页"
            className="yp-touch-target w-6 h-6 rounded border border-border bg-background inline-flex items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-35 cursor-pointer"
          >
            <ChevronLeft size={13} />
          </button>
          <span className="text-[12px] text-muted-foreground tabular-nums px-1">
            {pages.length > 0 ? `${safeIdx + 1}/${pages.length}` : '0/0'}
          </span>
          <button
            type="button"
            disabled={safeIdx >= pages.length - 1}
            onClick={() =>
              setManualPageIdx(Math.min(pages.length - 1, safeIdx + 1))
            }
            aria-label="下一页"
            className="yp-touch-target w-6 h-6 rounded border border-border bg-background inline-flex items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-35 cursor-pointer"
          >
            <ChevronRight size={13} />
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-3 flex items-start justify-center">
        {currentPage ? (
          <div
            className="w-full max-w-[330px] aspect-[185/260] bg-[#fcfaf4] dark:bg-card border border-border/80 shadow-sm rounded-sm flex flex-col overflow-hidden"
            style={{ fontFamily: getBookFontStack(layout.fontFamily) }}
          >
            <CompiledPageRenderer
              page={currentPage}
              book={book}
              layout={layout}
              resolvedHall={resolvedHall}
            />
          </div>
        ) : (
          <div className="text-[12px] text-muted-foreground py-12 text-center">
            暂无可预览页
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden bg-[var(--surface-subtle)]">
      {/* 左栏：仅保留欧式 / 苏式 / 现代式三套版式预设 */}
      <aside
        aria-label="版式预设"
        className="w-full lg:w-[224px] shrink-0 border-b lg:border-b-0 lg:border-r border-border bg-card flex flex-col min-h-0"
      >
        <div className="px-3.5 py-2.5 border-b border-border/70 flex items-center justify-between gap-2 shrink-0">
          <h3 className="text-[12px] font-semibold text-foreground">
            版式预设
          </h3>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setMobilePreviewOpen(true)}
            className="yp-touch-target xl:hidden h-7 px-2 gap-1 text-[12px]"
          >
            <Eye size={12} /> 预览
          </Button>
        </div>

        <div className="p-3 grid grid-cols-3 lg:grid-cols-1 gap-2 overflow-y-auto flex-1">
          {BOOK_STYLE_PRESETS.map((preset) => {
            const active = layout.lineageStyle === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={active}
                onClick={() => handleSelectPreset(preset)}
                className={`yp-touch-target text-left p-3 rounded-xl border transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  active
                    ? 'border-primary bg-primary/[0.06] ring-1 ring-primary/20'
                    : 'border-border/80 bg-background hover:border-primary/40'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[14px] font-semibold text-foreground">
                    {preset.name}
                  </span>
                  {active && (
                    <span className="w-4 h-4 rounded-full bg-primary text-primary-foreground inline-flex items-center justify-center shrink-0">
                      <Check size={10} />
                    </span>
                  )}
                </div>
                <div className="text-[12px] text-primary/80 font-medium mt-0.5">
                  {preset.subtitle}
                </div>
                <p className="hidden lg:block text-[12px] text-muted-foreground mt-1.5 leading-relaxed">
                  {preset.description}
                </p>
              </button>
            );
          })}
        </div>

        <div className="hidden lg:block px-3.5 py-2 border-t border-border/70 text-[12px] text-muted-foreground shrink-0">
          规格：{PAPER_SIZE_LABELS[layout.paperSize]}
        </div>
      </aside>

      {/* 中央主内容区：六大分组具体设置 */}
      <main className="flex-1 min-w-0 min-h-[360px] lg:min-h-0 flex flex-col overflow-hidden">
        <BookLayoutSettingsPanel
          book={book}
          activeSection={activeSection}
          onSelectSection={handleSelectSection}
          onLayoutPatch={onLayoutPatch}
          onUpdateHeaderName={onUpdateHeaderName}
        />
      </main>

      {/* 右栏：宽屏常驻实时样页预览 */}
      <aside
        aria-label="实时样页预览"
        className="hidden xl:flex w-[360px] shrink-0 border-l border-border flex-col min-h-0 overflow-hidden"
      >
        {renderPreviewCard()}
      </aside>

      <ModalShell
        open={mobilePreviewOpen}
        onClose={() => setMobilePreviewOpen(false)}
        size="md"
        zIndexClass="z-[90]"
        ariaLabel="实时样页预览"
        className="max-h-[86vh]"
      >
        <ModalHeader
          title="实时样页预览"
          onClose={() => setMobilePreviewOpen(false)}
        />
        <div className="h-[68vh] flex flex-col min-h-0">
          {renderPreviewCard()}
        </div>
      </ModalShell>
    </div>
  );
};
