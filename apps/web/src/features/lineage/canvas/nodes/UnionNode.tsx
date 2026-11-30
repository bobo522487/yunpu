import React, { memo } from 'react'
import { Handle, Position, type NodeProps } from '@xyflow/react'
import { type UnionFlowNode } from '../types'

export const UnionNode: React.FC<NodeProps<UnionFlowNode>> = memo(
  ({ data }) => {
    const {
      parentId,
      parentName,
      spouseName,
      hasChildren = false,
      isCollapsed = false,
      childrenCount = 0,
      onToggleCollapse,
    } = data

    const coupleLabel =
      parentName && spouseName
        ? `${parentName}和${spouseName}`
        : parentName || spouseName || '该成员'

    const actionLabel = isCollapsed
      ? `显示${coupleLabel}的子女`
      : `隐藏${coupleLabel}的子女`

    return (
      <div
        className='relative flex h-8 w-8 items-center justify-center'
        title={spouseName ? `联姻：${spouseName}` : undefined}
      >
        <Handle
          type='target'
          position={Position.Top}
          id='union-top'
          style={{
            top: 0,
            left: '50%',
            transform: 'translate(-50%, -50%)',
          }}
          className='pointer-events-none !h-1 !min-h-0 !w-1 !min-w-0 !opacity-0'
        />

        {hasChildren ? (
          <button
            type='button'
            data-testid={`expand-down-arrow-${parentId}`}
            onMouseDown={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation()
              onToggleCollapse?.(parentId)
            }}
            aria-expanded={!isCollapsed}
            aria-label={actionLabel}
            title={`${actionLabel} (${childrenCount}人)`}
            className='nodrag nopan nowheel pointer-events-auto relative z-10 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-[var(--border-strong)] bg-card text-primary shadow-[var(--shadow-card)] transition-all duration-150 outline-none hover:bg-[var(--surface-hover)] focus-visible:shadow-[var(--shadow-focus-halo)] focus-visible:ring-2 focus-visible:ring-ring active:scale-95 active:bg-[var(--surface-active)]'
          >
            <svg
              aria-hidden='true'
              viewBox='0 0 24 24'
              width='20'
              height='20'
              fill='currentColor'
              role='presentation'
              className={`transition-transform duration-150 ${
                isCollapsed ? 'rotate-90' : '-rotate-90'
              }`}
            >
              <path d='M9.4 17.17 14.68 12 9.4 6.83l1.4-1.43 6.73 6.6-6.73 6.6zM6.47 12' />
            </svg>
          </button>
        ) : (
          <span className='pointer-events-none h-2 w-2 rounded-full bg-lineage-edge' />
        )}

        <Handle
          type='source'
          position={Position.Bottom}
          id='union-children-out'
          style={{
            top: '50%',
            bottom: 'auto',
            left: '50%',
            transform: 'translate(-50%, -50%)',
          }}
          className='pointer-events-none !h-1 !min-h-0 !w-1 !min-w-0 !opacity-0'
        />
      </div>
    )
  }
)

UnionNode.displayName = 'UnionNode'
