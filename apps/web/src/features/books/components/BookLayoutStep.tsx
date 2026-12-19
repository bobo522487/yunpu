import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Maximize2,
} from 'lucide-react';
import { ModalHeader, ModalShell } from '@/components/ui/modal';
import { PAPER_SIZE_LABELS } from '../bookFormat';
import {
  buildLiveLayoutPreviewPages,
  type LivePreviewSpread,
} from '../domain/bookLayoutPreviewData';
import {
  BOOK_STYLE_PRESETS,
  getLineageTreeVariantSpec,
  resolveBookLayoutOptions,
  type BookStylePreset,
} from '../domain/bookLayoutPresets';
import type {
  BookLayoutConfig,
  BookLineageStyle,
  BookRecord,
  CompiledPage,
} from '../types';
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

const BASE_PAGE_WIDTH = 560;
const BASE_PAGE_HEIGHT_A4 = 792;
const BASE_PAGE_HEIGHT_K16 = 786;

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

interface DualPageBookSpreadProps {
  spread: LivePreviewSpread;
  allPages: CompiledPage[];
  book: BookRecord;
  layout: BookLayoutConfig;
  openDirection: 'right' | 'left';
  showIndexTable: boolean;
  scale: number;
  baseWidth: number;
  baseHeight: number;
}

const DualPageBookSpread: React.FC<DualPageBookSpreadProps> = ({
  spread,
  allPages,
  book,
  layout,
  openDirection,
  showIndexTable,
  scale,
  baseWidth,
  baseHeight,
}) => {
  // 线装右开本（right）：右侧为先（低页码），左侧为后（高页码）；现代左开本（left）相反
  const [firstPage, secondPage] = spread.pages;
  const leftPage = openDirection === 'right' ? secondPage : firstPage;
  const rightPage = openDirection === 'right' ? firstPage : secondPage;

  const pageW = Math.round(baseWidth * scale);
  const pageH = Math.round(baseHeight * scale);

  const renderHalfPage = (page: CompiledPage, side: 'left' | 'right') => {
    const isHiddenIndex = page.type === 'lineage_index' && !showIndexTable;
    return (
      <div
        data-spread-slot={side}
        data-page-type={page.type}
        className="relative shrink-0 overflow-hidden bg-white text-[#1c1917]"
        style={{ width: `${pageW}px`, height: `${pageH}px` }}
      >
        {isHiddenIndex ? (
          <div className="h-full w-full flex flex-col items-center justify-center p-6 text-center bg-[#faf8f4] text-[#7a7168]">
            <BookOpen size={22} className="opacity-45 mb-2" />
            <div className="text-[13px] font-medium text-[#4a433c]">
              检索表已设为不显示
            </div>
            <div className="text-[12px] mt-1 opacity-75">
              在左侧「检索表」标签页开启后即可实时预览
            </div>
          </div>
        ) : (
          <div
            style={{
              width: `${baseWidth}px`,
              height: `${baseHeight}px`,
              transform: `scale(${scale})`,
              transformOrigin: 'top left',
            }}
            className="h-full min-h-0 flex flex-col overflow-hidden"
          >
            <CompiledPageRenderer
              page={page}
              book={book}
              layout={layout}
              allPages={allPages}
              banxinSide={side}
            />
          </div>
        )}
        {/* 中缝书脊阴影，模拟浅色纸面摊开双页装订效果 */}
        {side === 'left' ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-7"
            style={{
              background:
                'linear-gradient(to left, rgba(28,24,20,0.14), rgba(28,24,20,0.035) 55%, transparent)',
            }}
          />
        ) : (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 w-7"
            style={{
              background:
                'linear-gradient(to right, rgba(28,24,20,0.14), rgba(28,24,20,0.035) 55%, transparent)',
            }}
          />
        )}
      </div>
    );
  };

  return (
    <div
      data-testid="book-layout-dual-spread"
      data-open-direction={openDirection}
      className="inline-flex items-stretch rounded-[4px] overflow-hidden border border-[#d6cfc4] bg-white shadow-[0_14px_34px_-12px_rgba(38,30,22,0.22),0_3px_10px_-4px_rgba(38,30,22,0.1)]"
    >
      {renderHalfPage(leftPage, 'left')}
      <div aria-hidden="true" className="w-[1px] bg-[#cfc6b8] shrink-0" />
      {renderHalfPage(rightPage, 'right')}
    </div>
  );
};

/**
 * 第二步「版式设置」三栏工作台（ADR-0124 / ADR-0125）：
 * 左栏：版式选择（欧式 / 苏式 / 现代书籍）
 * 中栏：版式详细设置（通用 / 谱眉 / 谱系 / 行传 / 检索表 五段 Tab）
 * 右栏：浅底谱书双页摊开实时预览，支持左右翻页与放大查看
 */
export const BookLayoutStep: React.FC<BookLayoutStepProps> = ({
  book,
  onLayoutPatch,
}) => {
  const layout = book.layoutConfig;
  const resolved = resolveBookLayoutOptions(layout);
  const [activeTab, setActiveTab] = useState<LayoutSettingsTab>('lineage');
  const [spreadIndex, setSpreadIndex] = useState<number>(1);
  const [zoomOpen, setZoomOpen] = useState(false);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [stageSize, setStageSize] = useState<{ w: number; h: number }>({
    w: 760,
    h: 560,
  });

  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setStageSize({ w: rect.width, h: rect.height });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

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
  const spreads = previewBundle.spreads;
  const safeSpreadIndex = Math.max(
    0,
    Math.min(spreads.length - 1, spreadIndex),
  );
  const activeSpread = spreads[safeSpreadIndex] ?? spreads[0]!;

  const isA4 = layout.paperSize === 'a4_210x297';
  const basePageH = isA4 ? BASE_PAGE_HEIGHT_A4 : BASE_PAGE_HEIGHT_K16;
  const openDirection = resolved.openDirection;

  // 右开本：左箭头向后翻（下一页 +1），右箭头向前翻（上一页 -1）；左开本相反
  const leftDelta: -1 | 1 = openDirection === 'right' ? 1 : -1;
  const rightDelta: -1 | 1 = openDirection === 'right' ? -1 : 1;
  const canGoLeft =
    safeSpreadIndex + leftDelta >= 0 &&
    safeSpreadIndex + leftDelta < spreads.length;
  const canGoRight =
    safeSpreadIndex + rightDelta >= 0 &&
    safeSpreadIndex + rightDelta < spreads.length;

  const handleGoSide = (side: 'left' | 'right') => {
    const delta = side === 'left' ? leftDelta : rightDelta;
    const next = safeSpreadIndex + delta;
    if (next >= 0 && next < spreads.length) {
      setSpreadIndex(next);
    }
  };

  // 计算双页自适应缩放比，预留左右翻页按钮与留白
  const availW = Math.max(280, stageSize.w - 96);
  const availH = Math.max(240, stageSize.h - 28);
  const fitScale = Math.max(
    0.26,
    Math.min(
      0.78,
      availW / (BASE_PAGE_WIDTH * 2 + 2),
      availH / basePageH,
    ),
  );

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
    if (nextTab === 'general' || nextTab === 'index') {
      setSpreadIndex(0);
    } else if (nextTab === 'header' || nextTab === 'lineage') {
      setSpreadIndex(1);
    } else if (nextTab === 'biography') {
      setSpreadIndex(2);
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
        className="w-full lg:w-[210px] shrink-0 border-b lg:border-b-0 lg:border-r border-border bg-card flex flex-col min-h-0"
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
                    <div className="text-[12px] text-primary/80 font-medium mt-0.5 leading-snug">
                      {preset.subtitle}
                    </div>
                  </div>
                </div>
                <p className="hidden lg:block text-[12px] text-muted-foreground mt-2 leading-relaxed">
                  {preset.description}
                </p>
              </button>
            );
          })}
        </div>
      </aside>

      {/* 中栏：版式详细设置（通用 / 谱眉 / 谱系 / 行传 / 检索表） */}
      <section
        aria-label="版式详细设置"
        data-testid="book-layout-detail-column"
        className="w-full lg:w-[396px] shrink-0 border-b lg:border-b-0 lg:border-r border-border bg-card flex flex-col min-h-0"
      >
        <BookLayoutSettingsPanel
          book={book}
          activeTab={activeTab}
          onTabChange={handleTabChange}
          onLayoutPatch={onLayoutPatch}
        />
      </section>

      {/* 右栏：浅底双页谱书实时预览 */}
      <main
        aria-label="当前版式实时效果预览"
        data-testid="book-layout-preview-column"
        className="flex-1 min-w-0 min-h-[400px] lg:min-h-0 flex flex-col overflow-hidden bg-[#f5f2ec] dark:bg-[var(--surface-subtle)]"
      >
        {/* 顶栏：对页快捷切换与放大按钮 */}
        <div className="px-4 py-2.5 border-b border-border/70 bg-card/85 backdrop-blur-xs flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <BookOpen size={14} className="text-primary shrink-0" />
            <span className="text-[13px] font-semibold text-foreground truncate">
              当前版式实时效果
            </span>
            <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-full bg-[var(--surface-subtle)] border border-border/70 text-[12px] text-muted-foreground">
              {openDirection === 'right' ? '右开本' : '左开本'} ·{' '}
              {PAPER_SIZE_LABELS[layout.paperSize]}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div
              role="tablist"
              aria-label="预览对页切换"
              className="inline-flex items-center gap-1 p-0.5 rounded-lg border border-border bg-[var(--surface-subtle)]"
            >
              {spreads.map((sp, idx) => {
                const active = idx === safeSpreadIndex;
                return (
                  <button
                    key={sp.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    data-testid={`preview-spread-tab-${sp.id}`}
                    onClick={() => setSpreadIndex(idx)}
                    className={`yp-touch-target h-7 px-2.5 rounded-md text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-card text-primary shadow-2xs border border-primary/25'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {sp.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setZoomOpen(true)}
              title="放大双页预览"
              aria-label="放大双页预览"
              className="yp-touch-target h-8 px-2.5 rounded-lg border border-border bg-card hover:bg-accent text-[12px] font-medium text-foreground inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Maximize2 size={13} />
              <span className="hidden xl:inline">放大</span>
            </button>
          </div>
        </div>

        {/* 浅底双页摊开画布 + 左右翻页按钮 */}
        <div
          ref={stageRef}
          className="relative flex-1 min-h-0 flex items-center justify-center px-12 py-4 overflow-hidden"
        >
          <button
            type="button"
            disabled={!canGoLeft}
            onClick={() => handleGoSide('left')}
            aria-label={leftDelta > 0 ? '翻到下一对页' : '翻到上一对页'}
            data-testid="preview-spread-prev-left"
            className={`absolute left-3 top-1/2 -translate-y-1/2 z-10 w-9 h-9 rounded-full border border-border bg-card/95 shadow-sm inline-flex items-center justify-center transition-all ${
              canGoLeft
                ? 'text-foreground hover:border-primary/50 hover:text-primary cursor-pointer'
                : 'text-muted-foreground/35 cursor-not-allowed'
            }`}
          >
            <ChevronLeft size={18} />
          </button>

          <DualPageBookSpread
            spread={activeSpread}
            allPages={previewBundle.allPages}
            book={book}
            layout={layout}
            openDirection={openDirection}
            showIndexTable={resolved.showIndexTable}
            scale={fitScale}
            baseWidth={BASE_PAGE_WIDTH}
            baseHeight={basePageH}
          />

          <button
            type="button"
            disabled={!canGoRight}
            onClick={() => handleGoSide('right')}
            aria-label={rightDelta > 0 ? '翻到下一对页' : '翻到上一对页'}
            data-testid="preview-spread-next-right"
            className={`absolute right-3 top-1/2 -translate-y-1/2 z-10 w-9 h-9 rounded-full border border-border bg-card/95 shadow-sm inline-flex items-center justify-center transition-all ${
              canGoRight
                ? 'text-foreground hover:border-primary/50 hover:text-primary cursor-pointer'
                : 'text-muted-foreground/35 cursor-not-allowed'
            }`}
          >
            <ChevronRight size={18} />
          </button>
        </div>

        {/* 底部状态摘要与对页页码指示 */}
        <div className="px-4 py-2 border-t border-border/70 bg-card/85 flex items-center justify-between gap-2 text-[12px] text-muted-foreground shrink-0">
          <span className="truncate font-medium text-foreground/85">
            {statusSummary}
          </span>
          <span className="shrink-0 tabular-nums">
            第 {safeSpreadIndex + 1} / {spreads.length} 对页 ·{' '}
            {activeSpread.label}
          </span>
        </div>
      </main>

      {/* 放大双页预览弹窗（浅色纸面，无深色背景） */}
      {zoomOpen && (
        <ModalShell
          open={zoomOpen}
          onClose={() => setZoomOpen(false)}
          size="xl"
          className="max-w-[1160px] h-[90vh] flex flex-col overflow-hidden"
        >
          <ModalHeader
            title={`双页实时效果 · ${activeSpread.label}（${statusSummary}）`}
            onClose={() => setZoomOpen(false)}
          />
          <div className="relative flex-1 min-h-0 overflow-auto p-6 bg-[#f5f2ec] dark:bg-[var(--surface-subtle)] flex items-center justify-center">
            <button
              type="button"
              disabled={!canGoLeft}
              onClick={() => handleGoSide('left')}
              aria-label={leftDelta > 0 ? '翻到下一对页' : '翻到上一对页'}
              className={`mr-4 w-10 h-10 rounded-full border border-border bg-card shadow-sm inline-flex items-center justify-center shrink-0 ${
                canGoLeft
                  ? 'text-foreground hover:border-primary/50 hover:text-primary cursor-pointer'
                  : 'text-muted-foreground/35 cursor-not-allowed'
              }`}
            >
              <ChevronLeft size={20} />
            </button>
            <DualPageBookSpread
              spread={activeSpread}
              allPages={previewBundle.allPages}
              book={book}
              layout={layout}
              openDirection={openDirection}
              showIndexTable={resolved.showIndexTable}
              scale={0.82}
              baseWidth={BASE_PAGE_WIDTH}
              baseHeight={basePageH}
            />
            <button
              type="button"
              disabled={!canGoRight}
              onClick={() => handleGoSide('right')}
              aria-label={rightDelta > 0 ? '翻到下一对页' : '翻到上一对页'}
              className={`ml-4 w-10 h-10 rounded-full border border-border bg-card shadow-sm inline-flex items-center justify-center shrink-0 ${
                canGoRight
                  ? 'text-foreground hover:border-primary/50 hover:text-primary cursor-pointer'
                  : 'text-muted-foreground/35 cursor-not-allowed'
              }`}
            >
              <ChevronRight size={20} />
            </button>
          </div>
        </ModalShell>
      )}
    </div>
  );
};
