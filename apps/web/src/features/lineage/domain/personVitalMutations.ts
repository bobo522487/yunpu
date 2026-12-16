import {
  buildBiographySaveCommand,
  buildVitalGenderCommand,
  buildVitalNameCommand,
} from '@yunpu/genealogy-core';
import type { UpdatePersonAggregateInput } from '@yunpu/shared';
import type { PersonDto } from '../api';
import type { PersonGender } from '../types';

export type VitalQuickEditField = 'name' | 'gender' | null;

export type PersonAggregateMutation = Omit<
  UpdatePersonAggregateInput,
  'version'
>;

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
  const result = buildVitalNameCommand(person, input);
  if (!result.ok) {
    return { ok: false, error: result.message };
  }
  return {
    ok: true,
    mutation: result.payload as PersonAggregateMutation,
  };
}

export function buildVitalGenderMutation(
  sex: PersonGender,
): PersonAggregateMutation {
  const result = buildVitalGenderCommand(sex);
  if (!result.ok) {
    return { person: { sex: 'unknown' } };
  }
  return result.payload as PersonAggregateMutation;
}

/** 构造行传保存的聚合写变更；若内容与手工编辑标记均无变化则返回 null */
export function buildBiographySaveMutation(
  person: Pick<PersonDto, 'biography' | 'biographyManual'>,
  draft: string,
  autoBiography: string,
): PersonAggregateMutation | null {
  const result = buildBiographySaveCommand(person, draft, { autoBiography });
  if (!result.ok || result.payload === null) {
    return null;
  }
  return result.payload as PersonAggregateMutation;
}
