import React from 'react';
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
 * 竖向（UnionNode）与横向（HorizontalCollapseNode）谱系图共用的圆形折叠/展开箭头按钮。
 * 保持圆形形态、主题令牌与旋转箭头方向完全一致（展开朝上、折叠朝下）。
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
        'nodrag nopan nowheel pointer-events-auto relative z-10 rounded-full bg-card hover:bg-[var(--surface-hover)] active:bg-[var(--surface-active)] active:scale-95 text-primary border border-[var(--border-strong)] shadow-[var(--shadow-card)] flex items-center justify-center transition-all duration-150 cursor-pointer outline-none focus-visible:border-primary focus-visible:shadow-[var(--shadow-field-focus)]',
        isSm ? 'w-6 h-6' : 'w-8 h-8',
        className
      )}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        width={isSm ? 16 : 20}
        height={isSm ? 16 : 20}
        fill="currentColor"
        role="presentation"
        className={cn(
          'transition-transform duration-150',
          isCollapsed ? 'rotate-90' : '-rotate-90'
        )}
      >
        <path d="M9.4 17.17 14.68 12 9.4 6.83l1.4-1.43 6.73 6.6-6.73 6.6zM6.47 12" />
      </svg>
    </button>
  );
};
