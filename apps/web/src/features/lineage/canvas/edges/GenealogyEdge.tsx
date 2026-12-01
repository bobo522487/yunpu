import React from 'react';
import { BaseEdge, type EdgeProps } from '@xyflow/react';
import type { GenealogyEdgeRelationship } from '../types';

export const GenealogyEdge: React.FC<EdgeProps> = ({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  style = {},
  markerEnd,
  selected,
  data,
}) => {
  const relationship =
    (data as { relationship?: GenealogyEdgeRelationship } | undefined)
      ?.relationship || 'bloodline';

  let edgePath: string;
  const isDashedAction = relationship === 'horizontal_action';
  const isCollapseStem = relationship === 'horizontal_collapse_stem';

  if (relationship === 'horizontal_spouse' || isCollapseStem) {
    edgePath = `M ${sourceX} ${sourceY} L ${targetX} ${targetY}`;
  } else if (
    relationship === 'horizontal_tree' ||
    relationship === 'horizontal_action'
  ) {
    if (Math.abs(targetY - sourceY) < 1) {
      edgePath = `M ${sourceX} ${sourceY} L ${targetX} ${targetY}`;
    } else {
      // 标准大纲直角折线：自父节点左下方干线垂直下行，再水平接入子节点左缘
      edgePath = `M ${sourceX} ${sourceY} L ${sourceX} ${targetY} L ${targetX} ${targetY}`;
    }
  } else if (relationship === 'marriage') {
    // Drop 32px below spouse card bottom into horizontal marriage bar, then into UnionNode (or back up to partner bottom when childless)
    const marriageBarY = sourceY + 32;
    edgePath = [
      `M ${sourceX} ${sourceY}`,
      `L ${sourceX} ${marriageBarY}`,
      `L ${targetX} ${marriageBarY}`,
      `L ${targetX} ${targetY}`,
    ].join(' ');
  } else if (relationship === 'bloodline_stem') {
    // Straight vertical stem from single parent card bottom into UnionNode top
    if (Math.abs(targetX - sourceX) < 1) {
      edgePath = `M ${sourceX} ${sourceY} L ${targetX} ${targetY}`;
    } else {
      const midY = sourceY + (targetY - sourceY) / 2;
      edgePath = [
        `M ${sourceX} ${sourceY}`,
        `L ${sourceX} ${midY}`,
        `L ${targetX} ${midY}`,
        `L ${targetX} ${targetY}`,
      ].join(' ');
    }
  } else {
    // Sharp orthogonal (0px corner radius) parent-to-child horizontal distribution bus
    const dx = targetX - sourceX;
    if (Math.abs(dx) < 1) {
      edgePath = `M ${sourceX} ${sourceY} L ${targetX} ${targetY}`;
    } else {
      // UnionNode source handle sits at bus center (targetY - 36); fallback gracefully after ELK
      const dy = targetY - sourceY;
      const busY =
        dy >= 20 && dy <= 48 ? sourceY : Math.min(sourceY, targetY - 24);
      edgePath = [
        `M ${sourceX} ${sourceY}`,
        `L ${sourceX} ${busY}`,
        `L ${targetX} ${busY}`,
        `L ${targetX} ${targetY}`,
      ].join(' ');
    }
  }

  const hideInPrint = isDashedAction || isCollapseStem;

  const edgeElement = (
    <BaseEdge
      id={id}
      path={edgePath}
      markerEnd={markerEnd}
      className={hideInPrint ? 'print:hidden' : undefined}
      style={{
        strokeWidth: selected ? 2.5 : isDashedAction ? 1.5 : 2,
        stroke: selected
          ? 'var(--primary)'
          : 'var(--lineage-edge, var(--border-strong))',
        strokeDasharray: isDashedAction ? '4 3' : undefined,
        opacity: isDashedAction ? 0.7 : undefined,
        filter: selected
          ? 'drop-shadow(0 0 3px color-mix(in oklab, var(--primary) 32%, transparent))'
          : undefined,
        ...style,
      }}
    />
  );

  // 打印态同步隐藏横向快捷操作虚线与折叠短干线，避免纸面残留交互连线
  if (hideInPrint) {
    return (
      <g data-no-print="true" className="print:hidden">
        {edgeElement}
      </g>
    );
  }

  return edgeElement;
};
