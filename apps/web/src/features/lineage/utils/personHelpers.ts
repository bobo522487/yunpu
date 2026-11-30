import {
  getParents,
  resolveAttachedSpouseAnchorId,
  type LineageGraphIndex,
} from '../domain/lineageGraphIndex';
import {
  createLineageReadModel,
  getSpouseSortScore,
  sortChildrenChronologically,
  toChineseNumber,
  toChineseOrderPrefix,
  type LineageReadModel,
} from '../domain/lineageReadModel';
import type { PersonRecord, RelationKind } from '../types';

export {
  getBirthComparableRange,
  getComparableDateRange,
  toSortableDateNumber,
  type ComparableDateRange,
} from './dateRange';
export {
  getSpouseSortScore,
  sortChildrenChronologically,
  toChineseOrderPrefix,
};
export {
  ALIAS_TYPE_OPTIONS,
  formatAliasItemDisplayName,
  formatAliasItemRomanized,
  formatAliasItemToSummaryString,
  formatPersonAliases,
  getPersonAliases,
  getPersonAliasItems,
  normalizeAliasItems,
  parseAliasInput,
  parseLegacyAliasString,
  syncAliasesFromItems,
} from './personAliases';
export {
  buildBiographyPreviewData,
  type LiveBiographySummary,
} from './personBiography';

export const RELATION_TYPE_OPTIONS: RelationKind[] = [
  '生子',
  '抚子',
  '养子',
  '继子',
  '赘子',
  '义子',
  '出继',
  '出嗣',
  '承嗣',
  '出祧',
  '兼祧',
  '出绍',
  '过继',
  '承继',
  '奉祀',
  '无(断代)',
];

export const FEMALE_RELATION_TYPE_OPTIONS: RelationKind[] = [
  '生女',
  '继女',
  '养女',
];

export const SPOUSE_TYPE_OPTIONS = ['妻子', '丈夫', '配偶'] as const;

export const SPOUSE_RANK_OPTIONS = ['原配', '继配', '三配', '四配'] as const;

export const SPOUSE_RANK_ORDER: Record<string, number> = {
  原配: 1,
  元配: 1,
  正室: 1,
  继配: 2,
  次配: 2,
  再配: 2,
  三配: 3,
  四配: 4,
  五配: 5,
  六配: 6,
};

const readModelCache = new WeakMap<
  PersonRecord[],
  WeakMap<LineageGraphIndex, LineageReadModel>
>();

function getCachedReadModel(
  allPersons: PersonRecord[],
  graphIndex: LineageGraphIndex
): LineageReadModel {
  let byIndex = readModelCache.get(allPersons);
  if (!byIndex) {
    byIndex = new WeakMap();
    readModelCache.set(allPersons, byIndex);
  }
  let model = byIndex.get(graphIndex);
  if (!model) {
    model = createLineageReadModel(allPersons, graphIndex);
    byIndex.set(graphIndex, model);
  }
  return model;
}

/** A spouse node is an attached (married-in) spouse resolved via canonical graph topology. */
export function isAttachedSpouseNode(
  graphIndex: LineageGraphIndex,
  personId: string
): boolean {
  return Boolean(resolveAttachedSpouseAnchorId(graphIndex, personId));
}

export function getDerivedChildren(
  allPersons: PersonRecord[],
  parentId: string,
  graphIndex: LineageGraphIndex
): PersonRecord[] {
  return getCachedReadModel(allPersons, graphIndex).getChildren(parentId);
}

export function getDerivedSpouses(
  allPersons: PersonRecord[],
  partnerId: string,
  graphIndex: LineageGraphIndex
): PersonRecord[] {
  return getCachedReadModel(allPersons, graphIndex).getSpouses(partnerId);
}

export function computeSpouseOrderIndex(
  person: PersonRecord,
  allPersons: PersonRecord[],
  graphIndex: LineageGraphIndex
): number {
  return getCachedReadModel(allPersons, graphIndex).getSpouseOrderIndex(
    person.id
  );
}

export function getDescendantExclusionSet(
  allPersons: PersonRecord[],
  personId: string,
  graphIndex: LineageGraphIndex
): Set<string> {
  return getCachedReadModel(allPersons, graphIndex).getDescendantExclusionSet(personId);
}

export function formatSpouseSequenceLabel(orderNum: number): string {
  if (orderNum === 1) return '原配';
  if (orderNum === 2) return '继配';
  return `${toChineseNumber(orderNum)}配`;
}

export function getDefaultRelationType(
  person: Pick<PersonRecord, 'id' | 'gender'>,
  graphIndex: LineageGraphIndex,
  partnerGender?: 'male' | 'female' | 'unknown'
): RelationKind {
  if (isAttachedSpouseNode(graphIndex, person.id)) {
    if (person.gender === 'male') return '丈夫';
    if (person.gender === 'female') return '妻子';
    if (partnerGender === 'male') return '妻子';
    if (partnerGender === 'female') return '丈夫';
    return '配偶';
  }
  return person.gender === 'female' ? '生女' : '生子';
}

export function getExtraRelationBadge(
  person: Pick<PersonRecord, 'id' | 'gender'>,
  graphIndex: LineageGraphIndex,
  partnerGender?: 'male' | 'female' | 'unknown'
): string | undefined {
  if (isAttachedSpouseNode(graphIndex, person.id)) return undefined;
  const rel = getParents(graphIndex, person.id)
    .map((edge) => edge.roleLabel?.trim())
    .find((label): label is string => Boolean(label));
  if (!rel) return undefined;
  const defaultRel = getDefaultRelationType(person, graphIndex, partnerGender);
  if (rel === defaultRel) return undefined;
  return rel;
}

export function computeAutoRankLabel(
  person: PersonRecord,
  allPersons: PersonRecord[],
  graphIndex: LineageGraphIndex
): string {
  return getCachedReadModel(allPersons, graphIndex).getRankLabel(person.id);
}

export {
  getPersonPrimaryTitle,
  hydratePersonDraft,
  normalizeEventType,
  normalizePersonForSave,
} from './personNormalization';
