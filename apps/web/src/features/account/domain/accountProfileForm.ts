import type { AccountRecord, UpdateAccountInput } from '@yunpu/shared';

export type AccountProfileSex = '' | 'male' | 'female' | 'unknown';

export interface AccountProfileFormDraft {
  name: string;
  sex: AccountProfileSex;
  birthDate: string;
  birthPlace: string;
  alias: string;
  education: string;
  occupation: string;
  phone: string;
  email: string;
  currentResidence: string;
  biography: string;
}

export interface AccountProfileFieldErrors {
  name?: string;
  sex?: string;
  birthDate?: string;
}

export const ACCOUNT_PROFILE_SEX_OPTIONS: ReadonlyArray<{
  key: Exclude<AccountProfileSex, ''>;
  label: string;
}> = [
  { key: 'male', label: '男' },
  { key: 'female', label: '女' },
];

function normalizeProfileSex(sex: AccountProfileSex): AccountProfileSex {
  return sex === 'male' || sex === 'female' ? sex : '';
}

export function buildAccountProfileDraft(
  account: AccountRecord | null | undefined,
): AccountProfileFormDraft {
  const p = account?.profile ?? null;
  return {
    name: account?.name ?? '',
    sex: normalizeProfileSex((p?.sex as AccountProfileSex) ?? ''),
    birthDate: p?.birthDate ?? '',
    birthPlace: p?.birthPlace ?? '',
    alias: p?.alias ?? '',
    education: p?.education ?? '',
    occupation: p?.occupation ?? '',
    phone: p?.phone ?? account?.phoneNumber ?? '',
    email: p?.email ?? account?.email ?? '',
    currentResidence: p?.currentResidence ?? '',
    biography: p?.biography ?? '',
  };
}

export function validateAccountProfileFields(
  draft: AccountProfileFormDraft,
): AccountProfileFieldErrors {
  const errors: AccountProfileFieldErrors = {};
  if (!draft.name.trim()) errors.name = '请输入姓名';
  if (draft.sex !== 'male' && draft.sex !== 'female') {
    errors.sex = '请选择性别';
  }
  if (!draft.birthDate.trim()) errors.birthDate = '请选择出生日期';
  return errors;
}

export function validateAccountProfileDraft(
  draft: AccountProfileFormDraft,
): string | null {
  const errors = validateAccountProfileFields(draft);
  return errors.name ?? errors.sex ?? errors.birthDate ?? null;
}

function emptyToNull(val: string): string | null {
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function toUpdateAccountPayload(
  draft: AccountProfileFormDraft,
): UpdateAccountInput {
  return {
    name: draft.name.trim(),
    profile: {
      sex: (draft.sex || 'unknown') as Exclude<AccountProfileSex, ''>,
      birthDate: draft.birthDate.trim(),
      birthPlace: emptyToNull(draft.birthPlace),
      alias: emptyToNull(draft.alias),
      education: emptyToNull(draft.education),
      occupation: emptyToNull(draft.occupation),
      phone: emptyToNull(draft.phone),
      email: emptyToNull(draft.email),
      currentResidence: emptyToNull(draft.currentResidence),
      biography: emptyToNull(draft.biography),
    },
  };
}

export function isAccountProfileDirty(
  draft: AccountProfileFormDraft,
  baseline: AccountProfileFormDraft,
): boolean {
  return (
    draft.name !== baseline.name ||
    draft.sex !== baseline.sex ||
    draft.birthDate !== baseline.birthDate ||
    draft.birthPlace !== baseline.birthPlace ||
    draft.alias !== baseline.alias ||
    draft.education !== baseline.education ||
    draft.occupation !== baseline.occupation ||
    draft.phone !== baseline.phone ||
    draft.email !== baseline.email ||
    draft.currentResidence !== baseline.currentResidence ||
    draft.biography !== baseline.biography
  );
}
