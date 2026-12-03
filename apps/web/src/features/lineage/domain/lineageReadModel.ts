import type { PersonDto } from '../api';
import type { BiographyPreviewPreferences, PersonAliasRecord } from '../types';
import { formatPersonAliases, getPersonAliasItems } from '../utils/personAliases';
import {
  buildBiographyPreviewData,
  type LiveBiographySummary,
} from '../utils/personBiography';
import {
  formatHeaderBirthLine,
  getPersonDateDisplay,
  getPersonGivenName,
  getPersonPlaceDisplay,
  getPersonPrimaryTitle,
  getPersonSiblingSortOrder,
  resolvePersonDisplayName,
  resolvePersonRelationshipHeader,
  resolveRomanizedDisplayName,
} from '../utils/personDisplay';
import {
  buildPersonalEvents,
  type PersonalEventItem,
} from '../utils/personEvents';
import {
  getChildren,
  resolveAttachedSpouseAnchorId,
  type LineageGraphIndex,
} from './lineageGraphIndex';
import {
  createTopologyLookups,
  getExtraRelationBadge,
  getFallbackOrderScore,
  getSpouseSortScore,
  type ReadModelTopologyLookups,
  sortChildrenChronologically,
  toChineseNumber,
  toChineseOrderPrefix,
} from './lineageTopology';
import {
  derivePersonFamilyModel,
  type PersonFamilyModel,
} from './personFamilyModel';

export {
  getExtraRelationBadge,
  getFallbackOrderScore,
  getSpouseSortScore,
  sortChildrenChronologically,
  toChineseNumber,
  toChineseOrderPrefix,
};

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
  readonly personById: ReadonlyMap<string, PersonDto>;
  getPerson: (personId: string) => PersonDto | null;
  isAttachedSpouse: (personId: string) => boolean;
  getSpouseAnchorId: (personId: string) => string | null;
  getChildren: (parentId: string) => PersonDto[];
  getSpouses: (partnerId: string) => PersonDto[];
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
  persons: PersonDto[],
  graphIndex: LineageGraphIndex,
  clanSurname = '',
  projectId?: string,
): LineageReadModel {
  const personById = new Map<string, PersonDto>(
    persons.map((person) => [person.id, person]),
  );
  const topologyLookups: ReadModelTopologyLookups = createTopologyLookups(
    persons,
    graphIndex,
  );
  const {
    getChildren: deriveChildren,
    getSpouses: deriveSpouses,
    getRankLabel,
  } = topologyLookups;

  const getPerson = (personId: string): PersonDto | null =>
    personById.get(personId) ?? null;

  const isAttachedSpouse = (personId: string): boolean =>
    Boolean(resolveAttachedSpouseAnchorId(graphIndex, personId));

  const getSpouseAnchorId = (personId: string): string | null =>
    resolveAttachedSpouseAnchorId(graphIndex, personId);

  const getSpouseOrderIndex = (personId: string): number => {
    const person = personById.get(personId);
    if (!person) return 1;
    if (!isAttachedSpouse(personId)) {
      const sortOrder = getPersonSiblingSortOrder(personId, graphIndex);
      return sortOrder !== null ? sortOrder + 1 : 1;
    }
    const anchorId = getSpouseAnchorId(personId);
    if (!anchorId) return 1;
    const spouses = deriveSpouses(anchorId);
    const idx = spouses.findIndex((spouse) => spouse.id === personId);
    return idx >= 0 ? idx + 1 : 1;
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
        topologyLookups,
      ),
      headerBirthLine: formatHeaderBirthLine(person),
      aliasItems: getPersonAliasItems(person),
      aliasesText: formatPersonAliases(person),
    };
  };

  const getFamilyUnits = (personId: string): PersonFamilyModel | null => {
    const person = personById.get(personId);
    if (!person) return null;
    return derivePersonFamilyModel(
      person,
      persons,
      clanSurname,
      graphIndex,
      topologyLookups,
      projectId,
    );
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
    return buildBiographyPreviewData(
      person,
      persons,
      prefs,
      clanSurname,
      graphIndex,
      topologyLookups,
    );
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
            s.surname?.trim() && !s.displayName.startsWith(s.surname.trim())
              ? `${s.surname.trim()}${s.displayName}`
              : s.displayName;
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
        .map((c) => getPersonGivenName(c))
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
