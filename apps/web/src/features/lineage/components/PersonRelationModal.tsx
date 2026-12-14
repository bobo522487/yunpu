import React, { useEffect, useId, useState } from 'react';
import { ArrowUpRight, Trash2 } from 'lucide-react';
import {
  LINEAGE_PARENT_RELATION_KINDS,
  type ApiRelationKind,
  type PersonAggregateRelationUpdateInput,
} from '@yunpu/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalShell,
} from '@/components/ui/modal';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '../../../lib/utils';
import type { FamilyMemberDisplayItem } from '../domain/personFamilyModel';

export interface RelationEditContext {
  targetItem: FamilyMemberDisplayItem;
  focusDisplayName: string;
}

interface PersonRelationModalProps {
  context: RelationEditContext | null;
  errorMessage?: string | null;
  onClose: () => void;
  onNavigateToPerson?: (personId: string) => void;
  onSave: (
    patch: PersonAggregateRelationUpdateInput,
  ) => Promise<boolean> | boolean | void;
  onDelete: (relationId: string) => Promise<boolean> | boolean | void;
}

const SPOUSE_KIND_OPTIONS: ReadonlyArray<{
  value: ApiRelationKind;
  label: string;
}> = [
  { value: 'spouse', label: '配偶' },
  { value: 'partner', label: '伴侣' },
];

const PARENT_CHILD_KIND_OPTIONS: ReadonlyArray<{
  value: ApiRelationKind;
  label: string;
}> = [
  { value: 'biological_parent', label: '亲生' },
  { value: 'adoptive_parent', label: '收养' },
  { value: 'ritual_heir', label: '过继' },
  { value: 'step_parent', label: '继父母' },
  { value: 'foster_parent', label: '抚养' },
];

const ROLE_TITLES: Record<'spouse' | 'parent' | 'child', string> = {
  spouse: '配偶关系',
  parent: '父母关系',
  child: '子女关系',
};

/**
 * 人物关系编辑弹窗（ADR-0087）：
 * 点击 [家庭] 段落中的配偶 / 父母 / 子女卡片时打开，支持平铺修改关系类型、主脉标记、排序、备注或解除关系，
 * 并附带轻量「查看此人详情」跳转入口。
 */
export const PersonRelationModal: React.FC<PersonRelationModalProps> = ({
  context,
  errorMessage = null,
  onClose,
  onNavigateToPerson,
  onSave,
  onDelete,
}) => {
  const titleId = useId();
  const sortOrderInputId = useId();
  const noteInputId = useId();

  const [kind, setKind] = useState<ApiRelationKind>('biological_parent');
  const [isPrimary, setIsPrimary] = useState(false);
  const [sortOrderText, setSortOrderText] = useState('');
  const [note, setNote] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saving, setSaving] = useState(false);

  const meta = context?.targetItem.relationMeta ?? null;

  useEffect(() => {
    if (!context || !meta) return;
    setKind(meta.kind);
    setIsPrimary(meta.isPrimary);
    setSortOrderText(meta.sortOrder !== null ? String(meta.sortOrder) : '');
    setNote(meta.note ?? '');
    setConfirmDelete(false);
    setSaving(false);
  }, [context, meta]);

  if (!context || !meta) return null;

  const isParentChild = meta.role === 'parent' || meta.role === 'child';
  const kindOptions = isParentChild
    ? PARENT_CHILD_KIND_OPTIONS
    : SPOUSE_KIND_OPTIONS;
  const canBePrimary =
    isParentChild &&
    (LINEAGE_PARENT_RELATION_KINDS as readonly string[]).includes(kind);

  const handleKindChange = (nextKind: ApiRelationKind) => {
    setKind(nextKind);
    if (
      !(LINEAGE_PARENT_RELATION_KINDS as readonly string[]).includes(nextKind)
    ) {
      setIsPrimary(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    const patch: PersonAggregateRelationUpdateInput = {
      id: meta.relationId,
    };

    if (kind !== meta.kind) {
      patch.kind = kind;
    }
    if (isParentChild && canBePrimary && isPrimary !== meta.isPrimary) {
      patch.isPrimary = isPrimary;
    } else if (isParentChild && !canBePrimary && meta.isPrimary) {
      patch.isPrimary = false;
    }

    const trimmedSort = sortOrderText.trim();
    const parsedSort =
      trimmedSort === '' ? null : Number.parseInt(trimmedSort, 10);
    if (
      trimmedSort === '' &&
      meta.sortOrder !== null
    ) {
      patch.sortOrder = null;
    } else if (
      parsedSort !== null &&
      !Number.isNaN(parsedSort) &&
      parsedSort !== meta.sortOrder
    ) {
      patch.sortOrder = parsedSort;
    }

    const trimmedNote = note.trim();
    if (trimmedNote !== (meta.note ?? '')) {
      patch.note = trimmedNote || null;
    }

    if (Object.keys(patch).length <= 1) {
      onClose();
      return;
    }

    setSaving(true);
    try {
      const ok = await onSave(patch);
      if (ok !== false) {
        onClose();
      }
    } catch {
      // Error state is handled by caller
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const ok = await onDelete(meta.relationId);
      if (ok !== false) {
        onClose();
      }
    } catch {
      // Error state is handled by caller
    } finally {
      setSaving(false);
    }
  };

  const labelClass = 'block text-[13px] font-medium text-foreground/90 mb-2';

  return (
    <ModalShell
      open={Boolean(context)}
      onClose={onClose}
      size="lg"
      zIndexClass="z-[96]"
      ariaLabelledBy={titleId}
    >
      <ModalHeader
        titleId={titleId}
        title={`编辑${ROLE_TITLES[meta.role]}`}
        onClose={onClose}
      />

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="flex flex-col flex-1 min-h-0 overflow-hidden"
        noValidate
      >
        <ModalBody className="space-y-5">
          {/* 关系对象提示 + 轻量跳转入口 */}
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-border/60">
            <div className="text-[14px] text-foreground min-w-0 truncate">
              <span className="font-medium">{context.focusDisplayName}</span>
              <span className="mx-2 text-muted-foreground">↔</span>
              <span className="font-medium">
                {context.targetItem.displayName}
              </span>
            </div>
            {onNavigateToPerson && (
              <button
                type="button"
                onClick={() => {
                  const targetId = context.targetItem.personId;
                  onClose();
                  onNavigateToPerson(targetId);
                }}
                className="shrink-0 inline-flex items-center gap-1 text-[13px] font-medium text-primary hover:underline underline-offset-2 cursor-pointer"
              >
                <span>查看此人详情</span>
                <ArrowUpRight size={14} aria-hidden="true" />
              </button>
            )}
          </div>

          {/* 关系类型：一级平铺 */}
          <div>
            <span className={labelClass}>关系类型</span>
            <div
              role="radiogroup"
              aria-label="关系类型"
              className="flex flex-wrap gap-2"
            >
              {kindOptions.map((opt) => {
                const selected = kind === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => handleKindChange(opt.value)}
                    className={cn(
                      'px-3.5 py-1.5 rounded-md border text-[13px] font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      selected
                        ? 'border-primary bg-primary/10 text-primary'
                        : 'border-border bg-card text-foreground hover:bg-[var(--surface-hover)] hover:border-[var(--border-strong)]',
                    )}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 亲子关系：主脉关系开关 */}
          {canBePrimary && (
            <label className="flex items-start gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={isPrimary}
                onChange={(e) => setIsPrimary(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-border accent-primary cursor-pointer"
              />
              <span className="text-[13px] leading-5">
                <span className="font-medium text-foreground">
                  设为主脉关系
                </span>
                <span className="block text-[12px] text-muted-foreground">
                  决定谱系图中的主线归属与世次计算路径
                </span>
              </span>
            </label>
          )}

          {/* 排序与备注 */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-1">
              <label htmlFor={sortOrderInputId} className={labelClass}>
                排序（选填）
              </label>
              <Input
                id={sortOrderInputId}
                type="number"
                inputMode="numeric"
                min={0}
                max={9999}
                placeholder="如：1、2"
                value={sortOrderText}
                onChange={(e) => setSortOrderText(e.target.value)}
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor={noteInputId} className={labelClass}>
                备注（选填）
              </label>
              <Textarea
                id={noteInputId}
                rows={2}
                maxLength={500}
                placeholder="补充过继、继室、婚配等说明"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </div>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="rounded-md bg-destructive/10 px-3 py-2 text-[13px] text-destructive"
            >
              {errorMessage}
            </div>
          )}
        </ModalBody>

        <ModalFooter className="flex items-center justify-between gap-2">
          <div>
            {confirmDelete ? (
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={saving}
                  onClick={() => void handleDelete()}
                >
                  确认解除
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={saving}
                  onClick={() => setConfirmDelete(false)}
                >
                  取消
                </Button>
              </div>
            ) : (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={saving}
                onClick={() => setConfirmDelete(true)}
                className="text-destructive hover:text-destructive hover:bg-destructive/10"
              >
                <Trash2 size={14} className="mr-1" aria-hidden="true" />
                <span>解除关系</span>
              </Button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={saving}
            >
              取消
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? '保存中…' : '保存'}
            </Button>
          </div>
        </ModalFooter>
      </form>
    </ModalShell>
  );
};
