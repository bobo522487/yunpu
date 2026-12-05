import type { PersonDto } from '../api';
import type { PersonGender } from '../types';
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
  getSpouses: (partnerId: string) => PersonDto[];
  getChildren: (parentId: string) => PersonDto[];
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

export function getFallbackOrderScore(
  person: Pick<PersonDto, 'id'>,
  graphIndex?: LineageGraphIndex,
): number {
  const sortOrder = graphIndex?.primaryParentByChild.get(person.id)?.sortOrder;
  return typeof sortOrder === 'number' ? sortOrder : 50;
}

export const getSpouseSortScore = getFallbackOrderScore;

export function sortChildrenChronologically(
  children: PersonDto[],
  graphIndex?: LineageGraphIndex,
  edgeSortByChildId?: ReadonlyMap<string, number | null>,
): PersonDto[] {
  const resolveOrder = (child: PersonDto) =>
    edgeSortByChildId?.get(child.id) ?? getFallbackOrderScore(child, graphIndex);

  const baseSorted = [...children].sort(
    (a, b) => resolveOrder(a) - resolveOrder(b),
  );
  if (baseSorted.length <= 1) return baseSorted;

  const datedSlots: number[] = [];
  const datedItems: Array<{
    person: PersonDto;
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

  const orderedDated: PersonDto[] = [];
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
  personById: ReadonlyMap<string, PersonDto>,
  graphIndex: LineageGraphIndex,
  parentId: string,
): PersonDto[] {
  const seen = new Set<string>();
  const children: PersonDto[] = [];
  const edgeSortByChildId = new Map<string, number | null>();
  for (const edge of getChildren(graphIndex, parentId)) {
    if (seen.has(edge.childId)) continue;
    seen.add(edge.childId);
    const child = personById.get(edge.childId);
    if (child) {
      children.push(child);
      edgeSortByChildId.set(child.id, edge.sortOrder);
    }
  }
  return sortChildrenChronologically(children, graphIndex, edgeSortByChildId);
}

export function resolveOrderedSpouses(
  personById: ReadonlyMap<string, PersonDto>,
  graphIndex: LineageGraphIndex,
  partnerId: string,
): PersonDto[] {
  const seen = new Set<string>();
  const spouses: Array<{ person: PersonDto; sortOrder: number }> = [];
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
        a.sortOrder - b.sortOrder || a.person.id.localeCompare(b.person.id),
    )
    .map((item) => item.person);
}

export function resolveRankLabel(
  personById: ReadonlyMap<string, PersonDto>,
  graphIndex: LineageGraphIndex,
  personId: string,
  getChildrenFn: (parentId: string) => PersonDto[] = (pid) =>
    resolveOrderedChildren(personById, graphIndex, pid),
): string {
  const person = personById.get(personId);
  if (!person || Boolean(resolveAttachedSpouseAnchorId(graphIndex, personId))) {
    return '';
  }
  const primaryParentId = getPrimaryParentId(graphIndex, personId);
  if (!primaryParentId) {
    const relativeGeneration =
      graphIndex.projectionByPerson.get(personId)?.generation ?? 0;
    return relativeGeneration === 0 ? '始祖' : '首节点';
  }
  if (person.sex === 'unknown' || person.sex === 'other') return '';
  const allChildren = getChildrenFn(primaryParentId);
  const isFemale = person.sex === 'female';
  const sameGenderGroup = allChildren.filter(
    (child) => child.sex === person.sex,
  );
  if (sameGenderGroup.length <= 1) {
    return isFemale ? '之女' : '之男';
  }
  const idx = sameGenderGroup.findIndex((child) => child.id === personId);
  const orderNum = idx >= 0 ? idx + 1 : 1;
  return `${toChineseOrderPrefix(orderNum)}${isFemale ? '女' : '子'}`;
}

export function createTopologyLookups(
  allPersons: PersonDto[],
  graphIndex: LineageGraphIndex,
): ReadModelTopologyLookups {
  const personById = new Map(allPersons.map((p) => [p.id, p]));
  const childrenCache = new Map<string, PersonDto[]>();
  const spousesCache = new Map<string, PersonDto[]>();
  const rankCache = new Map<string, string>();

  const getOrderedChildren = (parentId: string): PersonDto[] => {
    const cached = childrenCache.get(parentId);
    if (cached) return cached;
    const sorted = resolveOrderedChildren(personById, graphIndex, parentId);
    childrenCache.set(parentId, sorted);
    return sorted;
  };

  const getOrderedSpouses = (partnerId: string): PersonDto[] => {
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
  person: Pick<PersonDto, 'id' | 'sex'>,
  graphIndex: LineageGraphIndex,
  partnerGender?: PersonGender,
): string | undefined {
  if (isAttachedSpouseNode(graphIndex, person.id)) return undefined;
  const rel = getParents(graphIndex, person.id)
    .map((edge) => edge.roleLabel?.trim())
    .find((label): label is string => Boolean(label));
  if (!rel) return undefined;
  const defaultRel = person.sex === 'female' ? '生女' : '生子';
  if (rel === defaultRel) return undefined;
  void partnerGender;
  return rel;
}
