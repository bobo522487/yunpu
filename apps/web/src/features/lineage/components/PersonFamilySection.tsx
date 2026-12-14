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
import { PersonAvatarPortrait } from './PersonAvatarPortrait';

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
 * 右侧关系位（ADR-0087）：
 * - 仅编辑态下「父母」与「儿女」展示轻量可点击胶囊，就地弹出 5 档平铺 Popover 点选即保存；
 * - 「兄妹」「配偶」及只读态全部行均为无边框静默纯文本，避免误点预期。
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
        className="text-[12.5px] text-muted-foreground shrink-0"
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
          className="inline-flex items-center gap-0.5 rounded-full px-2.5 py-0.5 text-[12px] font-medium text-foreground border border-border/70 bg-transparent hover:border-primary/50 hover:bg-[var(--surface-hover)] hover:text-primary transition-colors cursor-pointer shrink-0 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
        align="end"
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
 * - 无表头、统一单列、无外框、无灰底的紧凑头像人物行（左：32px 头像；中：姓名 + 生卒；右：关系）；
 * - 分组严格按「父母 → 兄妹 → 配偶 → 儿女」排列，采用极简眉标（不加人数），空组自动隐藏；
 * - 仅编辑态下「父母」与「儿女」右侧显示可点击关系胶囊，其余为静默纯文本；所有姓名不跳转切人。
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
    <div data-testid="person-family-list" className="space-y-4">
      {groups.map((group) => (
        <div
          key={group.key}
          data-testid={`family-group-${group.key}`}
          className="min-w-0"
        >
          <div className="text-[12px] font-medium text-muted-foreground mb-1.5">
            {group.title}
          </div>
          <ul>
            {group.rows.map((row) => (
              <li
                key={row.key}
                data-testid={`family-row-${row.personId}`}
                className="flex items-center gap-3 py-2 border-b border-border/35 last:border-b-0"
              >
                <PersonAvatarPortrait
                  avatarUrl={row.avatarUrl}
                  displayName={row.displayName}
                  gender={row.gender}
                  sizeClass="w-8 h-8"
                  textClass="text-[12px]"
                />
                <div className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-medium text-foreground leading-snug">
                    {row.displayName}
                  </span>
                  <span className="sr-only">{row.genderLabel}</span>
                  {row.lifespan && (
                    <span className="block truncate text-[12px] text-muted-foreground tabular-nums leading-tight mt-0.5">
                      {row.lifespan}
                    </span>
                  )}
                </div>
                <RelationKindCell
                  row={row}
                  readOnly={readOnly}
                  onUpdateRelationKind={onUpdateRelationKind}
                />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
};
