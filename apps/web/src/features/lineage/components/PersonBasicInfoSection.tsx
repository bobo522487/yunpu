import React from 'react';
import { Plus } from 'lucide-react';
import type { PersonAttributeDto } from '../api';
import type {
  BasicInfoAliasItem,
  BasicInfoAttributeItem,
} from '../domain/lineageReadModel';
import type { PersonAliasRecord } from '../types';
import {
  InspectorDrillButton,
  InspectorPropertyRow,
  InspectorSection,
} from './PersonInspectorPrimitives';

interface PersonBasicInfoSectionProps {
  aliases: ReadonlyArray<BasicInfoAliasItem>;
  attributes: ReadonlyArray<BasicInfoAttributeItem>;
  onCreateBasicInfo: () => void;
  onEditAlias: (index: number, alias: PersonAliasRecord) => void;
  onEditAttribute: (attribute: PersonAttributeDto) => void;
  readOnly?: boolean;
}

/**
 * NocoDB 风格「详细资料」扁平属性分组（ADR-0198）：
 * 平铺聚合称谓与属性，采用左标签 + 右下钻按钮，点击在面板内下钻编辑；
 * 只读态且皆空时隐藏整组。
 */
export const PersonBasicInfoSection: React.FC<PersonBasicInfoSectionProps> = ({
  aliases,
  attributes,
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
      aria-label="新增详细资料"
      onClick={onCreateBasicInfo}
      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-[6px] text-[12px] font-medium text-primary hover:bg-primary/8 transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Plus size={13} aria-hidden="true" />
      <span>新增</span>
    </button>
  ) : null;

  return (
    <InspectorSection
      testId="section-basic-info"
      title="详细资料"
      action={addAction}
    >
      {totalCount === 0 ? (
        <button
          type="button"
          data-testid="basic-info-empty-add"
          onClick={onCreateBasicInfo}
          className="h-8 w-full rounded-[8px] border border-dashed border-[#E7E7E9] dark:border-border bg-white dark:bg-card px-2.5 flex items-center justify-center gap-1 text-[12px] font-medium text-[#6A7184] hover:border-primary/60 hover:text-primary transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Plus size={12} aria-hidden="true" />
          <span>新增详细资料</span>
        </button>
      ) : (
        <div data-testid="basic-info-list" className="flex flex-col gap-2">
          {aliases.map((item) => (
            <InspectorPropertyRow key={item.id} label={item.typeLabel}>
              <InspectorDrillButton
                testId="basic-info-alias-item"
                value={item.displayValue}
                readOnly={readOnly}
                ariaLabel={`编辑${item.typeLabel}：${item.displayValue}`}
                onClick={() => onEditAlias(item.index, item.raw)}
              />
            </InspectorPropertyRow>
          ))}

          {attributes.map((attr) => (
            <InspectorPropertyRow key={attr.id} label={attr.label}>
              <InspectorDrillButton
                testId="basic-info-attribute-item"
                value={attr.value}
                readOnly={readOnly}
                ariaLabel={`编辑${attr.label}`}
                onClick={() => onEditAttribute(attr.raw)}
              />
            </InspectorPropertyRow>
          ))}
        </div>
      )}
    </InspectorSection>
  );
};
