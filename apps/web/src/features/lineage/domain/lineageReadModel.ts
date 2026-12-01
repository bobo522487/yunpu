import { getPersonDateDisplay } from '../../date-input';
import { getPersonPlaceDisplay } from '../../place-input';
import type { BiographyPreviewPreferences, PersonAliasRecord, PersonRecord } from '../types';
import { getBirthComparableRange } from '../utils/dateRange';
import { formatPersonAliases, getPersonAliasItems } from '../utils/personAliases';
import {
  buildBiographyPreviewData,
  type LiveBiographySummary,
} from '../utils/personBiography';
import {
  formatHeaderBirthLine,
  resolvePersonDisplayName,
  resolvePersonRelationshipHeader,
  resolveRomanizedDisplayName,
} from '../utils/personDisplay';
import { getPersonPrimaryTitle } from '../utils/personNormalization';
import {
  buildPersonalEvents,
  type PersonalEventItem,
} from '../utils/personEvents';
import {
  getChildren,
  getParents,
  getPrimaryParentId,
  getSpouses,
  isAttachedSpouseNode,
  resolveAttachedSpouseAnchorId,
  type LineageGraphIndex,
} from './lineageGraphIndex';
import {
  derivePersonFamilyModel,
  type PersonFamilyModel,
} from './personFamilyModel';

export interface PersonDisplayView {
  displayName: string;
  romanizedDisplay: string;
  relationshipSubtitle: string;
  headerBirthLine: string;
  aliasItems: PersonAliasRecord[];
  aliasesText: string;
}

export interface PersonSummaryOptions {
  rankOverride?: string;
  childrenNamesOverride?: string[];
}

export interface LineageReadModel {
  readonly graphIndex: LineageGraphIndex;
  readonly clanSurname: string;
  readonly personById: ReadonlyMap<string, PersonRecord>;
  getPerson: (personId: string) => PersonRecord | null;
  isAttachedSpouse: (personId: string) => boolean;
  getSpouseAnchorId: (personId: string) => string | null;
  getChildren: (parentId: string) => PersonRecord[];
  getSpouses: (partnerId: string) => PersonRecord[];
  getSpouseOrderIndex: (personId: string) => number;
  getDescendantExclusionSet: (personId: string) => Set<string>;
  getRankLabel: (personId: string) => string;
  getAliasesText: (personId: string) => string;
  getDisplay: (personId: string) => PersonDisplayView;
  getFamilyUnits: (personId: string) => PersonFamilyModel | null;
  getPersonalEvents: (personId: string) => PersonalEventItem[];
  getBiography: (personId: string, prefs?: BiographyPreviewPreferences) => LiveBiographySummary | null;
  getSummary: (personId: string, options?: PersonSummaryOptions) => string;
}

const CHINESE_DIGITS = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'];

export function toChineseNumber(num: number): string {
  if (num <= 0) return String(num);
  if (num < 10) return CHINESE_DIGITS[num];
  if (num === 10) return '十';
  if (num < 20) return `十${CHINESE_DIGITS[num % 10]}`;
  if (num < 100) {
    const tens = Math.floor(num / 10);
    const ones = num % 10;
    return `${CHINESE_DIGITS[tens]}十${ones > 0 ? CHINESE_DIGITS[ones] : ''}`;
  }
  return String(num);
}

export function toChineseOrderPrefix(orderNum: number): string {
  if (orderNum === 1) return '长';
  if (orderNum === 2) return '次';
  return toChineseNumber(orderNum);
}

export function getFallbackOrderScore(person: PersonRecord): number {
  if (person.siblingOrder !== undefined) return person.siblingOrder;
  if (person.biographyOrder !== undefined) return person.biographyOrder;
  return 50;
}

/**
 * Sort children chronologically by birth date when comparable (oldest first),
 * preserving siblingOrder / biographyOrder for undated or overlapping dates.
 */
export const getSpouseSortScore = getFallbackOrderScore;

export function sortChildrenChronologically(
  children: PersonRecord[],
): PersonRecord[] {
  const baseSorted = [...children].sort(
    (a, b) => getFallbackOrderScore(a) - getFallbackOrderScore(b),
  );
  if (baseSorted.length <= 1) return baseSorted;

  const datedSlots: number[] = [];
  const datedItems: Array<{
    person: PersonRecord;
    range: { start: number; end: number };
    baseIdx: number;
  }> = [];

  baseSorted.forEach((person, idx) => {
    const range = getBirthComparableRange(person);
    if (range) {
      datedSlots.push(idx);
      datedItems.push({ person, range, baseIdx: idx });
    }
  });

  if (datedItems.length <= 1) return baseSorted;

  const n = datedItems.length;
  const inDegree = new Array<number>(n).fill(0);
  const adj: number[][] = Array.from({ length: n }, () => []);

  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (i !== j && datedItems[i].range.end < datedItems[j].range.start) {
        adj[i].push(j);
        inDegree[j] += 1;
      }
    }
  }

  const orderedDated: PersonRecord[] = [];
  const available: number[] = [];
  for (let i = 0; i < n; i++) {
    if (inDegree[i] === 0) available.push(i);
  }

  while (available.length > 0) {
    available.sort((i, j) => datedItems[i].baseIdx - datedItems[j].baseIdx);
    const cur = available.shift()!;
    orderedDated.push(datedItems[cur].person);
    for (const nxt of adj[cur]) {
      inDegree[nxt] -= 1;
      if (inDegree[nxt] === 0) available.push(nxt);
    }
  }

  if (orderedDated.length !== n) return baseSorted;

  const result = [...baseSorted];
  datedSlots.forEach((slotIdx, i) => {
    result[slotIdx] = orderedDated[i];
  });
  return result;
}

const DEFAULT_BIOGRAPHY_PREFS: BiographyPreviewPreferences = {
  showBirth: true,
  showBirthDetail: true,
  showLife: true,
  showDeath: true,
  showDeathDetail: true,
  showBiography: true,
  showChildren: true,
  showRemarks: true,
  showPrivateInfo: false,
};

const EMPTY_DISPLAY: PersonDisplayView = {
  displayName: '',
  romanizedDisplay: '',
  relationshipSubtitle: '',
  headerBirthLine: '',
  aliasItems: [],
  aliasesText: '',
};

/**
 * Deep in-process read model indexed once per (persons, graphIndex, clanSurname).
 * Concentrates topology-dependent display, rank, family, timeline, biography, and summary derivations.
 */
export function createLineageReadModel(
  persons: PersonRecord[],
  graphIndex: LineageGraphIndex,
  clanSurname = '',
): LineageReadModel {
  const personById = new Map<string, PersonRecord>(
    persons.map((person) => [person.id, person]),
  );
  const childrenCache = new Map<string, PersonRecord[]>();
  const spousesCache = new Map<string, PersonRecord[]>();
  const rankCache = new Map<string, string>();

  const getPerson = (personId: string): PersonRecord | null =>
    personById.get(personId) ?? null;

  const isAttachedSpouse = (personId: string): boolean =>
    Boolean(resolveAttachedSpouseAnchorId(graphIndex, personId));

  const getSpouseAnchorId = (personId: string): string | null =>
    resolveAttachedSpouseAnchorId(graphIndex, personId);

  const deriveChildren = (parentId: string): PersonRecord[] => {
    const cached = childrenCache.get(parentId);
    if (cached) return cached;
    const seen = new Set<string>();
    const children: PersonRecord[] = [];
    for (const edge of getChildren(graphIndex, parentId)) {
      if (seen.has(edge.childId)) continue;
      seen.add(edge.childId);
      const child = personById.get(edge.childId);
      if (child) children.push(child);
    }
    const sorted = sortChildrenChronologically(children);
    childrenCache.set(parentId, sorted);
    return sorted;
  };

  const deriveSpouses = (partnerId: string): PersonRecord[] => {
    const cached = spousesCache.get(partnerId);
    if (cached) return cached;
    const seen = new Set<string>();
    const spouses: Array<{ person: PersonRecord; sortOrder: number }> = [];
    for (const edge of getSpouses(graphIndex, partnerId)) {
      if (seen.has(edge.spouseId)) continue;
      seen.add(edge.spouseId);
      const person = personById.get(edge.spouseId);
      if (!person) continue;
      spouses.push({ person, sortOrder: edge.sortOrder ?? 100 });
    }
    const result = spouses
      .sort(
        (a, b) =>
          getFallbackOrderScore(a.person) - getFallbackOrderScore(b.person) ||
          a.sortOrder - b.sortOrder ||
          a.person.id.localeCompare(b.person.id),
      )
      .map((item) => item.person);
    spousesCache.set(partnerId, result);
    return result;
  };

  const getSpouseOrderIndex = (personId: string): number => {
    const person = personById.get(personId);
    if (!person) return 1;
    if (!isAttachedSpouse(personId)) {
      return person.siblingOrder || 1;
    }
    const anchorId = getSpouseAnchorId(personId);
    if (!anchorId) return person.siblingOrder || 1;
    const spouses = deriveSpouses(anchorId);
    const idx = spouses.findIndex((spouse) => spouse.id === personId);
    return idx >= 0 ? idx + 1 : person.siblingOrder || 1;
  };

  const getDescendantExclusionSet = (personId: string): Set<string> => {
    const excluded = new Set<string>([personId]);
    const queue: string[] = [personId];
    while (queue.length > 0) {
      const currentId = queue.shift()!;
      for (const edge of getChildren(graphIndex, currentId)) {
        if (!excluded.has(edge.childId)) {
          excluded.add(edge.childId);
          queue.push(edge.childId);
        }
      }
    }
    return excluded;
  };

  const getRankLabel = (personId: string): string => {
    const cached = rankCache.get(personId);
    if (cached !== undefined) return cached;
    const person = personById.get(personId);
    if (!person || isAttachedSpouse(personId)) { rankCache.set(personId, ''); return ''; }
    const primaryParentId = getPrimaryParentId(graphIndex, personId);
    if (!primaryParentId) {
      const rootLabel = person.generation === 1 ? '始祖' : '首节点';
      rankCache.set(personId, rootLabel);
      return rootLabel;
    }
    if (person.gender === 'unknown') return '';
    const allChildren = deriveChildren(primaryParentId);
    const isFemale = person.gender === 'female';
    const sameGenderGroup = allChildren.filter(
      (child) => child.gender === person.gender,
    );
    if (sameGenderGroup.length <= 1) {
      return isFemale ? '之女' : '之男';
    }
    const idx = sameGenderGroup.findIndex((child) => child.id === personId);
    const orderNum = idx >= 0 ? idx + 1 : 1;
    const label = `${toChineseOrderPrefix(orderNum)}${isFemale ? '女' : '子'}`;
    rankCache.set(personId, label);
    return label;
  };

  const getAliasesText = (personId: string): string => {
    const person = personById.get(personId);
    return person ? formatPersonAliases(person) : '';
  };

  const getDisplay = (personId: string): PersonDisplayView => {
    const person = personById.get(personId);
    if (!person) return EMPTY_DISPLAY;
    return {
      displayName: resolvePersonDisplayName(person, clanSurname, graphIndex),
      romanizedDisplay: resolveRomanizedDisplayName(person),
      relationshipSubtitle: resolvePersonRelationshipHeader(
        person,
        persons,
        graphIndex,
      ),
      headerBirthLine: formatHeaderBirthLine(person),
      aliasItems: getPersonAliasItems(person),
      aliasesText: formatPersonAliases(person),
    };
  };

  const getFamilyUnits = (personId: string): PersonFamilyModel | null => {
    const person = personById.get(personId);
    if (!person) return null;
    return derivePersonFamilyModel(person, persons, clanSurname, graphIndex);
  };

  const getPersonalEvents = (personId: string): PersonalEventItem[] => {
    const person = personById.get(personId);
    if (!person) return [];
    return buildPersonalEvents(person);
  };

  const getBiography = (
    personId: string,
    prefs: BiographyPreviewPreferences = DEFAULT_BIOGRAPHY_PREFS,
  ): LiveBiographySummary | null => {
    const person = personById.get(personId);
    if (!person) return null;
    return buildBiographyPreviewData(person, persons, prefs, clanSurname, graphIndex);
  };

  const getSummary = (
    personId: string,
    options?: PersonSummaryOptions,
  ): string => {
    const person = personById.get(personId);
    if (!person) return '谱系谱名录存录，待补行传。';
    const parts: string[] = [];
    const aliasText = formatPersonAliases(person);
    if (aliasText) parts.push(`别名 ${aliasText}`);
    const rank =
      options?.rankOverride !== undefined
        ? options.rankOverride
        : getRankLabel(personId);
    if (rank) parts.push(rank);
    const birthDisplay = getPersonDateDisplay(person, 'birth');
    if (birthDisplay) parts.push(`生于${birthDisplay}`);
    const primaryTitle = getPersonPrimaryTitle(person);
    if (primaryTitle) parts.push(primaryTitle);

    const spouses = deriveSpouses(personId);
    if (spouses.length > 0) {
      const spText = spouses
        .map((s) => {
          const rel = getRankLabel(s.id) || '配';
          const fullName =
            s.surname?.trim() && !s.name.startsWith(s.surname.trim())
              ? `${s.surname.trim()}${s.name}`
              : s.name;
          const origin = s.notes?.trim() ? `（${s.notes.trim()}）` : '';
          return `${rel}${fullName}${origin}`;
        })
        .join('；');
      parts.push(spText);
    }

    const deathDisplay = getPersonDateDisplay(person, 'death');
    if (deathDisplay) parts.push(`卒于${deathDisplay}`);
    const burialPlaceText = getPersonPlaceDisplay(person, 'burial').trim();
    if (burialPlaceText) parts.push(`葬${burialPlaceText}`);
    if (person.biography) parts.push(person.biography);

    const childrenNames =
      options?.childrenNamesOverride ??
      deriveChildren(personId)
        .map((c) => c.name)
        .filter(Boolean);
    if (childrenNames.length > 0) {
      parts.push(`子：${childrenNames.join('、')}`);
    }
    return parts.filter(Boolean).join('。') || '谱系谱名录存录，待补行传。';
  };

  return {
    graphIndex,
    clanSurname,
    personById,
    getPerson,
    isAttachedSpouse,
    getSpouseAnchorId,
    getChildren: deriveChildren,
    getSpouses: deriveSpouses,
    getSpouseOrderIndex,
    getDescendantExclusionSet,
    getRankLabel,
    getAliasesText,
    getDisplay,
    getFamilyUnits,
    getPersonalEvents,
    getBiography,
    getSummary,
  };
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
  const defaultRel = person.gender === 'female' ? '生女' : '生子';
  if (rel === defaultRel) return undefined;
  void partnerGender;
  return rel;
}
