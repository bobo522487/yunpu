import React from 'react';
import { Plus } from 'lucide-react';
import type { PersonAttributeDto } from '../api';
import type {
  BasicInfoAliasItem,
  BasicInfoAttributeItem,
} from '../domain/lineageReadModel';
import type { PersonAliasRecord } from '../types';
import { PersonEditableItem } from './PersonEditableItem';
import { PersonSectionCard } from './PersonSectionCard';

interface PersonBasicInfoSectionProps {
  aliases: ReadonlyArray<BasicInfoAliasItem>;
  attributes: ReadonlyArray<BasicInfoAttributeItem>;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onCreateBasicInfo: () => void;
  onEditAlias: (index: number, alias: PersonAliasRecord) => void;
  onEditAttribute: (attribute: PersonAttributeDto) => void;
  readOnly?: boolean;
}

/**
 * `[基本资料]` 分区卡片（ADR-0091 第 ② 卡）：
 * 平铺聚合人物「名号」与「属性」（名号置顶、属性紧随，无二级眉标）；
 * 标题栏右侧提供单点 `+ 新增` 按钮，直接打开统一的「新增基本资料」弹窗；
 * 只读态下名号与属性皆空时隐藏整卡。
 */
export const PersonBasicInfoSection: React.FC<PersonBasicInfoSectionProps> = ({
  aliases,
  attributes,
  collapsed,
  onToggleCollapse,
  onCreateBasicInfo,
  onEditAlias,
  onEditAttribute,
  readOnly = false,
}) => {
  const totalCount = aliases.length + attributes.length;

  if (readOnly && totalCount === 0) {
    return null;
  }

  const addAction = !readOnly ? (
    <button
      type="button"
      data-testid="basic-info-add-trigger"
      aria-label="新增基本资料"
      aria-haspopup="dialog"
      onClick={onCreateBasicInfo}
      className="inline-flex items-center gap-0.5 px-2 py-1 rounded-md text-[12px] font-medium text-primary hover:bg-[var(--surface-active)] transition-colors duration-[var(--motion-fast)] cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Plus size={13} aria-hidden="true" />
      <span>新增</span>
    </button>
  ) : null;

  return (
    <PersonSectionCard
      testId="section-card-basic-info"
      title="基本资料"
      collapsed={collapsed}
      onToggleCollapse={onToggleCollapse}
      collapsedCount={totalCount}
      actions={addAction}
    >
      {totalCount === 0 ? (
        <div className="py-1">
          <button
            type="button"
            data-testid="basic-info-empty-add"
            aria-haspopup="dialog"
            onClick={onCreateBasicInfo}
            className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2.5 py-1 text-[12px] font-medium text-foreground hover:border-primary/50 hover:text-primary hover:bg-[var(--surface-hover)] transition-colors duration-[var(--motion-fast)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Plus size={12} aria-hidden="true" />
            <span>新增基本资料</span>
          </button>
        </div>
      ) : (
        <div data-testid="basic-info-list" className="space-y-0.5">
          {aliases.map((item) => (
            <PersonEditableItem
              key={item.id}
              testId="basic-info-alias-item"
              readOnly={readOnly}
              onClick={() => onEditAlias(item.index, item.raw)}
              ariaLabel={`编辑${item.typeLabel}：${item.displayValue}`}
            >
              <div className="flex items-baseline gap-2.5 min-w-0">
                <span className="w-12 shrink-0 text-[12px] text-muted-foreground truncate">
                  {item.typeLabel}
                </span>
                <span className="min-w-0 flex-1 text-[14px] font-medium text-foreground break-words">
                  {item.displayValue}
                </span>
              </div>
            </PersonEditableItem>
          ))}

          {attributes.map((attr) => (
            <PersonEditableItem
              key={attr.id}
              testId="basic-info-attribute-item"
              readOnly={readOnly}
              onClick={() => onEditAttribute(attr.raw)}
              ariaLabel={`编辑${attr.label}`}
            >
              <div className="flex items-baseline gap-2.5 min-w-0">
                <span className="w-12 shrink-0 text-[12px] text-muted-foreground truncate">
                  {attr.label}
                </span>
                <span className="min-w-0 flex-1 text-[14px] text-foreground break-words tabular-nums">
                  {attr.value}
                </span>
              </div>
            </PersonEditableItem>
          ))}
        </div>
      )}
    </PersonSectionCard>
  );
};
