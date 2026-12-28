import React from 'react';
import { NocoPlusCircleIcon } from '@/components/icons/nocodb-tree-icons';
import { cn } from '@/lib/utils';

export interface SidebarCreateButtonProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  label?: string;
}

/**
 * 世系、谱文、谱书三端侧边栏共用的顶部「新建」按钮原语（ADR-0209）：
 * 统一 32px 高度、13px 字号、全宽左对齐样式与 NocoPlusCircleIcon 图标。
 */
export const SidebarCreateButton = React.forwardRef<
  HTMLButtonElement,
  SidebarCreateButtonProps
>(({ label = '新建', className, type = 'button', ...props }, ref) => (
  <button
    ref={ref}
    type={type}
    className={cn(
      'yp-touch-target flex h-8 w-full cursor-pointer items-center gap-2 rounded-lg border border-border/70 bg-background/80 px-2.5 text-[13px] font-semibold text-foreground transition-colors hover:bg-[var(--surface-hover)] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
      className,
    )}
    {...props}
  >
    <NocoPlusCircleIcon size={16} className="shrink-0 text-primary" />
    <span>{label}</span>
  </button>
));

SidebarCreateButton.displayName = 'SidebarCreateButton';
