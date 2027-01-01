import React, { useState } from 'react';
import { Pencil } from 'lucide-react';
import { cn } from '../../../lib/utils';
import {
  PARENT_CHILD_RELATION_OPTIONS,
  type FamilyTableRow,
  type ParentChildRelationKind,
  type PersonFamilyModel,
} from '../domain/personFamilyModel';

export interface PersonFamilySectionProps {
  model: PersonFamilyModel;
  readOnly?: boolean;
  onUpdateRelationKind?: (
    relationId: string,
    kind: ParentChildRelationKind,
    toRoleLabel: string,
  ) => Promise<boolean> | void;
}

interface RelationKindCellProps {
  row: FamilyTableRow;
  readOnly: boolean;
  onUpdateRelationKind?: (
    relationId: string,
    kind: ParentChildRelationKind,
    toRoleLabel: string,
  ) => Promise<boolean> | void;
}

/**
 * 右侧关系位（ADR-0087 / ADR-0091）：
 * - 全部分组平时统一为无边框纯文本；
 * - 仅编辑态下「父母」与「儿女」在悬停或键盘聚焦时整行浮出微底色并显示编辑铅笔，点击铅笔或关系词进入行内 13 项选择器，点选即保存、Esc 取消；
 * - 「兄妹」右侧留空，「配偶」（结婚/离婚）及只读态全部行均为静态纯文本。
 */
const RelationKindCell: React.FC<RelationKindCellProps> = ({
  row,
  readOnly,
  onUpdateRelationKind,
}) => {
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const editable = row.editableRelation;

  if (readOnly || !editable || !onUpdateRelationKind) {
    if (!row.relationLabel) return null;
    return (
      <span
        data-testid={`family-relation-readonly-${row.personId}`}
        className="text-[12px] text-[#6A7184] dark:text-muted-foreground shrink-0 whitespace-nowrap"
      >
        {row.relationLabel}
      </span>
    );
  }

  const handleSelectChange = async (
    e: React.ChangeEvent<HTMLSelectElement>,
  ) => {
    const nextLabel = e.target.value;
    const option = PARENT_CHILD_RELATION_OPTIONS.find(
      (opt) => opt.label === nextLabel,
    );
    if (!option || saving) return;
    if (option.label === editable.toRoleLabel && option.kind === editable.kind) {
      setEditing(false);
      return;
    }
    setSaving(true);
    try {
      const result = await onUpdateRelationKind(
        editable.relationId,
        option.kind,
        option.label,
      );
      if (result !== false) {
        setEditing(false);
      }
    } finally {
      setSaving(false);
    }
  };

  if (editing) {
    return (
      <select
        autoFocus
        disabled={saving}
        value={editable.toRoleLabel}
        data-testid={`family-relation-select-${row.personId}`}
        aria-label={`修改与${row.displayName}的关系类型`}
        onChange={(e) => void handleSelectChange(e)}
        onBlur={() => {
          if (!saving) setEditing(false);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            setEditing(false);
          }
        }}
        className="h-6 rounded-md border border-primary/50 bg-card px-1.5 text-[12px] text-foreground shrink-0 cursor-pointer disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-ring"
      >
        {PARENT_CHILD_RELATION_OPTIONS.map((opt) => (
          <option key={opt.label} value={opt.label}>
            {opt.label}
          </option>
        ))}
      </select>
    );
  }

  return (
    <div className="relative flex items-center gap-0.5 shrink-0">
      <button
        type="button"
        data-testid={`family-relation-edit-${row.personId}`}
        aria-label={`编辑与${row.displayName}的关系类型`}
        onClick={() => setEditing(true)}
        className="inline-flex items-center justify-center min-w-[28px] min-h-[28px] -my-1 sm:my-0 sm:absolute sm:right-full sm:top-1/2 sm:-translate-y-1/2 sm:min-w-[24px] sm:min-h-[24px] sm:mr-0.5 rounded-md bg-card/90 text-muted-foreground hover:text-primary hover:bg-[var(--surface-hover)] opacity-45 sm:opacity-0 sm:pointer-events-none sm:group-hover:opacity-100 sm:group-hover:pointer-events-auto sm:group-focus-within:opacity-100 sm:group-focus-within:pointer-events-auto focus-visible:opacity-100 focus-visible:pointer-events-auto transition-opacity cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Pencil size={12} aria-hidden="true" />
      </button>
      <button
        type="button"
        data-testid={`family-relation-text-${row.personId}`}
        onClick={() => setEditing(true)}
        className="text-[12px] text-[#6A7184] dark:text-muted-foreground group-hover:text-foreground transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
      >
        {row.relationLabel}
      </button>
    </div>
  );
};

interface FamilyGroupSpec {
  key: 'parents' | 'siblings' | 'spouses' | 'children';
  rows: FamilyTableRow[];
}

/**
 * 人物详情「家庭成员」紧凑默认展开列表：
 * - 去除分组标题与 32px 头像，按「父母 → 兄妹 → 配偶 → 儿女」自然顺序排列，非空组间以 1px 浅分割线区隔；
 * - 统一 4 列紧凑行（关系 44px | 姓名 flex-1 | 生卒/婚年 tabular-nums | 右侧关系词），单行高约 30px；
 * - 编辑态下「父母」与「儿女」右侧均支持行内 13 项亲子关系编辑；「兄妹」右侧留空；「配偶」右侧为「结婚 / 离婚」；所有姓名不跳转切人。
 */
export const PersonFamilySection: React.FC<PersonFamilySectionProps> = ({
  model,
  readOnly = false,
  onUpdateRelationKind,
}) => {
  const allGroups: FamilyGroupSpec[] = [
    { key: 'parents', rows: model.parents },
    { key: 'siblings', rows: model.siblings },
    { key: 'spouses', rows: model.spouses },
    { key: 'children', rows: model.children },
  ];
  const groups = allGroups.filter((g) => g.rows.length > 0);

  if (groups.length === 0) {
    return (
      <p
        data-testid="family-empty-state"
        className="text-[13px] text-muted-foreground"
      >
        暂无家庭成员
      </p>
    );
  }

  return (
    <div
      data-testid="person-family-list"
      className="divide-y divide-[#E7E7E9]/75 dark:divide-border/60"
    >
      {groups.map((group) => (
        <div
          key={group.key}
          data-testid={`family-group-${group.key}`}
          className="py-1 first:pt-0 last:pb-0 min-w-0"
        >
          <ul>
            {group.rows.map((row) => {
              const isEditableRow =
                !readOnly &&
                Boolean(row.editableRelation) &&
                Boolean(onUpdateRelationKind);
              return (
                <li
                  key={row.key}
                  data-testid={`family-row-${row.personId}`}
                  className={cn(
                    'group grid grid-cols-[44px_minmax(0,1fr)_auto_minmax(36px,auto)] items-center gap-x-2 py-1.5',
                    isEditableRow &&
                      '-mx-1.5 px-1.5 rounded-[6px] transition-[background-color,box-shadow] duration-[var(--motion-fast)] motion-reduce:transition-none hover:bg-[var(--surface-hover)] focus-within:bg-[var(--surface-hover)]',
                  )}
                >
                  <span
                    data-testid={`family-role-${row.personId}`}
                    className="truncate text-[12px] text-[#6A7184] dark:text-muted-foreground leading-tight"
                  >
                    {row.roleLabel}
                  </span>
                  <div className="min-w-0 flex items-center">
                    <span className="truncate text-[13px] font-medium text-[#1F293A] dark:text-foreground leading-snug">
                      {row.displayName}
                    </span>
                    <span className="sr-only">{row.genderLabel}</span>
                  </div>
                  <span
                    data-testid={`family-date-${row.personId}`}
                    className="text-right text-[12px] text-[#6A7184] dark:text-muted-foreground tabular-nums leading-tight whitespace-nowrap"
                  >
                    {row.lifespan}
                  </span>
                  <div className="flex justify-end">
                    <RelationKindCell
                      row={row}
                      readOnly={readOnly}
                      onUpdateRelationKind={onUpdateRelationKind}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
};
