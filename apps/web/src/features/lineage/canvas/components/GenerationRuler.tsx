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
 * 统一世次悬浮标尺（横向顶部跟随 / 竖向左侧跟随）：
 * 无通栏底条、无人数统计，仅以轻量胶囊实时贴合每代卡片并高亮当前选中世次。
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
        'absolute top-0 left-0 z-20 overflow-hidden pointer-events-none select-none print:hidden',
        isVertical ? 'bottom-0 w-24' : 'right-0 h-12',
      )}
    >
      {ticks.map((tick) => {
        const gen = tick.generation;
        const transform = isVertical
          ? `translate3d(12px, ${tick.positionPx}px, 0) translateY(-50%)`
          : `translate3d(${tick.positionPx}px, 12px, 0)`;

        return (
          <div
            key={gen}
            data-testid={`generation-ruler-item-${gen}`}
            data-generation={gen}
            data-active={tick.isActive ? 'true' : undefined}
            style={{ transform }}
            className={cn(
              'absolute top-0 left-0 inline-flex items-center justify-center h-7 px-2.5 rounded-full text-[12px] leading-none whitespace-nowrap tabular-nums border backdrop-blur-sm transition-colors duration-[var(--motion-fast)] will-change-transform',
              tick.isActive
                ? 'bg-[var(--surface-active)] border-primary/45 text-primary font-semibold shadow-[0_1px_3px_rgba(0,0,0,0.06)]'
                : 'bg-card/88 border-border/75 text-muted-foreground font-medium shadow-[0_1px_2px_rgba(0,0,0,0.04)]',
            )}
          >
            <span>第 {gen} 世</span>
          </div>
        );
      })}
    </div>
  );
};
