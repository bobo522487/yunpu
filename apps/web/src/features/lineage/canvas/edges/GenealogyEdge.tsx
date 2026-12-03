import React from 'react';
import { BaseEdge, type EdgeProps } from '@xyflow/react';
import type { GenealogyEdgeRelationship } from '../types';

interface GenealogyEdgeData {
  relationship?: GenealogyEdgeRelationship;
  busOffsetY?: number;
  isLineageHighlighted?: boolean;
  isDimmed?: boolean;
}

const DEFAULT_VERTICAL_BUS_OFFSET_Y = 56;
const MARRIAGE_BAR_OFFSET_Y = 24;

/**
 * 构建横向大纲树的标准 90° 直角折线路径（0px 圆角，干练清晰）。
 */
function buildHorizontalOrthogonalPath(
  sourceX: number,
  sourceY: number,
  targetX: number,
  targetY: number
): string {
  if (Math.abs(targetY - sourceY) < 1) {
    return `M ${sourceX} ${sourceY} L ${targetX} ${targetY}`;
  }
  return `M ${sourceX} ${sourceY} L ${sourceX} ${targetY} L ${targetX} ${targetY}`;
}

/**
 * 构建竖向谱系图「父/配偶 → 子女」单条连续 90° 直角折线路径：
 * 彻底消除中间 UnionNode 拼接断口，并按 busOffsetY 为不同配偶分层错开水平总线，防止多配偶连线重叠。
 */
function buildVerticalBusPath(
  sourceX: number,
  sourceY: number,
  targetX: number,
  targetY: number,
  busOffsetY: number
): string {
  if (Math.abs(targetX - sourceX) < 1) {
    return `M ${sourceX} ${sourceY} L ${targetX} ${targetY}`;
  }
  const dy = targetY - sourceY;
  const clampedOffset = Math.max(16, Math.min(busOffsetY, Math.max(16, dy - 16)));
  const busY = sourceY + clampedOffset;
  return [
    `M ${sourceX} ${sourceY}`,
    `L ${sourceX} ${busY}`,
    `L ${targetX} ${busY}`,
    `L ${targetX} ${targetY}`,
  ].join(' ');
}

/**
 * 构建竖向谱系图「父 → 配偶」底部 90° 直角 U 型婚姻连线（走在卡片下方 24px 处，与下方子女总线严格分层）。
 */
function buildMarriageBracketPath(
  sourceX: number,
  sourceY: number,
  targetX: number,
  targetY: number
): string {
  const barY = Math.max(sourceY, targetY) + MARRIAGE_BAR_OFFSET_Y;
  return [
    `M ${sourceX} ${sourceY}`,
    `L ${sourceX} ${barY}`,
    `L ${targetX} ${barY}`,
    `L ${targetX} ${targetY}`,
  ].join(' ');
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
    edgePath = buildHorizontalOrthogonalPath(
      sourceX,
      sourceY,
      targetX,
      targetY
    );
  } else if (relationship === 'marriage') {
    edgePath = buildMarriageBracketPath(
      sourceX,
      sourceY,
      targetX,
      targetY
    );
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
    edgePath = buildVerticalBusPath(
      sourceX,
      sourceY,
      targetX,
      targetY,
      edgeData?.busOffsetY ?? DEFAULT_VERTICAL_BUS_OFFSET_Y
    );
  }

  const isHighlighted = Boolean(selected || isLineageHighlighted);
  const strokeWidth = isHighlighted ? 2.2 : 1.5;
  const strokeDasharray = isDashedAction ? '4 3' : undefined;
  const opacity = isDimmed ? 0.26 : isDashedAction ? 0.72 : undefined;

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
