import type { PersonRecord } from '../types';
import { getBirthComparableRange } from '../utils/dateRange';
import {
  getChildren,
  getParents,
  getPrimaryParentId,
  getSpouses,
  isAttachedSpouseNode,
  resolveAttachedSpouseAnchorId,
  type LineageGraphIndex,
} from './lineageGraphIndex';

export interface ReadModelTopologyLookups {
  getRankLabel: (personId: string) => string;
  getSpouses: (partnerId: string) => PersonRecord[];
  getChildren: (parentId: string) => PersonRecord[];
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

export function resolveOrderedChildren(
  personById: ReadonlyMap<string, PersonRecord>,
  graphIndex: LineageGraphIndex,
  parentId: string,
): PersonRecord[] {
  const seen = new Set<string>();
  const children: PersonRecord[] = [];
  for (const edge of getChildren(graphIndex, parentId)) {
    if (seen.has(edge.childId)) continue;
    seen.add(edge.childId);
    const child = personById.get(edge.childId);
    if (child) children.push(child);
  }
  return sortChildrenChronologically(children);
}

export function resolveOrderedSpouses(
  personById: ReadonlyMap<string, PersonRecord>,
  graphIndex: LineageGraphIndex,
  partnerId: string,
): PersonRecord[] {
  const seen = new Set<string>();
  const spouses: Array<{ person: PersonRecord; sortOrder: number }> = [];
  for (const edge of getSpouses(graphIndex, partnerId)) {
    if (seen.has(edge.spouseId)) continue;
    seen.add(edge.spouseId);
    const person = personById.get(edge.spouseId);
    if (!person) continue;
    spouses.push({ person, sortOrder: edge.sortOrder ?? 100 });
  }
  return spouses
    .sort(
      (a, b) =>
        getFallbackOrderScore(a.person) - getFallbackOrderScore(b.person) ||
        a.sortOrder - b.sortOrder ||
        a.person.id.localeCompare(b.person.id),
    )
    .map((item) => item.person);
}

export function resolveRankLabel(
  personById: ReadonlyMap<string, PersonRecord>,
  graphIndex: LineageGraphIndex,
  personId: string,
  getChildrenFn: (parentId: string) => PersonRecord[] = (pid) =>
    resolveOrderedChildren(personById, graphIndex, pid),
): string {
  const person = personById.get(personId);
  if (!person || Boolean(resolveAttachedSpouseAnchorId(graphIndex, personId))) {
    return '';
  }
  const primaryParentId = getPrimaryParentId(graphIndex, personId);
  if (!primaryParentId) {
    return person.generation === 1 ? '始祖' : '首节点';
  }
  if (person.gender === 'unknown') return '';
  const allChildren = getChildrenFn(primaryParentId);
  const isFemale = person.gender === 'female';
  const sameGenderGroup = allChildren.filter(
    (child) => child.gender === person.gender,
  );
  if (sameGenderGroup.length <= 1) {
    return isFemale ? '之女' : '之男';
  }
  const idx = sameGenderGroup.findIndex((child) => child.id === personId);
  const orderNum = idx >= 0 ? idx + 1 : 1;
  return `${toChineseOrderPrefix(orderNum)}${isFemale ? '女' : '子'}`;
}

export function createTopologyLookups(
  allPersons: PersonRecord[],
  graphIndex: LineageGraphIndex,
): ReadModelTopologyLookups {
  const personById = new Map(allPersons.map((p) => [p.id, p]));
  const childrenCache = new Map<string, PersonRecord[]>();
  const spousesCache = new Map<string, PersonRecord[]>();
  const rankCache = new Map<string, string>();

  const getOrderedChildren = (parentId: string): PersonRecord[] => {
    const cached = childrenCache.get(parentId);
    if (cached) return cached;
    const sorted = resolveOrderedChildren(personById, graphIndex, parentId);
    childrenCache.set(parentId, sorted);
    return sorted;
  };

  const getOrderedSpouses = (partnerId: string): PersonRecord[] => {
    const cached = spousesCache.get(partnerId);
    if (cached) return cached;
    const result = resolveOrderedSpouses(personById, graphIndex, partnerId);
    spousesCache.set(partnerId, result);
    return result;
  };

  const getRankLabel = (personId: string): string => {
    const cached = rankCache.get(personId);
    if (cached !== undefined) return cached;
    const label = resolveRankLabel(
      personById,
      graphIndex,
      personId,
      getOrderedChildren,
    );
    rankCache.set(personId, label);
    return label;
  };

  return {
    getRankLabel,
    getSpouses: getOrderedSpouses,
    getChildren: getOrderedChildren,
  };
}

export function getExtraRelationBadge(
  person: Pick<PersonRecord, 'id' | 'gender'>,
  graphIndex: LineageGraphIndex,
  partnerGender?: 'male' | 'female' | 'unknown',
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
