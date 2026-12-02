import React from 'react';
import { BaseEdge, type EdgeProps } from '@xyflow/react';
import type { GenealogyEdgeRelationship } from '../types';

interface GenealogyEdgeData {
  relationship?: GenealogyEdgeRelationship;
  isLineageHighlighted?: boolean;
  isDimmed?: boolean;
}

/**
 * 构建横向大纲树的微圆角折线路径（6px 圆角半径），消除生硬 90° 尖角。
 */
function buildRoundedHorizontalOrthogonalPath(
  sourceX: number,
  sourceY: number,
  targetX: number,
  targetY: number
): string {
  const dy = targetY - sourceY;
  const dx = targetX - sourceX;
  if (Math.abs(dy) < 1) {
    return `M ${sourceX} ${sourceY} L ${targetX} ${targetY}`;
  }
  const r = Math.min(6, Math.abs(dy) / 2, Math.abs(dx) / 2);
  if (r < 1) {
    return `M ${sourceX} ${sourceY} L ${sourceX} ${targetY} L ${targetX} ${targetY}`;
  }
  const yDir = dy > 0 ? 1 : -1;
  const xDir = dx >= 0 ? 1 : -1;
  const cornerY = targetY - yDir * r;
  const cornerX = sourceX + xDir * r;
  return `M ${sourceX} ${sourceY} L ${sourceX} ${cornerY} Q ${sourceX} ${targetY} ${cornerX} ${targetY} L ${targetX} ${targetY}`;
}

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
  const edgeData = data as GenealogyEdgeData | undefined;
  const relationship = edgeData?.relationship || 'bloodline';
  const isLineageHighlighted = Boolean(edgeData?.isLineageHighlighted);
  const isDimmed = Boolean(edgeData?.isDimmed);

  let edgePath: string;
  const isDashedAction = relationship === 'horizontal_action';
  const isHorizontalSpouse = relationship === 'horizontal_spouse';

  if (
    isHorizontalSpouse ||
    relationship === 'horizontal_tree' ||
    isDashedAction
  ) {
    edgePath = buildRoundedHorizontalOrthogonalPath(
      sourceX,
      sourceY,
      targetX,
      targetY
    );
  } else if (relationship === 'marriage') {
    const marriageBarY = sourceY + 20;
    edgePath = [
      `M ${sourceX} ${sourceY}`,
      `L ${sourceX} ${marriageBarY}`,
      `L ${targetX} ${marriageBarY}`,
      `L ${targetX} ${targetY}`,
    ].join(' ');
  } else if (relationship === 'bloodline_stem') {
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
    const dx = targetX - sourceX;
    if (Math.abs(dx) < 1) {
      edgePath = `M ${sourceX} ${sourceY} L ${targetX} ${targetY}`;
    } else {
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

  const isHighlighted = Boolean(selected || isLineageHighlighted);
  const strokeWidth = isHighlighted ? 2.2 : isDashedAction ? 1.5 : 1.5;
  const strokeDasharray = isDashedAction
    ? '4 3'
    : isHorizontalSpouse
      ? '4 3'
      : undefined;
  const opacity = isDimmed
    ? 0.26
    : isDashedAction
      ? 0.72
      : isHorizontalSpouse && !isHighlighted
        ? 0.8
        : undefined;

  const edgeElement = (
    <BaseEdge
      id={id}
      path={edgePath}
      markerEnd={markerEnd}
      className={isDashedAction ? 'print:hidden' : undefined}
      style={{
        strokeWidth,
        stroke: isHighlighted
          ? 'var(--primary)'
          : 'var(--lineage-edge, var(--border-strong))',
        strokeDasharray,
        opacity,
        filter: isHighlighted
          ? 'drop-shadow(0 0 2.5px color-mix(in oklab, var(--primary) 28%, transparent))'
          : undefined,
        transition: 'stroke 150ms ease, opacity 150ms ease, stroke-width 150ms ease',
        ...style,
      }}
    />
  );

  // 打印态同步隐藏横向快捷操作虚线，避免纸面残留指向空白处的连线
  if (isDashedAction) {
    return (
      <g data-no-print="true" className="print:hidden">
        {edgeElement}
      </g>
    );
  }

  return edgeElement;
};
