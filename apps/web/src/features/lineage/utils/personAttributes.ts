import {
  ATTRIBUTE_KIND_LABELS as CORE_ATTRIBUTE_KIND_LABELS,
  resolveAttributeLabel,
} from '@yunpu/genealogy-core';
import type { PersonAttributeKind } from '@yunpu/shared';
import type {
  CreatePersonAttributeInput,
  UpdatePersonAttributeInput,
} from '../api';
import type { PersonAggregateMutation } from '../domain/lineageSession';

export type AttributeChoiceValue = PersonAttributeKind;

export interface AttributeTypeOption {
  value: AttributeChoiceValue;
  label: string;
}

export interface AttributeTypeGroup {
  label: string;
  options: ReadonlyArray<AttributeTypeOption>;
}

/** 人物属性类型展示标签（ADR-0086：7 项精简词表，消费 @yunpu/genealogy-core SSOT） */
export const ATTRIBUTE_KIND_LABELS: Readonly<Record<PersonAttributeKind, string>> =
  CORE_ATTRIBUTE_KIND_LABELS;

/**
 * 构建属性弹窗语义分组选项（ADR-0086）：
 * 严格限定 7 种人物属性（名号别称已回归 [基本] 段落，不再混入 [属性]）。
 */
export function buildAttributeTypeGroups(): AttributeTypeGroup[] {
  return [
    {
      label: '背景',
      options: [
        { value: 'education_level', label: ATTRIBUTE_KIND_LABELS.education_level },
        { value: 'occupation', label: ATTRIBUTE_KIND_LABELS.occupation },
      ],
    },
    {
      label: '联系',
      options: [
        { value: 'phone', label: ATTRIBUTE_KIND_LABELS.phone },
        { value: 'wechat', label: ATTRIBUTE_KIND_LABELS.wechat },
        { value: 'email', label: ATTRIBUTE_KIND_LABELS.email },
        { value: 'address', label: ATTRIBUTE_KIND_LABELS.address },
      ],
    },
    {
      label: '其他',
      options: [{ value: 'custom', label: ATTRIBUTE_KIND_LABELS.custom }],
    },
  ];
}

/** 解析属性行与编辑弹窗标题：优先使用非空自定义 label，否则回退标准标签。 */
export function resolveAttributeDisplayLabel(
  kind: PersonAttributeKind,
  label?: string | null,
): string {
  return resolveAttributeLabel(kind, label);
}

/** 构造新增属性的聚合写变更（ADR-0086：经 PUT /persons/:id/aggregate 统一乐观锁提交） */
export function buildAttributeCreateMutation(
  payload: CreatePersonAttributeInput,
): PersonAggregateMutation {
  return {
    attributes: {
      create: [payload],
    },
  };
}

/** 构造更新属性的聚合写变更；若无任何变更字段则返回 null */
export function buildAttributeUpdateMutation(
  attributeId: string,
  payload: UpdatePersonAttributeInput,
): PersonAggregateMutation | null {
  if (Object.keys(payload).length === 0) return null;
  return {
    attributes: {
      update: [{ id: attributeId, ...payload }],
    },
  };
}

/** 构造删除属性的聚合写变更 */
export function buildAttributeDeleteMutation(
  attributeId: string,
): PersonAggregateMutation {
  return {
    attributes: {
      deleteIds: [attributeId],
    },
  };
}
