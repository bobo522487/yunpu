import type {
  CreatePersonInput,
  CreateRelativeInput,
  UpdatePersonAggregateInput,
} from '@yunpu/shared';
import {
  createPersonRequest,
  createRelativeRequest,
  deletePersonRequest,
  fetchLineageGraph,
  fetchLineagePersonsPage,
  fetchPersonDetail,
  reorderPersonChildrenRequest,
  updatePersonAggregateRequest,
  type CreateRelativePayload,
  type DerivedPersonAvatarDto,
  type LineageDto,
  type LineageGraphPayload,
  type PersonAggregatePayload,
  type PersonAttributeDto,
  type PersonDto,
  type PersonMediaLinkItem,
} from '../api';
import {
  buildLineageGraphIndex,
  type LineageGraphIndex,
} from './lineageGraphIndex';
import {
  httpPersonMediaTransport,
  type PersonMediaTransportPort,
} from './personMediaActions';

export type LineageViewScope = 'wufu' | 'full';

export type PersonAggregateMutation = Omit<
  UpdatePersonAggregateInput,
  'version'
>;

export type PersonDetailLoadStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface LineageTransportPort extends Partial<PersonMediaTransportPort> {
  fetchGraph: (
    projectId: string,
    lineageId: string,
  ) => Promise<LineageGraphPayload>;
  searchPersonsRemote?: (
    projectId: string,
    params: { lineageId: string; q: string; limit?: number },
  ) => Promise<{ persons: PersonDto[] }>;
  fetchPersonDetail: (
    projectId: string,
    personId: string,
  ) => Promise<{ person: PersonDto }>;
  createPerson: (
    projectId: string,
    payload: CreatePersonInput,
  ) => Promise<{ person: PersonDto }>;
  updatePersonAggregate: (
    projectId: string,
    personId: string,
    payload: UpdatePersonAggregateInput,
  ) => Promise<PersonAggregatePayload>;
  createRelative: (
    projectId: string,
    payload: CreateRelativeInput,
  ) => Promise<CreateRelativePayload>;
  deletePerson: (projectId: string, personId: string) => Promise<unknown>;
  reorderPersonChildren?: (
    projectId: string,
    personId: string,
    childIds: string[],
  ) => Promise<{ updatedCount: number }>;
}

export const httpLineageTransport: LineageTransportPort = {
  fetchGraph: fetchLineageGraph,
  searchPersonsRemote: (projectId, params) =>
    fetchLineagePersonsPage(projectId, params),
  fetchPersonDetail,
  createPerson: createPersonRequest,
  updatePersonAggregate: updatePersonAggregateRequest,
  createRelative: createRelativeRequest,
  deletePerson: deletePersonRequest,
  reorderPersonChildren: reorderPersonChildrenRequest,
  ...httpPersonMediaTransport,
};

export interface FocusedPersonDetailSnapshot {
  personId: string | null;
  person: PersonDto | null;
  isDetailHydrated: boolean;
  detailStatus: PersonDetailLoadStatus;
  detailError: string | null;
  mediaStatus: PersonDetailLoadStatus;
  mediaError: string | null;
  actionError: string | null;
  attributes: PersonAttributeDto[];
  mediaItems: PersonMediaLinkItem[];
}

export const EMPTY_FOCUSED_PERSON_DETAIL_SNAPSHOT: FocusedPersonDetailSnapshot = {
  personId: null,
  person: null,
  isDetailHydrated: false,
  detailStatus: 'idle',
  detailError: null,
  mediaStatus: 'idle',
  mediaError: null,
  actionError: null,
  attributes: [],
  mediaItems: [],
};

export interface LineageSessionSnapshot {
  graph: LineageGraphPayload | null;
  graphIndex: LineageGraphIndex;
  persons: PersonDto[];
  selectedPersonId: string | null;
  selectedPerson: PersonDto | null;
  focusedDetail: FocusedPersonDetailSnapshot;
  viewScope: LineageViewScope;
  wufuRootPersonId: string | null;
  isPending: boolean;
  isDetailFetching: boolean;
  detailError: string | null;
  mutationError: string | null;
  isVersionConflict: boolean;
}

export interface CreateLineageSessionOptions {
  projectId: string;
  lineage: LineageDto;
  clanSurname: string;
  transport?: LineageTransportPort;
  selectedPersonId?: string | null;
  viewScope?: LineageViewScope;
  wufuRootPersonId?: string | null;
  onMutated?: () => Promise<void> | void;
  onRefresh?: () => Promise<void> | void;
}

/** 内部子控制器共享的窄宿主端口（避免循环依赖 `lineageSession.ts`）。 */
export interface LineageSessionHost {
  readonly projectId: string;
  readonly lineageId: string;
  readonly transport: LineageTransportPort;
  getSnapshot: () => LineageSessionSnapshot;
  emit: (next: LineageSessionSnapshot) => LineageSessionSnapshot;
  isDisposed: () => boolean;
  getClanSurname: () => string;
  getSelectedPersonId: () => string | null;
  setSelectedPersonIdValue: (nextId: string | null) => void;
  loadCanvas: (opts?: {
    reloadMedia?: boolean;
  }) => Promise<LineageSessionSnapshot>;
  onMutated?: () => Promise<void> | void;
}

export const EMPTY_LINEAGE_GRAPH_INDEX = buildLineageGraphIndex({
  persons: [],
  relations: [],
});

export const EMPTY_LINEAGE_SESSION_SNAPSHOT: LineageSessionSnapshot = {
  graph: null,
  graphIndex: EMPTY_LINEAGE_GRAPH_INDEX,
  persons: [],
  selectedPersonId: null,
  selectedPerson: null,
  focusedDetail: EMPTY_FOCUSED_PERSON_DETAIL_SNAPSHOT,
  viewScope: 'full',
  wufuRootPersonId: null,
  isPending: false,
  isDetailFetching: false,
  detailError: null,
  mutationError: null,
  isVersionConflict: false,
};

export function normalizeId(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

export function syncFocusedDetailFromGraph(
  currentDetail: FocusedPersonDetailSnapshot,
  graph: LineageGraphPayload,
): FocusedPersonDetailSnapshot {
  if (!currentDetail.personId) return currentDetail;
  const latest = graph.persons.find((p) => p.id === currentDetail.personId);
  if (!latest) return currentDetail;
  const nextAttributes = latest.attributes ?? currentDetail.attributes;
  const hasEvents = latest.events !== undefined;
  return {
    ...currentDetail,
    person: {
      ...latest,
      attributes: nextAttributes,
    },
    attributes: nextAttributes,
    ...(hasEvents
      ? {
          isDetailHydrated: true,
          detailStatus: 'ready' as const,
          detailError: null,
        }
      : {}),
  };
}

export function resolveSelectedPerson(
  graph: LineageGraphPayload | null,
  focusedDetail: FocusedPersonDetailSnapshot,
  selectedId: string | null,
): PersonDto | null {
  if (!selectedId) return null;
  if (focusedDetail.personId === selectedId && focusedDetail.person) {
    return focusedDetail.person;
  }
  return graph?.persons.find((p) => p.id === selectedId) ?? null;
}

export const hasCollectionOps = (ops?: {
  create?: unknown[];
  update?: unknown[];
  deleteIds?: string[];
}): boolean =>
  Boolean(
    ops && (ops.create?.length || ops.update?.length || ops.deleteIds?.length),
  );

export function hasAggregateMutationContent(
  mutation: PersonAggregateMutation,
): boolean {
  const hasPerson = Boolean(
    mutation.person && Object.keys(mutation.person).length > 0,
  );
  return (
    hasPerson ||
    hasCollectionOps(mutation.names) ||
    hasCollectionOps(mutation.events) ||
    hasCollectionOps(mutation.relations) ||
    hasCollectionOps(mutation.attributes)
  );
}

export function buildMergedPersonAvatarState(
  snapshot: LineageSessionSnapshot,
  personId: string,
  avatar: DerivedPersonAvatarDto,
  nextMediaItems?: PersonMediaLinkItem[],
): FocusedPersonDetailSnapshot {
  if (snapshot.focusedDetail.personId !== personId) {
    return snapshot.focusedDetail;
  }
  return {
    ...snapshot.focusedDetail,
    person: snapshot.focusedDetail.person
      ? {
          ...snapshot.focusedDetail.person,
          avatarKey: avatar.avatarKey,
          avatarAssetId: avatar.avatarAssetId,
        }
      : null,
    ...(nextMediaItems !== undefined ? { mediaItems: nextMediaItems } : {}),
  };
}
