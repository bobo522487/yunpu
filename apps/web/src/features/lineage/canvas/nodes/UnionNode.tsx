import React, { memo } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { type UnionFlowNode } from '../types';
import { CollapseToggleButton } from './CollapseToggleButton';

export const UnionNode: React.FC<NodeProps<UnionFlowNode>> = memo(({ data }) => {
  const {
    fatherId,
    collapseTargetId,
    fatherName,
    spouseName,
    hasChildren = false,
    isCollapsed = false,
    childrenCount = 0,
    onToggleCollapse,
  } = data;

  const coupleLabel =
    fatherName && spouseName
      ? `${fatherName}和${spouseName}`
      : fatherName || spouseName || '该成员';

  const actionLabel = isCollapsed
    ? `显示${coupleLabel}的子女`
    : `隐藏${coupleLabel}的子女`;

  return (
    <div
      className="relative w-8 h-8 flex items-center justify-center"
      title={spouseName ? `联姻：${spouseName}` : undefined}
    >
      <Handle
        type="target"
        position={Position.Top}
        id="union-top"
        style={{
          top: 0,
          left: '50%',
          transform: 'translate(-50%, -50%)',
        }}
        className="!w-1 !h-1 !min-w-0 !min-h-0 !opacity-0 pointer-events-none"
      />

      {hasChildren ? (
        <CollapseToggleButton
          isCollapsed={isCollapsed}
          actionLabel={actionLabel}
          count={childrenCount}
          testId={`expand-down-arrow-${collapseTargetId ?? fatherId}`}
          onToggle={() => onToggleCollapse?.(collapseTargetId ?? fatherId)}
        />
      ) : (
        <span className="w-2 h-2 rounded-full bg-lineage-edge pointer-events-none" />
      )}

      <Handle
        type="source"
        position={Position.Bottom}
        id="union-children-out"
        style={{
          top: '50%',
          bottom: 'auto',
          left: '50%',
          transform: 'translate(-50%, -50%)',
        }}
        className="!w-1 !h-1 !min-w-0 !min-h-0 !opacity-0 pointer-events-none"
      />
    </div>
  );
});

UnionNode.displayName = 'UnionNode';
