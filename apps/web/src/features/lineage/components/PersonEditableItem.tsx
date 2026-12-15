import React from 'react';
import { Pencil, Plus } from 'lucide-react';
import { cn } from '../../../lib/utils';

interface PersonEditableItemProps {
  readOnly?: boolean;
  onClick?: () => void;
  ariaLabel?: string;
  ariaHasPopup?: React.AriaAttributes['aria-haspopup'];
  testId?: string;
  className?: string;
  children: React.ReactNode;
}

/**
 * 人物详情可编辑单元格/条目统一交互原语（ADR-0089）：
 * - 编辑态默认透明无外框，右侧预留铅笔位避免悬停抖动（CLS = 0）；
 * - 悬停呈现轻底色 + 极淡微阴影 + 右上角淡入铅笔图标，无静态硬描边；
 * - 键盘 focus-visible 显示标准焦点环；触屏端低对比度常驻铅笔；
 * - 只读态降级为纯静态 div。
 */
export const PersonEditableItem: React.FC<PersonEditableItemProps> = ({
  readOnly = false,
  onClick,
  ariaLabel,
  ariaHasPopup = 'dialog',
  testId,
  className,
  children,
}) => {
  if (readOnly || !onClick) {
    return (
      <div
        data-testid={testId}
        className={cn('min-w-0 rounded-md px-2 py-1.5 text-left', className)}
      >
        {children}
      </div>
    );
  }

  return (
    <button
      type="button"
      data-testid={testId}
      aria-label={ariaLabel}
      aria-haspopup={ariaHasPopup}
      onClick={onClick}
      className={cn(
        'group relative w-full min-w-0 rounded-md px-2 py-1.5 pr-7 text-left cursor-pointer',
        'transition-[background-color,box-shadow] duration-[var(--motion-fast)] motion-reduce:transition-none',
        'hover:bg-[var(--surface-hover)] hover:shadow-[0_1px_2px_rgba(0,0,0,0.04)]',
        'focus-visible:outline-none focus-visible:bg-[var(--surface-hover)] focus-visible:ring-2 focus-visible:ring-ring',
        className,
      )}
    >
      {children}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-2 right-2 text-muted-foreground opacity-45 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-visible:opacity-100 group-hover:text-primary transition-opacity duration-[var(--motion-fast)] motion-reduce:transition-none"
      >
        <Pencil size={12} />
      </span>
    </button>
  );
};

interface PersonInlineAddButtonProps {
  label?: string;
  onClick: () => void;
  testId?: string;
  ariaLabel?: string;
  className?: string;
}

/** 空白项行内一步添加按钮（如出生、死亡、埋葬、行传空态）。 */
export const PersonInlineAddButton: React.FC<PersonInlineAddButtonProps> = ({
  label = '添加',
  onClick,
  testId,
  ariaLabel,
  className,
}) => (
  <button
    type="button"
    data-testid={testId}
    aria-label={ariaLabel ?? label}
    aria-haspopup="dialog"
    onClick={onClick}
    className={cn(
      'inline-flex items-center gap-1 rounded-md px-2 py-1 -ml-1 text-[13px] font-medium text-primary hover:bg-[var(--surface-active)] transition-colors duration-[var(--motion-fast)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
      className,
    )}
  >
    <Plus size={13} aria-hidden="true" />
    <span>{label}</span>
  </button>
);
