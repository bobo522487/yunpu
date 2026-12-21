import React from 'react';
import { Minus, Plus } from 'lucide-react';
import { cn } from '../../../../lib/utils';

export interface CollapseToggleButtonProps {
  isCollapsed: boolean;
  /** 是否为双向展开/收起切换；单向展开（如向上展开父辈）传 false 以省略 aria-expanded */
  isToggle?: boolean;
  actionLabel: string;
  title?: string;
  count?: number;
  size?: 'md' | 'sm';
  testId: string;
  onToggle?: () => void;
  className?: string;
}

/**
 * 竖向（PersonNode）与横向（HorizontalPersonNode / HorizontalCollapseNode）谱系图共用的圆形折叠/展开按钮。
 * 展开态与折叠态保持完全一致的中性外观（无彩色填充背景），仅通过减号/加号区分状态（ADR-0084、ADR-0093 §7）。
 */
export const CollapseToggleButton: React.FC<CollapseToggleButtonProps> = ({
  isCollapsed,
  isToggle = true,
  actionLabel,
  title,
  count,
  size = 'md',
  testId,
  onToggle,
  className,
}) => {
  const titleText =
    title ??
    (typeof count === 'number' && count > 0
      ? `${actionLabel} (${count}人)`
      : actionLabel);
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
      aria-expanded={isToggle ? !isCollapsed : undefined}
      aria-label={actionLabel}
      title={titleText}
      className={cn(
        'nodrag nopan nowheel pointer-events-auto relative z-10 rounded-full border border-[var(--border-strong)] bg-[var(--lineage-canvas-bg)] text-muted-foreground hover:text-primary hover:border-primary/60 flex items-center justify-center transition-colors duration-150 cursor-pointer outline-none active:scale-95 focus-visible:border-primary focus-visible:shadow-[var(--shadow-field-focus)]',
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
