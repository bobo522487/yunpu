import type { UpdatePersonAggregateInput } from '@yunpu/shared';
import type { PersonDto } from '../api';
import type { PersonGender } from '../types';
import { composeDisplayName } from '../utils/nameUtils';
import { getPrimaryName } from '../utils/personDisplay';

export type VitalQuickEditField = 'name' | 'gender' | null;

export type PersonAggregateMutation = Omit<UpdatePersonAggregateInput, 'version'>;

export interface VitalNameSubmitInput {
  surname: string;
  name: string;
  romSurname: string;
  romName: string;
  romSuffix?: string;
  existingSuffix?: string;
  sex?: PersonGender;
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
  const rSur = input.romSurname.trim() || null;
  const rNam = input.romName.trim() || null;
  const rSuffix = (input.romSuffix ?? input.existingSuffix)?.trim() || null;
  const primary = getPrimaryName(person);

  return {
    ok: true,
    mutation: {
      person: {
        surname: cleanSurname || null,
        ...(input.sex !== undefined ? { sex: input.sex } : {}),
      },
      names: primary
        ? {
            update: [
              {
                id: primary.id,
                value: displayName,
                surname: cleanSurname || null,
                romanizedSurname: rSur,
                romanizedName: rNam,
                romanizedSuffix: rSuffix,
              },
            ],
          }
        : {
            create: [
              {
                kind: 'formal',
                value: displayName,
                ...(cleanSurname ? { surname: cleanSurname } : {}),
                ...(rSur ? { romanizedSurname: rSur } : {}),
                ...(rNam ? { romanizedName: rNam } : {}),
                ...(rSuffix ? { romanizedSuffix: rSuffix } : {}),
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
