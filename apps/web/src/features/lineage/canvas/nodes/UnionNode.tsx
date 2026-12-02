import React, { memo } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { type UnionFlowNode } from '../types';

/**
 * 竖向谱系图子女总线几何汇流点（ADR-0049）：
 * 折叠交互已统一上收至各人物卡片底边居中（PersonNode），此处仅保留纯几何分叉锚点。
 */
export const UnionNode: React.FC<NodeProps<UnionFlowNode>> = memo(() => {
  return (
    <div className="relative w-4 h-4 flex items-center justify-center pointer-events-none">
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

      <span className="w-1.5 h-1.5 rounded-full bg-lineage-edge pointer-events-none" />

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
