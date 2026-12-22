import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  buildLiveLayoutPreviewPages,
  type LivePreviewSpread,
} from '../domain/bookLayoutPreviewData';
import {
  BOOK_STYLE_PRESETS,
  resolveBookLayoutOptions,
  type BookStylePreset,
} from '../domain/bookLayoutPresets';
import { resolvePaperDimensionsMm } from '../domain/bookTypesettingSpec';
import type {
  BookLayoutConfig,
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
  readOnly?: boolean;
}

export const BASE_PAGE_WIDTH = 560;

export interface DualPageBookSpreadProps {
  spread: LivePreviewSpread;
  allPages: CompiledPage[];
  book: BookRecord;
  layout: BookLayoutConfig;
  openDirection: 'right' | 'left';
  showIndexTable: boolean;
  isTongziCenter: boolean;
  scale: number;
  baseWidth: number;
  baseHeight: number;
}

export const DualPageBookSpread: React.FC<DualPageBookSpreadProps> = ({
  spread,
  allPages,
  book,
  layout,
  openDirection,
  showIndexTable,
  isTongziCenter,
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
              在左侧「谱系录 → 检索表」开启后即可实时预览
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
        {/* 非筒子页-居中时渲染柔和中缝书脊阴影；筒子页-居中时让中缝版心无缝拼合 */}
        {!isTongziCenter &&
          (side === 'left' ? (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 right-0 w-5"
              style={{
                background:
                  'linear-gradient(to left, rgba(28,24,20,0.08), rgba(28,24,20,0.02) 55%, transparent)',
              }}
            />
          ) : (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 w-5"
              style={{
                background:
                  'linear-gradient(to right, rgba(28,24,20,0.08), rgba(28,24,20,0.02) 55%, transparent)',
              }}
            />
          ))}
      </div>
    );
  };

  return (
    <div
      data-testid="book-layout-dual-spread"
      data-open-direction={openDirection}
      className="inline-flex items-stretch bg-white"
    >
      {renderHalfPage(leftPage, 'left')}
      <div
        aria-hidden="true"
        className={`shrink-0 ${
          isTongziCenter ? 'w-0' : 'w-[1px] bg-[#e5e2dc]'
        }`}
      />
      {renderHalfPage(rightPage, 'right')}
    </div>
  );
};

/**
 * 版式设置双栏工作台（ADR-0157 精简版）：
 * 左栏：顶部「欧式 / 苏式 / 现代」三 Tab + 下方「通用 / 页眉 / 谱系图 / 谱系录」小程序单行表单
 * 右栏：实时「版式范例」双页预览
 */
export const BookLayoutStep: React.FC<BookLayoutStepProps> = ({
  book,
  onLayoutPatch,
  readOnly = false,
}) => {
  const layout = book.layoutConfig;
  const resolved = resolveBookLayoutOptions(layout);
  const [activeTab, setActiveTab] = useState<LayoutSettingsTab>('lineage');
  const [spreadIndex, setSpreadIndex] = useState<number>(1);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [stageSize, setStageSize] = useState<{ w: number; h: number }>({
    w: 840,
    h: 620,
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
  const spreads = previewBundle.spreads;
  const safeSpreadIndex = Math.max(
    0,
    Math.min(spreads.length - 1, spreadIndex),
  );
  const activeSpread = spreads[safeSpreadIndex] ?? spreads[0]!;

  const paperMm = resolvePaperDimensionsMm(layout.paperSize);
  const basePageH = Math.round(
    BASE_PAGE_WIDTH * (paperMm.heightMm / paperMm.widthMm),
  );
  const openDirection = resolved.openDirection;
  const isTongziCenter = resolved.headerStyle === 'tongzi_center';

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

  const availW = Math.max(280, stageSize.w - 8);
  const availH = Math.max(240, stageSize.h - 8);
  const fitScale = Math.max(
    0.26,
    Math.min(0.96, availW / (BASE_PAGE_WIDTH * 2 + 2), availH / basePageH),
  );

  const handleSelectPreset = (preset: BookStylePreset) => {
    if (readOnly) return;
    const keepCustomBio = layout.biographyTemplate?.customized === true;
    onLayoutPatch({
      ...preset.layoutPatch,
      biographyTemplate: keepCustomBio ? layout.biographyTemplate : undefined,
    });
  };

  const handleTabChange = (nextTab: LayoutSettingsTab) => {
    setActiveTab(nextTab);
    if (nextTab === 'general') {
      setSpreadIndex(0);
    } else if (nextTab === 'header' || nextTab === 'lineage') {
      setSpreadIndex(1);
    } else if (nextTab === 'biography') {
      setSpreadIndex(2);
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden bg-[var(--surface-subtle)]">
      {/* 左栏：顶部「欧式 / 苏式 / 现代」三 Tab + 下方 4 段单行表单 */}
      <section
        aria-label="版式详细设置"
        data-testid="book-layout-detail-column"
        className="w-full lg:w-[404px] shrink-0 border-b lg:border-b-0 lg:border-r border-border bg-card flex flex-col min-h-0"
      >
        <div
          role="tablist"
          aria-label="版式选择"
          data-testid="book-layout-preset-column"
          className="grid grid-cols-3 border-b border-border/70 bg-card shrink-0"
        >
          {BOOK_STYLE_PRESETS.map((preset) => {
            const active = layout.lineageStyle === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                role="tab"
                disabled={readOnly}
                aria-selected={active}
                data-testid={`layout-preset-card-${preset.id}`}
                onClick={() => handleSelectPreset(preset)}
                className={`yp-touch-target relative h-11 px-2 text-[13px] font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${
                  active
                    ? 'text-primary font-semibold'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <span>{preset.name}</span>
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-4 bottom-0 h-[2px] rounded-full bg-primary"
                  />
                )}
              </button>
            );
          })}
        </div>

        <fieldset
          disabled={readOnly}
          className="contents disabled:opacity-80"
        >
          <BookLayoutSettingsPanel
            book={book}
            activeTab={activeTab}
            onTabChange={handleTabChange}
            onLayoutPatch={readOnly ? () => {} : onLayoutPatch}
            onIndexInteract={() => setSpreadIndex(0)}
            disabled={readOnly}
          />
        </fieldset>
      </section>

      {/* 右栏：实时「版式范例」双页预览 */}
      <main
        aria-label="版式范例"
        data-testid="book-layout-preview-column"
        className="flex-1 min-w-0 min-h-[400px] lg:min-h-0 flex flex-col overflow-hidden bg-white dark:bg-card px-4 py-3"
      >
        <h3 className="text-[15px] font-semibold text-foreground shrink-0 mb-2">
          版式范例
        </h3>

        <div
          ref={stageRef}
          className="relative flex-1 min-h-0 flex items-center justify-center overflow-hidden"
        >
          <div className="relative inline-flex items-center justify-center border-2 border-[#262626] dark:border-border bg-white overflow-hidden">
            <button
              type="button"
              disabled={!canGoLeft}
              onClick={() => handleGoSide('left')}
              aria-label={leftDelta > 0 ? '翻到下一对页' : '翻到上一对页'}
              data-testid="preview-spread-prev-left"
              className={`absolute left-2.5 top-1/2 -translate-y-1/2 z-10 w-9 h-9 rounded-full bg-black/45 text-white inline-flex items-center justify-center transition-all ${
                canGoLeft
                  ? 'hover:bg-black/65 cursor-pointer'
                  : 'opacity-25 cursor-not-allowed'
              }`}
            >
              <ChevronLeft size={19} />
            </button>

            <DualPageBookSpread
              spread={activeSpread}
              allPages={previewBundle.allPages}
              book={book}
              layout={layout}
              openDirection={openDirection}
              showIndexTable={resolved.showIndexTable}
              isTongziCenter={isTongziCenter}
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
              className={`absolute right-2.5 top-1/2 -translate-y-1/2 z-10 w-9 h-9 rounded-full bg-black/45 text-white inline-flex items-center justify-center transition-all ${
                canGoRight
                  ? 'hover:bg-black/65 cursor-pointer'
                  : 'opacity-25 cursor-not-allowed'
              }`}
            >
              <ChevronRight size={19} />
            </button>
          </div>
        </div>

        <p
          data-testid="preview-preset-description"
          className="text-[13px] text-foreground/85 leading-relaxed shrink-0 mt-2.5"
        >
          {activePreset.description}
        </p>
      </main>
    </div>
  );
};
