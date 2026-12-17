import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cn } from '../../lib/utils';

export type ModalSize = 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl';

const SIZE_CLASSES: Record<ModalSize, string> = {
  sm: 'max-w-[420px]',
  md: 'max-w-[500px]',
  lg: 'max-w-[580px]',
  xl: 'max-w-[680px]',
  '2xl': 'max-w-[780px]',
  '3xl': 'max-w-[1180px]',
};

export interface ModalShellProps {
  open: boolean;
  onClose: () => void;
  children?: React.ReactNode;
  size?: ModalSize;
  zIndexClass?: string;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  ariaDescribedBy?: string;
  /** 全屏对话框（如电子谱书阅读器）：铺满视口、无遮罩与圆角卡片外壳。 */
  fullScreen?: boolean;
  closeOnBackdrop?: boolean;
  closeOnEsc?: boolean;
  className?: string;
  'data-testid'?: string;
}

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'textarea:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

function collectFocusable(dialog: HTMLElement): HTMLElement[] {
  return Array.from(
    dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
  ).filter(
    (el) =>
      !el.hasAttribute('hidden') &&
      el.getAttribute('aria-hidden') !== 'true' &&
      el.tabIndex >= -1,
  );
}

export const ModalShell: React.FC<ModalShellProps> = ({
  open,
  onClose,
  children,
  size = 'md',
  zIndexClass = 'z-[90]',
  ariaLabel,
  ariaLabelledBy,
  ariaDescribedBy,
  fullScreen = false,
  closeOnBackdrop = true,
  closeOnEsc = true,
  className,
  'data-testid': testId,
}) => {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLElement | null>(null);

  // 记录打开弹窗前最后一次在弹窗外部获得焦点的元素，关闭后归还焦点。
  useEffect(() => {
    const handleFocusIn = (event: FocusEvent) => {
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      if (target.closest('[role="dialog"]')) return;
      triggerRef.current = target;
    };
    document.addEventListener('focusin', handleFocusIn);
    return () => document.removeEventListener('focusin', handleFocusIn);
  }, []);

  // 打开时确保焦点进入对话框；优先保留子元素 autoFocus / data-modal-autofocus，
  // 否则聚焦对话框容器（屏幕阅读器会朗读标题）。关闭时把焦点还给触发元素。
  useEffect(() => {
    if (!open) return;
    const dialog = dialogRef.current;
    if (!dialog) return;

    const focusTimer = window.setTimeout(() => {
      const active = document.activeElement;
      if (active instanceof HTMLElement && dialog.contains(active)) return;
      const preferred = dialog.querySelector<HTMLElement>(
        '[data-modal-autofocus="true"]',
      );
      if (preferred && !preferred.hasAttribute('disabled')) {
        preferred.focus();
        return;
      }
      dialog.focus();
    }, 0);

    const trigger = triggerRef.current;
    return () => {
      window.clearTimeout(focusTimer);
      if (trigger && document.contains(trigger)) {
        trigger.focus();
      }
    };
  }, [open]);

  useEffect(() => {
    if (!open || !closeOnEsc) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (e.defaultPrevented) return;
      const helpPopover = document.querySelector('[data-help-popover="true"]');
      if (helpPopover) return;
      const openDialogs = document.querySelectorAll('[role="dialog"][aria-modal="true"]');
      if (
        openDialogs.length > 0 &&
        dialogRef.current &&
        openDialogs[openDialogs.length - 1] !== dialogRef.current
      ) {
        return;
      }
      e.preventDefault();
      onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, closeOnEsc, onClose]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  const handleDialogKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Tab') return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    const focusables = collectFocusable(dialog);
    if (focusables.length === 0) {
      e.preventDefault();
      dialog.focus();
      return;
    }
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement;
    const inside = active instanceof HTMLElement && dialog.contains(active);
    if (e.shiftKey) {
      if (!inside || active === first || active === dialog) {
        e.preventDefault();
        last.focus();
      }
    } else if (!inside || active === last || active === dialog) {
      e.preventDefault();
      first.focus();
    }
  };

  if (!open) return null;

  return createPortal(
    <div
      className={cn(
        'fixed inset-0 flex',
        fullScreen
          ? 'z-[120]'
          : 'items-center justify-center p-4 overflow-y-auto',
        !fullScreen && zIndexClass
      )}
    >
      {!fullScreen && (
        <div
          className="fixed inset-0 bg-black/45 backdrop-blur-xs"
          aria-hidden="true"
          onClick={closeOnBackdrop ? onClose : undefined}
        />
      )}
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        aria-describedby={ariaDescribedBy}
        tabIndex={-1}
        onKeyDown={handleDialogKeyDown}
        data-testid={testId}
        className={cn(
          'relative z-10 w-full flex flex-col focus:outline-none',
          fullScreen
            ? 'h-full min-h-0 bg-background text-foreground overflow-hidden'
            : cn(
                'max-h-[90vh] rounded-xl border border-border bg-card text-card-foreground shadow-[var(--shadow-popover)] overflow-hidden',
                SIZE_CLASSES[size]
              ),
          className
        )}
      >
        {children}
      </div>
    </div>,
    document.body
  );
};

export interface ModalHeaderProps {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  onClose?: () => void;
  closeDisabled?: boolean;
  titleId?: string;
  className?: string;
}

export const ModalHeader: React.FC<ModalHeaderProps> = ({
  title,
  subtitle,
  icon,
  onClose,
  closeDisabled = false,
  titleId,
  className,
}) => (
  <div
    className={cn(
      'flex items-start justify-between gap-3 px-6 py-4 border-b border-border bg-card shrink-0',
      className
    )}
  >
    <div className="flex items-start gap-3 min-w-0 flex-1">
      {icon && <div className="shrink-0 mt-0.5">{icon}</div>}
      <div className="min-w-0 flex-1">
        <h2
          id={titleId}
          className="text-[18px] leading-6 font-semibold tracking-[-0.01em] text-foreground truncate"
        >
          {title}
        </h2>
        {subtitle && (
          <p className="mt-0.5 text-[12px] leading-4 text-muted-foreground">
            {subtitle}
          </p>
        )}
      </div>
    </div>
    {onClose && (
      <button
        type="button"
        onClick={onClose}
        disabled={closeDisabled}
        aria-label="关闭弹窗"
        className="yp-touch-target w-8 h-8 -mr-1.5 -mt-0.5 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-[var(--surface-hover)] transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring shrink-0"
      >
        <X size={16} />
      </button>
    )}
  </div>
);

export const ModalBody: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className }) => (
  <div className={cn('px-6 py-5 overflow-y-auto flex-1 min-h-0', className)}>
    {children}
  </div>
);

export const ModalFooter: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className }) => (
  <div
    className={cn(
      'px-6 py-3.5 border-t border-border bg-[var(--surface-subtle)] flex items-center justify-end gap-2.5 shrink-0',
      className
    )}
  >
    {children}
  </div>
);
