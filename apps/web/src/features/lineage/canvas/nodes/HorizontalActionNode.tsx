import React, { memo } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { Plus } from 'lucide-react';
import { type HorizontalActionFlowNode } from '../types';

export const HorizontalActionNode: React.FC<
  NodeProps<HorizontalActionFlowNode>
> = memo(({ data }) => {
  const { actionKind, label, onTrigger } = data;

  return (
    <div className="nodrag nopan nowheel pointer-events-auto relative">
      <Handle
        type="target"
        position={Position.Left}
        id="left-in"
        className="!w-1.5 !h-1.5 !opacity-0 pointer-events-none"
      />
      <button
        type="button"
        disabled={!onTrigger}
        data-no-print="true"
        data-testid={`horizontal-action-add-${actionKind}`}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          onTrigger?.();
        }}
        className="pointer-events-auto h-[30px] min-w-[100px] px-2.5 rounded-md border border-dashed border-primary/50 bg-card/90 text-primary hover:bg-[var(--surface-active)] hover:border-primary shadow-xs inline-flex items-center justify-center gap-1 text-[12px] font-medium whitespace-nowrap transition-colors duration-[var(--motion-fast)] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Plus size={12.5} strokeWidth={2.2} aria-hidden="true" />
        <span>{label}</span>
      </button>
    </div>
  );
});

HorizontalActionNode.displayName = 'HorizontalActionNode';
