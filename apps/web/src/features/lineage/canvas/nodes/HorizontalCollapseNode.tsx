import React, { memo } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { type HorizontalCollapseFlowNode } from '../types';
import { CollapseToggleButton } from './CollapseToggleButton';

/**
 * 横向谱系图独立的折线交叉处折叠/展开节点（32×32）。
 * - 展开态：中心锚定在父干线与首位子女水平支线的直角交叉点，不遮挡人物卡片；
 * - 折叠态：挂在父节点左下方短干线端点上，并在布局中预留防遮挡间距；
 * - 打印态自动隐藏，避免纸面残留交互按钮。
 */
export const HorizontalCollapseNode: React.FC<
  NodeProps<HorizontalCollapseFlowNode>
> = memo(({ data }) => {
  const {
    personId,
    personName,
    isCollapsed = false,
    descendantCount = 0,
    onToggleCollapse,
  } = data;

  const targetLabel = personName || '该成员';
  const actionLabel = isCollapsed
    ? `显示${targetLabel}的后代`
    : `隐藏${targetLabel}的后代`;

  return (
    <div
      data-no-print="true"
      className="relative w-8 h-8 flex items-center justify-center print:hidden"
    >
      <Handle
        type="target"
        position={Position.Top}
        id="top-in"
        style={{
          top: 0,
          left: '50%',
          transform: 'translate(-50%, -50%)',
        }}
        className="!w-1 !h-1 !min-w-0 !min-h-0 !opacity-0 pointer-events-none"
      />
      <CollapseToggleButton
        isCollapsed={isCollapsed}
        actionLabel={actionLabel}
        count={descendantCount}
        testId={`horizontal-collapse-${personId}`}
        onToggle={() => onToggleCollapse?.(personId)}
      />
    </div>
  );
});

HorizontalCollapseNode.displayName = 'HorizontalCollapseNode';
