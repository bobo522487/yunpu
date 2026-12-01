import React from 'react';
import { Minus, Plus } from 'lucide-react';
import { cn } from '../../../../lib/utils';

export interface CollapseToggleButtonProps {
  isCollapsed: boolean;
  actionLabel: string;
  count?: number;
  size?: 'md' | 'sm';
  testId: string;
  onToggle?: () => void;
  className?: string;
}

/**
 * 竖向（UnionNode）与横向（HorizontalCollapseNode）谱系图共用的圆形折叠/展开按钮。
 * 统一采用方向无关的减号（展开态）/ 加号（折叠态）语义，折叠态叠加主色轻底高亮。
 */
export const CollapseToggleButton: React.FC<CollapseToggleButtonProps> = ({
  isCollapsed,
  actionLabel,
  count,
  size = 'md',
  testId,
  onToggle,
  className,
}) => {
  const titleText =
    typeof count === 'number' && count > 0
      ? `${actionLabel} (${count}人)`
      : actionLabel;
  const isSm = size === 'sm';
  const iconSize = isSm ? 13 : 16;

  return (
    <button
      type="button"
      data-testid={testId}
      onMouseDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        onToggle?.();
      }}
      aria-expanded={!isCollapsed}
      aria-label={actionLabel}
      title={titleText}
      className={cn(
        'nodrag nopan nowheel pointer-events-auto relative z-10 rounded-full border shadow-[var(--shadow-card)] flex items-center justify-center transition-all duration-150 cursor-pointer outline-none active:scale-95 focus-visible:border-primary focus-visible:shadow-[var(--shadow-field-focus)]',
        isCollapsed
          ? 'bg-[var(--surface-active)] border-primary/50 text-primary hover:bg-[var(--surface-active)] hover:border-primary'
          : 'bg-card border-[var(--border-strong)] text-muted-foreground hover:text-primary hover:border-primary/60 hover:bg-[var(--surface-hover)]',
        isSm ? 'w-6 h-6' : 'w-8 h-8',
        className
      )}
    >
      {isCollapsed ? (
        <Plus size={iconSize} strokeWidth={2.25} aria-hidden="true" />
      ) : (
        <Minus size={iconSize} strokeWidth={2.25} aria-hidden="true" />
      )}
    </button>
  );
};
