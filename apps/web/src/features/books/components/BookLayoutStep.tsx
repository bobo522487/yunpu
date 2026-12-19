import React, { useMemo, useState } from 'react';
import { BookOpen, Check, Maximize2 } from 'lucide-react';
import { ModalHeader, ModalShell } from '@/components/ui/modal';
import { PAPER_SIZE_LABELS } from '../bookFormat';
import {
  buildLiveLayoutPreviewPages,
  type LivePreviewPageKind,
} from '../domain/bookLayoutPreviewData';
import {
  BOOK_STYLE_PRESETS,
  getLineageTreeVariantSpec,
  resolveBookLayoutOptions,
  type BookStylePreset,
} from '../domain/bookLayoutPresets';
import type { BookLayoutConfig, BookLineageStyle, BookRecord } from '../types';
import {
  BookLayoutSettingsPanel,
  type LayoutSettingsTab,
} from './BookLayoutSettingsPanel';
import { CompiledPageRenderer } from './CompiledPageRenderer';

export interface BookLayoutStepProps {
  book: BookRecord;
  onLayoutPatch: (patch: Partial<BookLayoutConfig>) => void;
  onUpdateHeaderName?: (headerName: string) => void;
}

const GEN_NUM_LABELS: Record<number, string> = {
  5: '五世',
  6: '六世',
  7: '七世',
  8: '八世',
  9: '九世',
  10: '十世',
};

const PresetWireframe: React.FC<{ styleId: BookLineageStyle; active: boolean }> = ({
  styleId,
  active,
}) => {
  const stroke = active ? 'currentColor' : '#8c837a';
  if (styleId === 'euler') {
    return (
      <svg
        width="32"
        height="40"
        viewBox="0 0 32 40"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect x="1.5" y="1.5" width="29" height="37" rx="2" stroke={stroke} strokeWidth="1.2" />
        <rect x="4" y="4" width="24" height="32" stroke={stroke} strokeWidth="0.7" strokeOpacity="0.6" />
        <line x1="8" y1="12" x2="24" y2="12" stroke={stroke} strokeWidth="0.8" />
        <line x1="8" y1="20" x2="24" y2="20" stroke={stroke} strokeWidth="0.8" />
        <line x1="8" y1="28" x2="24" y2="28" stroke={stroke} strokeWidth="0.8" />
        <line x1="25" y1="6" x2="25" y2="34" stroke="#c81e1e" strokeWidth="1" strokeOpacity="0.75" />
      </svg>
    );
  }
  if (styleId === 'su') {
    return (
      <svg
        width="32"
        height="40"
        viewBox="0 0 32 40"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect x="1.5" y="1.5" width="29" height="37" rx="2" stroke={stroke} strokeWidth="1.2" />
        <line x1="16" y1="7" x2="16" y2="14" stroke="#c81e1e" strokeWidth="1" />
        <line x1="9" y1="14" x2="23" y2="14" stroke="#c81e1e" strokeWidth="1" />
        <line x1="9" y1="14" x2="9" y2="23" stroke="#c81e1e" strokeWidth="1" />
        <line x1="16" y1="14" x2="16" y2="23" stroke="#c81e1e" strokeWidth="1" />
        <line x1="23" y1="14" x2="23" y2="23" stroke="#c81e1e" strokeWidth="1" />
        <line x1="9" y1="27" x2="23" y2="27" stroke={stroke} strokeWidth="0.8" />
        <line x1="9" y1="31" x2="20" y2="31" stroke={stroke} strokeWidth="0.8" />
      </svg>
    );
  }
  return (
    <svg
      width="32"
      height="40"
      viewBox="0 0 32 40"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect x="1.5" y="1.5" width="29" height="37" rx="2" stroke={stroke} strokeWidth="1.2" />
      <line x1="6" y1="7" x2="26" y2="7" stroke={stroke} strokeWidth="1" />
      <line x1="7" y1="16" x2="13" y2="16" stroke="#c81e1e" strokeWidth="1" />
      <line x1="13" y1="12" x2="13" y2="22" stroke="#c81e1e" strokeWidth="1" />
      <line x1="13" y1="12" x2="24" y2="12" stroke="#c81e1e" strokeWidth="1" />
      <line x1="13" y1="22" x2="24" y2="22" stroke="#c81e1e" strokeWidth="1" />
      <line x1="6" y1="29" x2="25" y2="29" stroke={stroke} strokeWidth="0.8" />
      <line x1="6" y1="33" x2="21" y2="33" stroke={stroke} strokeWidth="0.8" />
    </svg>
  );
};

/**
 * 第二步「版式设置」三栏工作台（ADR-0124）：
 * 左栏：版式选择（欧式 / 苏式 / 现代书籍）
 * 中栏：版式详细设置（谱眉 / 谱系 / 行传 三段 Tab）
 * 右栏：当前版式的实时效果预览图（由 CompiledPageRenderer 0ms 实时驱动）
 */
export const BookLayoutStep: React.FC<BookLayoutStepProps> = ({
  book,
  onLayoutPatch,
}) => {
  const layout = book.layoutConfig;
  const resolved = resolveBookLayoutOptions(layout);
  const [activeTab, setActiveTab] = useState<LayoutSettingsTab>('lineage');
  const [previewKind, setPreviewKind] =
    useState<LivePreviewPageKind>('lineage_tree');
  const [zoomOpen, setZoomOpen] = useState(false);

  const previewBundle = useMemo(
    () => buildLiveLayoutPreviewPages(book, layout),
    [book, layout],
  );

  const activePreset =
    BOOK_STYLE_PRESETS.find((p) => p.id === layout.lineageStyle) ??
    BOOK_STYLE_PRESETS[0]!;
  const variantSpec = getLineageTreeVariantSpec(
    resolved.lineageTreeStyle,
    resolved.lineageTreeVariant,
  );
  const activePage =
    previewKind === 'lineage_tree'
      ? previewBundle.treePage
      : previewBundle.tablePage;

  const isA4 = layout.paperSize === 'a4_210x297';
  const paperAspectClass = isA4 ? 'aspect-[210/297]' : 'aspect-[185/260]';

  const handleSelectPreset = (preset: BookStylePreset) => {
    // 切换预设时，若用户已手动定制过传记模板则保留，避免静默覆盖（ADR-0115）
    const keepCustomBio = layout.biographyTemplate?.customized === true;
    onLayoutPatch({
      ...preset.layoutPatch,
      biographyTemplate: keepCustomBio ? layout.biographyTemplate : undefined,
    });
  };

  const handleTabChange = (nextTab: LayoutSettingsTab) => {
    setActiveTab(nextTab);
    if (nextTab === 'lineage') {
      setPreviewKind('lineage_tree');
    } else if (nextTab === 'biography') {
      setPreviewKind('lineage_table');
    }
  };

  const directionLabel =
    resolved.lineageTreeStyle === 'vertical' ? '竖排' : '横排';
  const genLabel =
    GEN_NUM_LABELS[resolved.lineageTreeGenerations] ??
    `${resolved.lineageTreeGenerations}世`;
  const statusSummary = `${activePreset.name} · ${directionLabel}${variantSpec.shortLabel} · ${genLabel}`;

  return (
    <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden bg-[var(--surface-subtle)]">
      {/* 左栏：版式选择（欧式 / 苏式 / 现代书籍） */}
      <aside
        aria-label="版式选择"
        data-testid="book-layout-preset-column"
        className="w-full lg:w-[216px] shrink-0 border-b lg:border-b-0 lg:border-r border-border bg-card flex flex-col min-h-0"
      >
        <div className="px-3.5 py-2.5 border-b border-border/70 flex items-center justify-between gap-2 shrink-0">
          <h3 className="text-[13px] font-semibold text-foreground">
            版式选择
          </h3>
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
                className={`yp-touch-target text-left p-2.5 rounded-xl border transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  active
                    ? 'border-primary bg-primary/[0.06] ring-1 ring-primary/20 text-primary'
                    : 'border-border/80 bg-background hover:border-primary/40 text-foreground'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <div className="hidden lg:block pt-0.5">
                    <PresetWireframe styleId={preset.id} active={active} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-[13.5px] font-semibold text-foreground">
                        {preset.name}
                      </span>
                      {active && (
                        <span className="w-4 h-4 rounded-full bg-primary text-primary-foreground inline-flex items-center justify-center shrink-0">
                          <Check size={10} />
                        </span>
                      )}
                    </div>
                    <div className="text-[11.5px] text-primary/80 font-medium mt-0.5 leading-snug">
                      {preset.subtitle}
                    </div>
                  </div>
                </div>
                <p className="hidden lg:block text-[11.5px] text-muted-foreground mt-2 leading-relaxed">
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

      {/* 中栏：版式详细设置（谱眉 / 谱系 / 行传） */}
      <section
        aria-label="版式详细设置"
        data-testid="book-layout-settings-column"
        className="w-full lg:w-[396px] shrink-0 border-b lg:border-b-0 lg:border-r border-border flex flex-col min-h-0 overflow-hidden"
      >
        <BookLayoutSettingsPanel
          book={book}
          activeTab={activeTab}
          onTabChange={handleTabChange}
          onLayoutPatch={onLayoutPatch}
        />
      </section>

      {/* 右栏：当前版式的实时效果预览图 */}
      <main
        data-testid="book-layout-live-preview"
        aria-label="当前版式实时效果预览"
        className="flex-1 min-w-0 min-h-[460px] lg:min-h-0 flex flex-col overflow-hidden bg-[#26221e] text-stone-100"
      >
        <div className="px-4 py-2 border-b border-stone-800 bg-[#1e1b18] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <BookOpen size={14} className="text-amber-300/90 shrink-0" />
            <span className="text-[13px] font-medium text-stone-100 truncate">
              实时效果预览
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div
              role="tablist"
              aria-label="预览页类型"
              className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-stone-900 border border-stone-700/80"
            >
              <button
                type="button"
                role="tab"
                aria-selected={previewKind === 'lineage_tree'}
                data-testid="preview-switch-tree"
                onClick={() => setPreviewKind('lineage_tree')}
                className={`h-7 px-2.5 rounded-md text-[12px] font-medium transition-colors cursor-pointer ${
                  previewKind === 'lineage_tree'
                    ? 'bg-amber-300/20 text-amber-200 border border-amber-300/30'
                    : 'text-stone-400 hover:text-stone-200'
                }`}
              >
                吊线图页
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={previewKind === 'lineage_table'}
                data-testid="preview-switch-table"
                onClick={() => setPreviewKind('lineage_table')}
                className={`h-7 px-2.5 rounded-md text-[12px] font-medium transition-colors cursor-pointer ${
                  previewKind === 'lineage_table'
                    ? 'bg-amber-300/20 text-amber-200 border border-amber-300/30'
                    : 'text-stone-400 hover:text-stone-200'
                }`}
              >
                世系行传页
              </button>
            </div>

            <button
              type="button"
              onClick={() => setZoomOpen(true)}
              aria-label="放大查看实时预览"
              className="yp-touch-target h-7 px-2.5 rounded-md border border-stone-700 bg-stone-900/90 hover:bg-stone-800 text-stone-200 text-[12px] inline-flex items-center gap-1 transition-colors cursor-pointer"
            >
              <Maximize2 size={12} />
              <span>放大</span>
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 flex items-center justify-center p-4 md:p-6 overflow-auto">
          <div
            data-testid="book-layout-live-sheet"
            className={`relative w-full max-w-[520px] max-h-full ${paperAspectClass} bg-white text-[#1c1815] shadow-[0_22px_54px_rgba(0,0,0,0.55)] ring-1 ring-stone-700/60 overflow-hidden`}
          >
            <CompiledPageRenderer
              book={book}
              layout={layout}
              banxinSide={resolved.openDirection === 'right' ? 'right' : 'left'}
              page={activePage}
            />
          </div>
        </div>

        <div className="px-4 py-2 border-t border-stone-800 bg-[#1e1b18] flex items-center justify-between gap-2 text-[12px] text-stone-400 shrink-0">
          <span
            data-testid="book-layout-status-summary"
            className="text-stone-200 font-medium truncate"
          >
            {statusSummary}
          </span>
          <span className="truncate hidden sm:inline">
            内置示例实时渲染，实际全书编排请在下一步「生成谱书」中查看与导出
          </span>
        </div>
      </main>

      {/* 全尺寸实时预览放大弹窗 */}
      <ModalShell
        open={zoomOpen}
        onClose={() => setZoomOpen(false)}
        size="lg"
        zIndexClass="z-[100]"
        ariaLabel="当前版式实时效果放大预览"
        className="max-h-[92vh]"
      >
        <ModalHeader
          title={`实时效果预览 · ${statusSummary}`}
          onClose={() => setZoomOpen(false)}
        />
        <div className="flex-1 min-h-0 overflow-auto p-5 bg-[#26221e] flex items-center justify-center">
          <div
            className={`w-full max-w-[680px] ${paperAspectClass} bg-white text-[#1c1815] shadow-2xl overflow-hidden`}
          >
            <CompiledPageRenderer
              book={book}
              layout={layout}
              banxinSide={resolved.openDirection === 'right' ? 'right' : 'left'}
              page={activePage}
            />
          </div>
        </div>
      </ModalShell>
    </div>
  );
};
