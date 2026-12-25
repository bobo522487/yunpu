import React from 'react';

export interface BookPreviewResizeHandleProps {
  width: number;
  minWidth: number;
  maxWidth: number;
  isResizing: boolean;
  onMouseDown: (e: React.MouseEvent) => void;
  onDoubleClick: () => void;
  ariaLabel?: string;
  title?: string;
  testId?: string;
}

/** 桌面端谱书工作台可拖拽垂直分割线（双击恢复默认宽度）。 */
export const BookPreviewResizeHandle: React.FC<BookPreviewResizeHandleProps> = ({
  width,
  minWidth,
  maxWidth,
  isResizing,
  onMouseDown,
  onDoubleClick,
  ariaLabel = '拖动调整谱书预览宽度，双击恢复双页贴合大小',
  title = '拖动调整宽度，双击恢复双页贴合大小',
  testId = 'book-preview-resize-handle',
}) => (
  <div
    role="separator"
    aria-orientation="vertical"
    aria-label={ariaLabel}
    aria-valuenow={width}
    aria-valuemin={minWidth}
    aria-valuemax={maxWidth}
    data-testid={testId}
    title={title}
    onMouseDown={onMouseDown}
    onDoubleClick={onDoubleClick}
    className="hidden lg:flex w-2 -mx-1 shrink-0 cursor-col-resize items-center justify-center group relative z-20 select-none"
  >
    <span
      aria-hidden="true"
      className={`h-full transition-colors ${
        isResizing
          ? 'w-[2px] bg-primary'
          : 'w-px bg-border/80 group-hover:w-[2px] group-hover:bg-primary'
      }`}
    />
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute h-8 w-1 rounded-full transition-colors ${
        isResizing ? 'bg-primary' : 'bg-transparent group-hover:bg-primary/80'
      }`}
    />
  </div>
);
