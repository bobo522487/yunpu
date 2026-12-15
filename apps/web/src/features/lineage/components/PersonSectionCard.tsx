import React from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '../../../lib/utils';

interface PersonSectionCardProps {
  testId: string;
  title: string;
  collapsed: boolean;
  onToggleCollapse: () => void;
  collapsedCount?: number;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  onDragEnter?: React.DragEventHandler<HTMLElement>;
  onDragOver?: React.DragEventHandler<HTMLElement>;
  onDragLeave?: React.DragEventHandler<HTMLElement>;
  onDrop?: React.DragEventHandler<HTMLElement>;
}

/**
 * 人物详情 5 段式统一分区卡片原语（ADR-0089）：
 * 微灰底面上的圆角细边框白卡；标题栏全宽可点击折叠且箭头靠右，支持折叠态非零计数与右侧动作插槽。
 */
export const PersonSectionCard: React.FC<PersonSectionCardProps> = ({
  testId,
  title,
  collapsed,
  onToggleCollapse,
  collapsedCount,
  actions,
  children,
  className,
  onDragEnter,
  onDragOver,
  onDragLeave,
  onDrop,
}) => {
  const showCount =
    collapsed && typeof collapsedCount === 'number' && collapsedCount > 0;

  return (
    <section
      data-testid={testId}
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      className={cn(
        'rounded-lg border border-border bg-card overflow-hidden relative',
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
        <button
          type="button"
          aria-expanded={!collapsed}
          onClick={onToggleCollapse}
          className="flex-1 min-w-0 flex items-center gap-1.5 text-left yp-h3 text-foreground hover:text-primary transition-colors duration-[var(--motion-fast)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
        >
          <span className="truncate">{title}</span>
          {showCount && (
            <span className="text-[12px] font-mono font-normal text-muted-foreground tabular-nums shrink-0">
              {collapsedCount}
            </span>
          )}
        </button>

        <div className="flex items-center gap-1 shrink-0">
          {actions}
          <button
            type="button"
            aria-label={collapsed ? `展开${title}` : `收起${title}`}
            aria-expanded={!collapsed}
            onClick={onToggleCollapse}
            className="w-7 h-7 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-[var(--surface-hover)] transition-colors duration-[var(--motion-fast)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ChevronDown
              size={15}
              aria-hidden="true"
              className={cn(
                'transition-transform duration-[var(--motion-fast)]',
                collapsed ? '-rotate-90' : '',
              )}
            />
          </button>
        </div>
      </div>

      <div
        data-state={collapsed ? 'closed' : 'open'}
        className="yp-accordion-grid"
      >
        <div className="yp-accordion-inner">
          <div className="px-3.5 pb-3 pt-0.5">{children}</div>
        </div>
      </div>
    </section>
  );
};
