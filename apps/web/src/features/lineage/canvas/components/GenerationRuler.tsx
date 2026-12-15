import React, { useMemo } from 'react';
import { useStore, useViewport } from '@xyflow/react';
import { cn } from '../../../../lib/utils';
import type { LineageViewDirection } from './CanvasToolbar';
import { computeGenerationRulerTicks } from '../utils/generationRulerLayout';

export interface GenerationRulerProps {
  direction: LineageViewDirection;
  minGeneration?: number;
  maxGeneration: number;
  activeGeneration?: number | null;
}

/**
 * 统一连贯通栏世次标尺（横向顶部 / 竖向左侧）：
 * 简洁无人数统计；横向横排「第 X 世」，竖向竖排「第 X 世」（数字直立横排组合），
 * 每格首尾无缝衔接并高亮当前选中世次。
 */
export const GenerationRuler: React.FC<GenerationRulerProps> = ({
  direction,
  minGeneration = 1,
  maxGeneration,
  activeGeneration = null,
}) => {
  const { x, y, zoom } = useViewport();
  const viewportWidth = useStore((state) => state.width);
  const viewportHeight = useStore((state) => state.height);

  const isVertical = direction === 'vertical';
  const viewportExtentPx = isVertical ? viewportHeight : viewportWidth;

  const ticks = useMemo(
    () =>
      computeGenerationRulerTicks({
        direction,
        minGeneration,
        maxGeneration,
        activeGeneration,
        viewportX: x,
        viewportY: y,
        zoom,
        viewportExtentPx,
      }),
    [
      direction,
      minGeneration,
      maxGeneration,
      activeGeneration,
      x,
      y,
      zoom,
      viewportExtentPx,
    ],
  );

  return (
    <div
      data-no-print="true"
      data-testid="generation-ruler"
      data-direction={direction}
      aria-label="世次标尺"
      className={cn(
        'absolute top-0 left-0 z-20 bg-card/92 backdrop-blur-md overflow-hidden pointer-events-none select-none print:hidden',
        isVertical
          ? 'bottom-0 w-9 border-r border-border'
          : 'right-0 h-9 border-b border-border',
      )}
    >
      {ticks.map((tick) => {
        const gen = tick.generation;
        const style: React.CSSProperties = isVertical
          ? {
              transform: `translate3d(0, ${tick.positionPx}px, 0)`,
              height: `${tick.sizePx}px`,
            }
          : {
              transform: `translate3d(${tick.positionPx}px, 0, 0)`,
              width: `${tick.sizePx}px`,
            };

        return (
          <div
            key={gen}
            data-testid={`generation-ruler-item-${gen}`}
            data-generation={gen}
            data-active={tick.isActive ? 'true' : undefined}
            style={style}
            className={cn(
              'absolute top-0 left-0 flex items-center text-[12px] tabular-nums transition-colors duration-[var(--motion-fast)] will-change-transform',
              isVertical
                ? 'right-0 justify-center border-t border-border/50'
                : 'bottom-0 pl-2.5 pr-1.5 border-l border-border/50 overflow-hidden',
              tick.isActive
                ? 'text-primary font-semibold bg-[var(--surface-active)]/55'
                : 'text-muted-foreground font-medium',
            )}
          >
            {tick.showLabel &&
              (isVertical ? (
                <span
                  className="inline-flex items-center justify-center whitespace-nowrap leading-none tracking-[0.08em] [writing-mode:vertical-rl]"
                  aria-label={`第 ${gen} 世`}
                >
                  <span>第</span>
                  <span className="my-[2px] leading-none [text-combine-upright:all] [text-orientation:upright]">
                    {gen}
                  </span>
                  <span>世</span>
                </span>
              ) : (
                <span className="truncate whitespace-nowrap">第 {gen} 世</span>
              ))}

            {tick.isActive && (
              <span
                aria-hidden="true"
                className={cn(
                  'absolute bg-primary',
                  isVertical
                    ? 'top-0 bottom-0 right-0 w-[2px]'
                    : 'bottom-0 left-0 right-0 h-[2px]',
                )}
              />
            )}
          </div>
        );
      })}
    </div>
  );
};
