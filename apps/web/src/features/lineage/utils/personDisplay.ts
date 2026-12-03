import { PERSON_EVENT_TYPES, type PersonEventType } from '@yunpu/shared';
import { formatGenealogyDate } from '../../date-input';
import { formatGenealogyPlace } from '../../place-input';
import {
  type PersonDto,
  type PersonEventDto,
  type PersonNameDto,
  projectMediaUrl,
} from '../api';
import {
  getParents,
  isAttachedSpouseNode,
  resolveAttachedSpouseAnchorId,
  type LineageGraphIndex,
} from '../domain/lineageGraphIndex';
import {
  createTopologyLookups,
  type ReadModelTopologyLookups,
} from '../domain/lineageTopology';
import type { PersonGender, PersonStatus } from '../types';
import { extractGregorianYear } from './dateRange';
import { formatGivenName } from './nameUtils';

export type VitalDateOrPlaceField = 'birth' | 'death' | 'burial';

export function nonEmptyOrUndefined(value?: string | null): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

export function nonEmptyOrNull(value?: string | null): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

const VALID_EVENT_TYPES: ReadonlySet<PersonEventType> = new Set(
  PERSON_EVENT_TYPES,
);

export function normalizeEventType(rawType: unknown): PersonEventType {
  if (rawType === 'honor') return 'career';
  if (
    typeof rawType === 'string' &&
    VALID_EVENT_TYPES.has(rawType as PersonEventType)
  ) {
    return rawType as PersonEventType;
  }
  return 'other';
}

export function getPrimaryName(
  person: Pick<PersonDto, 'names'> | null | undefined,
): PersonNameDto | undefined {
  return person?.names?.find((n) => n.isPrimary);
}

export function getPersonGivenName(
  person: Pick<PersonDto, 'displayName' | 'surname'> | null | undefined,
): string {
  if (!person) return '';
  const display = person.displayName.trim();
  const surname = person.surname?.trim() ?? '';
  if (surname && display.startsWith(surname) && display.length > surname.length) {
    return display.slice(surname.length);
  }
  return display;
}

export function getPersonAvatarUrl(
  projectId: string | undefined,
  person: Pick<PersonDto, 'avatarKey'> | null | undefined,
): string | undefined {
  if (!projectId || !person?.avatarKey) return undefined;
  return projectMediaUrl(projectId, person.avatarKey);
}

export function getPersonGender(
  person: Pick<PersonDto, 'sex'> | null | undefined,
): PersonGender {
  if (person?.sex === 'male') return 'male';
  if (person?.sex === 'female') return 'female';
  return 'unknown';
}

export function getPersonStatus(
  person: Pick<PersonDto, 'isLiving'> | null | undefined,
): PersonStatus {
  return person?.isLiving ? 'living' : 'deceased';
}

export function getPersonGeneration(
  personId: string,
  graphIndex: LineageGraphIndex,
): number {
  const anchorId = resolveAttachedSpouseAnchorId(graphIndex, personId) ?? personId;
  const gen = graphIndex.projectionByPerson.get(anchorId)?.generation;
  return typeof gen === 'number' ? gen + 1 : 1;
}

export function getPersonSiblingSortOrder(
  personId: string,
  graphIndex: LineageGraphIndex,
): number | null {
  return graphIndex.primaryParentByChild.get(personId)?.sortOrder ?? null;
}

export function getPersonSpouseSortOrder(
  partnerId: string,
  spouseId: string,
  graphIndex: LineageGraphIndex,
): number | null {
  return (
    graphIndex.spousesByPerson
      .get(partnerId)
      ?.find((edge) => edge.spouseId === spouseId)?.sortOrder ?? null
  );
}

export function getPersonVitalEvent(
  person: Pick<PersonDto, 'events'> | null | undefined,
  type: VitalDateOrPlaceField,
): PersonEventDto | undefined {
  return person?.events?.find((ev) => ev.type === type);
}

export function getPersonDeathCause(
  person: Pick<PersonDto, 'events'> | null | undefined,
): string {
  const meta = getPersonVitalEvent(person, 'death')?.metadata;
  if (!meta || typeof meta !== 'object') return '';
  const cause = (meta as Record<string, unknown>).cause;
  return typeof cause === 'string' ? cause.trim() : '';
}

export function getPersonDeathManualAge(
  person: Pick<PersonDto, 'events'> | null | undefined,
): number | undefined {
  const meta = getPersonVitalEvent(person, 'death')?.metadata;
  if (!meta || typeof meta !== 'object') return undefined;
  const raw = (meta as Record<string, unknown>).manualAge;
  return typeof raw === 'number' && Number.isFinite(raw) && raw >= 0
    ? Math.round(raw)
    : undefined;
}

export function getPersonDateDisplay(
  person: Pick<PersonDto, 'events'> | null | undefined,
  field: VitalDateOrPlaceField,
): string {
  const ev = getPersonVitalEvent(person, field);
  if (!ev?.structuredDate) return '';
  return formatGenealogyDate(ev.structuredDate);
}

export function getPersonPlaceDisplay(
  person: Pick<PersonDto, 'events'> | null | undefined,
  field: VitalDateOrPlaceField,
): string {
  const ev = getPersonVitalEvent(person, field);
  if (!ev?.structuredPlace) return '';
  return formatGenealogyPlace(ev.structuredPlace);
}

export function getPersonPrimaryTitle(
  person: Pick<PersonDto, 'events'> | null | undefined,
): string {
  const firstCareer = person?.events?.find((ev) => ev.type === 'career');
  return firstCareer?.description?.trim() || '';
}

export interface FamilyMemberRow {
  key: string;
  personId?: string;
  displayName: string;
  avatarUrl?: string;
  gender: PersonGender;
  relationshipLabel: string;
  yearsLabel: string;
}

export interface ImmediateFamilyGroups {
  upperGroup: FamilyMemberRow[];
  lowerGroup: FamilyMemberRow[];
  totalCount: number;
}

function buildPersonLookup(
  allPersons: readonly PersonDto[],
): Map<string, PersonDto> {
  return new Map(allPersons.map((person) => [person.id, person]));
}

function resolveParentRecords(
  personId: string,
  graphIndex: LineageGraphIndex,
  personById: ReadonlyMap<string, PersonDto>,
): { parents: PersonDto[]; father: PersonDto | null; mother: PersonDto | null } {
  const edges = getParents(graphIndex, personId);
  const parents = edges
    .map((edge) => personById.get(edge.parentId))
    .filter((parent): parent is PersonDto => Boolean(parent));
  const fatherEdge = edges.find(
    (edge) =>
      edge.roleLabel?.includes('父') ||
      personById.get(edge.parentId)?.sex === 'male',
  );
  const motherEdge = edges.find(
    (edge) =>
      edge.roleLabel?.includes('母') ||
      personById.get(edge.parentId)?.sex === 'female',
  );
  const father = fatherEdge ? personById.get(fatherEdge.parentId) ?? null : null;
  const mother = motherEdge ? personById.get(motherEdge.parentId) ?? null : null;
  return { parents, father, mother };
}

export function resolvePersonDisplayName(
  person: Pick<PersonDto, 'id' | 'displayName' | 'surname'>,
  clanSurname: string = '',
  graphIndex: LineageGraphIndex,
): string {
  const isSpouse = isAttachedSpouseNode(graphIndex, person.id);
  const rawGiven = getPersonGivenName(person);
  const effectiveSurname = isSpouse
    ? person.surname?.trim() || ''
    : person.surname?.trim() || clanSurname.trim();
  const baseName = isSpouse
    ? [
        effectiveSurname && !person.displayName.startsWith(effectiveSurname)
          ? effectiveSurname
          : '',
        person.displayName,
      ]
        .join('')
        .trim() || '配偶'
    : (() => {
        const given = formatGivenName(rawGiven, effectiveSurname);
        if (effectiveSurname && given && !given.startsWith(effectiveSurname)) {
          return `${effectiveSurname}${given}`;
        }
        return given || effectiveSurname;
      })();

  return baseName || '未命名';
}

export function resolveRomanizedDisplayName(
  person: Pick<PersonDto, 'names'>,
): string {
  const primary = getPrimaryName(person);
  const parts = [
    primary?.romanizedSurname?.trim(),
    primary?.romanizedName?.trim(),
    primary?.romanizedSuffix?.trim(),
  ].filter(Boolean);
  return parts.join(' ');
}

function formatCanvasGregorianYear(year: number | null): string {
  if (year === null) return '';
  return year < 0 ? `前${Math.abs(year)}` : String(year);
}

export function formatPersonGregorianLifespan(
  person: Pick<PersonDto, 'isLiving' | 'birthYear' | 'deathYear' | 'events'>,
): string {
  const birthYear =
    extractGregorianYear(getPersonVitalEvent(person, 'birth')?.structuredDate) ??
    (typeof person.birthYear === 'number' ? person.birthYear : null);
  const isDeceased = !person.isLiving;
  const deathYear = isDeceased
    ? (extractGregorianYear(getPersonVitalEvent(person, 'death')?.structuredDate) ??
      (typeof person.deathYear === 'number' ? person.deathYear : null))
    : null;

  const birthStr = formatCanvasGregorianYear(birthYear);
  const deathStr = formatCanvasGregorianYear(deathYear);

  if (birthStr && deathStr) return `${birthStr} - ${deathStr}`;
  if (birthStr) return isDeceased ? `${birthStr} - 歿` : `${birthStr} - 存`;
  if (deathStr) return `卒 ${deathStr}`;
  return isDeceased ? '歿' : '存';
}

export function calculateAgeDisplay(
  person: Pick<PersonDto, 'isLiving' | 'birthYear' | 'deathYear' | 'events'>,
  atYear?: number | null,
): number | null {
  const manualAge = getPersonDeathManualAge(person);
  if (atYear === undefined && !person.isLiving && typeof manualAge === 'number') {
    return manualAge;
  }

  const birthEv = getPersonVitalEvent(person, 'birth');
  const birthYear =
    extractGregorianYear(birthEv?.structuredDate) ??
    (typeof person.birthYear === 'number' ? person.birthYear : null);
  if (birthYear === null) return null;

  if (typeof atYear === 'number') {
    const diff = atYear - birthYear;
    return diff >= 0 && diff <= 130 ? diff : null;
  }

  if (!person.isLiving) {
    const deathYear =
      extractGregorianYear(getPersonVitalEvent(person, 'death')?.structuredDate) ??
      (typeof person.deathYear === 'number' ? person.deathYear : null);
    if (deathYear !== null) {
      const diff = deathYear - birthYear;
      return diff >= 0 && diff <= 130 ? diff : null;
    }
    return null;
  }

  const now = new Date();
  let age = now.getFullYear() - birthYear;
  const structured = birthEv?.structuredDate;
  if (structured?.kind === 'date' && structured.calendar === 'gregorian') {
    const m = structured.parts.month;
    const d = structured.parts.day;
    if (m) {
      const currentMonth = now.getMonth() + 1;
      const currentDay = now.getDate();
      if (currentMonth < m || (currentMonth === m && d && currentDay < d)) {
        age -= 1;
      }
    }
  }
  return age >= 0 && age <= 130 ? age : null;
}

export function formatPersonYearsSummary(
  person: Pick<PersonDto, 'isLiving' | 'birthYear' | 'deathYear' | 'events'>,
): string {
  const birthYear =
    extractGregorianYear(getPersonVitalEvent(person, 'birth')?.structuredDate) ??
    (typeof person.birthYear === 'number' ? person.birthYear : null);
  const deathYear = !person.isLiving
    ? (extractGregorianYear(getPersonVitalEvent(person, 'death')?.structuredDate) ??
      (typeof person.deathYear === 'number' ? person.deathYear : null))
    : null;

  if (birthYear !== null && deathYear !== null) {
    return `${birthYear} - ${deathYear}`;
  }
  if (birthYear !== null) {
    return person.isLiving ? `出生：${birthYear}` : `${birthYear} - 歿`;
  }
  if (deathYear !== null) {
    return `卒于：${deathYear}`;
  }

  const rawBirth = getPersonDateDisplay(person, 'birth').trim();
  const rawDeath = !person.isLiving
    ? getPersonDateDisplay(person, 'death').trim()
    : '';

  if (rawBirth && rawDeath) return `${rawBirth} - ${rawDeath}`;
  if (rawBirth) return `出生：${rawBirth}`;
  if (rawDeath) return `卒于：${rawDeath}`;
  return person.isLiving ? '健在' : '已故';
}

export function formatHeaderBirthLine(
  person: Pick<PersonDto, 'isLiving' | 'birthYear' | 'deathYear' | 'events'>,
): string {
  const birthDateText = getPersonDateDisplay(person, 'birth').trim();
  const deathDateText = !person.isLiving
    ? getPersonDateDisplay(person, 'death').trim()
    : '';

  const age = calculateAgeDisplay(person);

  if (birthDateText && person.isLiving) {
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
  person: PersonDto,
  allPersons: PersonDto[],
  graphIndex: LineageGraphIndex,
  lookups?: Pick<ReadModelTopologyLookups, 'getRankLabel'>,
): string {
  const generation = getPersonGeneration(person.id, graphIndex);
  if (isAttachedSpouseNode(graphIndex, person.id)) {
    const role =
      person.sex === 'male'
        ? '丈夫'
        : person.sex === 'female'
          ? '妻子'
          : '配偶';
    return `第 ${generation} 世 · ${role}`;
  }

  const autoRank = (lookups ?? createTopologyLookups(allPersons, graphIndex)).getRankLabel(person.id);
  const titleParts = [`第 ${generation} 世`];
  if (person.relationTitle?.trim()) {
    titleParts.push(person.relationTitle.trim());
  } else if (autoRank) {
    titleParts.push(autoRank);
  }
  return titleParts.join(' · ');
}

export function buildImmediateFamilyGroups(
  person: PersonDto,
  allPersons: PersonDto[],
  clanSurname: string = '',
  graphIndex: LineageGraphIndex,
  lookups?: ReadModelTopologyLookups,
  projectId?: string,
): ImmediateFamilyGroups {
  const personById = buildPersonLookup(allPersons);
  const topology = lookups ?? createTopologyLookups(allPersons, graphIndex);
  const upperGroup: FamilyMemberRow[] = [];
  const lowerGroup: FamilyMemberRow[] = [];
  const displayName = (target: PersonDto): string =>
    resolvePersonDisplayName(target, clanSurname, graphIndex);

  const spouseNode = isAttachedSpouseNode(graphIndex, person.id);

  if (!spouseNode) {
    const { father, mother } = resolveParentRecords(
      person.id,
      graphIndex,
      personById,
    );

    if (father) {
      upperGroup.push({
        key: `father-${father.id}`,
        personId: father.id,
        displayName: displayName(father),
        avatarUrl: getPersonAvatarUrl(projectId, father),
        gender: getPersonGender(father),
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
          avatarUrl: getPersonAvatarUrl(projectId, matchedMother),
          gender: getPersonGender(matchedMother),
          relationshipLabel: '母亲',
          yearsLabel: formatPersonYearsSummary(matchedMother),
        });
      }

      const siblings = topology
        .getChildren(father.id)
        .filter((sibling) => sibling.id !== person.id);
      siblings.forEach((sibling) => {
        upperGroup.push({
          key: `sib-${sibling.id}`,
          personId: sibling.id,
          displayName: displayName(sibling),
          avatarUrl: getPersonAvatarUrl(projectId, sibling),
          gender: getPersonGender(sibling),
          relationshipLabel: sibling.sex === 'female' ? '姐妹' : '兄弟',
          yearsLabel: formatPersonYearsSummary(sibling),
        });
      });
    } else if (mother) {
      upperGroup.push({
        key: `mother-${mother.id}`,
        personId: mother.id,
        displayName: displayName(mother),
        avatarUrl: getPersonAvatarUrl(projectId, mother),
        gender: getPersonGender(mother),
        relationshipLabel: '母亲',
        yearsLabel: formatPersonYearsSummary(mother),
      });
    }
  }

  if (spouseNode) {
    const anchorId = resolveAttachedSpouseAnchorId(graphIndex, person.id);
    const primary = anchorId ? personById.get(anchorId) ?? null : null;
    if (primary) {
      lowerGroup.push({
        key: `partner-${primary.id}`,
        personId: primary.id,
        displayName: displayName(primary),
        avatarUrl: getPersonAvatarUrl(projectId, primary),
        gender: getPersonGender(primary),
        relationshipLabel: primary.sex === 'male' ? '丈夫' : '妻子',
        yearsLabel: formatPersonYearsSummary(primary),
      });

      const primarySpouses = topology.getSpouses(primary.id);
      const children = topology.getChildren(primary.id).filter((child) => {
        const parentIds = getParents(graphIndex, child.id).map(
          (edge) => edge.parentId,
        );
        return (
          parentIds.includes(person.id) ||
          (parentIds.length <= 1 && primarySpouses[0]?.id === person.id)
        );
      });

      children.forEach((child) => {
        lowerGroup.push({
          key: `child-${child.id}`,
          personId: child.id,
          displayName: displayName(child),
          avatarUrl: getPersonAvatarUrl(projectId, child),
          gender: getPersonGender(child),
          relationshipLabel: child.sex === 'female' ? '女儿' : '儿子',
          yearsLabel: formatPersonYearsSummary(child),
        });
      });
    }
  } else {
    topology.getSpouses(person.id).forEach((spouse) => {
      const baseRole =
        spouse.sex === 'male'
          ? '丈夫'
          : spouse.sex === 'female'
            ? '妻子'
            : '配偶';
      lowerGroup.push({
        key: `spouse-${spouse.id}`,
        personId: spouse.id,
        displayName: displayName(spouse),
        avatarUrl: getPersonAvatarUrl(projectId, spouse),
        gender: getPersonGender(spouse),
        relationshipLabel: baseRole,
        yearsLabel: formatPersonYearsSummary(spouse),
      });
    });

    topology.getChildren(person.id).forEach((child) => {
      lowerGroup.push({
        key: `child-${child.id}`,
        personId: child.id,
        displayName: displayName(child),
        avatarUrl: getPersonAvatarUrl(projectId, child),
        gender: getPersonGender(child),
        relationshipLabel: child.sex === 'female' ? '女儿' : '儿子',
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
  gender: PersonDto['sex'] | PersonGender,
): string {
  if (gender === 'male') return '男';
  if (gender === 'female') return '女';
  return '未知';
}
