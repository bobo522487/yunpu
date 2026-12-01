import React, { memo } from 'react';
import { type NodeProps } from '@xyflow/react';
import { type HorizontalCollapseFlowNode } from '../types';
import { CollapseToggleButton } from './CollapseToggleButton';

/**
 * 横向谱系图当前人物行左侧入线上的折叠/展开节点（24×24）。
 * - 锚定在当前人物自己这一行的左侧入线上（不压卡片，且展开/折叠原地不跳动）；
 * - 点击后递归折叠/展开当前人物的所有后序后代；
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
      className="relative w-6 h-6 flex items-center justify-center print:hidden"
    >
      <CollapseToggleButton
        size="sm"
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
