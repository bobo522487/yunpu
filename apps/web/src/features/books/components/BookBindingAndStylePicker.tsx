import React, { useMemo, useState } from 'react';
import { Check, Lock, Maximize2 } from 'lucide-react';
import {
  type BookBindingStyle,
  type BookLineageStyle,
  type BookPaperSize,
} from '@yunpu/shared';
import { Button } from '@/components/ui/button';
import {
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalShell,
} from '@/components/ui/modal';
import { cn } from '@/lib/utils';
import {
  BINDING_OPTIONS,
  getAllowedPaperSizesForBinding,
} from '../domain/bookBindingAndStyle';
import { buildFrontMatterPages } from '../domain/bookFrontMatter';
import { buildLiveLayoutPreviewPages } from '../domain/bookLayoutPreviewData';
import {
  BOOK_STYLE_PRESETS,
  type BookStylePreset,
} from '../domain/bookLayoutPresets';
import { resolvePaperDimensionsMm } from '../domain/bookTypesettingSpec';
import type { BookLayoutConfig, BookRecord, CompiledPage } from '../types';
import { CompiledPageRenderer } from './CompiledPageRenderer';
import { FrontMatterPage } from './FrontMatterPage';

export interface BookBindingAndStylePickerProps {
  /** 用于实时渲染缩略图的虚拟/真实谱书对象（携带谱名、堂号、封面文案等） */
  previewBook: BookRecord;
  /** 当前完整排版配置（已合成家族/谱书默认） */
  layout: BookLayoutConfig;
  resolvedHall?: string;
  disabled?: boolean;
  /** 仅展示指定分节（默认 all，供家族设置保持两步完整展示；谱书工作台可拆分为 cover / layout） */
  visibleSections?: 'all' | 'cover' | 'layout';
  /** 窄左栏紧凑模式（去掉步骤编号前缀，适配 300px–420px 侧栏宽度） */
  compact?: boolean;
  onSelectBinding: (binding: BookBindingStyle) => void;
  onSelectPaperSize: (paperSize: BookPaperSize) => void;
  onSelectLineageStyle: (preset: BookStylePreset) => void;
}

interface ZoomStyleModalState {
  preset: BookStylePreset;
  title: string;
  subtitle: string;
  treePage: CompiledPage;
  tablePage: CompiledPage;
  layout: BookLayoutConfig;
  book: BookRecord;
}

const COVER_BASE_WIDTH = 518;
const COVER_BASE_HEIGHT = 728;
const COVER_CARD_WIDTH = 144;
const COVER_CARD_HEIGHT = Math.round(
  (COVER_CARD_WIDTH * COVER_BASE_HEIGHT) / COVER_BASE_WIDTH,
);
const COVER_CARD_SCALE =
  Math.round((COVER_CARD_WIDTH / COVER_BASE_WIDTH) * 10000) / 10000;

const THUMB_BASE_WIDTH = 420;
const LAYOUT_THUMB_WIDTH = 196;

/** 将内页 CompiledPage 按精确比例缩放到固定宽度的缩略图画框内，保持纸张比例且零文字溢出。 */
const ScaledPageThumbnail: React.FC<{
  page: CompiledPage;
  book: BookRecord;
  layout: BookLayoutConfig;
  resolvedHall?: string;
  targetWidth: number;
}> = ({ page, book, layout, resolvedHall, targetWidth }) => {
  const paperMm = resolvePaperDimensionsMm(layout.paperSize);
  const baseHeight = Math.round(
    (THUMB_BASE_WIDTH * paperMm.heightMm) / paperMm.widthMm,
  );
  const scale = targetWidth / THUMB_BASE_WIDTH;
  const scaledHeight = Math.round(baseHeight * scale);

  return (
    <div
      className="pointer-events-none relative mx-auto overflow-hidden rounded-[4px] bg-white shadow-xs ring-1 ring-black/10 select-none"
      style={{ width: targetWidth, height: scaledHeight }}
    >
      <div
        style={{
          width: THUMB_BASE_WIDTH,
          height: baseHeight,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
        }}
      >
        <CompiledPageRenderer
          page={page}
          book={book}
          layout={layout}
          resolvedHall={resolvedHall}
          basePageWidth={THUMB_BASE_WIDTH}
        />
      </div>
    </div>
  );
};

/** 遵循系统语义令牌（青灰 / 暖阳暮色 × 浅色 / 深色）的克制选中勾选徽章 */
const SelectedCheckBadge: React.FC<{ className?: string }> = ({
  className,
}) => (
  <span
    aria-hidden="true"
    className={cn(
      'inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-2xs',
      className,
    )}
  >
    <Check className="h-3 w-3" strokeWidth={2.75} />
  </span>
);

/**
 * 极简两步式「选择封面 + 选择版式」共享选择器（ADR-0181）：
 * - 家族设置与谱书设置共用同一交互与视觉语言；
 * - 一、选择封面：参考原家族卡片采用紧凑型全出血书封（144px 宽，无外框留白、无放大按钮），
 *   古籍线装（锁定 185×290mm，未自定义色时默认墨青） / 硬壳精装（210×285mm / 185×260mm，未自定义色时默认绛红）；
 * - 二、选择版式：欧式 / 苏式 / 现代式，真实排版引擎缩略图 + 右上角放大镜弹窗预览 + 两步正交解耦；
 * - 全组件严格使用系统语义令牌（primary / card / border / muted），自动适配「青灰 / 暖阳暮色 × 浅色 / 深色」。
 */
export const BookBindingAndStylePicker: React.FC<
  BookBindingAndStylePickerProps
> = ({
  previewBook,
  layout,
  resolvedHall,
  disabled = false,
  visibleSections = 'all',
  compact = false,
  onSelectBinding,
  onSelectPaperSize,
  onSelectLineageStyle,
}) => {
  const showCoverSection = visibleSections === 'all' || visibleSections === 'cover';
  const showLayoutSection = visibleSections === 'all' || visibleSections === 'layout';
  const [zoomState, setZoomState] = useState<ZoomStyleModalState | null>(null);
  const [zoomStyleTab, setZoomStyleTab] = useState<'tree' | 'table'>('tree');

  const activeBinding: BookBindingStyle =
    layout.bindingStyle === 'hardcover' ? 'hardcover' : 'thread';
  const activePaperSize: BookPaperSize =
    layout.paperSize ??
    (activeBinding === 'hardcover' ? 'd16_210x285' : 'thread_185x290');
  const activeLineageStyle: BookLineageStyle = layout.lineageStyle ?? 'euler';

  const allowedPaperSizes = useMemo(
    () => getAllowedPaperSizesForBinding(activeBinding),
    [activeBinding],
  );

  // 为 2 种封面装订生成实时全出血封面模型：若未显式自定义封面色，则按工艺默认区分（线装墨青 / 精装绛红）
  const coverPreviews = useMemo(() => {
    const explicitCoverTemplate = layout.publishingMeta?.pageTemplates?.cover;
    return BINDING_OPTIONS.map((option) => {
      const cardPaperSize: BookPaperSize =
        option.id === 'thread'
          ? 'thread_185x290'
          : activeBinding === 'hardcover'
            ? activePaperSize
            : 'd16_210x285';
      const cardCoverTemplate =
        explicitCoverTemplate ||
        (option.id === 'thread' ? 'pine_gold' : 'cinnabar_gold');
      const cardLayout: BookLayoutConfig = {
        ...layout,
        bindingStyle: option.id,
        openDirection: option.id === 'thread' ? 'right' : 'left',
        paperSize: cardPaperSize,
        publishingMeta: {
          ...(layout.publishingMeta ?? {}),
          pageTemplates: {
            ...(layout.publishingMeta?.pageTemplates ?? {}),
            cover: cardCoverTemplate,
          },
        },
      };
      const cardBook: BookRecord = {
        ...previewBook,
        layoutConfig: cardLayout,
      };
      const fm = buildFrontMatterPages(cardBook, { resolvedHall });
      return {
        option,
        layout: cardLayout,
        book: cardBook,
        coverPage: fm.coverSpread[0],
      };
    });
  }, [layout, previewBook, resolvedHall, activeBinding, activePaperSize]);

  // 为 3 种版式（欧式 / 苏式 / 现代式）生成实时内页缩略图
  const stylePreviews = useMemo(() => {
    return BOOK_STYLE_PRESETS.map((preset) => {
      const {
        bindingStyle: _b,
        openDirection: _o,
        paperSize: _p,
        ...styleOnlyPatch
      } = preset.layoutPatch;
      const cardLayout: BookLayoutConfig = {
        ...layout,
        ...styleOnlyPatch,
        bindingStyle: activeBinding,
        openDirection: activeBinding === 'thread' ? 'right' : 'left',
        paperSize: activePaperSize,
      };
      const cardBook: BookRecord = {
        ...previewBook,
        layoutConfig: cardLayout,
      };
      const bundle = buildLiveLayoutPreviewPages(cardBook, cardLayout);
      const thumbPage =
        preset.id === 'modern_double' ? bundle.tablePage : bundle.treePage;
      return {
        preset,
        layout: cardLayout,
        book: cardBook,
        thumbPage,
        treePage: bundle.treePage,
        tablePage: bundle.tablePage,
      };
    });
  }, [layout, previewBook, activeBinding, activePaperSize]);

  return (
    <div
      data-testid="book-binding-and-style-picker"
      className={compact ? 'space-y-5' : 'space-y-8'}
    >
      {/* 一、选择封面与装订尺寸 */}
      {showCoverSection && (
      <section
        aria-labelledby="settings-step-cover-heading"
        data-testid="settings-step-cover"
        className="space-y-3.5"
      >
        <h2
          id="settings-step-cover-heading"
          className={
            compact
              ? 'px-1 text-[12px] font-medium text-muted-foreground'
              : 'text-lg font-bold tracking-tight text-foreground'
          }
        >
          {compact ? '装订样式' : '一、选择封面'}
        </h2>

        <div
          role="radiogroup"
          aria-label="选择封面"
          className="flex flex-wrap items-start gap-4"
        >
          {coverPreviews.map(({ option, book: cardBook, coverPage }) => {
            const selected = activeBinding === option.id;
            return (
              <div
                key={option.id}
                role="radio"
                aria-checked={selected}
                aria-label={option.label}
                aria-disabled={disabled}
                tabIndex={disabled ? -1 : 0}
                title={option.label}
                data-testid={`binding-card-${option.id}`}
                onClick={() => {
                  if (!disabled) onSelectBinding(option.id);
                }}
                onKeyDown={(e) => {
                  if (!disabled && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    onSelectBinding(option.id);
                  }
                }}
                style={{ width: COVER_CARD_WIDTH, height: COVER_CARD_HEIGHT }}
                className={cn(
                  'group relative overflow-hidden rounded-[6px] bg-card shadow-[0_6px_16px_-4px_rgba(0,0,0,0.2),0_2px_6px_-1px_rgba(0,0,0,0.1)] transition-[transform,box-shadow] duration-150 select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background motion-reduce:transition-none',
                  disabled
                    ? 'cursor-not-allowed opacity-70'
                    : 'cursor-pointer hover:-translate-y-0.5 hover:shadow-[0_12px_22px_-6px_rgba(0,0,0,0.26),0_4px_10px_-2px_rgba(0,0,0,0.14)] motion-reduce:hover:translate-y-0',
                  selected
                    ? 'ring-2 ring-primary ring-offset-2 ring-offset-background'
                    : 'ring-1 ring-border/70 hover:ring-primary/50',
                )}
              >
                {/* 纯全出血书封（无底部文字条，选中态以右上角勾选徽章反馈） */}
                <div
                  className="pointer-events-none relative overflow-hidden"
                  style={{
                    width: COVER_CARD_WIDTH,
                    height: COVER_CARD_HEIGHT,
                  }}
                >
                  <div
                    className="absolute top-0 left-0 flex will-change-transform"
                    style={{
                      width: `${COVER_BASE_WIDTH}px`,
                      height: `${COVER_BASE_HEIGHT}px`,
                      transform: `scale(${COVER_CARD_SCALE})`,
                      transformOrigin: 'top left',
                    }}
                  >
                    <FrontMatterPage
                      page={coverPage}
                      book={cardBook}
                      resolvedHall={resolvedHall ?? cardBook.hallName}
                    />
                  </div>
                </div>
                {selected && (
                  <SelectedCheckBadge className="absolute top-2 right-2 z-10 ring-2 ring-card/90" />
                )}
              </div>
            );
          })}
        </div>

        {/* 装订方式与装订尺寸字段组 */}
        <div className={cn('rounded-xl border border-border/70 bg-card divide-y divide-border/55 overflow-hidden', !compact && 'max-w-xl')}>
          {/* 装订方式 */}
          <div
            data-testid="settings-binding-style-selector"
            className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5"
          >
            <span className="shrink-0 text-[13px] font-medium text-foreground">
              装订方式
            </span>
            <div
              role="radiogroup"
              aria-label="装订方式"
              className="inline-flex items-center gap-0.5 rounded-lg border border-border/70 bg-[var(--surface-subtle)] p-0.5"
            >
              {BINDING_OPTIONS.map((option) => {
                const selected = activeBinding === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    disabled={disabled}
                    data-testid={`binding-option-${option.id}`}
                    onClick={() => onSelectBinding(option.id)}
                    className={cn(
                      'h-7 px-2.5 rounded-md text-[12px] font-medium transition-all cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60',
                      selected
                        ? 'bg-card text-primary shadow-2xs border border-primary/25 font-semibold'
                        : 'text-muted-foreground hover:text-foreground border border-transparent',
                    )}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 装订尺寸 */}
          <div
            data-testid="settings-binding-size-selector"
            className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5"
          >
            <span className="shrink-0 text-[13px] font-medium text-foreground">
              装订尺寸
            </span>
            {activeBinding === 'thread' ? (
              <div
                data-testid="binding-size-locked-thread"
                className="inline-flex items-center gap-1.5 rounded-lg border border-border/70 bg-[var(--surface-subtle)] px-2.5 py-1 text-[12px] font-medium text-foreground tabular-nums"
              >
                <Lock
                  className="h-3 w-3 text-muted-foreground"
                  aria-hidden="true"
                />
                <span>185×290mm</span>
              </div>
            ) : (
              <div
                role="radiogroup"
                aria-label="硬壳精装装订尺寸"
                className="flex flex-wrap items-center justify-end gap-1.5"
              >
                {allowedPaperSizes.map((size) => {
                  const selected = activePaperSize === size.id;
                  return (
                    <button
                      key={size.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      disabled={disabled}
                      data-testid={`binding-size-${size.id}`}
                      onClick={() => onSelectPaperSize(size.id)}
                      className={cn(
                        'inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1 text-[12px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60',
                        selected
                          ? 'border-primary bg-primary/[0.08] text-foreground shadow-2xs'
                          : 'border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground',
                      )}
                    >
                      <span>{size.label}</span>
                      <span className="text-[11px] text-muted-foreground tabular-nums">
                        {size.caption}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </section>
      )}

      {/* 二、选择版式（欧式 / 苏式 / 现代式） */}
      {showLayoutSection && (
      <section
        aria-labelledby="settings-step-layout-heading"
        data-testid="settings-step-layout"
        className="space-y-4"
      >
        <h2
          id="settings-step-layout-heading"
          className={
            compact
              ? 'px-1 text-[12px] font-medium text-muted-foreground'
              : 'text-lg font-bold tracking-tight text-foreground'
          }
        >
          {compact ? '经典版式' : '二、选择版式'}
        </h2>

        <div
          role="radiogroup"
          aria-label="选择版式"
          className={
            compact
              ? 'grid grid-cols-1 gap-3 2xl:grid-cols-2'
              : 'grid grid-cols-1 gap-4 sm:grid-cols-3'
          }
        >
          {stylePreviews.map(
            ({
              preset,
              layout: cardLayout,
              book: cardBook,
              thumbPage,
              treePage,
              tablePage,
            }) => {
              const selected = activeLineageStyle === preset.id;
              const styleLabel =
                preset.id === 'modern_double' ? '现代式' : preset.name;
              return (
                <div
                  key={preset.id}
                  role="radio"
                  aria-checked={selected}
                  aria-disabled={disabled}
                  tabIndex={disabled ? -1 : 0}
                  data-testid={`layout-style-card-${preset.id}`}
                  onClick={() => {
                    if (!disabled) onSelectLineageStyle(preset);
                  }}
                  onKeyDown={(e) => {
                    if (!disabled && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault();
                      onSelectLineageStyle(preset);
                    }
                  }}
                  className={cn(
                    'group relative flex flex-col overflow-hidden rounded-xl border transition-all duration-150 select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background',
                    disabled
                      ? 'cursor-not-allowed opacity-70'
                      : 'cursor-pointer',
                    selected
                      ? 'border-primary bg-primary/[0.06] ring-1 ring-primary shadow-sm'
                      : 'border-border/80 bg-card hover:border-primary/50 hover:shadow-xs',
                  )}
                >
                  {/* 内页缩略图区域 */}
                  <div className="relative flex items-center justify-center px-3 pt-3.5 pb-2.5">
                    <ScaledPageThumbnail
                      page={thumbPage}
                      book={cardBook}
                      layout={cardLayout}
                      resolvedHall={resolvedHall}
                      targetWidth={compact ? 168 : LAYOUT_THUMB_WIDTH}
                    />
                    {/* 右上角放大预览按钮 */}
                    <button
                      type="button"
                      data-testid={`layout-preview-zoom-${preset.id}`}
                      aria-label={`放大预览${styleLabel}版式`}
                      title="放大预览"
                      onClick={(e) => {
                        e.stopPropagation();
                        setZoomStyleTab(
                          preset.id === 'modern_double' ? 'table' : 'tree',
                        );
                        setZoomState({
                          preset,
                          title: `${styleLabel} · 版式样页`,
                          subtitle: preset.subtitle,
                          treePage,
                          tablePage,
                          layout: cardLayout,
                          book: cardBook,
                        });
                      }}
                      className="absolute top-3 right-3 inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-[2px] transition-transform duration-150 hover:scale-105 hover:bg-black/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Maximize2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>

                  {/* 底部版式名称 */}
                  <div className="relative flex items-center justify-center px-3 pt-1 pb-3.5 text-center">
                    <div className="text-[16px] font-semibold tracking-tight text-foreground">
                      {preset.name}
                    </div>
                    {selected && (
                      <SelectedCheckBadge className="absolute right-3" />
                    )}
                  </div>
                </div>
              );
            },
          )}
        </div>
      </section>
      )}

      {/* 版式高清放大预览弹窗 */}
      {zoomState && (
        <ModalShell
          open
          onClose={() => setZoomState(null)}
          size="lg"
          zIndexClass="z-[95]"
          ariaLabel={zoomState.title}
        >
          <ModalHeader
            title={zoomState.title}
            subtitle={zoomState.subtitle}
            onClose={() => setZoomState(null)}
          />
          <ModalBody
            className="flex flex-col items-center gap-4 bg-muted/25 py-5"
            data-testid="settings-zoom-preview-modal"
          >
            <div className="inline-flex gap-1 rounded-lg border border-border bg-background p-1">
              <button
                type="button"
                onClick={() => setZoomStyleTab('tree')}
                className={cn(
                  'cursor-pointer rounded-md px-3 py-1 text-xs font-medium transition-colors',
                  zoomStyleTab === 'tree'
                    ? 'bg-primary/10 text-primary'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                谱系图样页
              </button>
              <button
                type="button"
                onClick={() => setZoomStyleTab('table')}
                className={cn(
                  'cursor-pointer rounded-md px-3 py-1 text-xs font-medium transition-colors',
                  zoomStyleTab === 'table'
                    ? 'bg-primary/10 text-primary'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                行传录样页
              </button>
            </div>

            <ScaledPageThumbnail
              page={
                zoomStyleTab === 'tree'
                  ? zoomState.treePage
                  : zoomState.tablePage
              }
              book={zoomState.book}
              layout={zoomState.layout}
              resolvedHall={resolvedHall}
              targetWidth={380}
            />
          </ModalBody>
          <ModalFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setZoomState(null)}
            >
              关闭
            </Button>
            {!disabled && activeLineageStyle !== zoomState.preset.id && (
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  onSelectLineageStyle(zoomState.preset);
                  setZoomState(null);
                }}
              >
                选择此样式
              </Button>
            )}
          </ModalFooter>
        </ModalShell>
      )}
    </div>
  );
};

export default BookBindingAndStylePicker;
