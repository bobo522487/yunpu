import type { PersonNameKind, UpdatePersonAggregateInput } from '@yunpu/shared';
import type { PersonDto } from '../api';
import type { PersonAliasRecord, PersonAliasType } from '../types';

export const ALIAS_TYPE_OPTIONS: ReadonlyArray<{
  value: string;
  label: string;
}> = [
  { value: '', label: '未指定' },
  { value: '字', label: '字' },
  { value: '号', label: '号' },
  { value: '曾用名', label: '曾用名' },
  { value: '乳名', label: '乳名' },
  { value: '谱名', label: '谱名' },
  { value: '谥号', label: '谥号' },
  { value: '其他', label: '其他' },
];

export function aliasTypeToPersonNameKind(type?: string): PersonNameKind {
  switch (type?.trim()) {
    case '字':
      return 'courtesy';
    case '号':
      return 'art';
    case '乳名':
      return 'milk';
    case '谱名':
      return 'genealogy';
    case '谥':
    case '谥号':
      return 'posthumous';
    case '曾用名':
      return 'former';
    default:
      return 'other';
  }
}

export function personNameKindToAliasType(
  kind: PersonNameKind,
  label?: string | null,
): PersonAliasType | string {
  if (label?.trim()) return label.trim();
  switch (kind) {
    case 'courtesy':
      return '字';
    case 'art':
      return '号';
    case 'milk':
      return '乳名';
    case 'genealogy':
      return '谱名';
    case 'posthumous':
      return '谥号';
    case 'former':
      return '曾用名';
    case 'other':
    default:
      return '其他';
  }
}

export function formatAliasItemDisplayName(
  item: Pick<PersonAliasRecord, 'surname' | 'name'>,
): string {
  return [item.surname?.trim(), item.name?.trim()].filter(Boolean).join('');
}

export function formatAliasItemRomanized(
  item: Pick<PersonAliasRecord, 'romanizedName'>,
): string {
  return [
    item.romanizedName?.surname?.trim(),
    item.romanizedName?.name?.trim(),
    item.romanizedName?.suffix?.trim(),
  ]
    .filter(Boolean)
    .join(' ');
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
    const rSur = item.romanizedName?.surname?.trim() || undefined;
    const rNam = item.romanizedName?.name?.trim() || undefined;
    const rSuf = item.romanizedName?.suffix?.trim() || undefined;
    const romanizedName =
      rSur || rNam || rSuf
        ? {
            ...(rSur ? { surname: rSur } : {}),
            ...(rNam ? { name: rNam } : {}),
            ...(rSuf ? { suffix: rSuf } : {}),
          }
        : undefined;
    result.push({
      id: item.id?.trim() || `alias-${idx + 1}`,
      ...(type ? { type } : {}),
      ...(surname ? { surname } : {}),
      name: name || surname || '',
      ...(romanizedName ? { romanizedName } : {}),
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
    .map((n) => {
      const rSur = n.romanizedSurname?.trim() || undefined;
      const rNam = n.romanizedName?.trim() || undefined;
      const rSuf = n.romanizedSuffix?.trim() || undefined;
      return {
        id: n.id,
        type: personNameKindToAliasType(n.kind, n.label),
        ...(n.surname?.trim() ? { surname: n.surname.trim() } : {}),
        name: n.value,
        ...(rSur || rNam || rSuf
          ? {
              romanizedName: {
                ...(rSur ? { surname: rSur } : {}),
                ...(rNam ? { name: rNam } : {}),
                ...(rSuf ? { suffix: rSuf } : {}),
              },
            }
          : {}),
      };
    });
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
  const romanizedSurname = nextAlias.romanizedName?.surname?.trim() || null;
  const romanizedName = nextAlias.romanizedName?.name?.trim() || null;
  const romanizedSuffix = nextAlias.romanizedName?.suffix?.trim() || null;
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
            romanizedSurname,
            romanizedName,
            romanizedSuffix,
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
          ...(romanizedSurname ? { romanizedSurname } : {}),
          ...(romanizedName ? { romanizedName } : {}),
          ...(romanizedSuffix ? { romanizedSuffix } : {}),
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
