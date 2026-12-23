import React, { useMemo, useState } from 'react';
import {
  Check,
  Lock,
  Maximize2,
} from 'lucide-react';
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

export interface BookBindingAndStylePickerProps {
  /** 用于实时渲染缩略图的虚拟/真实谱书对象（携带谱名、堂号、封面文案等） */
  previewBook: BookRecord;
  /** 当前完整排版配置（已合成家族/谱书默认） */
  layout: BookLayoutConfig;
  resolvedHall?: string;
  disabled?: boolean;
  onSelectBinding: (binding: BookBindingStyle) => void;
  onSelectPaperSize: (paperSize: BookPaperSize) => void;
  onSelectLineageStyle: (preset: BookStylePreset) => void;
}

type ZoomModalState =
  | {
      kind: 'binding';
      binding: BookBindingStyle;
      title: string;
      subtitle: string;
      page: CompiledPage;
      layout: BookLayoutConfig;
      book: BookRecord;
    }
  | {
      kind: 'style';
      preset: BookStylePreset;
      title: string;
      subtitle: string;
      treePage: CompiledPage;
      tablePage: CompiledPage;
      layout: BookLayoutConfig;
      book: BookRecord;
    };

const THUMB_BASE_WIDTH = 420;
const COVER_THUMB_WIDTH = 168;
const LAYOUT_THUMB_WIDTH = 196;

/** 将 CompiledPage 按精确比例缩放到固定宽度的缩略图画框内，保持纸张比例且零文字溢出。 */
const ScaledPageThumbnail: React.FC<{
  page: CompiledPage;
  book: BookRecord;
  layout: BookLayoutConfig;
  resolvedHall?: string;
  targetWidth: number;
}> = ({ page, book, layout, resolvedHall, targetWidth }) => {
  const paperMm = resolvePaperDimensionsMm(layout.paperSize);
  const baseHeight = Math.round((THUMB_BASE_WIDTH * paperMm.heightMm) / paperMm.widthMm);
  const scale = targetWidth / THUMB_BASE_WIDTH;
  const scaledHeight = Math.round(baseHeight * scale);

  return (
    <div
      className="relative mx-auto overflow-hidden rounded-[4px] bg-white shadow-xs ring-1 ring-black/10 pointer-events-none select-none"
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

/** 选中态右下角暖金斜角对勾角标（贴合目标视觉） */
const CornerCheckBadge: React.FC = () => (
  <span
    aria-hidden="true"
    className="pointer-events-none absolute right-0 bottom-0 h-9 w-9 overflow-hidden rounded-br-[11px]"
  >
    <span
      className="absolute right-0 bottom-0 h-0 w-0 border-b-[36px] border-l-[36px] border-b-[#d4a373] border-l-transparent dark:border-b-amber-600"
    />
    <Check
      className="absolute right-1 bottom-1 h-3.5 w-3.5 text-white"
      strokeWidth={3}
    />
  </span>
);

/**
 * 极简两步式「选择封面 + 选择版式」共享选择器（ADR-0181）：
 * - 家族设置与谱书设置共用同一交互与视觉语言；
 * - 一、选择封面：古籍线装（锁定 185×290mm） / 硬壳精装（210×285mm / 185×260mm），默认古籍线装；
 * - 二、选择版式：欧式 / 苏式 / 现代式，真实排版引擎缩略图 + 右上角放大镜弹窗预览 + 两步正交解耦。
 */
export const BookBindingAndStylePicker: React.FC<
  BookBindingAndStylePickerProps
> = ({
  previewBook,
  layout,
  resolvedHall,
  disabled = false,
  onSelectBinding,
  onSelectPaperSize,
  onSelectLineageStyle,
}) => {
  const [zoomState, setZoomState] = useState<ZoomModalState | null>(null);
  const [zoomStyleTab, setZoomStyleTab] = useState<'tree' | 'table'>('tree');

  const activeBinding: BookBindingStyle =
    layout.bindingStyle === 'hardcover' ? 'hardcover' : 'thread';
  const activePaperSize: BookPaperSize =
    layout.paperSize ?? (activeBinding === 'hardcover' ? 'd16_210x285' : 'thread_185x290');
  const activeLineageStyle: BookLineageStyle =
    layout.lineageStyle ?? 'euler';

  const allowedPaperSizes = useMemo(
    () => getAllowedPaperSizesForBinding(activeBinding),
    [activeBinding],
  );

  // 为 2 种封面装订生成实时封面缩略图
  const coverPreviews = useMemo(() => {
    return BINDING_OPTIONS.map((option) => {
      const cardPaperSize: BookPaperSize =
        option.id === 'thread'
          ? 'thread_185x290'
          : activeBinding === 'hardcover'
            ? activePaperSize
            : 'd16_210x285';
      const cardLayout: BookLayoutConfig = {
        ...layout,
        bindingStyle: option.id,
        openDirection: option.id === 'thread' ? 'right' : 'left',
        paperSize: cardPaperSize,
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
      // 现代式以现代行传表为代表页，欧式/苏式以吊线谱系图为代表页（与参考截图一致）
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
      className="space-y-8"
    >
      {/* 一、选择封面与装订尺寸 */}
      <section
        aria-labelledby="settings-step-cover-heading"
        data-testid="settings-step-cover"
        className="space-y-4"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2
            id="settings-step-cover-heading"
            className="text-lg font-bold tracking-tight text-foreground"
          >
            一、选择封面
          </h2>
          <span className="text-xs text-muted-foreground">
            默认古籍线装，点选卡片即生效
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 max-w-xl">
          {coverPreviews.map(({ option, layout: cardLayout, book: cardBook, coverPage }) => {
            const selected = activeBinding === option.id;
            return (
              <div
                key={option.id}
                role="radio"
                aria-checked={selected}
                aria-disabled={disabled}
                tabIndex={disabled ? -1 : 0}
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
                className={cn(
                  'group relative flex flex-col overflow-hidden rounded-xl border-2 transition-all duration-150 select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  disabled ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer',
                  selected
                    ? 'border-[#d4a373] bg-[#fdf6ec] shadow-sm dark:border-amber-600 dark:bg-amber-950/25'
                    : 'border-border/80 bg-card hover:border-[#d4a373]/60 hover:shadow-xs',
                )}
              >
                {/* 缩略图区域 */}
                <div className="relative flex items-center justify-center px-4 pt-4 pb-3">
                  <ScaledPageThumbnail
                    page={coverPage}
                    book={cardBook}
                    layout={cardLayout}
                    resolvedHall={resolvedHall}
                    targetWidth={COVER_THUMB_WIDTH}
                  />
                  {/* 右上角放大预览按钮 */}
                  <button
                    type="button"
                    data-testid={`binding-preview-zoom-${option.id}`}
                    aria-label={`放大预览${option.label}封面`}
                    title="放大预览"
                    onClick={(e) => {
                      e.stopPropagation();
                      setZoomState({
                        kind: 'binding',
                        binding: option.id,
                        title: `${option.label} · 封面样张`,
                        subtitle: option.subtitle,
                        page: coverPage,
                        layout: cardLayout,
                        book: cardBook,
                      });
                    }}
                    className="absolute top-3 right-3 inline-flex h-8 w-8 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-[2px] transition-transform duration-150 hover:scale-105 hover:bg-black/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                  >
                    <Maximize2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                {/* 底部名称 */}
                <div className="px-3 pb-3.5 pt-1 text-center">
                  <div className="text-[16px] font-semibold tracking-tight text-foreground">
                    {option.label}
                  </div>
                  <div className="mt-0.5 text-[11px] text-muted-foreground">
                    {option.id === 'thread' ? '185×290mm · 传统右开' : '16开可选 · 现代左开'}
                  </div>
                </div>

                {selected && <CornerCheckBadge />}
              </div>
            );
          })}
        </div>

        {/* 装订尺寸子选择条 */}
        <div
          data-testid="settings-binding-size-selector"
          className="flex flex-wrap items-center gap-3 rounded-xl border border-border/70 bg-muted/30 px-4 py-3 max-w-xl"
        >
          <span className="text-xs font-semibold text-foreground shrink-0">
            装订尺寸
          </span>
          {activeBinding === 'thread' ? (
            <div
              data-testid="binding-size-locked-thread"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#d4a373]/50 bg-[#fdf6ec] px-3 py-1.5 text-xs font-medium text-foreground dark:border-amber-600/50 dark:bg-amber-950/30"
            >
              <Lock className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400" aria-hidden="true" />
              <span>185×290mm</span>
              <span className="text-muted-foreground">（古籍线装固定尺寸）</span>
            </div>
          ) : (
            <div
              role="radiogroup"
              aria-label="硬壳精装装订尺寸"
              className="flex flex-wrap items-center gap-2"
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
                      'inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 disabled:cursor-not-allowed',
                      selected
                        ? 'border-[#d4a373] bg-[#fdf6ec] text-foreground shadow-2xs dark:border-amber-600 dark:bg-amber-950/35'
                        : 'border-border bg-background text-muted-foreground hover:border-[#d4a373]/60 hover:text-foreground',
                    )}
                  >
                    <span>{size.label}</span>
                    <span className="text-[11px] text-muted-foreground">
                      （{size.caption}）
                    </span>
                    {selected && (
                      <Check className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400" aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* 二、选择版式（欧式 / 苏式 / 现代式） */}
      <section
        aria-labelledby="settings-step-layout-heading"
        data-testid="settings-step-layout"
        className="space-y-4"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2
            id="settings-step-layout-heading"
            className="text-lg font-bold tracking-tight text-foreground"
          >
            二、选择版式
          </h2>
          <span className="text-xs text-muted-foreground">
            仅切换内页谱系与正文体例，不影响已选封面与装订尺寸
          </span>
        </div>

        <div
          role="radiogroup"
          aria-label="选择版式"
          className="grid grid-cols-1 gap-4 sm:grid-cols-3"
        >
          {stylePreviews.map(
            ({ preset, layout: cardLayout, book: cardBook, thumbPage, treePage, tablePage }) => {
              const selected = activeLineageStyle === preset.id;
              const styleLabel = preset.id === 'modern_double' ? '现代式' : preset.name;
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
                    'group relative flex flex-col overflow-hidden rounded-xl border-2 transition-all duration-150 select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    disabled ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer',
                    selected
                      ? 'border-[#d4a373] bg-[#fdf6ec] shadow-sm dark:border-amber-600 dark:bg-amber-950/25'
                      : 'border-border/80 bg-card hover:border-[#d4a373]/60 hover:shadow-xs',
                  )}
                >
                  {/* 内页缩略图区域 */}
                  <div className="relative flex items-center justify-center px-3 pt-3.5 pb-2.5">
                    <ScaledPageThumbnail
                      page={thumbPage}
                      book={cardBook}
                      layout={cardLayout}
                      resolvedHall={resolvedHall}
                      targetWidth={LAYOUT_THUMB_WIDTH}
                    />
                    {/* 右上角放大预览按钮（贴合截图灰色圆形放大按钮） */}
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
                          kind: 'style',
                          preset,
                          title: `${styleLabel} · 版式样页`,
                          subtitle: preset.subtitle,
                          treePage,
                          tablePage,
                          layout: cardLayout,
                          book: cardBook,
                        });
                      }}
                      className="absolute top-3 right-3 inline-flex h-8 w-8 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-[2px] transition-transform duration-150 hover:scale-105 hover:bg-black/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                    >
                      <Maximize2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>

                  {/* 底部版式名称 */}
                  <div className="px-3 pb-3.5 pt-1 text-center">
                    <div className="text-[17px] font-semibold tracking-tight text-foreground">
                      {preset.name}
                    </div>
                  </div>

                  {selected && <CornerCheckBadge />}
                </div>
              );
            },
          )}
        </div>
      </section>

      {/* 高清放大预览弹窗 */}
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
            {zoomState.kind === 'style' && (
              <div className="inline-flex rounded-lg border border-border bg-background p-1 gap-1">
                <button
                  type="button"
                  onClick={() => setZoomStyleTab('tree')}
                  className={cn(
                    'rounded-md px-3 py-1 text-xs font-medium transition-colors cursor-pointer',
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
                    'rounded-md px-3 py-1 text-xs font-medium transition-colors cursor-pointer',
                    zoomStyleTab === 'table'
                      ? 'bg-primary/10 text-primary'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  行传录样页
                </button>
              </div>
            )}

            <ScaledPageThumbnail
              page={
                zoomState.kind === 'binding'
                  ? zoomState.page
                  : zoomStyleTab === 'tree'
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
            {!disabled &&
              ((zoomState.kind === 'binding' &&
                activeBinding !== zoomState.binding) ||
                (zoomState.kind === 'style' &&
                  activeLineageStyle !== zoomState.preset.id)) && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    if (zoomState.kind === 'binding') {
                      onSelectBinding(zoomState.binding);
                    } else {
                      onSelectLineageStyle(zoomState.preset);
                    }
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
