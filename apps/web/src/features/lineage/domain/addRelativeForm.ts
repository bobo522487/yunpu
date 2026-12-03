import { formatGenealogyDate, type GenealogyDate } from '../../date-input';
import { formatGenealogyPlace, type GenealogyPlace } from '../../place-input';
import type { PersonDto } from '../api';
import type {
  PersonGender,
  PersonRomanizedName,
  PersonStatus,
  RelationKind,
} from '../types';
import { toSurnamePinyin } from '../utils/nameUtils';
import {
  getPersonAvatarUrl,
  getPersonGender,
  getPersonGivenName,
  resolvePersonDisplayName,
} from '../utils/personDisplay';
import {
  getParents,
  getSpouses,
  isAttachedSpouseNode,
  type LineageGraphIndex,
  resolveAttachedSpouseAnchorId,
} from './lineageGraphIndex';
import { resolveOrderedSpouses } from './lineageTopology';
import { formatPersonLifespan } from './personFamilyModel';

export { formatPersonLifespan };

export type AddRelativeRelation = 'child' | 'spouse' | 'sibling' | 'parent';

export interface AddRelativeContext {
  relation: AddRelativeRelation;
  targetPerson: PersonDto;
  defaultGender?: PersonGender;
  motherInfo?: { motherId?: string; motherName?: string };
  initiatedFrom?: 'father' | 'mother';
}

export interface AddRelativeSubmitPayload {
  surname?: string;
  name: string;
  romanizedName?: PersonRomanizedName;
  gender: PersonGender;
  status: PersonStatus;
  relationType?: RelationKind;
  fatherRelationType?: RelationKind;
  motherRelationType?: RelationKind;
  motherId?: string;
  motherName?: string;
  shouldAutoCreateMother?: boolean;
  birthDate?: GenealogyDate | null;
  birthPlace?: GenealogyPlace | null;
  deathDate?: GenealogyDate | null;
  deathPlace?: GenealogyPlace | null;
  deathCause?: string;
  burialPlace?: GenealogyPlace | null;
  marriageDate?: GenealogyDate | null;
  marriagePlace?: GenealogyPlace | null;
}

export type ChildRelationCategory =
  | 'biological'
  | 'adoptive_heir'
  | 'foster'
  | 'step';

export const UNKNOWN_MOTHER_KEY = '__unknown_mother__';

export interface MotherOption {
  key: string;
  id?: string;
  name: string;
  avatarUrl?: string;
  lifespan?: string;
  isAutoCreateUnknown?: boolean;
}

export function buildMotherOptionsForFather(
  father: PersonDto,
  allPersons: PersonDto[],
  clanSurname: string,
  graphIndex: LineageGraphIndex,
  projectId?: string,
): MotherOption[] {
  const personById = new Map(allPersons.map((p) => [p.id, p]));
  const nodeSpouses = resolveOrderedSpouses(personById, graphIndex, father.id);
  const rawOptions: MotherOption[] = nodeSpouses.map((sp) => ({
    key: sp.id,
    id: sp.id,
    name: resolvePersonDisplayName(sp, clanSurname, graphIndex),
    avatarUrl: getPersonAvatarUrl(projectId, sp),
    lifespan: formatPersonLifespan(sp),
  }));

  const knownOptions = rawOptions.filter((opt) => opt.name !== '不详');
  const existingUnknown = rawOptions.find((opt) => opt.name === '不详');

  if (existingUnknown) {
    return [
      ...knownOptions,
      {
        ...existingUnknown,
        isAutoCreateUnknown: false,
      },
    ];
  }

  return [
    ...knownOptions,
    {
      key: UNKNOWN_MOTHER_KEY,
      id: undefined,
      name: '不详',
      isAutoCreateUnknown: true,
    },
  ];
}

export function resolveChildRelationValue(
  category: ChildRelationCategory,
  gender: PersonGender,
): RelationKind {
  switch (category) {
    case 'adoptive_heir':
      return '过继';
    case 'foster':
      return gender === 'female' ? '养女' : '养子';
    case 'step':
      return gender === 'female' ? '继女' : '继子';
    case 'biological':
    default:
      return gender === 'female' ? '生女' : '生子';
  }
}

export function getChildRelationSelectOptions(
  gender: PersonGender,
): Array<{ value: ChildRelationCategory; label: string }> {
  if (gender === 'female') {
    return [
      { value: 'biological', label: '生女' },
      { value: 'adoptive_heir', label: '过继 / 嗣女' },
      { value: 'foster', label: '养女' },
      { value: 'step', label: '继女' },
    ];
  }
  if (gender === 'male') {
    return [
      { value: 'biological', label: '生子' },
      { value: 'adoptive_heir', label: '过继 / 嗣子' },
      { value: 'foster', label: '养子' },
      { value: 'step', label: '继子' },
    ];
  }
  return [
    { value: 'biological', label: '生子女' },
    { value: 'adoptive_heir', label: '过继 / 嗣子' },
    { value: 'foster', label: '养子女' },
    { value: 'step', label: '继子女' },
  ];
}

// ---- Deep AddRelative Workflow (Context Builders, Draft Init & Payload Builder) ----

export function buildAddChildContext(params: {
  rawParent: PersonDto;
  allPersons: PersonDto[];
  graphIndex: LineageGraphIndex;
  gender?: 'male' | 'female';
  motherInfo?: { motherId?: string; motherName?: string };
}): AddRelativeContext {
  const { rawParent, allPersons, graphIndex, gender = 'male', motherInfo } =
    params;
  const anchorId = resolveAttachedSpouseAnchorId(graphIndex, rawParent.id);
  const isSpouseNode = Boolean(anchorId);
  const anchor =
    (anchorId ? allPersons.find((p) => p.id === anchorId) : null) || rawParent;
  const resolvedMotherId =
    motherInfo?.motherId || (isSpouseNode ? rawParent.id : undefined);
  const resolvedMotherName =
    motherInfo?.motherName ||
    (isSpouseNode
      ? [rawParent.surname?.trim() || '', getPersonGivenName(rawParent)]
          .filter(Boolean)
          .join('') || undefined
      : undefined);

  return {
    relation: 'child',
    targetPerson: anchor,
    defaultGender: gender,
    initiatedFrom: isSpouseNode ? 'mother' : 'father',
    motherInfo:
      resolvedMotherId || resolvedMotherName
        ? { motherId: resolvedMotherId, motherName: resolvedMotherName }
        : undefined,
  };
}

export function buildAddSiblingContext(params: {
  rawTarget: PersonDto;
  allPersons: PersonDto[];
  graphIndex: LineageGraphIndex;
  gender?: 'male' | 'female';
}): AddRelativeContext {
  const { rawTarget, allPersons, graphIndex, gender = 'male' } = params;
  const resolvedRefId =
    resolveAttachedSpouseAnchorId(graphIndex, rawTarget.id) || rawTarget.id;
  const refPerson =
    allPersons.find((p) => p.id === resolvedRefId) || rawTarget;
  return {
    relation: 'sibling',
    targetPerson: refPerson,
    defaultGender: gender,
  };
}

export function buildAddSpouseContext(params: {
  rawTarget: PersonDto;
  allPersons: PersonDto[];
  graphIndex: LineageGraphIndex;
}): AddRelativeContext {
  const { rawTarget, allPersons, graphIndex } = params;
  const partnerId =
    resolveAttachedSpouseAnchorId(graphIndex, rawTarget.id) || rawTarget.id;
  const partner = allPersons.find((p) => p.id === partnerId) || rawTarget;
  return {
    relation: 'spouse',
    targetPerson: partner,
    defaultGender: partner.sex === 'male' ? 'female' : 'male',
  };
}

export function buildAddParentContext(params: {
  target: PersonDto;
  allPersons: PersonDto[];
  graphIndex: LineageGraphIndex;
}): AddRelativeContext {
  const { target, allPersons, graphIndex } = params;
  const existingFatherId =
    getParents(graphIndex, target.id).find(
      (pe) => allPersons.find((p) => p.id === pe.parentId)?.sex !== 'female',
    )?.parentId ?? null;
  const existingFather = existingFatherId
    ? allPersons.find((p) => p.id === existingFatherId)
    : null;
  const existingFatherSpouses = existingFather
    ? getSpouses(graphIndex, existingFather.id)
    : [];
  const defaultGender: 'male' | 'female' =
    existingFather && existingFatherSpouses.length === 0 ? 'female' : 'male';

  return {
    relation: 'parent',
    targetPerson: target,
    defaultGender,
  };
}

export interface AddRelativeDraftInitialState {
  gender: PersonGender;
  surname: string;
  surnamePinyin: string;
  status: PersonStatus;
  selectedMotherKey: string;
}

export function initAddRelativeDraft(
  context: AddRelativeContext,
  allPersons: PersonDto[],
  clanSurname: string,
  graphIndex: LineageGraphIndex,
  projectId?: string,
): AddRelativeDraftInitialState {
  const { relation, targetPerson, defaultGender, motherInfo, initiatedFrom } =
    context;
  const targetGender = getPersonGender(targetPerson);
  const gender: PersonGender =
    defaultGender ||
    (relation === 'spouse'
      ? targetGender === 'male'
        ? 'female'
        : 'male'
      : 'male');

  const surname =
    relation === 'spouse'
      ? ''
      : relation === 'parent'
        ? gender === 'female'
          ? ''
          : isAttachedSpouseNode(graphIndex, targetPerson.id)
            ? targetPerson.surname?.trim() || ''
            : targetPerson.surname?.trim() || clanSurname.trim() || ''
        : targetPerson.surname?.trim() || clanSurname.trim() || '';

  const status: PersonStatus =
    relation === 'parent'
      ? 'deceased'
      : relation === 'spouse'
        ? targetPerson.isLiving
          ? 'living'
          : 'deceased'
        : 'living';

  let selectedMotherKey = '';
  if (relation === 'child') {
    const options = buildMotherOptionsForFather(
      targetPerson,
      allPersons,
      clanSurname,
      graphIndex,
      projectId,
    );
    const matched = motherInfo
      ? options.find(
          (opt) =>
            (motherInfo.motherId && opt.id === motherInfo.motherId) ||
            (motherInfo.motherName &&
              opt.name === motherInfo.motherName.trim()),
        )
      : undefined;
    if (initiatedFrom === 'mother' && motherInfo) {
      selectedMotherKey =
        matched?.key || options[0]?.key || UNKNOWN_MOTHER_KEY;
    } else {
      selectedMotherKey = (matched || options[0])?.key || UNKNOWN_MOTHER_KEY;
    }
  }

  return {
    gender,
    surname,
    surnamePinyin: toSurnamePinyin(surname),
    status,
    selectedMotherKey,
  };
}

export function buildAddRelativeSubmitPayload(params: {
  context: AddRelativeContext;
  surname: string;
  givenName: string;
  surnamePinyin: string;
  givenNamePinyin: string;
  gender: PersonGender;
  status: PersonStatus;
  fatherRelationCategory: ChildRelationCategory;
  motherRelationCategory: ChildRelationCategory;
  selectedMotherOption?: MotherOption;
  activeMotherDisplayName?: string;
  birthDate: GenealogyDate | null;
  birthPlace: GenealogyPlace | null;
  deathDate: GenealogyDate | null;
  deathPlace: GenealogyPlace | null;
  marriageDate: GenealogyDate | null;
  marriagePlace: GenealogyPlace | null;
}):
  | { ok: true; payload: AddRelativeSubmitPayload }
  | { ok: false; error: string } {
  const cleanSurname = params.surname.trim();
  const cleanGiven = params.givenName.trim();
  if (!cleanSurname && !cleanGiven) {
    return { ok: false, error: '请填写姓氏或名字' };
  }

  const normalizedGiven =
    cleanSurname &&
    cleanGiven.startsWith(cleanSurname) &&
    cleanGiven.length > cleanSurname.length
      ? cleanGiven.slice(cleanSurname.length).trim()
      : cleanGiven || cleanSurname;

  let childRelationPayload: Partial<AddRelativeSubmitPayload> = {};
  if (params.context.relation === 'child') {
    const resolvedFatherRelationType = resolveChildRelationValue(
      params.fatherRelationCategory,
      params.gender,
    );
    const resolvedMotherRelationType = resolveChildRelationValue(
      params.motherRelationCategory,
      params.gender,
    );
    const primaryRelationType =
      params.fatherRelationCategory !== 'biological'
        ? resolvedFatherRelationType
        : params.motherRelationCategory !== 'biological'
          ? resolvedMotherRelationType
          : resolvedFatherRelationType;

    if (params.context.initiatedFrom === 'mother') {
      childRelationPayload = {
        relationType: primaryRelationType,
        fatherRelationType: resolvedFatherRelationType,
        motherRelationType: resolvedMotherRelationType,
        motherId: params.context.motherInfo?.motherId,
        motherName:
          params.context.motherInfo?.motherName?.trim() ||
          params.activeMotherDisplayName ||
          '不详',
        shouldAutoCreateMother: false,
      };
    } else {
      const chosenMother = params.selectedMotherOption || {
        key: UNKNOWN_MOTHER_KEY,
        id: undefined,
        name: '不详',
        isAutoCreateUnknown: true,
      };
      childRelationPayload = {
        relationType: primaryRelationType,
        fatherRelationType: resolvedFatherRelationType,
        motherRelationType: resolvedMotherRelationType,
        motherId: chosenMother.id,
        motherName: chosenMother.name,
        shouldAutoCreateMother: Boolean(chosenMother.isAutoCreateUnknown),
      };
    }
  }

  const cleanSurnamePinyin = params.surnamePinyin.trim();
  const cleanGivenPinyin = params.givenNamePinyin.trim();
  const romanizedName: PersonRomanizedName | undefined =
    cleanSurnamePinyin || cleanGivenPinyin
      ? {
          ...(cleanSurnamePinyin ? { surname: cleanSurnamePinyin } : {}),
          ...(cleanGivenPinyin ? { name: cleanGivenPinyin } : {}),
        }
      : undefined;

  const isDeceased = params.status === 'deceased';
  const isSpouseMode = params.context.relation === 'spouse';

  return {
    ok: true,
    payload: {
      surname: cleanSurname || undefined,
      name: normalizedGiven,
      romanizedName,
      gender: params.gender,
      status: params.status,
      ...childRelationPayload,
      birthDate:
        params.birthDate && formatGenealogyDate(params.birthDate).trim()
          ? params.birthDate
          : null,
      birthPlace:
        params.birthPlace && formatGenealogyPlace(params.birthPlace).trim()
          ? params.birthPlace
          : null,
      deathDate:
        isDeceased &&
        params.deathDate &&
        formatGenealogyDate(params.deathDate).trim()
          ? params.deathDate
          : null,
      deathPlace:
        isDeceased &&
        params.deathPlace &&
        formatGenealogyPlace(params.deathPlace).trim()
          ? params.deathPlace
          : null,
      marriageDate:
        isSpouseMode &&
        params.marriageDate &&
        formatGenealogyDate(params.marriageDate).trim()
          ? params.marriageDate
          : null,
      marriagePlace:
        isSpouseMode &&
        params.marriagePlace &&
        formatGenealogyPlace(params.marriagePlace).trim()
          ? params.marriagePlace
          : null,
    },
  };
}
