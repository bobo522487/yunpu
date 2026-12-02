import React from 'react';
import { BaseEdge, type EdgeProps } from '@xyflow/react';
import type { GenealogyEdgeRelationship } from '../types';

interface GenealogyEdgeData {
  relationship?: GenealogyEdgeRelationship;
  busOffsetY?: number;
  isLineageHighlighted?: boolean;
  isDimmed?: boolean;
}

const CORNER_RADIUS = 6;
const DEFAULT_VERTICAL_BUS_OFFSET_Y = 56;
const MARRIAGE_BAR_OFFSET_Y = 24;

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
  const r = Math.min(CORNER_RADIUS, Math.abs(dy) / 2, Math.abs(dx) / 2);
  if (r < 1) {
    return `M ${sourceX} ${sourceY} L ${sourceX} ${targetY} L ${targetX} ${targetY}`;
  }
  const yDir = dy > 0 ? 1 : -1;
  const xDir = dx >= 0 ? 1 : -1;
  const cornerY = targetY - yDir * r;
  const cornerX = sourceX + xDir * r;
  return `M ${sourceX} ${sourceY} L ${sourceX} ${cornerY} Q ${sourceX} ${targetY} ${cornerX} ${targetY} L ${targetX} ${targetY}`;
}

/**
 * 构建竖向谱系图「父/配偶 → 子女」单条连续微圆角折线路径：
 * 彻底消除中间 UnionNode 拼接断口，并按 busOffsetY 为不同配偶分层错开水平总线，防止多配偶连线重叠。
 */
function buildRoundedVerticalBusPath(
  sourceX: number,
  sourceY: number,
  targetX: number,
  targetY: number,
  busOffsetY: number
): string {
  const dx = targetX - sourceX;
  if (Math.abs(dx) < 1) {
    return `M ${sourceX} ${sourceY} L ${targetX} ${targetY}`;
  }
  const dy = targetY - sourceY;
  const clampedOffset = Math.max(16, Math.min(busOffsetY, Math.max(16, dy - 16)));
  const busY = sourceY + clampedOffset;
  const r = Math.min(
    CORNER_RADIUS,
    Math.abs(dx) / 2,
    Math.abs(busY - sourceY) / 2,
    Math.abs(targetY - busY) / 2
  );
  if (r < 1) {
    return `M ${sourceX} ${sourceY} L ${sourceX} ${busY} L ${targetX} ${busY} L ${targetX} ${targetY}`;
  }
  const xDir = dx > 0 ? 1 : -1;
  return [
    `M ${sourceX} ${sourceY}`,
    `L ${sourceX} ${busY - r}`,
    `Q ${sourceX} ${busY} ${sourceX + xDir * r} ${busY}`,
    `L ${targetX - xDir * r} ${busY}`,
    `Q ${targetX} ${busY} ${targetX} ${busY + r}`,
    `L ${targetX} ${targetY}`,
  ].join(' ');
}

/**
 * 构建竖向谱系图「父 → 配偶」底部微圆角 U 型婚姻连线（走在卡片下方 24px 处，与下方子女总线严格分层）。
 */
function buildRoundedMarriageBracketPath(
  sourceX: number,
  sourceY: number,
  targetX: number,
  targetY: number
): string {
  const dx = targetX - sourceX;
  const barY = Math.max(sourceY, targetY) + MARRIAGE_BAR_OFFSET_Y;
  const r = Math.min(
    CORNER_RADIUS,
    Math.abs(dx) / 2,
    MARRIAGE_BAR_OFFSET_Y / 2
  );
  if (Math.abs(dx) < 1 || r < 1) {
    return `M ${sourceX} ${sourceY} L ${sourceX} ${barY} L ${targetX} ${barY} L ${targetX} ${targetY}`;
  }
  const xDir = dx > 0 ? 1 : -1;
  return [
    `M ${sourceX} ${sourceY}`,
    `L ${sourceX} ${barY - r}`,
    `Q ${sourceX} ${barY} ${sourceX + xDir * r} ${barY}`,
    `L ${targetX - xDir * r} ${barY}`,
    `Q ${targetX} ${barY} ${targetX} ${barY - r}`,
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
    edgePath = buildRoundedHorizontalOrthogonalPath(
      sourceX,
      sourceY,
      targetX,
      targetY
    );
  } else if (relationship === 'marriage') {
    edgePath = buildRoundedMarriageBracketPath(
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
    edgePath = buildRoundedVerticalBusPath(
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
