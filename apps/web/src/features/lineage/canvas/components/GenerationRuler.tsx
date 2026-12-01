import React from 'react';
import { useViewport } from '@xyflow/react';
import { cn } from '../../../../lib/utils';
import { H_GEN_STEP_X, H_ORIGIN_X } from '../utils/horizontalLayoutBuilder';

export interface GenerationRulerProps {
  maxGeneration: number;
  activeGeneration?: number | null;
}

/**
 * 横向谱系图顶部世代标尺（ADR-0037）：
 * 随画布横向平移与缩放实时对齐下方各代卡片左缘，选中人物时高亮其所在世代。
 */
export const GenerationRuler: React.FC<GenerationRulerProps> = ({
  maxGeneration,
  activeGeneration = null,
}) => {
  const { x, zoom } = useViewport();
  const count = Math.max(maxGeneration, 1);

  return (
    <div
      data-no-print="true"
      data-testid="generation-ruler"
      aria-label="世代标尺"
      className="absolute top-0 left-0 right-0 h-10 z-20 bg-card/92 backdrop-blur-md border-b border-border overflow-hidden pointer-events-none select-none"
    >
      {Array.from({ length: count }, (_, idx) => {
        const gen = idx + 1;
        const left = x + (H_ORIGIN_X + idx * H_GEN_STEP_X) * zoom;
        // 严格等于单代步距，避免低缩放（MIN_ZOOM = 0.2）时相邻列重叠
        const width = H_GEN_STEP_X * zoom;
        const isCurrent = activeGeneration === gen;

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
              'absolute top-0 bottom-0 flex items-center pl-2 overflow-hidden text-[12px] tabular-nums border-l border-border/50 transition-colors duration-[var(--motion-fast)]',
              isCurrent
                ? 'text-primary font-semibold bg-[var(--surface-active)]/50'
                : 'text-muted-foreground font-medium'
            )}
          >
            <span className="truncate">{gen}世</span>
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
