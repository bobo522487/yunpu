import React, { memo } from 'react';
import { type NodeProps } from '@xyflow/react';
import { type HorizontalCollapseFlowNode } from '../types';
import { CollapseToggleButton } from './CollapseToggleButton';

/**
 * 横向谱系图当前人物行左侧入线上的折叠/展开节点（24×24）。
 * - 锚定在当前人物自己这一行的左侧入线上（不压卡片，且展开/折叠原地不跳动）；
 * - 统一承载本地折叠/展开与大谱系窗口向下局部展开（ADR-0081 §3.1）；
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
    unexpandedChildCount = 0,
    onExpandBranch,
  } = data;

  const targetLabel = personName || '该族人';
  const canExpandMoreChildren =
    unexpandedChildCount > 0 && Boolean(onExpandBranch);
  const isShowingExpandMore = !isCollapsed && canExpandMoreChildren;
  const displayCollapsed = isCollapsed || isShowingExpandMore;

  const actionLabel = isCollapsed
    ? `显示${targetLabel}的后代`
    : isShowingExpandMore
      ? `展开${targetLabel}的更多子女`
      : `隐藏${targetLabel}的后代`;

  const count = isShowingExpandMore ? unexpandedChildCount : descendantCount;

  const handleToggle = () => {
    if (isCollapsed) {
      onToggleCollapse?.(personId);
      if (canExpandMoreChildren) {
        onExpandBranch?.(personId, 'down');
      }
    } else if (canExpandMoreChildren) {
      onExpandBranch?.(personId, 'down');
    } else {
      onToggleCollapse?.(personId);
    }
  };

  return (
    <div
      data-no-print="true"
      className="relative w-6 h-6 flex items-center justify-center print:hidden"
    >
      <CollapseToggleButton
        size="sm"
        isCollapsed={displayCollapsed}
        actionLabel={actionLabel}
        count={count}
        testId={`horizontal-collapse-${personId}`}
        onToggle={handleToggle}
      />
    </div>
  );
});

HorizontalCollapseNode.displayName = 'HorizontalCollapseNode';
