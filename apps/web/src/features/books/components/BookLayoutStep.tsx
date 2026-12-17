import React, { useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Eye, ZoomIn } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ModalHeader, ModalShell } from '@/components/ui/modal';
import { PAPER_SIZE_LABELS } from '../bookFormat';
import {
  BOOK_STYLE_PRESETS,
  type BookStylePreset,
} from '../domain/bookLayoutPresets';
import { getTemplateSamplesForStyle } from '../domain/bookTemplateSamples';
import type { BookLayoutConfig, BookRecord } from '../types';
import {
  BookLayoutSettingsPanel,
  type LayoutSettingsSectionId,
} from './BookLayoutSettingsPanel';

export interface BookLayoutStepProps {
  book: BookRecord;
  onLayoutPatch: (patch: Partial<BookLayoutConfig>) => void;
  onUpdateHeaderName?: (headerName: string) => void;
}

/**
 * 第二步「设置版式」步骤模块（ADR-0109 / ADR-0110）：
 * 左栏三体例预设（欧式 / 苏式 / 现代式）+ 中央六大分组具体设置 + 右侧静态模板示例样张。
 */
export const BookLayoutStep: React.FC<BookLayoutStepProps> = ({
  book,
  onLayoutPatch,
  onUpdateHeaderName,
}) => {
  const layout = book.layoutConfig;
  const [activeSection, setActiveSection] =
    useState<LayoutSettingsSectionId>('general');
  const [sampleIdx, setSampleIdx] = useState(0);
  const [mobileSampleOpen, setMobileSampleOpen] = useState(false);
  const [zoomOpen, setZoomOpen] = useState(false);

  const samples = getTemplateSamplesForStyle(layout.lineageStyle);
  const safeIdx = Math.min(Math.max(0, sampleIdx), Math.max(0, samples.length - 1));
  const currentSample = samples[safeIdx];

  const handleSelectPreset = (preset: BookStylePreset) => {
    setSampleIdx(0);
    onLayoutPatch(preset.layoutPatch);
  };

  const renderSampleCard = () => (
    <div
      data-testid="book-template-sample-panel"
      className="flex-1 min-h-0 flex flex-col bg-[var(--surface-subtle)]"
    >
      <div className="px-3 py-2 border-b border-border bg-card flex items-center justify-between gap-2 shrink-0">
        <span className="text-[12px] font-medium text-foreground truncate">
          {currentSample?.title || '模板示例'}
        </span>
        <div className="flex items-center gap-1 shrink-0">
          {samples.length > 1 && (
            <>
              <button
                type="button"
                disabled={safeIdx <= 0}
                onClick={() => setSampleIdx(Math.max(0, safeIdx - 1))}
                aria-label="上一张样页"
                className="yp-touch-target w-6 h-6 rounded border border-border bg-background inline-flex items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-35 cursor-pointer"
              >
                <ChevronLeft size={13} />
              </button>
              <span className="text-[12px] text-muted-foreground tabular-nums px-1">
                {safeIdx + 1}/{samples.length}
              </span>
              <button
                type="button"
                disabled={safeIdx >= samples.length - 1}
                onClick={() =>
                  setSampleIdx(Math.min(samples.length - 1, safeIdx + 1))
                }
                aria-label="下一张样页"
                className="yp-touch-target w-6 h-6 rounded border border-border bg-background inline-flex items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-35 cursor-pointer"
              >
                <ChevronRight size={13} />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setZoomOpen(true)}
            title="放大查看样页"
            aria-label="放大查看样页"
            className="yp-touch-target w-6 h-6 rounded border border-border bg-background inline-flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer ml-0.5"
          >
            <ZoomIn size={13} />
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-3 flex flex-col items-center gap-2.5">
        {currentSample ? (
          <>
            <button
              type="button"
              onClick={() => setZoomOpen(true)}
              aria-label={`放大查看 ${currentSample.title}`}
              className="group relative w-full max-w-[330px] rounded-sm border border-border/80 bg-white shadow-sm overflow-hidden cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <img
                src={currentSample.src}
                alt={currentSample.title}
                loading="lazy"
                className="w-full h-auto block select-none"
              />
              <span className="pointer-events-none absolute bottom-2 right-2 px-2 py-0.5 rounded bg-black/65 text-white text-[12px] opacity-0 group-hover:opacity-100 transition-opacity inline-flex items-center gap-1">
                <ZoomIn size={11} /> 点击放大
              </span>
            </button>
            <p className="w-full max-w-[330px] text-[12px] leading-relaxed text-muted-foreground text-center">
              {currentSample.caption}
            </p>
            <p className="w-full max-w-[330px] text-[12px] text-muted-foreground/80 text-center">
              此为版式静态参考样张，实际谱书 PDF 请在下一步「生成谱书」中生成与阅览。
            </p>
          </>
        ) : null}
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
            onClick={() => setMobileSampleOpen(true)}
            className="yp-touch-target xl:hidden h-7 px-2 gap-1 text-[12px]"
          >
            <Eye size={12} /> 样张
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
          onSelectSection={setActiveSection}
          onLayoutPatch={onLayoutPatch}
          onUpdateHeaderName={onUpdateHeaderName}
        />
      </main>

      {/* 右栏：宽屏常驻静态模板示例样张 */}
      <aside
        aria-label="模板示例"
        className="hidden xl:flex w-[360px] shrink-0 border-l border-border flex-col min-h-0 overflow-hidden"
      >
        {renderSampleCard()}
      </aside>

      {/* 窄屏模板示例弹窗 */}
      <ModalShell
        open={mobileSampleOpen}
        onClose={() => setMobileSampleOpen(false)}
        size="md"
        zIndexClass="z-[90]"
        ariaLabel="模板示例"
        className="max-h-[86vh]"
      >
        <ModalHeader
          title="模板示例"
          onClose={() => setMobileSampleOpen(false)}
        />
        <div className="h-[68vh] flex flex-col min-h-0">
          {renderSampleCard()}
        </div>
      </ModalShell>

      {/* 高清样张放大查看弹窗 */}
      <ModalShell
        open={zoomOpen && Boolean(currentSample)}
        onClose={() => setZoomOpen(false)}
        size="lg"
        zIndexClass="z-[100]"
        ariaLabel={currentSample?.title || '模板示例放大查看'}
        className="max-h-[92vh]"
      >
        <ModalHeader
          title={
            currentSample
              ? `${currentSample.title}（${safeIdx + 1}/${samples.length}）`
              : '模板示例'
          }
          onClose={() => setZoomOpen(false)}
        />
        <div className="flex-1 min-h-0 overflow-auto p-4 bg-[var(--surface-subtle)] flex flex-col items-center gap-3">
          {currentSample && (
            <img
              src={currentSample.src}
              alt={currentSample.title}
              className="max-w-full max-h-[72vh] w-auto h-auto rounded border border-border bg-white shadow-md"
            />
          )}
          {samples.length > 1 && (
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={safeIdx <= 0}
                onClick={() => setSampleIdx(Math.max(0, safeIdx - 1))}
                className="yp-touch-target gap-1"
              >
                <ChevronLeft size={14} /> 上一张
              </Button>
              <span className="text-[12px] text-muted-foreground tabular-nums px-2">
                {safeIdx + 1} / {samples.length}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={safeIdx >= samples.length - 1}
                onClick={() =>
                  setSampleIdx(Math.min(samples.length - 1, safeIdx + 1))
                }
                className="yp-touch-target gap-1"
              >
                下一张 <ChevronRight size={14} />
              </Button>
            </div>
          )}
        </div>
      </ModalShell>
    </div>
  );
};
