import React from 'react';
import { QrCode } from 'lucide-react';
import type { CanvasPageScene } from '../domain/bookPageScene';
import type { BookWidgetInstance } from '../types';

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

function renderWidgetContent(
  widget: BookWidgetInstance,
  body: CanvasPageScene,
): React.ReactNode {
  switch (widget.type) {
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

    default:
      return null;
  }
}

/**
 * 组件页（Canvas Page）Web 同源渲染器（ADR-0202）：
 * - 按约束式栅格（single / two_col / hero_two_col）与组件列跨度（span: 1 | 2）排布；
 * - 每个可见组件挂载 `data-canvas-widget={widget.id}` 供编辑态画布点选联动。
 */
export const CompiledCanvasPageBody: React.FC<CompiledCanvasPageBodyProps> = ({
  body,
}) => {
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

  return (
    <div
      data-testid="compiled-canvas-page-body"
      className={`grid gap-3 content-start ${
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
            className={`${spanClass} min-w-0`}
          >
            {renderWidgetContent(widget, body)}
          </div>
        );
      })}
    </div>
  );
};
