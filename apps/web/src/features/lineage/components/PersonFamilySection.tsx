import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '../../../components/ui/popover';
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
  ) => Promise<boolean> | void;
}

interface RelationKindCellProps {
  row: FamilyTableRow;
  readOnly: boolean;
  onUpdateRelationKind?: (
    relationId: string,
    kind: ParentChildRelationKind,
  ) => Promise<boolean> | void;
}

/**
 * 关系类型单元格（ADR-0087）：
 * - 父母 / 儿女（编辑态）：轻量可点击胶囊，点击就地弹出 5 档平铺 Popover，点选即保存；
 * - 兄妹 / 配偶 / 只读态：纯静态文本，不可点击。
 */
const RelationKindCell: React.FC<RelationKindCellProps> = ({
  row,
  readOnly,
  onUpdateRelationKind,
}) => {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const editable = row.editableRelation;

  if (readOnly || !editable || !onUpdateRelationKind) {
    return (
      <span
        data-testid={`family-relation-readonly-${row.personId}`}
        className="text-[12.5px] text-muted-foreground"
      >
        {row.relationLabel}
      </span>
    );
  }

  const handleSelect = async (nextKind: ParentChildRelationKind) => {
    if (saving) return;
    if (nextKind === editable.kind) {
      setOpen(false);
      return;
    }
    setSaving(true);
    try {
      const result = await onUpdateRelationKind(editable.relationId, nextKind);
      if (result !== false) {
        setOpen(false);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Popover open={open} onOpenChange={(next) => !saving && setOpen(next)}>
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={saving}
          data-testid={`family-relation-trigger-${row.personId}`}
          aria-label={`修改与${row.displayName}的关系类型`}
          className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 -ml-1.5 text-[12.5px] font-medium text-foreground border border-border/60 bg-transparent hover:border-primary/50 hover:bg-[var(--surface-hover)] hover:text-primary transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span>{row.relationLabel}</span>
          <ChevronDown
            size={11}
            aria-hidden="true"
            className="text-muted-foreground shrink-0"
          />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={4}
        className="w-auto max-w-[260px] p-2"
      >
        <div
          data-testid={`family-relation-popover-${row.personId}`}
          role="listbox"
          aria-label="选择关系类型"
          className="flex flex-wrap gap-1.5"
        >
          {PARENT_CHILD_RELATION_OPTIONS.map((opt) => {
            const active = editable.kind === opt.kind;
            return (
              <button
                key={opt.kind}
                type="button"
                role="option"
                aria-selected={active}
                disabled={saving}
                onClick={() => void handleSelect(opt.kind)}
                className={cn(
                  'px-2.5 py-1 rounded-md border text-[12.5px] leading-none transition-colors cursor-pointer disabled:opacity-50',
                  active
                    ? 'border-primary bg-primary/10 text-primary font-medium'
                    : 'border-border bg-card text-foreground hover:bg-[var(--surface-hover)]',
                )}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
};

interface FamilyGroupSpec {
  key: 'parents' | 'siblings' | 'spouses' | 'children';
  title: string;
  rows: FamilyTableRow[];
}

/**
 * 人物详情「家庭」段落（ADR-0087）：
 * - 四组无外框细底线 3 列表格（姓名 | 关系 | 生卒），顺序固定为「父母 → 兄妹 → 配偶 → 儿女」；
 * - 空组自动隐藏；四组皆空时展示轻空态；
 * - 仅编辑态下「父母」与「儿女」行的「关系」列支持行内 Popover 单字段修改关系类型；
 * - 「兄妹」与「配偶」纯只读查看；所有姓名均不跳转切人。
 */
export const PersonFamilySection: React.FC<PersonFamilySectionProps> = ({
  model,
  readOnly = false,
  onUpdateRelationKind,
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
    <div data-testid="person-family-tables" className="space-y-4">
      {groups.map((group) => (
        <div
          key={group.key}
          data-testid={`family-group-${group.key}`}
          className="min-w-0"
        >
          <div className="text-[12px] font-medium text-muted-foreground mb-1">
            {group.title}
          </div>
          <table className="w-full border-collapse table-fixed">
            <thead>
              <tr className="border-b border-border/60 text-[11px] text-muted-foreground/80">
                <th
                  scope="col"
                  className="py-1 pr-2 text-left font-normal"
                >
                  姓名
                </th>
                <th
                  scope="col"
                  className="w-[88px] py-1 px-1 text-left font-normal"
                >
                  关系
                </th>
                <th
                  scope="col"
                  className="w-[92px] py-1 pl-2 text-right font-normal"
                >
                  生卒
                </th>
              </tr>
            </thead>
            <tbody>
              {group.rows.map((row) => (
                <tr
                  key={row.key}
                  data-testid={`family-row-${row.personId}`}
                  className="border-b border-border/40 last:border-b-0"
                >
                  <td className="py-2 pr-2 align-middle">
                    <span className="block truncate text-[13.5px] font-medium text-foreground">
                      {row.displayName}
                    </span>
                    <span className="sr-only">{row.genderLabel}</span>
                  </td>
                  <td className="py-2 px-1 align-middle">
                    <RelationKindCell
                      row={row}
                      readOnly={readOnly}
                      onUpdateRelationKind={onUpdateRelationKind}
                    />
                  </td>
                  <td className="py-2 pl-2 align-middle text-right">
                    <span className="block truncate text-[12px] text-muted-foreground tabular-nums">
                      {row.lifespan}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
};
