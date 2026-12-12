import {
  censusSubmission,
  censusTask,
  lineage,
  mediaAsset,
  person,
  personAddress,
  personAttribute,
  personName,
  personRelation,
} from "@yunpu/db";
import type {
  ApproveCensusSubmissionInput,
  ApproveCensusSubmissionResult,
  CensusExistingPersonSnapshot,
  CensusLineagePersonOption,
  CensusPendingCountDto,
  CensusReviewMemberDto,
  CensusSubmissionDetailDto,
  CensusSubmissionSummaryDto,
  ListCensusSubmissionsQuery,
  RejectCensusSubmissionInput,
} from "@yunpu/shared";
import { and, asc, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { withProjectAction } from "../../access";
import { recordAuditLog } from "../../lib/audit";
import { conflict, notFound } from "../../lib/errors";
import { createMediaLinkInTx } from "../media/assets";
import { buildMediaPublicUrl } from "../media/core";
import {
  createPersonAddressMutation,
  createPersonAttributeMutation,
  updatePersonAddressMutation,
  updatePersonAttributeMutation,
} from "../person/attributes-addresses";
import {
  casUpdatePersonCore,
  createPersonEventMutation,
  createPersonMutation,
  createPersonNameMutation,
  createRelationMutation,
  normalizeSymmetricPair,
  updatePersonNameMutation,
} from "../person/mutations";
import type { ProjectTx } from "../person/person-views";
import { decryptSensitiveValue, maskSensitiveValue } from "../person/pii";
import { derivePiiKeys } from "../person/pii-keys";
import {
  type CensusApprovalPort,
  executeCensusApproval,
  type NormalizedCreateMemberInput,
} from "./approval-engine";
import { extractMediaFileNameFromObjectKey } from "./avatar-media";
import {
  buildGenealogyDateFromCensusText,
  type MemberMergePlan,
  scoreDuplicateCandidates,
} from "./merge-engine";
import {
  flattenCensusHousehold,
  parseCensusPublicPayload,
} from "./submission-codec";

async function loadLineagePersonSnapshots(
  tx: ProjectTx,
  lineageId: string,
): Promise<{
  snapshots: CensusExistingPersonSnapshot[];
  options: CensusLineagePersonOption[];
}> {
  const personRows = await tx.db
    .select({
      id: person.id,
      displayName: person.displayName,
      sex: person.sex,
      generationWord: person.generationWord,
      isLiving: person.isLiving,
      birthYear: person.birthYear,
      deathYear: person.deathYear,
      biography: person.biography,
      avatarAssetId: person.avatarAssetId,
    })
    .from(person)
    .where(
      and(
        eq(person.projectId, tx.projectId),
        eq(person.lineageId, lineageId),
        isNull(person.mergedIntoId),
      ),
    )
    .orderBy(asc(person.displayName), asc(person.createdAt));

  if (personRows.length === 0) {
    return { snapshots: [], options: [] };
  }

  const personIds = personRows.map((p) => p.id);

  const [nameRows, attrRows, addrRows] = await Promise.all([
    tx.db
      .select({
        personId: personName.personId,
        kind: personName.kind,
        value: personName.value,
      })
      .from(personName)
      .where(
        and(
          eq(personName.projectId, tx.projectId),
          inArray(personName.personId, personIds),
          inArray(personName.kind, ["courtesy", "art"]),
        ),
      ),
    tx.db
      .select({
        personId: personAttribute.personId,
        kind: personAttribute.kind,
        valuePlain: personAttribute.valuePlain,
      })
      .from(personAttribute)
      .where(
        and(
          eq(personAttribute.projectId, tx.projectId),
          inArray(personAttribute.personId, personIds),
          inArray(personAttribute.kind, [
            "education_level",
            "occupation",
            "phone",
            "id_card",
          ]),
        ),
      )
      .orderBy(asc(personAttribute.sortOrder), asc(personAttribute.createdAt)),
    tx.db
      .select({
        personId: personAddress.personId,
        streetLine: personAddress.streetLine,
        isPrimary: personAddress.isPrimary,
      })
      .from(personAddress)
      .where(
        and(
          eq(personAddress.projectId, tx.projectId),
          inArray(personAddress.personId, personIds),
          eq(personAddress.kind, "current"),
        ),
      )
      .orderBy(desc(personAddress.isPrimary), asc(personAddress.createdAt)),
  ]);

  const courtesyMap = new Map<string, string>();
  const artMap = new Map<string, string>();
  for (const row of nameRows) {
    if (row.kind === "courtesy" && !courtesyMap.has(row.personId)) {
      courtesyMap.set(row.personId, row.value);
    } else if (row.kind === "art" && !artMap.has(row.personId)) {
      artMap.set(row.personId, row.value);
    }
  }

  const eduMap = new Map<string, string>();
  const occMap = new Map<string, string>();
  const phoneMap = new Map<string, string>();
  const idCardMap = new Map<string, string>();
  for (const row of attrRows) {
    if (!row.valuePlain) continue;
    if (row.kind === "education_level" && !eduMap.has(row.personId)) {
      eduMap.set(row.personId, row.valuePlain);
    } else if (row.kind === "occupation" && !occMap.has(row.personId)) {
      occMap.set(row.personId, row.valuePlain);
    } else if (row.kind === "phone" && !phoneMap.has(row.personId)) {
      phoneMap.set(row.personId, maskSensitiveValue("phone", row.valuePlain));
    } else if (row.kind === "id_card" && !idCardMap.has(row.personId)) {
      idCardMap.set(row.personId, row.valuePlain);
    }
  }

  const addrMap = new Map<string, string>();
  for (const row of addrRows) {
    if (row.streetLine && !addrMap.has(row.personId)) {
      addrMap.set(row.personId, row.streetLine);
    }
  }

  const snapshots: CensusExistingPersonSnapshot[] = personRows.map((p) => ({
    id: p.id,
    displayName: p.displayName,
    sex: p.sex,
    generationWord: p.generationWord ?? null,
    courtesyName: courtesyMap.get(p.id) ?? null,
    artName: artMap.get(p.id) ?? null,
    isLiving: p.isLiving,
    birthYear: p.birthYear ?? null,
    deathYear: p.deathYear ?? null,
    education: eduMap.get(p.id) ?? null,
    occupation: occMap.get(p.id) ?? null,
    currentResidence: addrMap.get(p.id) ?? null,
    biography: p.biography ?? null,
    phoneMasked: phoneMap.get(p.id) ?? null,
    idCardMasked: idCardMap.get(p.id) ?? null,
    avatarAssetId: p.avatarAssetId ?? null,
  }));

  const options: CensusLineagePersonOption[] = personRows.map((p) => ({
    id: p.id,
    displayName: p.displayName,
    sex: p.sex,
    generationWord: p.generationWord ?? null,
    birthYear: p.birthYear ?? null,
  }));

  return { snapshots, options };
}

async function loadAnchorNeighborIds(
  tx: ProjectTx,
  anchorPersonId: string | null,
): Promise<Set<string>> {
  const set = new Set<string>();
  if (!anchorPersonId) return set;
  set.add(anchorPersonId);
  const rels = await tx.db
    .select({
      fromPersonId: personRelation.fromPersonId,
      toPersonId: personRelation.toPersonId,
    })
    .from(personRelation)
    .where(
      and(
        eq(personRelation.projectId, tx.projectId),
        or(
          eq(personRelation.fromPersonId, anchorPersonId),
          eq(personRelation.toPersonId, anchorPersonId),
        ),
      ),
    );
  for (const rel of rels) {
    set.add(rel.fromPersonId);
    set.add(rel.toPersonId);
  }
  return set;
}

export async function getCensusPendingCount(
  userId: string,
  projectId: string,
): Promise<CensusPendingCountDto> {
  return withProjectAction(
    userId,
    projectId,
    "write",
    async ({ db }) => {
      const rows = await db
        .select({
          count: sql<number>`count(*)::int`,
        })
        .from(censusSubmission)
        .where(
          and(
            eq(censusSubmission.projectId, projectId),
            eq(censusSubmission.status, "pending"),
          ),
        );
      return { pendingCount: rows[0]?.count ?? 0 };
    },
    { readOnly: true },
  );
}

export async function listCensusSubmissions(
  userId: string,
  projectId: string,
  query: ListCensusSubmissionsQuery,
): Promise<{
  submissions: CensusSubmissionSummaryDto[];
  pendingTotal: number;
}> {
  return withProjectAction(
    userId,
    projectId,
    "write",
    async ({ db }) => {
      const conditions = [eq(censusSubmission.projectId, projectId)];
      if (query.taskId) {
        conditions.push(eq(censusSubmission.taskId, query.taskId));
      }
      if (query.status) {
        conditions.push(eq(censusSubmission.status, query.status));
      }

      const [rows, pendingRows] = await Promise.all([
        db
          .select({
            id: censusSubmission.id,
            projectId: censusSubmission.projectId,
            lineageId: censusSubmission.lineageId,
            lineageName: lineage.name,
            taskId: censusSubmission.taskId,
            taskTitle: censusTask.title,
            anchorPersonId: censusTask.anchorPersonId,
            anchorPersonName: person.displayName,
            relationToAnchor: censusSubmission.relationToAnchor,
            relationNote: censusSubmission.relationNote,
            householdPayload: censusSubmission.householdPayload,
            submitterPhoneMasked: censusSubmission.submitterPhoneMasked,
            status: censusSubmission.status,
            rejectReason: censusSubmission.rejectReason,
            reviewedAt: censusSubmission.reviewedAt,
            createdAt: censusSubmission.createdAt,
            updatedAt: censusSubmission.updatedAt,
          })
          .from(censusSubmission)
          .innerJoin(
            censusTask,
            and(
              eq(censusTask.id, censusSubmission.taskId),
              eq(censusTask.projectId, censusSubmission.projectId),
            ),
          )
          .innerJoin(
            lineage,
            and(
              eq(lineage.id, censusSubmission.lineageId),
              eq(lineage.projectId, censusSubmission.projectId),
            ),
          )
          .leftJoin(
            person,
            and(
              eq(person.id, censusTask.anchorPersonId),
              eq(person.projectId, censusSubmission.projectId),
            ),
          )
          .where(and(...conditions))
          .orderBy(desc(censusSubmission.createdAt)),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(censusSubmission)
          .where(
            and(
              eq(censusSubmission.projectId, projectId),
              eq(censusSubmission.status, "pending"),
            ),
          ),
      ]);

      const submissions: CensusSubmissionSummaryDto[] = rows.map((row) => {
        const pub = parseCensusPublicPayload(row.householdPayload);
        const hasSpouse = Boolean(pub.spouse);
        const childrenCount = pub.children.length;
        const memberCount = 1 + (hasSpouse ? 1 : 0) + childrenCount;
        return {
          id: row.id,
          projectId: row.projectId,
          lineageId: row.lineageId,
          lineageName: row.lineageName,
          taskId: row.taskId,
          taskTitle: row.taskTitle,
          anchorPersonId: row.anchorPersonId,
          anchorPersonName: row.anchorPersonName ?? null,
          mainPersonName: pub.mainPerson.displayName,
          mainPersonSex: pub.mainPerson.sex,
          hasSpouse,
          childrenCount,
          memberCount,
          relationToAnchor: row.relationToAnchor,
          relationNote: row.relationNote ?? null,
          submitterPhoneMasked: row.submitterPhoneMasked ?? null,
          status: row.status,
          rejectReason: row.rejectReason ?? null,
          reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
          createdAt: row.createdAt.toISOString(),
          updatedAt: row.updatedAt.toISOString(),
        };
      });

      return {
        submissions,
        pendingTotal: pendingRows[0]?.count ?? 0,
      };
    },
    { readOnly: true },
  );
}

export async function getCensusSubmissionDetail(
  userId: string,
  projectId: string,
  submissionId: string,
): Promise<CensusSubmissionDetailDto> {
  return withProjectAction(
    userId,
    projectId,
    "write",
    async ({ db, role }) => {
      const tx: ProjectTx = { db, projectId, userId, role };
      const rows = await db
        .select({
          id: censusSubmission.id,
          projectId: censusSubmission.projectId,
          lineageId: censusSubmission.lineageId,
          lineageName: lineage.name,
          taskId: censusSubmission.taskId,
          taskTitle: censusTask.title,
          anchorPersonId: censusTask.anchorPersonId,
          anchorPersonName: person.displayName,
          relationToAnchor: censusSubmission.relationToAnchor,
          relationNote: censusSubmission.relationNote,
          submitterPhoneEnc: censusSubmission.submitterPhoneEnc,
          submitterPhoneMasked: censusSubmission.submitterPhoneMasked,
          householdPayload: censusSubmission.householdPayload,
          sensitivePayloadEnc: censusSubmission.sensitivePayloadEnc,
          status: censusSubmission.status,
          rejectReason: censusSubmission.rejectReason,
          reviewedBy: censusSubmission.reviewedBy,
          reviewedAt: censusSubmission.reviewedAt,
          resolvedPersonMap: censusSubmission.resolvedPersonMap,
          createdAt: censusSubmission.createdAt,
          updatedAt: censusSubmission.updatedAt,
        })
        .from(censusSubmission)
        .innerJoin(
          censusTask,
          and(
            eq(censusTask.id, censusSubmission.taskId),
            eq(censusTask.projectId, censusSubmission.projectId),
          ),
        )
        .innerJoin(
          lineage,
          and(
            eq(lineage.id, censusSubmission.lineageId),
            eq(lineage.projectId, censusSubmission.projectId),
          ),
        )
        .leftJoin(
          person,
          and(
            eq(person.id, censusTask.anchorPersonId),
            eq(person.projectId, censusSubmission.projectId),
          ),
        )
        .where(
          and(
            eq(censusSubmission.id, submissionId),
            eq(censusSubmission.projectId, projectId),
          ),
        )
        .limit(1);

      const row = rows[0];
      if (!row) throw notFound();

      const keys = derivePiiKeys();
      const submitterPhone =
        row.submitterPhoneEnc && row.submitterPhoneEnc.length > 0
          ? decryptSensitiveValue(row.submitterPhoneEnc, keys.encryptionKey)
          : null;
      const { members: flatMembers } = flattenCensusHousehold(
        row.householdPayload,
        row.sensitivePayloadEnc,
        keys.encryptionKey,
      );

      const avatarMediaIds = Array.from(
        new Set(
          flatMembers
            .map((m) => m.incoming.avatarMediaId)
            .filter((id): id is string => Boolean(id)),
        ),
      );

      const [{ snapshots, options }, anchorNeighborIds, avatarAssetRows] =
        await Promise.all([
          loadLineagePersonSnapshots(tx, row.lineageId),
          loadAnchorNeighborIds(tx, row.anchorPersonId),
          avatarMediaIds.length > 0
            ? db
                .select({
                  id: mediaAsset.id,
                  objectKey: mediaAsset.objectKey,
                })
                .from(mediaAsset)
                .where(
                  and(
                    eq(mediaAsset.projectId, projectId),
                    inArray(mediaAsset.id, avatarMediaIds),
                  ),
                )
            : Promise.resolve([]),
        ]);

      const avatarPreviewUrlMap = new Map<string, string>();
      for (const asset of avatarAssetRows) {
        const fileName = extractMediaFileNameFromObjectKey(
          projectId,
          asset.objectKey,
        );
        if (fileName) {
          avatarPreviewUrlMap.set(
            asset.id,
            buildMediaPublicUrl("projects", projectId, fileName),
          );
        }
      }

      const members: CensusReviewMemberDto[] = flatMembers.map((m) => ({
        memberKey: m.memberKey,
        role: m.role,
        roleLabel: m.roleLabel,
        displayName: m.incoming.displayName,
        sex: m.incoming.sex,
        generationWord: m.incoming.generationWord ?? null,
        courtesyName: m.incoming.courtesyName ?? null,
        artName: m.incoming.artName ?? null,
        isLiving: m.incoming.isLiving,
        birthDate: m.incoming.birthDate ?? null,
        deathDate: m.incoming.deathDate ?? null,
        education: m.incoming.education ?? null,
        occupation: m.incoming.occupation ?? null,
        currentResidence: m.incoming.currentResidence ?? null,
        biography: m.incoming.biography ?? null,
        phone: m.incoming.phone ?? null,
        phoneMasked: m.pub.phoneMasked ?? null,
        idCard: m.incoming.idCard ?? null,
        idCardMasked: m.pub.idCardMasked ?? null,
        avatarMediaId: m.incoming.avatarMediaId ?? null,
        avatarPreviewUrl: m.incoming.avatarMediaId
          ? (avatarPreviewUrlMap.get(m.incoming.avatarMediaId) ?? null)
          : null,
        duplicateCandidates: scoreDuplicateCandidates(m.incoming, snapshots, {
          anchorNeighborIds,
        }),
      }));

      const defaultAttachParentPersonId =
        row.anchorPersonId && row.relationToAnchor === "child"
          ? row.anchorPersonId
          : null;

      return {
        id: row.id,
        projectId: row.projectId,
        lineageId: row.lineageId,
        lineageName: row.lineageName,
        taskId: row.taskId,
        taskTitle: row.taskTitle,
        anchorPersonId: row.anchorPersonId,
        anchorPersonName: row.anchorPersonName ?? null,
        relationToAnchor: row.relationToAnchor,
        relationNote: row.relationNote ?? null,
        submitterPhone,
        submitterPhoneMasked: row.submitterPhoneMasked ?? null,
        status: row.status,
        rejectReason: row.rejectReason ?? null,
        reviewedBy: row.reviewedBy ?? null,
        reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
        resolvedPersonMap: row.resolvedPersonMap ?? {},
        members,
        parentOptions: options,
        defaultAttachParentPersonId,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      };
    },
    { readOnly: true },
  );
}

async function attachAvatarIfExists(
  tx: ProjectTx,
  personId: string,
  avatarMediaId: string | null | undefined,
): Promise<void> {
  if (!avatarMediaId) return;
  const rows = await tx.db
    .select({ id: mediaAsset.id })
    .from(mediaAsset)
    .where(
      and(
        eq(mediaAsset.projectId, tx.projectId),
        eq(mediaAsset.id, avatarMediaId),
      ),
    )
    .limit(1);
  if (!rows[0]) return;
  await createMediaLinkInTx(
    { db: tx.db, projectId: tx.projectId },
    {
      assetId: avatarMediaId,
      targetType: "person",
      targetId: personId,
      role: "avatar",
      sortOrder: 0,
    },
  );
}

async function ensureParentRelation(
  tx: ProjectTx,
  parentPersonId: string,
  childPersonId: string,
  kind: "biological_parent" | "adoptive_parent" | "ritual_heir",
  preferPrimary: boolean,
): Promise<void> {
  if (parentPersonId === childPersonId) return;
  const existing = await tx.db
    .select({ id: personRelation.id })
    .from(personRelation)
    .where(
      and(
        eq(personRelation.projectId, tx.projectId),
        eq(personRelation.fromPersonId, parentPersonId),
        eq(personRelation.toPersonId, childPersonId),
      ),
    )
    .limit(1);
  if (existing.length > 0) return;

  let isPrimary = preferPrimary;
  if (preferPrimary) {
    const existingPrimary = await tx.db
      .select({ id: personRelation.id })
      .from(personRelation)
      .where(
        and(
          eq(personRelation.projectId, tx.projectId),
          eq(personRelation.toPersonId, childPersonId),
          eq(personRelation.isPrimary, true),
        ),
      )
      .limit(1);
    if (existingPrimary.length > 0) {
      isPrimary = false;
    }
  }

  await createRelationMutation(tx, {
    fromPersonId: parentPersonId,
    toPersonId: childPersonId,
    kind,
    isPrimary,
  });
}

async function ensureSpouseRelation(
  tx: ProjectTx,
  personAId: string,
  personBId: string,
): Promise<void> {
  if (personAId === personBId) return;
  const pair = normalizeSymmetricPair(personAId, personBId);
  const existing = await tx.db
    .select({ id: personRelation.id })
    .from(personRelation)
    .where(
      and(
        eq(personRelation.projectId, tx.projectId),
        eq(personRelation.fromPersonId, pair.fromPersonId),
        eq(personRelation.toPersonId, pair.toPersonId),
        eq(personRelation.kind, "spouse"),
      ),
    )
    .limit(1);
  if (existing.length > 0) return;

  await createRelationMutation(tx, {
    fromPersonId: pair.fromPersonId,
    toPersonId: pair.toPersonId,
    kind: "spouse",
    isPrimary: false,
  });
}

async function upsertPersonAttributeInTx(
  tx: ProjectTx,
  personId: string,
  kind: "education_level" | "occupation" | "phone" | "id_card",
  value: string,
): Promise<void> {
  const existingRows = await tx.db
    .select({ id: personAttribute.id })
    .from(personAttribute)
    .where(
      and(
        eq(personAttribute.projectId, tx.projectId),
        eq(personAttribute.personId, personId),
        eq(personAttribute.kind, kind),
      ),
    )
    .orderBy(asc(personAttribute.sortOrder), asc(personAttribute.createdAt))
    .limit(1);

  if (existingRows[0]) {
    await updatePersonAttributeMutation(tx, personId, existingRows[0].id, {
      value,
    });
  } else {
    await createPersonAttributeMutation(tx, personId, {
      kind,
      value,
      origin: "asserted",
      sortOrder: 0,
    });
  }
}

async function upsertCurrentAddressInTx(
  tx: ProjectTx,
  personId: string,
  streetLine: string,
): Promise<void> {
  const existingRows = await tx.db
    .select({ id: personAddress.id })
    .from(personAddress)
    .where(
      and(
        eq(personAddress.projectId, tx.projectId),
        eq(personAddress.personId, personId),
        eq(personAddress.kind, "current"),
      ),
    )
    .orderBy(desc(personAddress.isPrimary), asc(personAddress.createdAt))
    .limit(1);

  if (existingRows[0]) {
    await updatePersonAddressMutation(tx, personId, existingRows[0].id, {
      streetLine,
      isPrimary: true,
    });
  } else {
    await createPersonAddressMutation(tx, personId, {
      kind: "current",
      streetLine,
      isPrimary: true,
      sortOrder: 0,
    });
  }
}

async function upsertSecondaryNameInTx(
  tx: ProjectTx,
  personId: string,
  kind: "courtesy" | "art",
  value: string,
): Promise<void> {
  const existingRows = await tx.db
    .select({ id: personName.id })
    .from(personName)
    .where(
      and(
        eq(personName.projectId, tx.projectId),
        eq(personName.personId, personId),
        eq(personName.kind, kind),
      ),
    )
    .limit(1);

  if (existingRows[0]) {
    await updatePersonNameMutation(tx, personId, existingRows[0].id, { value });
  } else {
    await createPersonNameMutation(tx, personId, {
      kind,
      value,
      isPrimary: false,
    });
  }
}

function createDrizzleCensusApprovalPort(tx: ProjectTx): CensusApprovalPort {
  const { db, projectId } = tx;
  return {
    async loadSubmission(submissionId) {
      const rows = await db
        .select({
          id: censusSubmission.id,
          taskId: censusSubmission.taskId,
          lineageId: censusSubmission.lineageId,
          status: censusSubmission.status,
          householdPayload: censusSubmission.householdPayload,
          sensitivePayloadEnc: censusSubmission.sensitivePayloadEnc,
        })
        .from(censusSubmission)
        .where(
          and(
            eq(censusSubmission.id, submissionId),
            eq(censusSubmission.projectId, projectId),
          ),
        )
        .limit(1);
      return rows[0] ?? null;
    },

    async parentExistsInLineage(lineageId, personId) {
      const parentCheck = await db
        .select({ id: person.id })
        .from(person)
        .where(
          and(
            eq(person.projectId, projectId),
            eq(person.lineageId, lineageId),
            eq(person.id, personId),
            isNull(person.mergedIntoId),
          ),
        )
        .limit(1);
      return Boolean(parentCheck[0]);
    },

    async loadLineageSnapshots(lineageId) {
      const { snapshots } = await loadLineagePersonSnapshots(tx, lineageId);
      return snapshots;
    },

    async createPersonFromMember(
      lineageId: string,
      member: NormalizedCreateMemberInput,
    ) {
      const created = await createPersonMutation(tx, {
        lineageId,
        displayName: member.displayName,
        sex: member.sex,
        generationWord: member.generationWord ?? undefined,
        isLiving: member.isLiving,
        birthYear: member.birthYear ?? undefined,
        deathYear: member.deathYear ?? undefined,
        biography: member.biography ?? undefined,
      });

      if (member.courtesyName) {
        await createPersonNameMutation(tx, created.id, {
          kind: "courtesy",
          value: member.courtesyName,
          isPrimary: false,
        });
      }
      if (member.artName) {
        await createPersonNameMutation(tx, created.id, {
          kind: "art",
          value: member.artName,
          isPrimary: false,
        });
      }
      if (member.birthDateStructured) {
        await createPersonEventMutation(tx, created.id, {
          type: "birth",
          structuredDate: member.birthDateStructured,
        });
      }
      if (member.deathDateStructured) {
        await createPersonEventMutation(tx, created.id, {
          type: "death",
          structuredDate: member.deathDateStructured,
        });
      }
      if (member.education) {
        await createPersonAttributeMutation(tx, created.id, {
          kind: "education_level",
          value: member.education,
          origin: "asserted",
          sortOrder: 0,
        });
      }
      if (member.occupation) {
        await createPersonAttributeMutation(tx, created.id, {
          kind: "occupation",
          value: member.occupation,
          origin: "asserted",
          sortOrder: 0,
        });
      }
      if (member.phone) {
        await createPersonAttributeMutation(tx, created.id, {
          kind: "phone",
          value: member.phone,
          origin: "asserted",
          sortOrder: 0,
        });
      }
      if (member.idCard) {
        await createPersonAttributeMutation(tx, created.id, {
          kind: "id_card",
          value: member.idCard,
          origin: "asserted",
          sortOrder: 0,
        });
      }
      if (member.currentResidence) {
        await createPersonAddressMutation(tx, created.id, {
          kind: "current",
          streetLine: member.currentResidence,
          isPrimary: true,
          sortOrder: 0,
        });
      }

      await attachAvatarIfExists(tx, created.id, member.avatarMediaId);
      return { id: created.id };
    },

    async applyMemberMerge(targetPersonId: string, mergePlan: MemberMergePlan) {
      const [existingRow] = await db
        .select({ version: person.version })
        .from(person)
        .where(
          and(eq(person.projectId, projectId), eq(person.id, targetPersonId)),
        )
        .limit(1);
      if (!existingRow) throw notFound();

      if (Object.keys(mergePlan.corePatch).length > 0) {
        await casUpdatePersonCore(
          tx,
          targetPersonId,
          existingRow.version,
          mergePlan.corePatch,
          { hydrate: false },
        );
      }

      if (mergePlan.primaryNameValue) {
        const primaryRows = await db
          .select({ id: personName.id })
          .from(personName)
          .where(
            and(
              eq(personName.projectId, projectId),
              eq(personName.personId, targetPersonId),
              eq(personName.isPrimary, true),
            ),
          )
          .limit(1);
        if (primaryRows[0]) {
          await updatePersonNameMutation(
            tx,
            targetPersonId,
            primaryRows[0].id,
            { value: mergePlan.primaryNameValue },
          );
        } else {
          await createPersonNameMutation(tx, targetPersonId, {
            kind: "formal",
            value: mergePlan.primaryNameValue,
            isPrimary: true,
          });
        }
      }

      if (mergePlan.courtesyName) {
        await upsertSecondaryNameInTx(
          tx,
          targetPersonId,
          "courtesy",
          mergePlan.courtesyName,
        );
      }
      if (mergePlan.artName) {
        await upsertSecondaryNameInTx(
          tx,
          targetPersonId,
          "art",
          mergePlan.artName,
        );
      }
      if (mergePlan.birthDateText) {
        const structured = buildGenealogyDateFromCensusText(
          mergePlan.birthDateText,
        );
        if (structured) {
          await createPersonEventMutation(tx, targetPersonId, {
            type: "birth",
            structuredDate: structured,
          });
        }
      }
      if (mergePlan.deathDateText) {
        const structured = buildGenealogyDateFromCensusText(
          mergePlan.deathDateText,
        );
        if (structured) {
          await createPersonEventMutation(tx, targetPersonId, {
            type: "death",
            structuredDate: structured,
          });
        }
      }

      for (const attr of mergePlan.attributes) {
        await upsertPersonAttributeInTx(
          tx,
          targetPersonId,
          attr.kind,
          attr.value,
        );
      }
      if (mergePlan.currentResidence) {
        await upsertCurrentAddressInTx(
          tx,
          targetPersonId,
          mergePlan.currentResidence,
        );
      }
      if (mergePlan.avatarMediaId) {
        await attachAvatarIfExists(tx, targetPersonId, mergePlan.avatarMediaId);
      }
    },

    ensureParentRelation(
      parentPersonId,
      childPersonId,
      relationKind,
      isPrimary,
    ) {
      return ensureParentRelation(
        tx,
        parentPersonId,
        childPersonId,
        relationKind,
        isPrimary,
      );
    },

    ensureSpouseRelation(personAId, personBId) {
      return ensureSpouseRelation(tx, personAId, personBId);
    },

    async markSubmissionApproved(submissionId, patch) {
      const [updated] = await db
        .update(censusSubmission)
        .set({
          status: "approved",
          rejectReason: null,
          reviewedBy: patch.reviewedBy,
          reviewedAt: patch.reviewedAt,
          resolvedPersonMap: patch.resolvedPersonMap,
          updatedAt: patch.reviewedAt,
        })
        .where(
          and(
            eq(censusSubmission.id, submissionId),
            eq(censusSubmission.projectId, projectId),
            eq(censusSubmission.status, "pending"),
          ),
        )
        .returning({
          id: censusSubmission.id,
          status: censusSubmission.status,
          reviewedAt: censusSubmission.reviewedAt,
        });
      return updated ?? null;
    },

    async recordApprovalAudit(payload) {
      await recordAuditLog(db, {
        projectId,
        actorUserId: payload.actorUserId,
        action: "census.submission.approve",
        entityType: "census_submission",
        entityId: payload.submissionId,
        payload: {
          taskId: payload.taskId,
          lineageId: payload.lineageId,
          attachParentPersonId: payload.attachParentPersonId,
          resolvedPersonMap: payload.resolvedPersonMap,
          createdCount: payload.createdCount,
          mergedCount: payload.mergedCount,
          skippedCount: payload.skippedCount,
        },
      });
    },
  };
}

export async function approveCensusSubmission(
  userId: string,
  projectId: string,
  submissionId: string,
  input: ApproveCensusSubmissionInput,
): Promise<ApproveCensusSubmissionResult> {
  return withProjectAction(userId, projectId, "write", async ({ db, role }) => {
    const tx: ProjectTx = { db, projectId, userId, role };
    const port = createDrizzleCensusApprovalPort(tx);
    return executeCensusApproval(port, {
      userId,
      submissionId,
      input,
      encryptionKey: derivePiiKeys().encryptionKey,
    });
  });
}

export async function rejectCensusSubmission(
  userId: string,
  projectId: string,
  submissionId: string,
  input: RejectCensusSubmissionInput,
): Promise<{
  submissionId: string;
  status: "rejected";
  rejectReason: string;
  reviewedAt: string;
}> {
  return withProjectAction(userId, projectId, "write", async ({ db }) => {
    const existingRows = await db
      .select({
        id: censusSubmission.id,
        taskId: censusSubmission.taskId,
        status: censusSubmission.status,
      })
      .from(censusSubmission)
      .where(
        and(
          eq(censusSubmission.id, submissionId),
          eq(censusSubmission.projectId, projectId),
        ),
      )
      .limit(1);

    const existing = existingRows[0];
    if (!existing) throw notFound();
    if (existing.status !== "pending") {
      throw conflict("该采丁申报已处理或已撤回，不可重复驳回");
    }

    const reason = input.reason.trim();
    const now = new Date();
    const [updated] = await db
      .update(censusSubmission)
      .set({
        status: "rejected",
        rejectReason: reason,
        reviewedBy: userId,
        reviewedAt: now,
        updatedAt: now,
      })
      .where(
        and(
          eq(censusSubmission.id, submissionId),
          eq(censusSubmission.projectId, projectId),
          eq(censusSubmission.status, "pending"),
        ),
      )
      .returning({
        id: censusSubmission.id,
        reviewedAt: censusSubmission.reviewedAt,
      });

    if (!updated) {
      throw conflict("该采丁申报已被其他修谱人处理，请刷新后重试");
    }

    await recordAuditLog(db, {
      projectId,
      actorUserId: userId,
      action: "census.submission.reject",
      entityType: "census_submission",
      entityId: submissionId,
      payload: {
        taskId: existing.taskId,
        reason,
      },
    });

    return {
      submissionId: updated.id,
      status: "rejected",
      rejectReason: reason,
      reviewedAt: (updated.reviewedAt ?? now).toISOString(),
    };
  });
}
