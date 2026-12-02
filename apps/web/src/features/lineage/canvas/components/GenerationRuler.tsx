import React from 'react';
import { useViewport } from '@xyflow/react';
import { cn } from '../../../../lib/utils';
import { H_GEN_STEP_X, H_ORIGIN_X } from '../utils/canvasLayoutEngine';

export interface GenerationRulerProps {
  maxGeneration: number;
  activeGeneration?: number | null;
  generationCounts?: ReadonlyMap<number, number>;
}

/**
 * 横向谱系图顶部世代标尺（ADR-0037 / ADR-0048）：
 * 随画布横向平移与缩放实时对齐下方各代卡片左缘，展示各世人数统计并高亮选中世代。
 */
export const GenerationRuler: React.FC<GenerationRulerProps> = ({
  maxGeneration,
  activeGeneration = null,
  generationCounts,
}) => {
  const { x, zoom } = useViewport();
  const count = Math.max(maxGeneration, 1);

  return (
    <div
      data-no-print="true"
      data-testid="generation-ruler"
      aria-label="世代标尺"
      className="absolute top-0 left-0 right-0 h-10 z-20 bg-card/92 backdrop-blur-md border-b border-border overflow-hidden pointer-events-none select-none print:hidden"
    >
      {Array.from({ length: count }, (_, idx) => {
        const gen = idx + 1;
        const left = x + (H_ORIGIN_X + idx * H_GEN_STEP_X) * zoom;
        // 严格等于单代步距，避免低缩放（MIN_ZOOM = 0.2）时相邻列重叠
        const width = H_GEN_STEP_X * zoom;
        const isCurrent = activeGeneration === gen;
        const memberCount = generationCounts?.get(gen) ?? 0;

        return (
          <div
            key={gen}
            data-generation={gen}
            data-active={isCurrent ? 'true' : undefined}
            style={{
              transform: `translateX(${left}px)`,
              width: `${width}px`,
            }}
            className={cn(
              'absolute top-0 bottom-0 flex items-center gap-1.5 pl-2.5 pr-2 overflow-hidden text-[12px] tabular-nums border-l border-border/50 transition-colors duration-[var(--motion-fast)]',
              isCurrent
                ? 'text-primary font-semibold bg-[var(--surface-active)]/50'
                : 'text-muted-foreground font-medium'
            )}
          >
            <span className="truncate">{gen}世</span>
            {memberCount > 0 && width >= 76 && (
              <span
                className={cn(
                  'shrink-0 text-[11px] font-normal',
                  isCurrent ? 'text-primary/80' : 'text-muted-foreground/75'
                )}
              >
                · {memberCount}人
              </span>
            )}
            {isCurrent && (
              <span
                aria-hidden="true"
                className="absolute bottom-0 left-0 right-0 h-[2px] bg-primary"
              />
            )}
          </div>
        );
      })}
    </div>
  );
};

export interface GenerationColumnsBackdropProps {
  maxGeneration: number;
  activeGeneration?: number | null;
}

/**
 * 横向谱系图底层极淡世代交替纵带（Zebra Column Tint）：
 * 与顶部世代标尺严格同频平移缩放，打印态自动隐藏。
 */
export const GenerationColumnsBackdrop: React.FC<
  GenerationColumnsBackdropProps
> = ({ maxGeneration, activeGeneration = null }) => {
  const { x, zoom } = useViewport();
  const count = Math.max(maxGeneration, 1);

  return (
    <div
      data-no-print="true"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-0 overflow-hidden select-none print:hidden"
    >
      {Array.from({ length: count }, (_, idx) => {
        const gen = idx + 1;
        const left = x + (H_ORIGIN_X + idx * H_GEN_STEP_X) * zoom;
        const width = H_GEN_STEP_X * zoom;
        const isCurrent = activeGeneration === gen;
        const isEvenColumn = gen % 2 === 0;

        return (
          <div
            key={gen}
            style={{
              transform: `translateX(${left}px)`,
              width: `${width}px`,
            }}
            className={cn(
              'absolute top-0 bottom-0 border-l border-border/25 transition-colors duration-[var(--motion-fast)]',
              isCurrent
                ? 'bg-primary/[0.025]'
                : isEvenColumn
                  ? 'bg-foreground/[0.018]'
                  : 'bg-transparent'
            )}
          />
        );
      })}
    </div>
  );
};
