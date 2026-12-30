import React, { createContext, useContext } from 'react';
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  rectSortingStrategy,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GitFork, GripVertical, Image as ImageIcon, QrCode, ScrollText, Users } from 'lucide-react';
import { getFrontMatterFontStack } from '../domain/bookCover';
import { isCoverBgPresetToken, resolveCoverBgImageUrl } from '../domain/bookCoverBgPresets';
import type { CanvasPageScene } from '../domain/bookPageScene';
import type { BookWidgetInstance } from '../types';

export interface BookCanvasWidgetDndContextValue {
  enabled: boolean;
  onReorderWidgets?: (
    nodeId: string,
    activeWidgetId: string,
    overWidgetId: string,
  ) => void;
}

export const BookCanvasWidgetDndContext =
  createContext<BookCanvasWidgetDndContextValue>({ enabled: false });

export interface CompiledCanvasPageBodyProps {
  body: CanvasPageScene;
}

const STAT_META: Record<
  'members' | 'generations' | 'charts' | 'articles',
  { label: string; unit: string }
> = {
  members: { label: '入谱族人', unit: '人' },
  generations: { label: '传承世代', unit: '世' },
  charts: { label: '收录支系', unit: '支' },
  articles: { label: '收录谱文', unit: '篇' },
};

function resolveWidgetImageSrc(raw?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (isCoverBgPresetToken(trimmed)) {
    return resolveCoverBgImageUrl(trimmed) ?? null;
  }
  return trimmed;
}

function buildWidgetContainerStyle(widget: BookWidgetInstance): React.CSSProperties {
  const bgSrc = resolveWidgetImageSrc(widget.backgroundImage);
  const hasAbsPos = widget.x !== undefined || widget.y !== undefined;
  return {
    ...(widget.backgroundColor ? { backgroundColor: widget.backgroundColor } : {}),
    ...(bgSrc
      ? {
          backgroundImage: `url("${bgSrc}")`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }
      : {}),
    ...(hasAbsPos
      ? {
          position: 'absolute' as const,
          left: widget.x !== undefined ? `${widget.x}mm` : undefined,
          top: widget.y !== undefined ? `${widget.y}mm` : undefined,
          zIndex: 10,
        }
      : {}),
    ...(widget.width !== undefined ? { width: `${widget.width}mm` } : {}),
    ...(widget.height !== undefined ? { height: `${widget.height}mm` } : {}),
    ...(widget.opacity !== undefined
      ? { opacity: Math.min(100, Math.max(0, widget.opacity)) / 100 }
      : {}),
  };
}

function renderWidgetContent(
  widget: BookWidgetInstance,
  body: CanvasPageScene,
): React.ReactNode {
  switch (widget.type) {
    case 'text': {
      const textAlign = widget.textAlign ?? widget.align ?? 'left';
      return (
        <div
          className="h-full min-h-[36px] w-full rounded-sm p-2.5"
          style={{
            color: widget.color ?? '#1c1815',
            fontFamily: widget.fontFamily
              ? getFrontMatterFontStack(widget.fontFamily)
              : undefined,
            fontSize: `${widget.fontSize ?? 16}px`,
            fontWeight: widget.fontWeight === 'bold' ? 700 : 400,
            fontStyle: widget.fontStyle === 'italic' ? 'italic' : 'normal',
            letterSpacing:
              widget.letterSpacing !== undefined
                ? `${widget.letterSpacing}px`
                : undefined,
            textAlign,
            ...(widget.writingMode === 'vertical'
              ? {
                  writingMode: 'vertical-rl' as const,
                  textOrientation: 'upright' as const,
                }
              : { writingMode: 'horizontal-tb' as const }),
          }}
        >
          <p className="min-h-[1.75em] whitespace-pre-line leading-[1.75]">
            {widget.body || ''}
          </p>
        </div>
      );
    }

    case 'image': {
      const imgSrc = resolveWidgetImageSrc(widget.imageUrl);
      const fit = widget.imageFit ?? 'cover';
      return (
        <div className="h-full w-full overflow-hidden rounded-sm">
          {imgSrc ? (
            <img
              src={imgSrc}
              alt={widget.title || '谱书插图'}
              className="h-full w-full min-h-[120px]"
              style={{ objectFit: fit }}
            />
          ) : (
            <div className="flex min-h-[120px] h-full w-full flex-col items-center justify-center gap-1.5 rounded-sm border border-dashed border-[#cfc6b8] bg-[#faf8f4] p-4 text-center text-[#7a7167]">
              <ImageIcon size={20} aria-hidden="true" />
              <span className="text-[12px]">请在右侧选择或上传图片</span>
            </div>
          )}
        </div>
      );
    }

    case 'heading_plaque': {
      const alignClass =
        widget.align === 'left'
          ? 'text-left items-start'
          : widget.align === 'right'
            ? 'text-right items-end'
            : 'text-center items-center';
      return (
        <div className={`flex flex-col py-3 ${alignClass}`}>
          {widget.variant === 'ornament' && (
            <div className="mb-2 flex items-center gap-2 text-[#8c221c]">
              <span className="h-px w-8 bg-[#8c221c]/45" />
              <span className="h-1.5 w-1.5 rotate-45 bg-[#8c221c]" />
              <span className="h-px w-8 bg-[#8c221c]/45" />
            </div>
          )}
          <h2 className="text-[22px] font-semibold tracking-[0.14em] text-[#1c1815] leading-snug">
            {widget.title || '标题牌匾'}
          </h2>
          {widget.subtitle && (
            <p className="mt-1.5 text-[12px] tracking-[0.08em] text-[#5c544d]">
              {widget.subtitle}
            </p>
          )}
        </div>
      );
    }

    case 'rich_text': {
      const alignClass =
        widget.align === 'center'
          ? 'text-center'
          : widget.align === 'right'
            ? 'text-right'
            : 'text-left';
      const isQuote = widget.variant === 'quote';
      return (
        <div
          className={`rounded-sm p-3 ${alignClass} ${
            isQuote
              ? 'border-l-2 border-[#8c221c]/70 bg-[#faf7f2]'
              : 'border border-[#e5dfd4] bg-white'
          }`}
        >
          {widget.title && (
            <div className="mb-1.5 text-[13px] font-semibold text-[#1c1815]">
              {widget.title}
            </div>
          )}
          <p className="whitespace-pre-line text-[12px] leading-[1.85] text-[#332e2a]">
            {widget.body || '双击或在右侧检查器输入题词与说明文字。'}
          </p>
        </div>
      );
    }

    case 'family_stats': {
      const metrics =
        widget.metrics && widget.metrics.length > 0
          ? widget.metrics
          : (['members', 'generations', 'charts', 'articles'] as const);
      const stats = body.stats ?? {
        members: 0,
        generations: 0,
        charts: 0,
        articles: 0,
      };
      return (
        <div className="rounded-sm border border-[#e5dfd4] bg-[#faf8f4] p-3">
          {widget.title && (
            <div className="mb-2.5 text-[12px] font-semibold tracking-wide text-[#5c544d]">
              {widget.title}
            </div>
          )}
          <div
            className="grid gap-2"
            style={{
              gridTemplateColumns: `repeat(${Math.min(metrics.length, 4)}, minmax(0, 1fr))`,
            }}
          >
            {metrics.map((metricKey) => {
              const meta = STAT_META[metricKey];
              const value = stats[metricKey] ?? 0;
              return (
                <div
                  key={metricKey}
                  className="rounded-sm border border-[#ebe5da] bg-white px-2.5 py-2 text-center"
                >
                  <div className="text-[18px] font-semibold text-[#8c221c] tabular-nums leading-tight">
                    {value}
                    <span className="ml-0.5 text-[12px] font-normal text-[#5c544d]">
                      {meta.unit}
                    </span>
                  </div>
                  <div className="mt-1 text-[12px] text-[#5c544d]">
                    {meta.label}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    case 'timeline': {
      const items = widget.items ?? [];
      return (
        <div className="rounded-sm border border-[#e5dfd4] bg-white p-3">
          {widget.title && (
            <div className="mb-2.5 text-[13px] font-semibold text-[#1c1815]">
              {widget.title}
            </div>
          )}
          {items.length === 0 ? (
            <div className="text-[12px] text-[#7a7167]">
              暂无大事记条目，可在右侧添加。
            </div>
          ) : (
            <ol className="relative space-y-2.5 border-l border-[#d7cfc2] pl-3.5">
              {items.map((item) => (
                <li key={item.id} className="relative">
                  <span
                    aria-hidden="true"
                    className="absolute -left-[18px] top-1.5 h-2 w-2 rounded-full bg-[#8c221c]"
                  />
                  <div className="flex items-baseline gap-2">
                    <span className="shrink-0 text-[12px] font-semibold text-[#8c221c] tabular-nums">
                      {item.year}
                    </span>
                    <span className="text-[13px] font-medium text-[#1c1815]">
                      {item.title}
                    </span>
                  </div>
                  {item.description && (
                    <p className="mt-0.5 text-[12px] leading-relaxed text-[#5c544d]">
                      {item.description}
                    </p>
                  )}
                </li>
              ))}
            </ol>
          )}
        </div>
      );
    }

    case 'qr_card': {
      return (
        <div className="flex items-center gap-3 rounded-sm border border-[#e5dfd4] bg-[#faf8f4] p-3">
          {body.qrImageDataUrl ? (
            <img
              src={body.qrImageDataUrl}
              alt="扫码阅谱小程序码"
              className="h-16 w-16 shrink-0 rounded-sm border border-[#e5dfd4] bg-white p-1 object-contain"
            />
          ) : (
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-sm border border-dashed border-[#cfc6b8] bg-white text-[#8c7b6b]">
              <QrCode size={24} aria-hidden="true" />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-semibold text-[#1c1815]">
              {widget.title || '扫码云端阅谱'}
            </div>
            <p className="mt-1 text-[12px] leading-relaxed text-[#5c544d]">
              {widget.caption || '微信扫描二维码，随时查阅家族世系与最新修订'}
            </p>
          </div>
        </div>
      );
    }

    case 'seal_divider': {
      const alignClass =
        widget.align === 'left'
          ? 'justify-start'
          : widget.align === 'right'
            ? 'justify-end'
            : 'justify-center';
      if (widget.variant === 'line') {
        return (
          <div className="flex items-center gap-3 py-2">
            <span className="h-px flex-1 bg-[#d7cfc2]" />
            <span className="h-1.5 w-1.5 rotate-45 bg-[#8c221c]/70" />
            <span className="h-px flex-1 bg-[#d7cfc2]" />
          </div>
        );
      }
      return (
        <div className={`flex items-center py-2 ${alignClass}`}>
          <div className="inline-flex h-11 w-11 items-center justify-center rounded-[2px] border-[1.5px] border-[#a8241d] bg-[#a8241d]/5 p-1 text-center text-[12px] font-semibold leading-tight tracking-widest text-[#a8241d]">
            {(widget.sealText || '敬宗睦族').slice(0, 4)}
          </div>
        </div>
      );
    }

    case 'lineage_excerpt': {
      const resolved = body.resolvedWidgets?.[widget.id];
      const entries = resolved?.lineageEntries ?? [];
      if (entries.length === 0) {
        return (
          <div className="rounded-sm border border-dashed border-[#d7cfc2] bg-[#faf8f4] p-3">
            <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#5c544d]">
              <GitFork size={13} aria-hidden="true" />
              <span>{widget.title || '支系源流切片'}</span>
            </div>
            <p className="mt-1.5 text-[12px] text-[#7a7167]">
              {resolved?.emptyReason || '请在右侧检查器绑定支系与起始先祖'}
            </p>
          </div>
        );
      }
      const grouped = new Map<number, typeof entries>();
      for (const entry of entries) {
        const list = grouped.get(entry.generation) ?? [];
        list.push(entry);
        grouped.set(entry.generation, list);
      }
      const sortedGens = Array.from(grouped.keys()).sort((a, b) => a - b);
      return (
        <div className="rounded-sm border border-[#e5dfd4] bg-[#faf8f4] p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="text-[13px] font-semibold text-[#1c1815]">
              {widget.title || '支系源流切片'}
            </div>
            {resolved?.chartName && (
              <span className="rounded-sm bg-[#8c221c]/10 px-1.5 py-0.5 text-[12px] font-medium text-[#8c221c]">
                {resolved.chartName}
              </span>
            )}
          </div>
          <div className="space-y-2">
            {sortedGens.map((gen) => {
              const genEntries = grouped.get(gen) ?? [];
              return (
                <div
                  key={gen}
                  className="flex items-start gap-2 border-l-2 border-[#8c221c]/35 pl-2.5"
                >
                  <span className="mt-0.5 shrink-0 rounded-sm border border-[#d7cfc2] bg-white px-1.5 py-0.5 text-[12px] font-semibold text-[#8c221c]">
                    第{gen}世
                  </span>
                  <div className="flex flex-1 flex-wrap gap-1.5">
                    {genEntries.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-sm border border-[#e5dfd4] bg-white px-2 py-1"
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="text-[12px] font-semibold text-[#1c1815]">
                            {item.name}
                          </span>
                          {item.ziHao && (
                            <span className="text-[12px] text-[#6d6359]">
                              {item.ziHao}
                            </span>
                          )}
                        </div>
                        {(item.fatherName || item.spouseName || item.lifespan) && (
                          <div className="mt-0.5 text-[12px] text-[#7a7167]">
                            {[
                              item.fatherName ? `${item.fatherName}之子` : null,
                              item.spouseName ? `配${item.spouseName}` : null,
                              item.lifespan ?? null,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    case 'person_roster': {
      const resolved = body.resolvedWidgets?.[widget.id];
      const entries = resolved?.rosterEntries ?? [];
      if (entries.length === 0) {
        return (
          <div className="rounded-sm border border-dashed border-[#d7cfc2] bg-[#faf8f4] p-3">
            <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#5c544d]">
              <Users size={13} aria-hidden="true" />
              <span>{widget.title || '先贤人物志'}</span>
            </div>
            <p className="mt-1.5 text-[12px] text-[#7a7167]">
              {resolved?.emptyReason || '请在右侧检查器选择支系、世代或勾选族人'}
            </p>
          </div>
        );
      }
      const cols = widget.columns === 3 ? 3 : 2;
      return (
        <div className="rounded-sm border border-[#e5dfd4] bg-[#faf8f4] p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="text-[13px] font-semibold text-[#1c1815]">
              {widget.title || '先贤人物志'}
            </div>
            {resolved?.chartName && (
              <span className="text-[12px] text-[#7a7167]">
                {resolved.chartName}
              </span>
            )}
          </div>
          <div
            className="grid gap-2"
            style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
          >
            {entries.map((person) => (
              <div
                key={person.id}
                className="rounded-sm border border-[#e5dfd4] bg-white px-2.5 py-2"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[13px] font-semibold text-[#1c1815] truncate">
                    {person.name}
                  </span>
                  {person.generation != null && (
                    <span className="shrink-0 text-[12px] font-medium text-[#8c221c]">
                      {person.generation}世
                    </span>
                  )}
                </div>
                {(person.ziHao || person.lifespan) && (
                  <div className="mt-0.5 text-[12px] text-[#6d6359]">
                    {[person.ziHao, person.lifespan].filter(Boolean).join(' · ')}
                  </div>
                )}
                {person.spouseName && (
                  <div className="mt-0.5 text-[12px] text-[#7a7167]">
                    配：{person.spouseName}
                  </div>
                )}
                {person.bio && (
                  <p className="mt-1 text-[12px] leading-relaxed text-[#4f473f] line-clamp-2">
                    {person.bio}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      );
    }

    case 'generation_poem': {
      const resolved = body.resolvedWidgets?.[widget.id];
      const words = resolved?.generationWords ?? [];
      if (words.length === 0) {
        return (
          <div className="rounded-sm border border-dashed border-[#d7cfc2] bg-[#faf8f4] p-3">
            <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#5c544d]">
              <ScrollText size={13} aria-hidden="true" />
              <span>{widget.title || '家族字辈派语'}</span>
            </div>
            <p className="mt-1.5 text-[12px] text-[#7a7167]">
              {resolved?.emptyReason || '当前家族尚未维护字辈派语'}
            </p>
          </div>
        );
      }
      const perLine = widget.charsPerLine ?? 5;
      const isPlaque = widget.variant === 'plaque';
      if (isPlaque) {
        return (
          <div className="rounded-sm border border-[#e5dfd4] bg-[#faf8f4] p-3 text-center">
            {widget.title && (
              <div className="mb-2 text-[12px] font-semibold tracking-[0.14em] text-[#8c221c]">
                {widget.title}
              </div>
            )}
            <div className="text-[16px] font-semibold tracking-[0.28em] leading-[2] text-[#1c1815]">
              {words.join('')}
            </div>
          </div>
        );
      }
      return (
        <div className="rounded-sm border border-[#e5dfd4] bg-[#faf8f4] p-3">
          {widget.title && (
            <div className="mb-2 text-[12px] font-semibold tracking-wide text-[#5c544d]">
              {widget.title}
            </div>
          )}
          <div
            className="grid gap-1.5"
            style={{
              gridTemplateColumns: `repeat(${perLine}, minmax(0, 1fr))`,
            }}
          >
            {words.map((word, idx) => (
              <div
                key={`${word}-${idx}`}
                className="flex flex-col items-center justify-center rounded-sm border border-[#e5dfd4] bg-white py-1.5"
              >
                <span className="text-[15px] font-semibold text-[#1c1815]">
                  {word}
                </span>
                <span className="mt-0.5 text-[12px] text-[#8c7b6b]">
                  {idx + 1}世
                </span>
              </div>
            ))}
          </div>
        </div>
      );
    }

    default:
      return null;
  }
}

/**
 * 组件页（Canvas Page）Web 同源渲染器（ADR-0202）：
 * - 按约束式栅格（single / two_col / hero_two_col）与组件列跨度（span: 1 | 2）排布；
 * - 每个可见组件挂载 `data-canvas-widget={widget.id}` 供编辑态画布点选联动。
 */
interface SortableCanvasWidgetItemProps {
  widget: BookWidgetInstance;
  spanClass: string;
  body: CanvasPageScene;
}

const SortableCanvasWidgetItem: React.FC<SortableCanvasWidgetItemProps> = ({
  widget,
  spanClass,
  body,
}) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: widget.id });

  const containerStyle = buildWidgetContainerStyle(widget);
  const style: React.CSSProperties = {
    ...containerStyle,
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.65 : 1,
    zIndex: isDragging ? 20 : containerStyle.zIndex,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      data-canvas-widget={widget.id}
      data-canvas-widget-type={widget.type}
      className={`${spanClass} group/cwidget relative min-w-0`}
    >
      <button
        type="button"
        {...attributes}
        {...listeners}
        data-canvas-drag-handle={widget.id}
        aria-label="拖拽调整组件顺序"
        title="按住拖拽调整组件顺序"
        onClick={(e) => e.stopPropagation()}
        className="yp-touch-target absolute right-1.5 top-1.5 z-10 inline-flex h-6 w-6 items-center justify-center rounded border border-[#d7cfc2] bg-white/95 text-[#7a7167] shadow-xs opacity-0 transition-opacity group-hover/cwidget:opacity-100 focus-visible:opacity-100 hover:text-[#1c1815] cursor-grab active:cursor-grabbing"
      >
        <GripVertical size={13} aria-hidden="true" />
      </button>
      {renderWidgetContent(widget, body)}
    </div>
  );
};

export const CompiledCanvasPageBody: React.FC<CompiledCanvasPageBodyProps> = ({
  body,
}) => {
  const dndCtx = useContext(BookCanvasWidgetDndContext);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
  );
  const visibleWidgets = body.widgets.filter((w) => !w.hidden);
  const isTwoCol =
    body.gridLayout === 'two_col' || body.gridLayout === 'hero_two_col';

  if (visibleWidgets.length === 0) {
    return (
      <div
        data-testid="canvas-page-empty-state"
        className="flex h-full min-h-[240px] flex-col items-center justify-center rounded-sm border border-dashed border-[#d7cfc2] bg-[#faf8f4]/70 p-6 text-center"
      >
        <div className="text-[14px] font-medium text-[#332e2a]">
          当前组件页暂无可见组件
        </div>
        <div className="mt-1 text-[12px] text-[#7a7167]">
          可在左侧大纲或右侧检查器点击「添加组件」自由拼装版面
        </div>
      </div>
    );
  }

  const canDragOnCanvas =
    dndCtx.enabled &&
    Boolean(dndCtx.onReorderWidgets) &&
    Boolean(body.sourceNodeId) &&
    visibleWidgets.length > 1;

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id || !body.sourceNodeId) return;
    dndCtx.onReorderWidgets?.(
      body.sourceNodeId,
      String(active.id),
      String(over.id),
    );
  };

  const pageBgSrc = resolveWidgetImageSrc(body.backgroundImage);
  const pageContainerStyle: React.CSSProperties = {
    ...(body.backgroundColor ? { backgroundColor: body.backgroundColor } : {}),
    ...(pageBgSrc
      ? {
          backgroundImage: `url("${pageBgSrc}")`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }
      : {}),
    ...(body.direction === 'vertical'
      ? { writingMode: 'vertical-rl' as const }
      : {}),
  };

  if (canDragOnCanvas) {
    return (
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={handleDragEnd}
      >
        <SortableContext
          items={visibleWidgets.map((w) => w.id)}
          strategy={rectSortingStrategy}
        >
          <div
            data-testid="compiled-canvas-page-body"
            data-page-direction={body.direction ?? 'horizontal'}
            style={pageContainerStyle}
            className={`relative h-full min-h-0 grid gap-3 content-start ${
              isTwoCol ? 'grid-cols-2' : 'grid-cols-1'
            }`}
          >
            {visibleWidgets.map((widget, idx) => {
              const forceHeroSpan =
                body.gridLayout === 'hero_two_col' && idx === 0;
              const spanClass =
                isTwoCol && (forceHeroSpan || widget.span === 2)
                  ? 'col-span-2'
                  : 'col-span-1';
              return (
                <SortableCanvasWidgetItem
                  key={widget.id}
                  widget={widget}
                  spanClass={spanClass}
                  body={body}
                />
              );
            })}
          </div>
        </SortableContext>
      </DndContext>
    );
  }

  return (
    <div
      data-testid="compiled-canvas-page-body"
      data-page-direction={body.direction ?? 'horizontal'}
      style={pageContainerStyle}
      className={`relative h-full min-h-0 grid gap-3 content-start ${
        isTwoCol ? 'grid-cols-2' : 'grid-cols-1'
      }`}
    >
      {visibleWidgets.map((widget, idx) => {
        const forceHeroSpan = body.gridLayout === 'hero_two_col' && idx === 0;
        const spanClass =
          isTwoCol && (forceHeroSpan || widget.span === 2)
            ? 'col-span-2'
            : 'col-span-1';
        return (
          <div
            key={widget.id}
            data-canvas-widget={widget.id}
            data-canvas-widget-type={widget.type}
            style={buildWidgetContainerStyle(widget)}
            className={`${spanClass} min-w-0`}
          >
            {renderWidgetContent(widget, body)}
          </div>
        );
      })}
    </div>
  );
};

const EMPTY_CANVAS_SCENE_STUB: CanvasPageScene = {
  kind: 'canvas_page',
  sourceNodeId: '__front_matter__',
  title: '',
  gridLayout: 'single',
  widgets: [],
  stats: { members: 0, generations: 0, charts: 0, articles: 0 },
};

/**
 * 装帧页（封一/封二/扉页/版权页/封三/封底）叠加渲染用户添加的标准组件（文本、图片）。
 * 每个组件挂载 `data-canvas-widget` / `data-canvas-widget-type`，直接复用 `BookCanvasDesignOverlay` 选中、拖拽与缩放交互。
 */
export const FrontMatterCustomWidgetsOverlay: React.FC<{
  widgets?: readonly BookWidgetInstance[];
}> = ({ widgets }) => {
  const visibleWidgets = (widgets ?? []).filter((w) => !w.hidden);
  if (visibleWidgets.length === 0) return null;
  return (
    <div
      data-testid="front-matter-custom-widgets-overlay"
      className="pointer-events-none absolute inset-0 z-20 overflow-hidden"
    >
      {visibleWidgets.map((widget) => {
        const style = buildWidgetContainerStyle(widget);
        return (
          <div
            key={widget.id}
            data-canvas-widget={widget.id}
            data-canvas-widget-type={widget.type}
            data-testid={`front-matter-widget-${widget.id}`}
            className="pointer-events-auto"
            style={{
              position: 'absolute',
              left: widget.x !== undefined ? `${widget.x}mm` : '24mm',
              top: widget.y !== undefined ? `${widget.y}mm` : '24mm',
              width: widget.width !== undefined ? `${widget.width}mm` : '68mm',
              height: widget.height !== undefined ? `${widget.height}mm` : undefined,
              ...style,
            }}
          >
            {renderWidgetContent(widget, EMPTY_CANVAS_SCENE_STUB)}
          </div>
        );
      })}
    </div>
  );
};
