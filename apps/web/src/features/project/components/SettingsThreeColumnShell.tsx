import React, { useCallback, useRef, useState } from 'react';
import { PanelRightClose, PanelRightOpen } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface SettingsThreeColumnShellProps {
  /** 主内容区（中栏：预览画布或设置表单） */
  children: React.ReactNode;
  /** 可选右侧属性抽屉内容；为 null/undefined 时自动收起，不保留空白右栏 */
  rightPane?: React.ReactNode;
  /** 右侧抽屉默认宽度（px），默认 360 */
  defaultRightWidth?: number;
  /** 右侧抽屉最小宽度（px），默认 300 */
  minRightWidth?: number;
  /** 右侧抽屉最大宽度（px），默认 520 */
  maxRightWidth?: number;
  /** 是否允许用户手动折叠右侧抽屉 */
  collapsible?: boolean;
  /** 右侧抽屉 aria-label / testId */
  rightPaneTestId?: string;
  rightPaneAriaLabel?: string;
  /** 外层容器附加 className */
  className?: string;
  /** 主内容区附加 className */
  mainClassName?: string;
}

/**
 * 与谱书编辑器（BookWorkspace）一致的中+右双栏壳层（配合外层左侧 FamilyManagementSidebar 构成三栏）：
 * - 中栏：弹性全宽内容区 / 实时预览；
 * - 右栏：`border-l border-border/75` 可调宽、可折叠属性抽屉；无 `rightPane` 时自动收起，不占位。
 */
export const SettingsThreeColumnShell: React.FC<SettingsThreeColumnShellProps> = ({
  children,
  rightPane,
  defaultRightWidth = 360,
  minRightWidth = 300,
  maxRightWidth = 520,
  collapsible = true,
  rightPaneTestId = 'settings-right-drawer',
  rightPaneAriaLabel = '属性设置抽屉',
  className,
  mainClassName,
}) => {
  const [rightWidth, setRightWidth] = useState(defaultRightWidth);
  const [collapsed, setCollapsed] = useState(false);
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; width: number } | null>(null);

  const hasRightPane = Boolean(rightPane);

  const handleStartDrag = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      e.preventDefault();
      dragStartRef.current = { x: e.clientX, width: rightWidth };
      setDragging(true);

      const handleMove = (ev: MouseEvent) => {
        if (!dragStartRef.current) return;
        const delta = dragStartRef.current.x - ev.clientX;
        const next = Math.min(
          maxRightWidth,
          Math.max(minRightWidth, dragStartRef.current.width + delta),
        );
        setRightWidth(next);
      };

      const handleUp = () => {
        dragStartRef.current = null;
        setDragging(false);
        window.removeEventListener('mousemove', handleMove);
        window.removeEventListener('mouseup', handleUp);
      };

      window.addEventListener('mousemove', handleMove);
      window.addEventListener('mouseup', handleUp);
    },
    [rightWidth, minRightWidth, maxRightWidth],
  );

  return (
    <div
      data-testid="settings-three-column-shell"
      className={cn(
        'relative flex h-full min-h-0 flex-1 flex-col lg:flex-row overflow-hidden bg-background',
        className,
      )}
    >
      <div
        className={cn(
          'flex min-w-0 min-h-0 flex-1 flex-col overflow-hidden',
          mainClassName,
        )}
      >
        {children}
      </div>

      {hasRightPane && !collapsed && (
        <>
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="拖动调整右侧属性抽屉宽度，双击恢复默认"
            aria-valuenow={Math.round(rightWidth)}
            aria-valuemin={minRightWidth}
            aria-valuemax={maxRightWidth}
            tabIndex={0}
            data-testid="settings-right-resize-handle"
            onMouseDown={handleStartDrag}
            onDoubleClick={() => setRightWidth(defaultRightWidth)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft') {
                e.preventDefault();
                setRightWidth((w) => Math.min(maxRightWidth, w + 16));
              } else if (e.key === 'ArrowRight') {
                e.preventDefault();
                setRightWidth((w) => Math.max(minRightWidth, w - 16));
              }
            }}
            className={cn(
              'hidden lg:flex w-1.5 shrink-0 cursor-col-resize items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              dragging ? 'bg-primary/15' : 'hover:bg-primary/10',
            )}
          >
            <div
              className={cn(
                'h-full w-px transition-colors',
                dragging ? 'bg-primary' : 'bg-transparent',
              )}
            />
          </div>

          <aside
            data-testid={rightPaneTestId}
            aria-label={rightPaneAriaLabel}
            style={{ width: undefined, '--settings-right-w': `${rightWidth}px` } as React.CSSProperties}
            className="relative flex w-full shrink-0 flex-col border-t border-border/75 bg-card lg:h-full lg:w-[var(--settings-right-w)] lg:border-t-0 lg:border-l overflow-hidden"
          >
            {collapsible && (
              <button
                type="button"
                data-testid="settings-right-collapse-btn"
                aria-label="收起属性面板"
                title="收起属性面板"
                onClick={() => setCollapsed(true)}
                className="hidden lg:inline-flex yp-touch-target absolute top-3 right-3 z-10 h-6 w-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <PanelRightClose size={14} aria-hidden="true" />
              </button>
            )}
            {rightPane}
          </aside>
        </>
      )}

      {hasRightPane && collapsed && collapsible && (
        <button
          type="button"
          data-testid="settings-right-expand-btn"
          aria-label="展开属性面板"
          title="展开属性面板"
          onClick={() => setCollapsed(false)}
          className="hidden lg:inline-flex yp-touch-target absolute top-3 right-3 z-20 h-7 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 text-[12px] font-medium text-foreground shadow-2xs transition-colors hover:bg-muted"
        >
          <PanelRightOpen size={14} aria-hidden="true" />
          <span>属性</span>
        </button>
      )}
    </div>
  );
};
