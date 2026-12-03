import type { PersonAddressKind, PersonAttributeKind } from '@yunpu/shared';

export type AttributeChoiceValue =
  | '__alias__'
  | '__address__'
  | PersonAttributeKind;

export interface AttributeTypeOption {
  value: AttributeChoiceValue;
  label: string;
}

export interface AttributeTypeGroup {
  label: string;
  options: ReadonlyArray<AttributeTypeOption>;
}

/** 地址类型标签 */
export const ADDRESS_KIND_LABELS: Record<PersonAddressKind, string> = {
  ancestral: '祖籍地',
  current: '现居地',
  hukou: '户籍地',
  mailing: '通讯地址',
  work: '工作地址',
  other: '其他地址',
};

export const ADDRESS_KIND_OPTIONS = Object.entries(ADDRESS_KIND_LABELS) as Array<
  [PersonAddressKind, string]
>;

/** 属性类型精简展示标签（ADR-0053） */
export const ATTRIBUTE_KIND_LABELS: Record<PersonAttributeKind, string> = {
  id_card: '身份证',
  passport: '护照',
  phone: '手机',
  wechat: '微信',
  email: '邮箱',
  occupation: '职业',
  education_level: '学历',
  clan_code: '族谱号',
  ethnicity: '民族',
  religion: '信仰',
  custom: '其他',
};

/**
 * 构建属性弹窗 4 语义分组选项（ADR-0053 / ADR-0054）：
 * - 当 `allowExtended === false`（无项目上下文）时仅提供「别名」；
 * - 新建态含「别名」「地址」与 11 种普通属性；
 * - 编辑态仅保留对应分组供回显。
 */
export function buildAttributeTypeGroups(params: {
  mode: 'create' | 'edit';
  allowExtended?: boolean;
}): AttributeTypeGroup[] {
  const { mode, allowExtended = true } = params;

  if (!allowExtended) {
    return [
      {
        label: '身份',
        options: [{ value: '__alias__', label: '别名' }],
      },
    ];
  }

  return [
    {
      label: '身份',
      options: [
        ...(mode === 'create'
          ? [{ value: '__alias__' as const, label: '别名' }]
          : [{ value: '__alias__' as const, label: '别名' }]),
        { value: 'id_card', label: '身份证' },
        { value: 'passport', label: '护照' },
        { value: 'clan_code', label: '族谱号' },
      ],
    },
    {
      label: '联系',
      options: [
        { value: '__address__' as const, label: '地址' },
        { value: 'phone', label: '手机' },
        { value: 'wechat', label: '微信' },
        { value: 'email', label: '邮箱' },
      ],
    },
    {
      label: '背景',
      options: [
        { value: 'occupation', label: '职业' },
        { value: 'education_level', label: '学历' },
        { value: 'ethnicity', label: '民族' },
        { value: 'religion', label: '信仰' },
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
