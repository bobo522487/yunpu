import type { GenealogyDate } from '../../date-input';
import type { GenealogyPlace } from '../../place-input';
import type { PersonRecord } from '../types';

export type VitalQuickEditField = 'name' | 'gender' | 'birth' | 'death' | null;

export interface VitalNameSubmitInput {
  surname: string;
  name: string;
  romSurname: string;
  romName: string;
  existingSuffix?: string;
}

export function buildVitalNameUpdate(
  input: VitalNameSubmitInput,
): { ok: true; updates: Partial<PersonRecord> } | { ok: false; error: string } {
  const cleanName = input.name.trim();
  const cleanSurname = input.surname.trim();
  if (!cleanName && !cleanSurname) {
    return { ok: false, error: '请填写姓氏或名字' };
  }
  const rSur = input.romSurname.trim();
  const rNam = input.romName.trim();
  const rSuffix = input.existingSuffix?.trim();
  return {
    ok: true,
    updates: {
      surname: cleanSurname || undefined,
      name: cleanName || cleanSurname,
      romanizedName:
        rSur || rNam || rSuffix
          ? {
              ...(rSur ? { surname: rSur } : {}),
              ...(rNam ? { name: rNam } : {}),
              ...(rSuffix ? { suffix: rSuffix } : {}),
            }
          : undefined,
    },
  };
}

export function buildVitalBirthUpdate(input: {
  structuredDate: GenealogyDate | null;
  structuredPlace: GenealogyPlace | null;
  summary: string;
}): Partial<PersonRecord> {
  const cleanSummary = input.summary.trim();
  const nextBirth =
    input.structuredDate || input.structuredPlace || cleanSummary
      ? {
          ...(input.structuredDate
            ? { structuredDate: input.structuredDate }
            : {}),
          ...(input.structuredPlace
            ? { structuredPlace: input.structuredPlace }
            : {}),
          ...(cleanSummary ? { summary: cleanSummary } : {}),
        }
      : {};
  return { birth: nextBirth };
}

export function buildVitalDeathUpdate(input: {
  status: 'living' | 'deceased';
  structuredDate: GenealogyDate | null;
  structuredPlace: GenealogyPlace | null;
  prevDeath?: PersonRecord['death'];
}): Partial<PersonRecord> {
  if (input.status === 'living') {
    return { status: 'living', death: undefined };
  }
  const nextDeath: NonNullable<PersonRecord['death']> = {
    ...(input.prevDeath ?? {}),
    structuredDate: input.structuredDate ?? undefined,
    structuredPlace: input.structuredPlace ?? undefined,
  };
  return { status: 'deceased', death: nextDeath };
}
