import {
  resolvePersonNameKind,
  resolvePersonNameLabel,
} from '@yunpu/genealogy-core';
import type { PersonNameKind, UpdatePersonAggregateInput } from '@yunpu/shared';
import type { PersonDto } from '../api';
import type { PersonAliasRecord, PersonAliasType } from '../types';

export const ALIAS_TYPE_OPTIONS: ReadonlyArray<{
  value: string;
  label: string;
}> = [
  { value: '', label: '未指定' },
  { value: '常用名', label: '常用名' },
  { value: '别名', label: '别名' },
  { value: '字', label: '字' },
  { value: '号', label: '号' },
  { value: '头衔', label: '头衔' },
  { value: '谥号', label: '谥号' },
  { value: '其他', label: '其他' },
];

/** 选「其他」称谓时的常用自定义类型快捷词（ADR-0160） */
export const CUSTOM_ALIAS_LABEL_PRESETS = [
  '庙号',
  '尊号',
  '闺名',
  '法号',
] as const;

/** 仅名姓完整称谓需要「姓氏」输入框，字/号/头衔/谥号/其他默认单行全宽录入 */
export const SURNAME_ELIGIBLE_ALIAS_TYPES = new Set<string>([
  '常用名',
  '别名',
  '曾用名',
  '谱名',
]);

export function aliasTypeToPersonNameKind(type?: string): PersonNameKind {
  return resolvePersonNameKind(type) as PersonNameKind;
}

export function personNameKindToAliasType(
  kind: PersonNameKind,
  label?: string | null,
): PersonAliasType | string {
  return resolvePersonNameLabel(kind, label);
}

export function formatAliasItemDisplayName(
  item: Pick<PersonAliasRecord, 'surname' | 'name'>,
): string {
  return [item.surname?.trim(), item.name?.trim()].filter(Boolean).join('');
}

export function formatAliasItemToSummaryString(
  item: PersonAliasRecord,
): string {
  const fullName = formatAliasItemDisplayName(item);
  if (!fullName) return '';
  const type = item.type?.trim();
  if ((type === '字' || type === '号') && !fullName.startsWith(type)) {
    return `${type}${fullName}`;
  }
  return fullName;
}

export function normalizeAliasItems(
  items: PersonAliasRecord[] | undefined,
): PersonAliasRecord[] {
  if (!items?.length) return [];
  const result: PersonAliasRecord[] = [];
  items.forEach((item, idx) => {
    const surname = item.surname?.trim() || undefined;
    const name = item.name?.trim() || '';
    if (!surname && !name) return;
    const type = item.type?.trim() || undefined;
    result.push({
      id: item.id?.trim() || `alias-${idx + 1}`,
      ...(type ? { type } : {}),
      ...(surname ? { surname } : {}),
      name: name || surname || '',
    });
  });
  return result;
}

export function getPersonAliasItems(
  person: Pick<PersonDto, 'names'> | null | undefined,
): PersonAliasRecord[] {
  if (!person?.names?.length) return [];
  return person.names
    .filter((n) => !n.isPrimary)
    .map((n) => ({
      id: n.id,
      type: personNameKindToAliasType(n.kind, n.label),
      ...(n.surname?.trim() ? { surname: n.surname.trim() } : {}),
      name: n.value,
    }));
}

export function formatPersonAliases(
  person: Pick<PersonDto, 'names'> | null | undefined,
): string {
  const items = getPersonAliasItems(person);
  return items
    .map((item) => formatAliasItemToSummaryString(item))
    .filter(Boolean)
    .join('、');
}

export type AliasEditContext = {
  mode: 'create' | 'edit';
  index?: number;
  initialAlias: PersonAliasRecord;
};

export function buildAliasSaveMutation(
  ctx: AliasEditContext,
  nextAlias: PersonAliasRecord,
): Omit<UpdatePersonAggregateInput, 'version'> {
  const kind = aliasTypeToPersonNameKind(nextAlias.type);
  const label = nextAlias.type?.trim() || null;
  const surname = nextAlias.surname?.trim() || null;
  const value = nextAlias.name.trim() || surname || '';

  if (ctx.mode === 'edit' && ctx.initialAlias.id) {
    return {
      names: {
        update: [
          {
            id: ctx.initialAlias.id,
            kind,
            value,
            label,
            surname,
          },
        ],
      },
    };
  }

  return {
    names: {
      create: [
        {
          kind,
          value,
          ...(label ? { label } : {}),
          ...(surname ? { surname } : {}),
          isPrimary: false,
        },
      ],
    },
  };
}

export function buildAliasDeleteMutation(
  ctx: AliasEditContext,
): Omit<UpdatePersonAggregateInput, 'version'> | null {
  if (ctx.mode !== 'edit' || !ctx.initialAlias.id) return null;
  return {
    names: {
      deleteIds: [ctx.initialAlias.id],
    },
  };
}
