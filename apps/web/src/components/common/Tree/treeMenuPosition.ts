export interface TreeMenuPosition {
  left: number;
  top?: number;
  bottom?: number;
  maxHeight: number;
  side: 'top' | 'bottom';
}

export interface ComputeTreeMenuPositionInput {
  triggerRect: Pick<DOMRect, 'top' | 'bottom' | 'left' | 'right'>;
  menuWidth: number;
  menuHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  gap?: number;
  padding?: number;
}

export function computeTreeMenuPosition({
  triggerRect,
  menuWidth,
  menuHeight,
  viewportWidth,
  viewportHeight,
  gap = 4,
  padding = 8,
}: ComputeTreeMenuPositionInput): TreeMenuPosition {
  const maxLeft = Math.max(padding, viewportWidth - menuWidth - padding);
  const left = Math.min(Math.max(padding, triggerRect.left), maxLeft);

  const spaceBelow = viewportHeight - triggerRect.bottom - gap - padding;
  const spaceAbove = triggerRect.top - gap - padding;
  const openAbove = spaceBelow < menuHeight && spaceAbove > spaceBelow;

  if (openAbove) {
    return {
      left,
      bottom: Math.max(padding, viewportHeight - triggerRect.top + gap),
      maxHeight: Math.max(80, Math.floor(spaceAbove)),
      side: 'top',
    };
  }

  return {
    left,
    top: Math.max(padding, triggerRect.bottom + gap),
    maxHeight: Math.max(80, Math.floor(spaceBelow)),
    side: 'bottom',
  };
}
