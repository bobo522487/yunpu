import React, { useId, useMemo, useState } from 'react';
import { resolveSiblingRankMap } from '@yunpu/genealogy-core';
import { ArrowDown, ArrowUp, GripVertical } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalShell,
} from '@/components/ui/modal';
import { cn } from '../../../lib/utils';
import type { FamilyTableRow } from '../domain/personFamilyModel';
import { PersonAvatarPortrait } from './PersonAvatarPortrait';

export interface ChildrenRankModalProps {
  open: boolean;
  parentName: string;
  childrenRows: readonly FamilyTableRow[];
  relationTitlesByPersonId?: ReadonlyMap<string, string | null | undefined>;
  errorMessage?: string | null;
  onClose: () => void;
  onSave: (childIds: string[]) => Promise<boolean> | boolean | void;
}

function reorderList<T>(items: readonly T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) {
    return [...items];
  }
  const next = [...items];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

interface ChildrenRankFormProps {
  childrenRows: readonly FamilyTableRow[];
  relationTitlesByPersonId?: ReadonlyMap<string, string | null | undefined>;
  errorMessage: string | null;
  onClose: () => void;
  onSave: (childIds: string[]) => Promise<boolean> | boolean | void;
}

const ChildrenRankForm: React.FC<ChildrenRankFormProps> = ({
  childrenRows,
  relationTitlesByPersonId,
  errorMessage,
  onClose,
  onSave,
}) => {
  const [orderedRows, setOrderedRows] = useState<FamilyTableRow[]>(() => [
    ...childrenRows,
  ]);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  const previewRankMap = useMemo(
    () =>
      resolveSiblingRankMap(
        orderedRows.map((row) => ({
          id: row.personId,
          sex:
            row.gender === 'male'
              ? 'male'
              : row.gender === 'female'
                ? 'female'
                : 'unknown',
          relationTitle: relationTitlesByPersonId?.get(row.personId) ?? null,
        })),
      ),
    [orderedRows, relationTitlesByPersonId],
  );

  const handleMove = (from: number, to: number) => {
    setOrderedRows((prev) => reorderList(prev, from, to));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || orderedRows.length < 2) return;
    setSaving(true);
    try {
      const result = await onSave(orderedRows.map((r) => r.personId));
      if (result !== false) {
        onClose();
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="flex-1 flex flex-col min-h-0 overflow-hidden"
      noValidate
    >
      <ModalBody className="space-y-3">
        <p className="text-[12.5px] text-muted-foreground leading-relaxed">
          拖拽条目或点击上下按钮调整长幼次序。保存后将同步更新儿女与兄妹排行、共同父母名下顺序及谱系树排布。
        </p>

        {errorMessage && (
          <div
            role="alert"
            className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-[12.5px] text-destructive"
          >
            {errorMessage}
          </div>
        )}

        <ul
          data-testid="children-rank-reorder-list"
          className="divide-y divide-border/50 rounded-lg border border-border/70 bg-card overflow-hidden"
        >
          {orderedRows.map((row, index) => {
            const previewRank = previewRankMap.get(row.personId) ?? '';
            const isDragging = dragIndex === index;
            const isDropTarget =
              overIndex === index && dragIndex !== null && dragIndex !== index;

            return (
              <li
                key={row.personId}
                draggable={!saving}
                data-testid={`children-rank-item-${row.personId}`}
                onDragStart={(e) => {
                  setDragIndex(index);
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', row.personId);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (overIndex !== index) {
                    setOverIndex(index);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragIndex !== null && dragIndex !== index) {
                    handleMove(dragIndex, index);
                  }
                  setDragIndex(null);
                  setOverIndex(null);
                }}
                onDragEnd={() => {
                  setDragIndex(null);
                  setOverIndex(null);
                }}
                className={cn(
                  'flex items-center gap-2.5 px-3 py-2.5 select-none transition-colors',
                  !saving && 'cursor-grab active:cursor-grabbing',
                  isDragging && 'opacity-45 bg-muted/40',
                  isDropTarget && 'bg-primary/5 ring-1 ring-inset ring-primary/40',
                )}
              >
                <GripVertical
                  size={15}
                  aria-hidden="true"
                  className="text-muted-foreground/60 shrink-0"
                />

                <PersonAvatarPortrait
                  avatarUrl={row.avatarUrl}
                  displayName={row.displayName}
                  gender={row.gender}
                  sizeClass="w-8 h-8"
                  textClass="text-[12px]"
                />

                <div className="min-w-0 flex-1">
                  <div className="truncate text-[14px] font-medium text-foreground leading-snug">
                    {row.displayName}
                  </div>
                  {row.lifespan && (
                    <div className="truncate text-[11.5px] text-muted-foreground tabular-nums">
                      {row.lifespan}
                    </div>
                  )}
                </div>

                <span
                  data-testid={`children-rank-preview-${row.personId}`}
                  className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[12px] font-medium text-foreground/85 tabular-nums"
                >
                  {previewRank}
                </span>

                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    disabled={saving || index === 0}
                    aria-label={`上移${row.displayName}`}
                    data-testid={`children-rank-up-${row.personId}`}
                    onClick={() => handleMove(index, index - 1)}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-[var(--surface-hover)] hover:text-foreground disabled:opacity-30 disabled:pointer-events-none cursor-pointer transition-colors"
                  >
                    <ArrowUp size={14} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={saving || index === orderedRows.length - 1}
                    aria-label={`下移${row.displayName}`}
                    data-testid={`children-rank-down-${row.personId}`}
                    onClick={() => handleMove(index, index + 1)}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-[var(--surface-hover)] hover:text-foreground disabled:opacity-30 disabled:pointer-events-none cursor-pointer transition-colors"
                  >
                    <ArrowDown size={14} aria-hidden="true" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </ModalBody>

      <ModalFooter>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={saving}
          onClick={onClose}
        >
          取消
        </Button>
        <Button
          type="submit"
          size="sm"
          disabled={saving || orderedRows.length < 2}
          data-testid="children-rank-save-btn"
        >
          {saving ? '保存中…' : '保存排行'}
        </Button>
      </ModalFooter>
    </form>
  );
};

/**
 * 调整儿女排行轻量弹窗：
 * 支持拖拽与上移/下移按钮重排，实时预览重排后的排行（长子/次子/长女…），
 * 保存后原子写入亲子关系 sort_order 并同步共同父母、兄妹列表与谱系树顺序。
 */
export const ChildrenRankModal: React.FC<ChildrenRankModalProps> = ({
  open,
  parentName,
  childrenRows,
  relationTitlesByPersonId,
  errorMessage = null,
  onClose,
  onSave,
}) => {
  const titleId = useId();
  const rowsKey = childrenRows.map((r) => r.personId).join(',');

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      size="md"
      zIndexClass="z-[96]"
      ariaLabelledBy={titleId}
    >
      <ModalHeader
        titleId={titleId}
        title={`调整${parentName ? `${parentName}的` : ''}儿女排行`}
        onClose={onClose}
      />

      {open && (
        <ChildrenRankForm
          key={rowsKey}
          childrenRows={childrenRows}
          relationTitlesByPersonId={relationTitlesByPersonId}
          errorMessage={errorMessage}
          onClose={onClose}
          onSave={onSave}
        />
      )}
    </ModalShell>
  );
};
