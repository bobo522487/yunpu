import type { GenealogyDateInput, UpdatePersonAggregateInput } from '@yunpu/shared';
import type { GenealogyDate } from '../../date-input';
import type { GenealogyPlace } from '../../place-input';
import type { PersonDto } from '../api';
import type { PersonGender } from '../types';
import { composeDisplayName } from '../utils/nameUtils';
import { getPersonVitalEvent, getPrimaryName } from '../utils/personDisplay';

export type VitalQuickEditField = 'name' | 'gender' | 'birth' | 'death' | null;

export type PersonAggregateMutation = Omit<UpdatePersonAggregateInput, 'version'>;

export interface VitalNameSubmitInput {
  surname: string;
  name: string;
  romSurname: string;
  romName: string;
  romSuffix?: string;
  existingSuffix?: string;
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

export function buildVitalBirthMutation(
  person: Pick<PersonDto, 'events'>,
  input: {
    structuredDate: GenealogyDate | null;
    structuredPlace: GenealogyPlace | null;
    summary: string;
  },
): PersonAggregateMutation | null {
  const existing = getPersonVitalEvent(person, 'birth');
  const cleanSummary = input.summary.trim();
  const structuredDate = (input.structuredDate ?? null) as GenealogyDateInput | null;
  const structuredPlace = input.structuredPlace ?? null;
  const hasAny = Boolean(structuredDate || structuredPlace || cleanSummary);

  if (!hasAny) {
    return existing ? { events: { deleteIds: [existing.id] } } : null;
  }

  if (existing) {
    return {
      events: {
        update: [
          {
            id: existing.id,
            type: 'birth',
            structuredDate,
            structuredPlace,
            description: cleanSummary || null,
          },
        ],
      },
    };
  }

  return {
    events: {
      create: [
        {
          type: 'birth',
          structuredDate,
          structuredPlace,
          ...(cleanSummary ? { description: cleanSummary } : {}),
        },
      ],
    },
  };
}

export function buildVitalDeathMutation(
  person: Pick<PersonDto, 'events' | 'isLiving'>,
  input: {
    status: 'living' | 'deceased';
    structuredDate: GenealogyDate | null;
    structuredPlace: GenealogyPlace | null;
  },
): PersonAggregateMutation | null {
  const existing = getPersonVitalEvent(person, 'death');

  if (input.status === 'living') {
    if (person.isLiving && !existing) return null;
    return {
      person: {
        isLiving: true,
        deathYear: null,
      },
      ...(existing ? { events: { deleteIds: [existing.id] } } : {}),
    };
  }

  const structuredDate = (input.structuredDate ?? null) as GenealogyDateInput | null;
  const structuredPlace = input.structuredPlace ?? null;
  const hasDateOrPlace = Boolean(structuredDate || structuredPlace);
  const markDeceased = person.isLiving ? { person: { isLiving: false } } : {};

  if (existing) {
    return {
      ...markDeceased,
      events: {
        update: [
          {
            id: existing.id,
            type: 'death',
            structuredDate,
            structuredPlace,
          },
        ],
      },
    };
  }

  if (hasDateOrPlace) {
    return {
      ...markDeceased,
      events: {
        create: [
          {
            type: 'death',
            structuredDate,
            structuredPlace,
          },
        ],
      },
    };
  }

  return person.isLiving ? { person: { isLiving: false } } : null;
}
