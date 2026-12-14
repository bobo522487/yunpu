import type { PersonAttributeKind } from '@yunpu/shared';

export type AttributeChoiceValue = PersonAttributeKind;

export interface AttributeTypeOption {
  value: AttributeChoiceValue;
  label: string;
}

export interface AttributeTypeGroup {
  label: string;
  options: ReadonlyArray<AttributeTypeOption>;
}

/** 人物属性类型展示标签（ADR-0086：7 项精简词表） */
export const ATTRIBUTE_KIND_LABELS: Record<PersonAttributeKind, string> = {
  education_level: '学历',
  occupation: '职业',
  phone: '手机',
  wechat: '微信',
  email: '邮箱',
  address: '地址',
  custom: '其他',
};

/**
 * 构建属性弹窗语义分组选项（ADR-0086）：
 * 严格限定 7 种人物属性（名号别称已回归 [基本] 段落，不再混入 [属性]）。
 */
export function buildAttributeTypeGroups(): AttributeTypeGroup[] {
  return [
    {
      label: '背景',
      options: [
        { value: 'education_level', label: '学历' },
        { value: 'occupation', label: '职业' },
      ],
    },
    {
      label: '联系',
      options: [
        { value: 'phone', label: '手机' },
        { value: 'wechat', label: '微信' },
        { value: 'email', label: '邮箱' },
        { value: 'address', label: '地址' },
      ],
    },
    {
      label: '其他',
      options: [{ value: 'custom', label: '其他' }],
    },
  ];
}

/** 解析属性行与编辑弹窗标题：优先使用非空自定义 label，否则回退标准标签。 */
export function resolveAttributeDisplayLabel(
  kind: PersonAttributeKind,
  label?: string | null,
): string {
  const trimmed = label?.trim();
  if (trimmed) return trimmed;
  return ATTRIBUTE_KIND_LABELS[kind] || '其他';
}
