import React from 'react';
import { useImeInputProps } from '@/lib/ime';
import {
  ArrowDown,
  ArrowUp,
  ListTree,
  Pencil,
  Trash2,
} from 'lucide-react';

export interface InlineEditableTextProps {
  value: string;
  placeholder?: string;
  onCommit: (nextValue: string) => void;
}

export const InlineEditableText: React.FC<InlineEditableTextProps> = ({
  value,
  placeholder = '点击设置',
  onCommit,
}) => {
  const [editing, setEditing] = React.useState(false);
  const [draft, setDraft] = React.useState(value);

  const startEdit = () => {
    setDraft(value);
    setEditing(true);
  };

  const commit = (raw = draft) => {
    const trimmed = raw.trim();
    if (trimmed && trimmed !== value) {
      onCommit(trimmed);
    }
    setEditing(false);
  };

  const imeProps = useImeInputProps<HTMLInputElement>({
    value: draft,
    onChange: (e) => setDraft(e.target.value),
    onBlur: (e) => commit(e.currentTarget.value),
    onKeyDown: (e) => {
      if (e.key === 'Enter') commit(e.currentTarget.value);
      if (e.key === 'Escape') setEditing(false);
    },
  });

  if (editing) {
    return (
      <input
        type="text"
        autoFocus
        {...imeProps}
        className="yp-touch-target h-6 px-1.5 rounded border border-primary bg-background text-[13px] text-foreground focus:outline-none min-w-[120px] max-w-[260px]"
      />
    );
  }

  return (
    <button
      type="button"
      onClick={startEdit}
      className="inline-flex items-center gap-1 text-[13px] font-medium text-foreground hover:text-primary transition-colors cursor-pointer text-left truncate max-w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
      title="点击修改"
    >
      <span className="truncate">{value || placeholder}</span>
      <Pencil
        size={12}
        className="text-muted-foreground/70 group-hover/edit:text-primary shrink-0"
      />
    </button>
  );
};

export function formatPageRange(range?: {
  start: number;
  end: number;
}): string | null {
  if (!range) return null;
  if (range.start === range.end) return `P.${range.start}`;
  return `P.${range.start}–${range.end}`;
}

export const CatalogPageBadge: React.FC<{
  nodeId: string;
  pageRanges: Record<string, { start: number; end: number }>;
}> = ({ nodeId, pageRanges }) => {
  const label = formatPageRange(pageRanges[nodeId]);
  if (!label) return null;
  return (
    <span
      title="实时编译页码区间"
      className="px-1.5 py-0.5 rounded bg-muted/80 text-[12px] font-mono text-muted-foreground tabular-nums shrink-0"
    >
      {label}
    </span>
  );
};

export const CatalogTocToggle: React.FC<{
  inToc: boolean;
  onToggle: () => void;
  disabled?: boolean;
}> = ({ inToc, onToggle, disabled }) => (
  <button
    type="button"
    disabled={disabled}
    onClick={onToggle}
    title={inToc ? '已计入总目（点击排除）' : '未计入总目（点击加入总目）'}
    aria-label={inToc ? '取消计入总目' : '计入总目'}
    aria-pressed={inToc}
    className={`yp-touch-target px-1.5 h-6 rounded text-[12px] inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0 disabled:opacity-35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
      inToc
        ? 'bg-primary/10 text-primary hover:bg-primary/15'
        : 'text-muted-foreground hover:text-foreground hover:bg-background'
    }`}
  >
    <ListTree size={11} />
    <span className="hidden sm:inline">{inToc ? '进总目' : '不进目'}</span>
  </button>
);

export interface CatalogItemActionsProps {
  index: number;
  total: number;
  moveUpLabel: string;
  moveDownLabel: string;
  deleteLabel: string;
  deleteTitle: string;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onDelete: () => void;
  extra?: React.ReactNode;
}

export const CatalogItemActions: React.FC<CatalogItemActionsProps> = ({
  index,
  total,
  moveUpLabel,
  moveDownLabel,
  deleteLabel,
  deleteTitle,
  onMoveUp,
  onMoveDown,
  onDelete,
  extra,
}) => (
  <div className="flex items-center gap-0.5 shrink-0 opacity-100">
    {extra}
    <button
      type="button"
      disabled={index === 0}
      onClick={onMoveUp}
      title="上移"
      aria-label={moveUpLabel}
      className="yp-touch-target w-6 h-6 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-background disabled:opacity-30 disabled:pointer-events-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <ArrowUp size={13} />
    </button>
    <button
      type="button"
      disabled={index === total - 1}
      onClick={onMoveDown}
      title="下移"
      aria-label={moveDownLabel}
      className="yp-touch-target w-6 h-6 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-background disabled:opacity-30 disabled:pointer-events-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <ArrowDown size={13} />
    </button>
    <button
      type="button"
      onClick={onDelete}
      title={deleteTitle}
      aria-label={deleteLabel}
      className="yp-touch-target w-6 h-6 rounded-md flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Trash2 size={13} />
    </button>
  </div>
);
