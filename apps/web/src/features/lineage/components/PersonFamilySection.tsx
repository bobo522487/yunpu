import React, { useState } from 'react';
import { needsManualRankReorder } from '@yunpu/shared';
import { ArrowUpDown, Pencil } from 'lucide-react';
import { cn } from '../../../lib/utils';
import {
  PARENT_CHILD_RELATION_OPTIONS,
  type FamilyTableRow,
  type ParentChildRelationKind,
  type PersonFamilyModel,
} from '../domain/personFamilyModel';
import { PersonAvatarPortrait } from './PersonAvatarPortrait';

export interface PersonFamilySectionProps {
  model: PersonFamilyModel;
  readOnly?: boolean;
  onUpdateRelationKind?: (
    relationId: string,
    kind: ParentChildRelationKind,
    toRoleLabel: string,
  ) => Promise<boolean> | void;
  onReorderChildren?: () => void;
  onReorderSiblings?: () => void;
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
 * - 仅编辑态下「父母」与「儿女」在悬停或键盘聚焦时整行浮出圆角微底色与悬浮阴影，并显示编辑铅笔，点击铅笔或关系词进入行内 13 项选择器，点选即保存、Esc 取消；
 * - 「兄妹」（排行）、「配偶」（结婚/离婚）及只读态全部行均为静态纯文本，无悬浮阴影。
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
        className="text-[12.5px] text-muted-foreground shrink-0"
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
        className="h-7 rounded-md border border-primary/50 bg-card px-2 text-[12.5px] text-foreground shrink-0 cursor-pointer disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-ring"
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
        className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] -my-2 sm:my-0 sm:absolute sm:right-full sm:top-1/2 sm:-translate-y-1/2 sm:min-w-[32px] sm:min-h-[32px] sm:mr-0.5 rounded-md bg-card/90 text-muted-foreground hover:text-primary hover:bg-[var(--surface-hover)] opacity-45 sm:opacity-0 sm:pointer-events-none sm:group-hover:opacity-100 sm:group-hover:pointer-events-auto sm:group-focus-within:opacity-100 sm:group-focus-within:pointer-events-auto focus-visible:opacity-100 focus-visible:pointer-events-auto transition-opacity cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Pencil size={13} aria-hidden="true" />
      </button>
      <button
        type="button"
        data-testid={`family-relation-text-${row.personId}`}
        onClick={() => setEditing(true)}
        className="text-[12.5px] text-muted-foreground group-hover:text-foreground transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
      >
        {row.relationLabel}
      </button>
    </div>
  );
};

interface FamilyGroupSpec {
  key: 'parents' | 'siblings' | 'spouses' | 'children';
  title: string;
  rows: FamilyTableRow[];
}

/**
 * 人物详情「家庭」段落（ADR-0087 / ADR-0091）：
 * - 无表头、统一三列对齐、无外框、无灰底的紧凑头像人物行（左：32px 头像+姓名；中：居中对齐年份；右：纯文本关系/排行/婚态）；
 * - 分组严格按「父母 → 兄妹 → 配偶 → 儿女」排列，采用极简眉标（不加人数），空组自动隐藏；
 * - 仅编辑态下「父母」与「儿女」悬停/聚焦呈现圆角微底色与悬浮阴影并浮出编辑按钮，点击进入行内 13 项选择器；其余为静默纯文本；所有姓名不跳转切人。
 */
export const PersonFamilySection: React.FC<PersonFamilySectionProps> = ({
  model,
  readOnly = false,
  onUpdateRelationKind,
  onReorderChildren,
  onReorderSiblings,
}) => {
  const allGroups: FamilyGroupSpec[] = [
    { key: 'parents', title: '父母', rows: model.parents },
    { key: 'siblings', title: '兄妹', rows: model.siblings },
    { key: 'spouses', title: '配偶', rows: model.spouses },
    { key: 'children', title: '儿女', rows: model.children },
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
    <div data-testid="person-family-list" className="space-y-4">
      {groups.map((group) => (
        <div
          key={group.key}
          data-testid={`family-group-${group.key}`}
          className="min-w-0"
        >
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="text-[12px] font-medium text-muted-foreground">
              {group.title}
            </span>
            {!readOnly &&
              group.key === 'children' &&
              onReorderChildren &&
              needsManualRankReorder(group.rows) && (
                <button
                  type="button"
                  data-testid="family-children-reorder-btn"
                  onClick={onReorderChildren}
                  className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11.5px] font-medium text-muted-foreground hover:text-primary hover:bg-[var(--surface-hover)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <ArrowUpDown size={11.5} aria-hidden="true" />
                  <span>调整排行</span>
                </button>
              )}
            {!readOnly &&
              group.key === 'siblings' &&
              onReorderSiblings &&
              model.siblingReorder &&
              needsManualRankReorder(model.siblingReorder.rows) && (
                <button
                  type="button"
                  data-testid="family-siblings-reorder-btn"
                  onClick={onReorderSiblings}
                  className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11.5px] font-medium text-muted-foreground hover:text-primary hover:bg-[var(--surface-hover)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <ArrowUpDown size={11.5} aria-hidden="true" />
                  <span>调整排行</span>
                </button>
              )}
          </div>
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
                    'group grid grid-cols-[minmax(0,1fr)_132px_minmax(52px,auto)] items-center gap-x-2 py-2 border-b border-border/35 last:border-b-0',
                    isEditableRow &&
                      '-mx-2 px-2 rounded-md transition-[background-color,box-shadow] duration-[var(--motion-fast)] motion-reduce:transition-none hover:bg-[var(--surface-hover)] hover:shadow-[0_1px_3px_rgba(0,0,0,0.06)] focus-within:bg-[var(--surface-hover)]',
                  )}
                >
                  <div className="min-w-0 flex items-center gap-2.5">
                    <PersonAvatarPortrait
                      avatarUrl={row.avatarUrl}
                      displayName={row.displayName}
                      gender={row.gender}
                      sizeClass="w-8 h-8"
                      textClass="text-[12px]"
                    />
                    <span className="truncate text-[14px] font-medium text-foreground leading-snug">
                      {row.displayName}
                    </span>
                    <span className="sr-only">{row.genderLabel}</span>
                  </div>
                  <span
                    data-testid={`family-date-${row.personId}`}
                    className="text-center text-[12px] text-muted-foreground tabular-nums leading-tight truncate"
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
