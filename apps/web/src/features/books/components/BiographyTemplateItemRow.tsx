import React from 'react';
import { ArrowDown, ArrowUp, GripVertical } from 'lucide-react';
import type { BookBiographyItemConfig } from '@yunpu/shared';
import { BIOGRAPHY_ITEM_META } from '../../lineage/domain/biographyTemplate';

export interface BiographyTemplateItemRowProps {
  roleLabel: string;
  item: BookBiographyItemConfig;
  idx: number;
  totalCount: number;
  isDragging: boolean;
  isDragOver: boolean;
  onDragStart: () => void;
  onDragOver: (e: React.DragEvent<HTMLDivElement>) => void;
  onDragLeave: () => void;
  onDrop: (e: React.DragEvent<HTMLDivElement>) => void;
  onDragEnd: () => void;
  onMove: (fromIdx: number, toIdx: number) => void;
  onPatchItem: (idx: number, patch: Partial<BookBiographyItemConfig>) => void;
}

export const BiographyTemplateItemRow: React.FC<
  BiographyTemplateItemRowProps
> = ({
  roleLabel,
  item,
  idx,
  totalCount,
  isDragging,
  isDragOver,
  onDragStart,
  onDragOver,
  onDragLeave,
  onDrop,
  onDragEnd,
  onMove,
  onPatchItem,
}) => {
  const meta = BIOGRAPHY_ITEM_META[item.key];
  const isDisabled = !item.enabled;

  return (
    <div
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      className={`grid grid-cols-[26px_minmax(0,56px)_minmax(0,1fr)_minmax(0,56px)_44px] items-center gap-1.5 px-2 py-1.5 border-b border-border/50 last:border-b-0 transition-colors ${
        isDragOver
          ? 'bg-primary/[0.08]'
          : isDisabled
            ? 'bg-muted/25 opacity-60'
            : 'bg-card hover:bg-muted/25'
      } ${isDragging ? 'opacity-40' : ''}`}
    >
      {/* 启用/禁用 */}
      <div className="flex items-center justify-center">
        <input
          type="checkbox"
          checked={item.enabled}
          aria-label={`启用${roleLabel}${meta.label}`}
          onChange={(e) => onPatchItem(idx, { enabled: e.target.checked })}
          className="h-3.5 w-3.5 rounded border-border accent-primary cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        />
      </div>

      {/* 前缀 */}
      <input
        type="text"
        maxLength={20}
        value={item.prefix ?? ''}
        aria-label={`${roleLabel}${meta.label}前缀`}
        onChange={(e) =>
          onPatchItem(idx, { prefix: e.target.value.slice(0, 20) })
        }
        className="h-7 w-full min-w-0 px-1.5 rounded border border-border/80 bg-background text-[12px] text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      />

      {/* 内容名 + 拖拽手柄 */}
      <div
        draggable
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        className="min-w-0 flex items-center gap-1 text-[12.5px] cursor-grab select-none"
        title={meta.description}
      >
        <GripVertical
          size={12}
          aria-hidden="true"
          className="text-muted-foreground/45 shrink-0"
        />
        <span
          className={`truncate ${
            isDisabled
              ? 'text-muted-foreground line-through decoration-muted-foreground/40'
              : 'font-medium text-foreground'
          }`}
        >
          {meta.label}
        </span>
      </div>

      {/* 后缀 */}
      <input
        type="text"
        maxLength={20}
        value={item.suffix ?? ''}
        aria-label={`${roleLabel}${meta.label}后缀`}
        onChange={(e) =>
          onPatchItem(idx, { suffix: e.target.value.slice(0, 20) })
        }
        className="h-7 w-full min-w-0 px-1.5 rounded border border-border/80 bg-background text-[12px] text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      />

      {/* 排序：上移 / 下移 */}
      <div className="flex items-center justify-center gap-0.5">
        <button
          type="button"
          disabled={idx === 0}
          aria-label={`上移${roleLabel}${meta.label}`}
          onClick={() => onMove(idx, idx - 1)}
          className="p-1 rounded text-primary/80 hover:text-primary hover:bg-primary/10 disabled:opacity-25 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
        >
          <ArrowUp size={12} aria-hidden="true" />
        </button>
        <button
          type="button"
          disabled={idx === totalCount - 1}
          aria-label={`下移${roleLabel}${meta.label}`}
          onClick={() => onMove(idx, idx + 1)}
          className="p-1 rounded text-primary/80 hover:text-primary hover:bg-primary/10 disabled:opacity-25 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
        >
          <ArrowDown size={12} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
};
