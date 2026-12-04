import type {
  CreatePersonAddressInput,
  CreatePersonAttributeInput,
  CreatePersonEventInput,
  CreatePersonInput,
  CreatePersonNameInput,
  CreateRelationInput,
  CreateRelativeInput,
  MemberRole,
  PersonAddressDto,
  PersonAttributeDto,
  SubgraphQueryInput,
  UpdatePersonAddressInput,
  UpdatePersonAggregateInput,
  UpdatePersonAttributeInput,
  UpdatePersonEventInput,
  UpdatePersonInput,
  UpdatePersonNameInput,
  UpdateRelationInput,
} from "@yunpu/shared";
import type { TxDatabase } from "../../db/with-tenant-transaction";
import { forbidden, notFound } from "../../lib/errors";
import { withProjectMember } from "../../lib/with-project-member";
import { isUserBoundToPerson } from "../person-binding/service";
import {
  createPersonAddressMutation,
  createPersonAttributeMutation,
  deletePersonAddressMutation,
  deletePersonAttributeMutation,
  revealPersonAttributeMutation,
  updatePersonAddressMutation,
  updatePersonAttributeMutation,
} from "./attributes-addresses";
import {
  casUpdatePersonCore,
  createPersonEventMutation,
  createPersonMutation,
  createPersonNameMutation,
  createRelationMutation,
  createRelativeMutation,
  deletePersonEventMutation,
  deletePersonMutation,
  deletePersonNameMutation,
  deleteRelationMutation,
  type ReplaceLineageGraphInput,
  replaceLineageGraphMutation,
  updatePersonAggregateMutation,
  updatePersonEventMutation,
  updatePersonNameMutation,
  updateRelationMutation,
} from "./mutations";
import type {
  PersonEventView,
  PersonNameView,
  PersonView,
  ProjectionView,
  ProjectTx,
  RelationView,
} from "./person-views";
import {
  getPerson,
  listPersons,
  queryLineageGraphData,
  querySubgraph,
} from "./reads";

export type { ReplaceLineageGraphInput } from "./mutations";
export type {
  PersonEventView,
  PersonNameView,
  PersonView,
  ProjectionView,
  ProjectTx,
  RelationView,
  SubgraphResult,
} from "./person-views";

function withProjectTx<T>(
  userId: string,
  projectId: string,
  options: { role: Exclude<MemberRole, "viewer"> | null; readOnly?: boolean },
  fn: (tx: ProjectTx) => Promise<T>,
): Promise<T> {
  return withProjectMember(
    userId,
    projectId,
    { ...options, needsOrganizationId: true },
    (db, organizationId, role) =>
      fn({ db, organizationId, projectId, userId, role }),
  );
}

// ---- caller-owned transaction primitives ----
// Each `*InTx` primitive runs inside a transaction owned by the CALLER.
// The caller supplies a `TxDatabase` from an enclosing transaction; these
// primitives never open, commit, or roll back a transaction themselves.

/** Caller-owned tx: insert a Person using the caller's active transaction. */
export function createPersonInTx(
  db: TxDatabase,
  organizationId: string,
  projectId: string,
  input: CreatePersonInput,
): Promise<PersonView> {
  return createPersonMutation({ db, organizationId, projectId }, input);
}

/** Caller-owned tx: load a lineage graph using the caller's active transaction. */
export function loadLineageGraphDataInTx(
  db: TxDatabase,
  organizationId: string,
  projectId: string,
  lineageId: string,
  options?: { includeEvents?: boolean },
): Promise<{
  persons: PersonView[];
  relations: RelationView[];
  projections: ProjectionView[];
  coupleEvents: PersonEventView[];
}> {
  return queryLineageGraphData(
    { db, organizationId, projectId },
    lineageId,
    options,
  );
}

/** Caller-owned tx: replace an entire lineage graph atomically. */
export function replaceLineageGraphInTx(
  db: TxDatabase,
  organizationId: string,
  projectId: string,
  lineageId: string,
  bundle: ReplaceLineageGraphInput,
): Promise<{ personCount: number; relationCount: number; eventCount: number }> {
  return replaceLineageGraphMutation(
    { db, organizationId, projectId },
    lineageId,
    bundle,
  );
}

/** Caller-owned tx: create a PersonName using the caller's active transaction. */
export function createPersonNameInTx(
  db: TxDatabase,
  organizationId: string,
  projectId: string,
  personId: string,
  input: CreatePersonNameInput,
): Promise<PersonNameView> {
  return createPersonNameMutation(
    { db, organizationId, projectId },
    personId,
    input,
  );
}

/** Caller-owned tx: create a Relation using the caller's active transaction. */
export function createRelationInTx(
  db: TxDatabase,
  organizationId: string,
  projectId: string,
  input: CreateRelationInput,
): Promise<RelationView> {
  return createRelationMutation({ db, organizationId, projectId }, input);
}

/** Caller-owned tx: create a PersonEvent using the caller's active transaction. */
export function createPersonEventInTx(
  db: TxDatabase,
  organizationId: string,
  projectId: string,
  personId: string,
  input: CreatePersonEventInput,
): Promise<PersonEventView> {
  return createPersonEventMutation(
    { db, organizationId, projectId },
    personId,
    input,
  );
}

// ---- core ----

export function createPersonForProject(
  userId: string,
  projectId: string,
  input: CreatePersonInput,
): Promise<PersonView> {
  return withProjectTx(userId, projectId, { role: "editor" }, (tx) =>
    createPersonMutation(tx, input),
  );
}

export function getPersonForProject(
  userId: string,
  projectId: string,
  personId: string,
): Promise<PersonView> {
  return withProjectTx(
    userId,
    projectId,
    { role: null, readOnly: true },
    async (tx) => {
      const person = await getPerson(tx, personId);
      if (!person) throw notFound();
      return person;
    },
  );
}

export function listPersonsForProject(
  userId: string,
  projectId: string,
  options: { lineageId?: string; cursor?: string; limit?: number },
): Promise<{ persons: PersonView[]; nextCursor: string | null }> {
  return withProjectTx(
    userId,
    projectId,
    { role: null, readOnly: true },
    (tx) =>
      listPersons(tx, {
        lineageId: options.lineageId,
        cursor: options.cursor,
        limit: options.limit ?? 50,
      }),
  );
}

export function updatePersonForProject(
  userId: string,
  projectId: string,
  personId: string,
  input: UpdatePersonInput,
): Promise<PersonView> {
  const { version, ...values } = input;
  return withProjectTx(userId, projectId, { role: "editor" }, (tx) =>
    casUpdatePersonCore(tx, personId, version, values),
  );
}

export function deletePersonForProject(
  userId: string,
  projectId: string,
  personId: string,
): Promise<void> {
  return withProjectTx(userId, projectId, { role: "editor" }, (tx) =>
    deletePersonMutation(tx, personId),
  );
}

export function getSubgraphForProject(
  userId: string,
  projectId: string,
  query: SubgraphQueryInput,
) {
  return withProjectTx(
    userId,
    projectId,
    { role: null, readOnly: true },
    async (tx) => {
      const graph = await querySubgraph(tx, {
        rootPersonId: query.rootPersonId,
        upDepth: query.upDepth ?? 2,
        downDepth: query.downDepth ?? 4,
        limit: query.limit ?? 300,
      });
      if (!graph) throw notFound();
      return graph;
    },
  );
}

// ---- detail: names ----

export function createPersonNameForProject(
  userId: string,
  projectId: string,
  personId: string,
  input: CreatePersonNameInput,
): Promise<PersonNameView> {
  return withProjectTx(userId, projectId, { role: "editor" }, (tx) =>
    createPersonNameMutation(tx, personId, input),
  );
}

export function updatePersonNameForProject(
  userId: string,
  projectId: string,
  personId: string,
  nameId: string,
  input: UpdatePersonNameInput,
): Promise<PersonNameView> {
  return withProjectTx(userId, projectId, { role: "editor" }, (tx) =>
    updatePersonNameMutation(tx, personId, nameId, input),
  );
}

export function deletePersonNameForProject(
  userId: string,
  projectId: string,
  personId: string,
  nameId: string,
): Promise<void> {
  return withProjectTx(userId, projectId, { role: "editor" }, (tx) =>
    deletePersonNameMutation(tx, personId, nameId),
  );
}

// ---- detail: relations ----

export function createRelationForProject(
  userId: string,
  projectId: string,
  input: CreateRelationInput,
): Promise<RelationView> {
  return withProjectTx(userId, projectId, { role: "editor" }, (tx) =>
    createRelationMutation(tx, input),
  );
}

export function updateRelationForProject(
  userId: string,
  projectId: string,
  relationId: string,
  input: UpdateRelationInput,
): Promise<RelationView> {
  return withProjectTx(userId, projectId, { role: "editor" }, (tx) =>
    updateRelationMutation(tx, relationId, input),
  );
}

export function deleteRelationForProject(
  userId: string,
  projectId: string,
  relationId: string,
): Promise<void> {
  return withProjectTx(userId, projectId, { role: "editor" }, (tx) =>
    deleteRelationMutation(tx, relationId),
  );
}

// ---- detail: events ----

export function createPersonEventForProject(
  userId: string,
  projectId: string,
  personId: string,
  input: CreatePersonEventInput,
): Promise<PersonEventView> {
  return withProjectTx(userId, projectId, { role: "editor" }, (tx) =>
    createPersonEventMutation(tx, personId, input),
  );
}

export function updatePersonEventForProject(
  userId: string,
  projectId: string,
  personId: string,
  eventId: string,
  input: UpdatePersonEventInput,
): Promise<PersonEventView> {
  return withProjectTx(userId, projectId, { role: "editor" }, (tx) =>
    updatePersonEventMutation(tx, personId, eventId, input),
  );
}

export function deletePersonEventForProject(
  userId: string,
  projectId: string,
  personId: string,
  eventId: string,
): Promise<void> {
  return withProjectTx(userId, projectId, { role: "editor" }, (tx) =>
    deletePersonEventMutation(tx, personId, eventId),
  );
}

// ---- aggregate & relatives ----

export function updatePersonAggregateForProject(
  userId: string,
  projectId: string,
  personId: string,
  input: UpdatePersonAggregateInput,
): Promise<{
  person: PersonView;
  relations: RelationView[];
  projection: ProjectionView | null;
}> {
  return withProjectTx(userId, projectId, { role: "editor" }, (tx) =>
    updatePersonAggregateMutation(tx, personId, input),
  );
}

export function createRelativeForProject(
  userId: string,
  projectId: string,
  input: CreateRelativeInput,
): Promise<{
  person: PersonView;
  companionPerson: PersonView | null;
  relations: RelationView[];
  anchorEvents: PersonEventView[];
}> {
  return withProjectTx(userId, projectId, { role: "editor" }, (tx) =>
    createRelativeMutation(tx, input),
  );
}

// ---- detail: attributes ----

export function createPersonAttributeForProject(
  userId: string,
  projectId: string,
  personId: string,
  input: CreatePersonAttributeInput,
): Promise<PersonAttributeDto> {
  return withProjectTx(userId, projectId, { role: "editor" }, (tx) =>
    createPersonAttributeMutation(tx, personId, input),
  );
}

export function updatePersonAttributeForProject(
  userId: string,
  projectId: string,
  personId: string,
  attributeId: string,
  input: UpdatePersonAttributeInput,
): Promise<PersonAttributeDto> {
  return withProjectTx(userId, projectId, { role: "editor" }, (tx) =>
    updatePersonAttributeMutation(tx, personId, attributeId, input),
  );
}

export function deletePersonAttributeForProject(
  userId: string,
  projectId: string,
  personId: string,
  attributeId: string,
): Promise<void> {
  return withProjectTx(userId, projectId, { role: "editor" }, (tx) =>
    deletePersonAttributeMutation(tx, personId, attributeId),
  );
}

export function revealPersonAttributeForProject(
  userId: string,
  projectId: string,
  personId: string,
  attributeId: string,
): Promise<{ id: string; kind: PersonAttributeDto["kind"]; value: string }> {
  return withProjectTx(
    userId,
    projectId,
    { role: null, readOnly: true },
    async (tx) => {
      if (tx.role === "viewer") {
        const isSelfBound = await isUserBoundToPerson(
          tx.db,
          tx.projectId,
          userId,
          personId,
        );
        if (!isSelfBound) {
          throw forbidden("仅允许查看自己已绑定人物的敏感证件明文");
        }
      }
      return revealPersonAttributeMutation(tx, personId, attributeId);
    },
  );
}

// ---- detail: addresses ----

export function createPersonAddressForProject(
  userId: string,
  projectId: string,
  personId: string,
  input: CreatePersonAddressInput,
): Promise<PersonAddressDto> {
  return withProjectTx(userId, projectId, { role: "editor" }, (tx) =>
    createPersonAddressMutation(tx, personId, input),
  );
}

export function updatePersonAddressForProject(
  userId: string,
  projectId: string,
  personId: string,
  addressId: string,
  input: UpdatePersonAddressInput,
): Promise<PersonAddressDto> {
  return withProjectTx(userId, projectId, { role: "editor" }, (tx) =>
    updatePersonAddressMutation(tx, personId, addressId, input),
  );
}

export function deletePersonAddressForProject(
  userId: string,
  projectId: string,
  personId: string,
  addressId: string,
): Promise<void> {
  return withProjectTx(userId, projectId, { role: "editor" }, (tx) =>
    deletePersonAddressMutation(tx, personId, addressId),
  );
}
