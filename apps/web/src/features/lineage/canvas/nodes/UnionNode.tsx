import React, { memo } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { type UnionFlowNode } from '../types';

/**
 * 竖向谱系图子女总线纯几何汇流点（ADR-0049）：
 * union-top 与 union-children-out 严格重合于同一中心点（top: 50%, left: 50%），
 * 确保配偶/父辈竖干线与子女水平总线无缝衔接，无断口与多余视觉圆点。
 */
export const UnionNode: React.FC<NodeProps<UnionFlowNode>> = memo(() => {
  return (
    <div className="relative w-4 h-4 pointer-events-none">
      <Handle
        type="target"
        position={Position.Top}
        id="union-top"
        style={{
          top: '50%',
          bottom: 'auto',
          left: '50%',
          transform: 'translate(-50%, -50%)',
        }}
        className="!w-1 !h-1 !min-w-0 !min-h-0 !opacity-0 pointer-events-none"
      />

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
