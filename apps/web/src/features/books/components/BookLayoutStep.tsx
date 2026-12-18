import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Check, ChevronLeft, ChevronRight, ZoomIn } from 'lucide-react';
import { ModalHeader, ModalShell } from '@/components/ui/modal';
import { PAPER_SIZE_LABELS } from '../bookFormat';
import {
  buildSampleFlipSpreads,
  resolveDirectionStep,
  resolveSpreadVisualSlots,
} from '../domain/bookFlipReaderModel';
import {
  BOOK_STYLE_PRESETS,
  resolveBookLayoutOptions,
  type BookStylePreset,
} from '../domain/bookLayoutPresets';
import {
  getTemplateSamplesForStyle,
  type BookTemplateSample,
} from '../domain/bookTemplateSamples';
import type { BookLayoutConfig, BookRecord } from '../types';
import { BookLayoutSettingsPanel } from './BookLayoutSettingsPanel';

export interface BookLayoutStepProps {
  book: BookRecord;
  onLayoutPatch: (patch: Partial<BookLayoutConfig>) => void;
  onUpdateHeaderName?: (headerName: string) => void;
}

/**
 * 第二步「设置版式」步骤模块（ADR-0109 / ADR-0110）：
 * 左栏三体例预设（欧式 / 苏式 / 现代书籍）+ 中央翻书式模板样张预览 + 右栏极简核心设置。
 */
export const BookLayoutStep: React.FC<BookLayoutStepProps> = ({
  book,
  onLayoutPatch,
}) => {
  const layout = book.layoutConfig;
  const resolved = resolveBookLayoutOptions(layout);
  const openDirection = resolved.openDirection;

  const [spreadIdx, setSpreadIdx] = useState(0);
  const [flipAnim, setFlipAnim] = useState<'none' | 'next' | 'prev'>('none');
  const [zoomSample, setZoomSample] = useState<BookTemplateSample | null>(null);
  const animTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (animTimerRef.current) clearTimeout(animTimerRef.current);
    },
    [],
  );

  const samples = getTemplateSamplesForStyle(layout.lineageStyle);
  const spreads = useMemo(
    () => buildSampleFlipSpreads(samples.length),
    [samples.length],
  );
  const safeSpreadIdx = Math.min(
    Math.max(0, spreadIdx),
    Math.max(0, spreads.length - 1),
  );
  const currentSpread = useMemo(
    () => spreads[safeSpreadIdx] ?? { indices: [0] },
    [spreads, safeSpreadIdx],
  );
  const slots = useMemo(
    () => resolveSpreadVisualSlots(currentSpread, openDirection),
    [currentSpread, openDirection],
  );

  const leftDelta = resolveDirectionStep('left', openDirection);
  const rightDelta = resolveDirectionStep('right', openDirection);
  const canGoLeft =
    safeSpreadIdx + leftDelta >= 0 && safeSpreadIdx + leftDelta < spreads.length;
  const canGoRight =
    safeSpreadIdx + rightDelta >= 0 &&
    safeSpreadIdx + rightDelta < spreads.length;

  const handleSelectPreset = (preset: BookStylePreset) => {
    setSpreadIdx(0);
    setZoomSample(null);
    // 切换预设时，若用户已手动定制过传记模板则保留，避免静默覆盖（ADR-0115）
    const keepCustomBio = layout.biographyTemplate?.customized === true;
    onLayoutPatch({
      ...preset.layoutPatch,
      biographyTemplate: keepCustomBio ? layout.biographyTemplate : undefined,
    });
  };

  const triggerFlip = (delta: -1 | 1) => {
    const next = safeSpreadIdx + delta;
    if (next < 0 || next >= spreads.length) return;
    setSpreadIdx(next);
    setFlipAnim(delta > 0 ? 'next' : 'prev');
    if (animTimerRef.current) clearTimeout(animTimerRef.current);
    animTimerRef.current = setTimeout(() => setFlipAnim('none'), 240);
  };

  const flipTransformStyle: React.CSSProperties =
    flipAnim === 'next'
      ? {
          transform: `rotateY(${openDirection === 'right' ? '4deg' : '-4deg'}) scale(0.99)`,
          opacity: 0.9,
        }
      : flipAnim === 'prev'
        ? {
            transform: `rotateY(${openDirection === 'right' ? '-4deg' : '4deg'}) scale(0.99)`,
            opacity: 0.9,
          }
        : { transform: 'rotateY(0deg) scale(1)', opacity: 1 };

  const numericIndices = currentSpread.indices.filter(
    (i): i is number => typeof i === 'number',
  );
  const pageRangeText =
    numericIndices.length === 2
      ? `第 ${numericIndices[0] + 1}-${numericIndices[1] + 1} 页 / 共 ${samples.length} 页`
      : `第 ${(numericIndices[0] ?? 0) + 1} 页 / 共 ${samples.length} 页`;

  const activeCaption =
    numericIndices
      .map((idx) => samples[idx]?.title)
      .filter(Boolean)
      .join(' · ') || '模板示例';

  const renderSampleLeaf = (
    sampleIndex: number | null | undefined,
    shadowSide?: 'left' | 'right',
  ) => {
    if (typeof sampleIndex !== 'number') return null;
    const sample = samples[sampleIndex];
    if (!sample) return null;
    return (
      <button
        type="button"
        onClick={() => setZoomSample(sample)}
        aria-label={`放大查看 ${sample.title}`}
        className="group relative flex-1 min-w-0 bg-white overflow-hidden cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <img
          src={sample.src}
          alt={sample.title}
          loading="lazy"
          className="w-full h-full object-contain block select-none"
        />
        {shadowSide === 'left' && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-6"
            style={{
              background:
                'linear-gradient(to left, rgba(20,16,12,0.18), rgba(20,16,12,0.04) 55%, transparent)',
            }}
          />
        )}
        {shadowSide === 'right' && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 w-6"
            style={{
              background:
                'linear-gradient(to right, rgba(20,16,12,0.18), rgba(20,16,12,0.04) 55%, transparent)',
            }}
          />
        )}
        <span className="pointer-events-none absolute bottom-2 right-2 px-2 py-0.5 rounded bg-black/65 text-white text-[12px] opacity-0 group-hover:opacity-100 transition-opacity inline-flex items-center gap-1">
          <ZoomIn size={12} /> 放大
        </span>
      </button>
    );
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden bg-[var(--surface-subtle)]">
      {/* 左栏：三套版式预设（欧式 / 苏式 / 现代书籍） */}
      <aside
        aria-label="版式预设"
        className="w-full lg:w-[224px] shrink-0 border-b lg:border-b-0 lg:border-r border-border bg-card flex flex-col min-h-0"
      >
        <div className="px-3.5 py-2.5 border-b border-border/70 flex items-center justify-between gap-2 shrink-0">
          <h3 className="text-[13px] font-semibold text-foreground">
            版式预设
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

      {/* 中央主内容区：翻书式模板预览 */}
      <main
        data-testid="book-template-sample-panel"
        aria-label="模板翻书预览"
        className="flex-1 min-w-0 min-h-[400px] lg:min-h-0 flex flex-col overflow-hidden bg-[#26221e] text-stone-100"
      >
        <div className="px-4 py-2.5 border-b border-stone-800 bg-[#1e1b18] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <BookOpen size={14} className="text-amber-300/90 shrink-0" />
            <span className="text-[13px] font-medium text-stone-100 truncate">
              {activeCaption}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0 text-[12px] text-stone-400">
            <span>{openDirection === 'right' ? '右开翻书' : '左开翻书'}</span>
            <span className="tabular-nums text-stone-200">{pageRangeText}</span>
          </div>
        </div>

        <div
          className="flex-1 min-h-0 relative flex items-center justify-center p-4 md:p-6 overflow-hidden"
          style={{ perspective: '2000px' }}
        >
          {spreads.length > 1 && (
            <button
              type="button"
              disabled={!canGoLeft}
              onClick={() => triggerFlip(leftDelta)}
              aria-label={leftDelta > 0 ? '下一页' : '上一页'}
              title={leftDelta > 0 ? '下一页（向左翻）' : '上一页'}
              className="yp-touch-target absolute left-3 top-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-stone-900/80 border border-stone-700 text-stone-200 inline-flex items-center justify-center shadow-lg hover:bg-stone-800 hover:text-white disabled:opacity-25 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <ChevronLeft size={20} />
            </button>
          )}

          <div
            data-testid="book-template-flip-spread"
            className={`relative flex items-stretch bg-white shadow-[0_20px_50px_rgba(0,0,0,0.55)] ring-1 ring-stone-700/60 transition-[transform,opacity] duration-200 ease-out motion-reduce:transition-none ${
              slots.singleIndex !== undefined
                ? 'w-full max-w-[360px] max-h-full aspect-[185/260]'
                : 'w-full max-w-[720px] max-h-full aspect-[370/260]'
            }`}
            style={flipTransformStyle}
          >
            {slots.singleIndex !== undefined ? (
              renderSampleLeaf(slots.singleIndex)
            ) : (
              <>
                {renderSampleLeaf(slots.leftIndex, 'left')}
                <div
                  aria-hidden="true"
                  className="w-[1px] bg-stone-400/60 shrink-0"
                />
                {renderSampleLeaf(slots.rightIndex, 'right')}
              </>
            )}
          </div>

          {spreads.length > 1 && (
            <button
              type="button"
              disabled={!canGoRight}
              onClick={() => triggerFlip(rightDelta)}
              aria-label={rightDelta > 0 ? '下一页' : '上一页'}
              title={rightDelta > 0 ? '下一页（向右翻）' : '上一页'}
              className="yp-touch-target absolute right-3 top-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-stone-900/80 border border-stone-700 text-stone-200 inline-flex items-center justify-center shadow-lg hover:bg-stone-800 hover:text-white disabled:opacity-25 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <ChevronRight size={20} />
            </button>
          )}
        </div>

        <div className="px-4 py-2 border-t border-stone-800 bg-[#1e1b18] flex items-center justify-between gap-2 text-[12px] text-stone-400 shrink-0">
          <span className="truncate">
            此为版式静态参考样张，点击样页可放大；实际谱书请在下一步「生成谱书」中翻阅与导出。
          </span>
          {spreads.length > 1 && (
            <div className="flex items-center gap-1.5 shrink-0">
              {spreads.map((_, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setSpreadIdx(i)}
                  aria-label={`切换到第 ${i + 1} 组样页`}
                  className={`h-2 rounded-full transition-all cursor-pointer ${
                    i === safeSpreadIdx
                      ? 'w-5 bg-amber-300'
                      : 'w-2 bg-stone-600 hover:bg-stone-400'
                  }`}
                />
              ))}
            </div>
          )}
        </div>
      </main>

      {/* 右栏：极简核心设置 */}
      <aside
        aria-label="版式核心设置"
        className="w-full lg:w-[348px] shrink-0 border-t lg:border-t-0 lg:border-l border-border flex flex-col min-h-0 overflow-hidden"
      >
        <BookLayoutSettingsPanel book={book} onLayoutPatch={onLayoutPatch} />
      </aside>

      {/* 高清样张放大查看弹窗 */}
      <ModalShell
        open={Boolean(zoomSample)}
        onClose={() => setZoomSample(null)}
        size="lg"
        zIndexClass="z-[100]"
        ariaLabel={zoomSample?.title || '模板示例放大查看'}
        className="max-h-[92vh]"
      >
        <ModalHeader
          title={zoomSample?.title || '模板示例'}
          onClose={() => setZoomSample(null)}
        />
        <div className="flex-1 min-h-0 overflow-auto p-4 bg-[var(--surface-subtle)] flex flex-col items-center gap-3">
          {zoomSample && (
            <>
              <img
                src={zoomSample.src}
                alt={zoomSample.title}
                className="max-w-full max-h-[72vh] w-auto h-auto rounded border border-border bg-white shadow-md"
              />
              <p className="text-[13px] text-muted-foreground text-center">
                {zoomSample.caption}
              </p>
            </>
          )}
        </div>
      </ModalShell>
    </div>
  );
};
