import { getPersonDateDisplay } from '../../date-input';
import {
  getParents,
  resolveAttachedSpouseAnchorId,
  type LineageGraphIndex,
} from '../domain/lineageGraphIndex';
import type { PersonRecord } from '../types';
import { extractGregorianYear } from './dateRange';
import { formatGivenName } from './nameUtils';
import { isAttachedSpouseNode } from '../domain/lineageGraphIndex';
import {
  createTopologyLookups,
  type ReadModelTopologyLookups,
} from '../domain/lineageTopology';

export interface FamilyMemberRow {
  key: string;
  personId?: string;
  displayName: string;
  avatarUrl?: string;
  gender: 'male' | 'female' | 'unknown';
  relationshipLabel: string;
  yearsLabel: string;
}

export interface ImmediateFamilyGroups {
  upperGroup: FamilyMemberRow[];
  lowerGroup: FamilyMemberRow[];
  totalCount: number;
}

function buildPersonLookup(
  allPersons: readonly PersonRecord[]
): Map<string, PersonRecord> {
  return new Map(allPersons.map((person) => [person.id, person]));
}

function resolveSpouseAnchorId(
  graphIndex: LineageGraphIndex,
  personId: string
): string | null {
  return resolveAttachedSpouseAnchorId(graphIndex, personId);
}

function resolveParentRecords(
  personId: string,
  graphIndex: LineageGraphIndex,
  personById: ReadonlyMap<string, PersonRecord>
): { parents: PersonRecord[]; father: PersonRecord | null; mother: PersonRecord | null } {
  const edges = getParents(graphIndex, personId);
  const parents = edges
    .map((edge) => personById.get(edge.parentId))
    .filter((parent): parent is PersonRecord => Boolean(parent));
  const fatherEdge = edges.find(
    (edge) =>
      edge.roleLabel?.includes('父') ||
      personById.get(edge.parentId)?.gender === 'male'
  );
  const motherEdge = edges.find(
    (edge) =>
      edge.roleLabel?.includes('母') ||
      personById.get(edge.parentId)?.gender === 'female'
  );
  const father = fatherEdge ? personById.get(fatherEdge.parentId) ?? null : null;
  const mother = motherEdge ? personById.get(motherEdge.parentId) ?? null : null;
  return { parents, father, mother };
}

export function resolvePersonDisplayName(
  person: PersonRecord,
  clanSurname: string = '',
  graphIndex: LineageGraphIndex
): string {
  const isSpouse = isAttachedSpouseNode(graphIndex, person.id);
  const effectiveSurname = isSpouse
    ? person.surname?.trim() || ''
    : person.surname?.trim() || clanSurname.trim();
  const baseName = isSpouse
    ? [
        effectiveSurname && !person.name.startsWith(effectiveSurname)
          ? effectiveSurname
          : '',
        person.name,
      ]
        .join('')
        .trim() || '配偶'
    : (() => {
        const given = formatGivenName(person.name, effectiveSurname);
        if (effectiveSurname && given && !given.startsWith(effectiveSurname)) {
          return `${effectiveSurname}${given}`;
        }
        return given || effectiveSurname;
      })();

  return [baseName, person.nameSuffix?.trim() || ''].join('') || '未命名';
}

export function resolveRomanizedDisplayName(person: PersonRecord): string {
  const parts = [
    person.romanizedName?.surname?.trim(),
    person.romanizedName?.name?.trim(),
    person.romanizedName?.suffix?.trim(),
  ].filter(Boolean);
  return parts.join(' ');
}

function formatCanvasGregorianYear(year: number | null): string {
  if (year === null) return '';
  return year < 0 ? `前${Math.abs(year)}` : String(year);
}

export function formatPersonGregorianLifespan(
  person: Pick<PersonRecord, 'status' | 'birth' | 'death' | 'birthYear' | 'deathYear'>
): string {
  const birthYear =
    extractGregorianYear(person.birth?.structuredDate) ??
    (typeof person.birthYear === 'number' ? person.birthYear : null);
  const isDeceased = person.status === 'deceased';
  const deathYear = isDeceased
    ? (extractGregorianYear(person.death?.structuredDate) ??
      (typeof person.deathYear === 'number' ? person.deathYear : null))
    : null;

  const birthStr = formatCanvasGregorianYear(birthYear);
  const deathStr = formatCanvasGregorianYear(deathYear);

  let base: string;
  if (birthStr && deathStr) {
    base = `${birthStr} - ${deathStr}`;
  } else if (birthStr) {
    base = isDeceased ? `${birthStr} - 歿` : `${birthStr} - 存`;
  } else if (deathStr) {
    base = `卒 ${deathStr}`;
  } else {
    base = isDeceased ? '歿' : '存';
  }

  const age = calculateAgeDisplay(person);
  return age !== null ? `${base} | ${age}` : base;
}

export function calculateAgeDisplay(
  person: Pick<PersonRecord, 'status' | 'birth' | 'death' | 'birthYear' | 'deathYear'>,
  atYear?: number | null
): number | null {
  if (
    atYear === undefined &&
    person.status === 'deceased' &&
    typeof person.death?.manualAge === 'number'
  ) {
    return person.death.manualAge;
  }

  const birthYear =
    extractGregorianYear(person.birth?.structuredDate) ??
    (typeof person.birthYear === 'number' ? person.birthYear : null);
  if (birthYear === null) return null;

  if (typeof atYear === 'number') {
    const diff = atYear - birthYear;
    return diff >= 0 && diff <= 130 ? diff : null;
  }

  if (person.status === 'deceased') {
    const deathYear =
      extractGregorianYear(person.death?.structuredDate) ??
      (typeof person.deathYear === 'number' ? person.deathYear : null);
    if (deathYear !== null) {
      const diff = deathYear - birthYear;
      return diff >= 0 && diff <= 130 ? diff : null;
    }
    return null;
  }

  const now = new Date();
  let age = now.getFullYear() - birthYear;
  const structured = person.birth?.structuredDate;
  if (structured?.kind === 'date' && structured.calendar === 'gregorian') {
    const parts = structured.parts as {
      month?: number | null;
      day?: number | null;
    };
    const m = parts.month;
    const d = parts.day;
    if (m) {
      const currentMonth = now.getMonth() + 1;
      const currentDay = now.getDate();
      if (currentMonth < m || (currentMonth === m && d && currentDay < d)) {
        age -= 1;
      }
    }
  }
  return age >= 0 && age <= 120 ? age : null;
}

export function formatPersonYearsSummary(person: PersonRecord): string {
  const birthYear =
    extractGregorianYear(person.birth?.structuredDate) ??
    (typeof person.birthYear === 'number' ? person.birthYear : null);
  const deathYear =
    person.status === 'deceased'
      ? (extractGregorianYear(person.death?.structuredDate) ??
        (typeof person.deathYear === 'number' ? person.deathYear : null))
      : null;

  if (birthYear !== null && deathYear !== null) {
    return `${birthYear} - ${deathYear}`;
  }
  if (birthYear !== null) {
    return person.status === 'living'
      ? `出生：${birthYear}`
      : `${birthYear} - 歿`;
  }
  if (deathYear !== null) {
    return `卒于：${deathYear}`;
  }

  const rawBirth = getPersonDateDisplay(person, 'birth').trim();
  const rawDeath =
    person.status === 'deceased' ? getPersonDateDisplay(person, 'death').trim() : '';

  if (rawBirth && rawDeath) return `${rawBirth} - ${rawDeath}`;
  if (rawBirth) return `出生：${rawBirth}`;
  if (rawDeath) return `卒于：${rawDeath}`;
  return person.status === 'living' ? '健在' : '已故';
}

export function formatHeaderBirthLine(person: PersonRecord): string {
  const birthDateText = getPersonDateDisplay(person, 'birth').trim();
  const deathDateText =
    person.status === 'deceased'
      ? getPersonDateDisplay(person, 'death').trim()
      : '';

  const age = calculateAgeDisplay(person);

  if (birthDateText && person.status === 'living') {
    return age !== null ? `${birthDateText}（年龄 ${age}）` : birthDateText;
  }
  if (birthDateText && deathDateText) {
    return age !== null
      ? `${birthDateText} – ${deathDateText}（享寿 ${age} 岁）`
      : `${birthDateText} – ${deathDateText}`;
  }
  if (birthDateText) {
    return age !== null
      ? `生于 ${birthDateText}（享寿 ${age} 岁）`
      : `生于 ${birthDateText}`;
  }
  if (deathDateText) {
    return age !== null
      ? `卒于 ${deathDateText}（享寿 ${age} 岁）`
      : `卒于 ${deathDateText}`;
  }
  return '';
}

export function resolvePersonRelationshipHeader(
  person: PersonRecord,
  allPersons: PersonRecord[],
  graphIndex: LineageGraphIndex,
  lookups?: Pick<ReadModelTopologyLookups, 'getRankLabel'>
): string {
  if (isAttachedSpouseNode(graphIndex, person.id)) {
    const role =
      person.gender === 'male'
        ? '丈夫'
        : person.gender === 'female'
          ? '妻子'
          : '配偶';
    return `第 ${person.generation} 世 · ${role}`;
  }

  const autoRank = (lookups ?? createTopologyLookups(allPersons, graphIndex)).getRankLabel(person.id);
  const titleParts = [`第 ${person.generation} 世`];
  if (person.relationTitle?.trim()) {
    titleParts.push(person.relationTitle.trim());
  } else if (autoRank) {
    titleParts.push(autoRank);
  }
  if (person.branchLabel?.trim()) {
    titleParts.push(person.branchLabel.trim());
  }
  return titleParts.join(' · ');
}

export function buildImmediateFamilyGroups(
  person: PersonRecord,
  allPersons: PersonRecord[],
  clanSurname: string = '',
  graphIndex: LineageGraphIndex,
  lookups?: ReadModelTopologyLookups
): ImmediateFamilyGroups {
  const personById = buildPersonLookup(allPersons);
  const topology = lookups ?? createTopologyLookups(allPersons, graphIndex);
  const upperGroup: FamilyMemberRow[] = [];
  const lowerGroup: FamilyMemberRow[] = [];
  const displayName = (target: PersonRecord): string =>
    resolvePersonDisplayName(target, clanSurname, graphIndex);

  const spouseNode = isAttachedSpouseNode(graphIndex, person.id);

  if (!spouseNode) {
    const { father, mother } = resolveParentRecords(
      person.id,
      graphIndex,
      personById
    );

    if (father) {
      upperGroup.push({
        key: `father-${father.id}`,
        personId: father.id,
        displayName: displayName(father),
        avatarUrl: father.avatarUrl,
        gender: father.gender,
        relationshipLabel: '父亲',
        yearsLabel: formatPersonYearsSummary(father),
      });

      const matchedMother =
        mother ?? topology.getSpouses(father.id)[0] ?? null;
      if (matchedMother) {
        upperGroup.push({
          key: `mother-${matchedMother.id}`,
          personId: matchedMother.id,
          displayName: displayName(matchedMother),
          avatarUrl: matchedMother.avatarUrl,
          gender: matchedMother.gender,
          relationshipLabel: '母亲',
          yearsLabel: formatPersonYearsSummary(matchedMother),
        });
      }

      const siblings = topology.getChildren(father.id).filter(
        (sibling) => sibling.id !== person.id
      );
      siblings.forEach((sibling) => {
        upperGroup.push({
          key: `sib-${sibling.id}`,
          personId: sibling.id,
          displayName: displayName(sibling),
          avatarUrl: sibling.avatarUrl,
          gender: sibling.gender,
          relationshipLabel: sibling.gender === 'female' ? '姐妹' : '兄弟',
          yearsLabel: formatPersonYearsSummary(sibling),
        });
      });
    } else if (mother) {
      upperGroup.push({
        key: `mother-${mother.id}`,
        personId: mother.id,
        displayName: displayName(mother),
        avatarUrl: mother.avatarUrl,
        gender: mother.gender,
        relationshipLabel: '母亲',
        yearsLabel: formatPersonYearsSummary(mother),
      });
    }
  }

  if (spouseNode) {
    const anchorId = resolveSpouseAnchorId(graphIndex, person.id);
    const primary = anchorId ? personById.get(anchorId) ?? null : null;
    if (primary) {
      lowerGroup.push({
        key: `partner-${primary.id}`,
        personId: primary.id,
        displayName: displayName(primary),
        avatarUrl: primary.avatarUrl,
        gender: primary.gender,
        relationshipLabel: primary.gender === 'male' ? '丈夫' : '妻子',
        yearsLabel: formatPersonYearsSummary(primary),
      });

      const primarySpouses = topology.getSpouses(primary.id);
      const children = topology.getChildren(primary.id).filter(
        (child) => {
          const parentIds = getParents(graphIndex, child.id).map(
            (edge) => edge.parentId
          );
          return (
            parentIds.includes(person.id) ||
            (parentIds.length <= 1 && primarySpouses[0]?.id === person.id)
          );
        }
      );

      children.forEach((child) => {
        lowerGroup.push({
          key: `child-${child.id}`,
          personId: child.id,
          displayName: displayName(child),
          avatarUrl: child.avatarUrl,
          gender: child.gender,
          relationshipLabel: child.gender === 'female' ? '女儿' : '儿子',
          yearsLabel: formatPersonYearsSummary(child),
        });
      });
    }
  } else {
    topology.getSpouses(person.id).forEach((spouse) => {
      const baseRole =
        spouse.gender === 'male'
          ? '丈夫'
          : spouse.gender === 'female'
            ? '妻子'
            : '配偶';
      lowerGroup.push({
        key: `spouse-${spouse.id}`,
        personId: spouse.id,
        displayName: displayName(spouse),
        avatarUrl: spouse.avatarUrl,
        gender: spouse.gender,
        relationshipLabel: baseRole,
        yearsLabel: formatPersonYearsSummary(spouse),
      });
    });

    topology.getChildren(person.id).forEach((child) => {
      lowerGroup.push({
        key: `child-${child.id}`,
        personId: child.id,
        displayName: displayName(child),
        avatarUrl: child.avatarUrl,
        gender: child.gender,
        relationshipLabel: child.gender === 'female' ? '女儿' : '儿子',
        yearsLabel: formatPersonYearsSummary(child),
      });
    });
  }

  return {
    upperGroup,
    lowerGroup,
    totalCount: upperGroup.length + lowerGroup.length,
  };
}

export function formatVitalGenderText(
  gender: PersonRecord['gender'],
): string {
  if (gender === 'male') return '男';
  if (gender === 'female') return '女';
  return '未知';
}
