import {
  buildCreateRelativeGraphCommand,
  buildParentEdgeDiff,
} from '@yunpu/genealogy-core';
import {
  LINEAGE_PARENT_RELATION_KINDS,
  type CreatePersonEventInput,
  type CreatePersonInput,
  type CreateRelativeInput,
  type UpdatePersonAggregateInput,
} from '@yunpu/shared';
import { ApiError, errorMessage } from '../../../lib/api';
import type { PersonDto } from '../api';
import { composeDisplayName } from '../utils/nameUtils';
import {
  nonEmptyOrUndefined,
  resolvePersonDisplayName,
} from '../utils/personDisplay';
import type {
  AddRelativeContext,
  AddRelativeSubmitPayload,
} from './addRelativeForm';
import { mergePersonDetailIntoGraph } from './lineageDtoAdapters';
import {
  buildLineageGraphIndex,
  getChildren,
  getParents,
  getSpouses,
  resolveAttachedSpouseAnchorId,
} from './lineageGraphIndex';
import {
  hasAggregateMutationContent,
  hasCollectionOps,
  syncFocusedDetailFromGraph,
  type LineageSessionHost,
  type PersonAggregateMutation,
} from './lineageSessionTypes';
import {
  generatePersonBiography,
  isBiographyManuallyEdited,
  withBiographyManualFlag,
} from './personBiographyGenerator';

/**
 * 世系人物写变更与自动传记级联编排器：
 * 通过 `@yunpu/genealogy-core` 生成新增亲属与改换父母载荷，
 * 保持 `runMutation` 错误状态、乐观锁冲突识别与 ADR-0080 自动传记同步。
 */
export function createLineageMutationActions(host: LineageSessionHost) {
  function clearError(): void {
    const snapshot = host.getSnapshot();
    if (
      !snapshot.mutationError &&
      !snapshot.isVersionConflict &&
      !snapshot.detailError
    ) {
      return;
    }
    host.emit({
      ...snapshot,
      detailError: null,
      mutationError: null,
      isVersionConflict: false,
    });
  }

  function recordError(
    err: unknown,
    overrides?: Partial<Pick<ReturnType<typeof host.getSnapshot>, 'isPending'>>,
  ): void {
    const snapshot = host.getSnapshot();
    host.emit({
      ...snapshot,
      ...overrides,
      mutationError: errorMessage(err),
      isVersionConflict:
        err instanceof ApiError && err.code === 'VERSION_CONFLICT',
    });
  }

  async function runMutation<T>(
    action: () => Promise<T>,
    fallback: T,
  ): Promise<T> {
    clearError();
    try {
      const result = await action();
      await host.onMutated?.();
      return result;
    } catch (err) {
      recordError(err);
      return fallback;
    }
  }

  /**
   * 人物新增或编辑后自动刷新并持久化未人工修改的 person.biography（ADR-0080）。
   * 若人物已人工编辑过 biography（或为存量非空 biography），则跳过不覆盖。
   */
  async function syncAutoBiographies(
    personIds: readonly string[],
  ): Promise<void> {
    const uniqueIds = Array.from(new Set(personIds.filter(Boolean)));
    const clanSurname = host.getClanSurname();
    for (const targetId of uniqueIds) {
      const current = host.getSnapshot();
      const graph = current.graph;
      if (!graph) return;
      const target = graph.persons.find((item) => item.id === targetId);
      if (!target) continue;
      if (isBiographyManuallyEdited(target)) continue;
      const nextBio = generatePersonBiography(
        target,
        graph.persons,
        current.graphIndex,
        { clanSurname },
      );
      if ((target.biography ?? '').trim() === nextBio.trim()) continue;
      try {
        const synced = await host.transport.updatePersonAggregate(
          host.projectId,
          targetId,
          {
            version: target.version,
            person: {
              biography: nextBio || null,
              extras: withBiographyManualFlag(target.extras, false),
            },
          },
        );
        const latest = host.getSnapshot();
        if (latest.graph) {
          const merged = mergePersonDetailIntoGraph(
            latest.graph,
            synced.person,
          );
          const graphIndex = buildLineageGraphIndex(merged);
          host.emit({
            ...latest,
            graph: merged,
            graphIndex,
            persons: merged.persons,
            focusedDetail: syncFocusedDetailFromGraph(
              latest.focusedDetail,
              merged,
            ),
          });
        }
      } catch {
        // 最佳努力同步传记：不因次级同步冲突阻断主业务保存
      }
    }
  }

  /** Explicit-intent aggregate mutation seam (PUT /persons/:personId/aggregate). */
  function updatePersonAggregate(
    personId: string,
    mutation: PersonAggregateMutation,
  ): Promise<boolean> {
    const snapshot = host.getSnapshot();
    if (!snapshot.graph) return Promise.resolve(false);
    return runMutation(async () => {
      if (!hasAggregateMutationContent(mutation)) return true;
      const latestBefore = host.getSnapshot();
      const dto = latestBefore.graph?.persons.find((p) => p.id === personId);
      if (!dto) return false;
      const result = await host.transport.updatePersonAggregate(
        host.projectId,
        personId,
        {
          version: dto.version,
          ...mutation,
        },
      );
      const isExplicitBiographyEdit = mutation.person?.biography !== undefined;
      const touchesIdentity =
        hasCollectionOps(mutation.names) ||
        mutation.person?.surname !== undefined ||
        mutation.person?.sex !== undefined ||
        hasCollectionOps(mutation.relations);
      const touchesSpouseVisibleVital =
        touchesIdentity ||
        mutation.person?.isLiving !== undefined ||
        Boolean(
          mutation.events?.create?.some(
            (e) =>
              e.type === 'birth' || e.type === 'death' || e.type === 'burial',
          ) ||
            mutation.events?.update?.some(
              (e) =>
                e.type === 'birth' || e.type === 'death' || e.type === 'burial',
            ),
        );
      const relatedIds = isExplicitBiographyEdit
        ? []
        : [
            personId,
            ...(touchesIdentity
              ? getParents(latestBefore.graphIndex, personId).map(
                  (e) => e.parentId,
                )
              : []),
            ...(touchesSpouseVisibleVital
              ? getSpouses(latestBefore.graphIndex, personId).map(
                  (e) => e.spouseId,
                )
              : []),
          ];
      if (hasCollectionOps(mutation.relations)) {
        await host.loadCanvas();
        if (relatedIds.length > 0) {
          await syncAutoBiographies(relatedIds);
        }
        return true;
      }
      const latestAfter = host.getSnapshot();
      if (latestAfter.graph) {
        const merged = mergePersonDetailIntoGraph(
          latestAfter.graph,
          result.person,
        );
        const graphIndex = buildLineageGraphIndex(merged);
        host.emit({
          ...latestAfter,
          graph: merged,
          graphIndex,
          persons: merged.persons,
          focusedDetail: syncFocusedDetailFromGraph(
            latestAfter.focusedDetail,
            merged,
          ),
          detailError: null,
        });
      }
      if (relatedIds.length > 0) {
        await syncAutoBiographies(relatedIds);
      }
      return true;
    }, false);
  }

  function reorderPersonChildren(
    personId: string,
    childIds: string[],
  ): Promise<boolean> {
    if (!host.getSnapshot().graph || childIds.length < 2) {
      return Promise.resolve(false);
    }
    const reorderFn = host.transport.reorderPersonChildren;
    if (!reorderFn) return Promise.resolve(false);
    return runMutation(async () => {
      await reorderFn(host.projectId, personId, childIds);
      await host.loadCanvas();
      return true;
    }, false);
  }

  function reparentPerson(
    childId: string,
    nextParentId: string | null,
    roleLabel?: string,
    explicitPreviousParentId?: string | null,
  ): Promise<boolean> {
    if (!host.getSnapshot().graph) return Promise.resolve(false);
    return runMutation(async () => {
      const latest = host.getSnapshot();
      const dto = latest.graph?.persons.find((p) => p.id === childId);
      if (!dto) return false;
      const parentEdges = getParents(latest.graphIndex, childId);
      const primaryEdge = parentEdges.find(
        (edge) =>
          edge.isPrimary &&
          (LINEAGE_PARENT_RELATION_KINDS as readonly string[]).includes(
            edge.kind,
          ),
      );
      const previousParentId =
        explicitPreviousParentId !== undefined
          ? explicitPreviousParentId
          : (primaryEdge?.parentId ?? parentEdges[0]?.parentId ?? null);

      const relations = buildParentEdgeDiff({
        childId,
        previousParentId,
        nextParentId,
        roleLabel,
        parentEdges: parentEdges.map((edge) => ({
          relationId: edge.relation.id,
          parentId: edge.parentId,
          kind: edge.relation.kind,
          toRoleLabel: edge.relation.toRoleLabel,
        })),
      }) as UpdatePersonAggregateInput['relations'];
      if (!relations) return true;

      await host.transport.updatePersonAggregate(host.projectId, childId, {
        version: dto.version,
        relations,
      });
      await host.loadCanvas();
      await syncAutoBiographies([
        childId,
        ...(previousParentId ? [previousParentId] : []),
        ...(nextParentId ? [nextParentId] : []),
      ]);
      return true;
    }, false);
  }

  function addRelative(
    context: AddRelativeContext,
    payload: AddRelativeSubmitPayload,
    addOpts?: { selectCreated?: boolean },
  ): Promise<{ selectId: string } | null> {
    if (!host.getSnapshot().graph) return Promise.resolve(null);
    return runMutation(async () => {
      const latest = host.getSnapshot();
      const { graphIndex, persons: currentPersons } = latest;
      const anchor = context.targetPerson;
      const anchorAttachedTo = resolveAttachedSpouseAnchorId(
        graphIndex,
        anchor.id,
      );
      const personById = new Map(currentPersons.map((p) => [p.id, p]));
      const anchorParents = getParents(graphIndex, anchor.id);
      const motherId = payload.motherId ?? context.motherInfo?.motherId;

      const command = buildCreateRelativeGraphCommand({
        lineageId: host.lineageId,
        relation: context.relation,
        anchor: {
          id: anchor.id,
          sex: anchor.sex,
          isAttachedSpouse: Boolean(anchorAttachedTo),
          displayName: resolvePersonDisplayName(
            anchor,
            host.getClanSurname(),
            graphIndex,
          ),
          childrenCount: getChildren(graphIndex, anchor.id).length,
          spousesCount: getSpouses(graphIndex, anchor.id).length,
          parents: anchorParents.map((edge) => ({
            parentId: edge.parentId,
            roleLabel: edge.roleLabel,
            sex: personById.get(edge.parentId)?.sex,
            childrenCount: getChildren(graphIndex, edge.parentId).length,
            spousesCount: getSpouses(graphIndex, edge.parentId).length,
          })),
        },
        form: {
          surname: payload.surname,
          name: payload.name,
          gender: payload.gender,
          isLiving: payload.status === 'living',
          relationType: payload.relationType,
          fatherRelationType: payload.fatherRelationType,
          motherRelationType: payload.motherRelationType,
          motherId,
          motherChildrenCount: motherId
            ? getChildren(graphIndex, motherId).length
            : 0,
          birthDate: payload.birthDate as Record<string, unknown> | null,
          birthPlace:
            typeof payload.birthPlace === 'string'
              ? payload.birthPlace
              : (payload.birthPlace as Record<string, unknown> | null),
          deathDate: payload.deathDate as Record<string, unknown> | null,
          deathPlace:
            typeof payload.deathPlace === 'string'
              ? payload.deathPlace
              : (payload.deathPlace as Record<string, unknown> | null),
          deathCause: payload.deathCause,
          burialPlace:
            typeof payload.burialPlace === 'string'
              ? payload.burialPlace
              : (payload.burialPlace as Record<string, unknown> | null),
          marriageDate: payload.marriageDate as Record<string, unknown> | null,
          marriagePlace:
            typeof payload.marriagePlace === 'string'
              ? payload.marriagePlace
              : (payload.marriagePlace as Record<string, unknown> | null),
        },
      });

      let createdPersonId: string;
      if (command.mode === 'create_person') {
        const created = await host.transport.createPerson(
          host.projectId,
          command.person as CreatePersonInput,
        );
        if (command.events.length > 0) {
          await host.transport.updatePersonAggregate(
            host.projectId,
            created.person.id,
            {
              version: created.person.version,
              events: {
                create: command.events as CreatePersonEventInput[],
              },
            },
          );
        }
        createdPersonId = created.person.id;
      } else {
        const created = await host.transport.createRelative(
          host.projectId,
          command.payload as CreateRelativeInput,
        );
        createdPersonId = created.person.id;
      }

      if (addOpts?.selectCreated) {
        host.setSelectedPersonIdValue(createdPersonId);
      }
      await host.loadCanvas();
      await syncAutoBiographies([createdPersonId, anchor.id]);
      return { selectId: createdPersonId };
    }, null);
  }

  function addPersonDirectly(initialData?: {
    surname?: string;
    givenName?: string;
    sex?: CreatePersonInput['sex'];
    isLiving?: boolean;
  }): Promise<PersonDto | null> {
    return runMutation(async () => {
      const surname = nonEmptyOrUndefined(
        initialData?.surname ?? host.getClanSurname(),
      );
      const givenName = nonEmptyOrUndefined(initialData?.givenName) ?? '新录族人';
      const { person } = await host.transport.createPerson(host.projectId, {
        lineageId: host.lineageId,
        displayName: composeDisplayName(surname, givenName),
        ...(surname ? { surname } : {}),
        sex: initialData?.sex ?? 'male',
        isLiving: initialData?.isLiving ?? true,
      });
      await host.loadCanvas();
      await syncAutoBiographies([person.id]);
      return (
        host.getSnapshot().graph?.persons.find((p) => p.id === person.id) ??
        person
      );
    }, null);
  }

  function deletePerson(personId: string): Promise<boolean> {
    return runMutation(async () => {
      await host.transport.deletePerson(host.projectId, personId);
      if (host.getSelectedPersonId() === personId) {
        host.setSelectedPersonIdValue(null);
      }
      await host.loadCanvas();
      return true;
    }, false);
  }

  return {
    clearError,
    recordError,
    updatePersonAggregate,
    reorderPersonChildren,
    reparentPerson,
    addRelative,
    addPersonDirectly,
    deletePerson,
  };
}
