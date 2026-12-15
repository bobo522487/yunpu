import type { UpdatePersonAggregateInput } from '@yunpu/shared';
import type { PersonDto } from '../api';
import type { PersonGender } from '../types';
import { composeDisplayName } from '../utils/nameUtils';
import { getPrimaryName } from '../utils/personDisplay';
import { isBiographyManuallyEdited } from './personBiographyGenerator';

export type VitalQuickEditField = 'name' | 'gender' | null;

export type PersonAggregateMutation = Omit<UpdatePersonAggregateInput, 'version'>;

export interface VitalNameSubmitInput {
  surname: string;
  name: string;
  sex?: PersonGender;
  isLiving?: boolean;
  generationWord?: string;
  relationTitle?: string;
}

export function buildVitalNameMutation(
  person: Pick<PersonDto, 'names'>,
  input: VitalNameSubmitInput,
):
  | { ok: true; mutation: PersonAggregateMutation }
  | { ok: false; error: string } {
  const cleanName = input.name.trim();
  const cleanSurname = input.surname.trim();
  if (!cleanName && !cleanSurname) {
    return { ok: false, error: '请填写姓氏或名字' };
  }

  const resolvedGiven = cleanName || cleanSurname;
  const displayName = composeDisplayName(
    cleanSurname || undefined,
    resolvedGiven,
  );
  const primary = getPrimaryName(person);

  return {
    ok: true,
    mutation: {
      person: {
        surname: cleanSurname || null,
        ...(input.sex !== undefined ? { sex: input.sex } : {}),
        ...(input.isLiving !== undefined ? { isLiving: input.isLiving } : {}),
        ...(input.generationWord !== undefined
          ? { generationWord: input.generationWord.trim() || null }
          : {}),
        ...(input.relationTitle !== undefined
          ? { relationTitle: input.relationTitle.trim() || null }
          : {}),
      },
      names: primary
        ? {
            update: [
              {
                id: primary.id,
                value: displayName,
                surname: cleanSurname || null,
              },
            ],
          }
        : {
            create: [
              {
                kind: 'formal',
                value: displayName,
                ...(cleanSurname ? { surname: cleanSurname } : {}),
                isPrimary: true,
              },
            ],
          },
    },
  };
}

export function buildVitalGenderMutation(
  sex: PersonGender,
): PersonAggregateMutation {
  return {
    person: { sex },
  };
}

/** 构造行传保存的聚合写变更；若内容与手工编辑标记均无变化则返回 null */
export function buildBiographySaveMutation(
  person: Pick<PersonDto, 'biography' | 'biographyManual'>,
  draft: string,
  autoBiography: string,
): PersonAggregateMutation | null {
  const trimmed = draft.trim();
  const isManual = trimmed.length > 0 && trimmed !== autoBiography.trim();
  const currentManual = isBiographyManuallyEdited(person);
  if (
    trimmed === (person.biography?.trim() ?? '') &&
    isManual === currentManual
  ) {
    return null;
  }
  return {
    person: {
      biography: trimmed || null,
      biographyManual: isManual,
    },
  };
}
