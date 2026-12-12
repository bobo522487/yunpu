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
import { conflict, notFound, validationError } from "../../lib/errors";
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
import { extractMediaFileNameFromObjectKey } from "./avatar-media";
import {
  buildGenealogyDateFromCensusText,
  computeMemberMergePlan,
  extractYearFromCensusDateText,
  type IncomingCensusMember,
  scoreDuplicateCandidates,
} from "./merge-engine";
import {
  type CensusHouseholdPublicPayload,
  type CensusHouseholdSensitiveBundle,
  type CensusMemberPublicPayload,
  type CensusMemberSensitiveFields,
  openCensusSensitivePayload,
} from "./submission-codec";

interface FlattenedSubmissionMember {
  memberKey: string;
  role: "main" | "spouse" | "child";
  roleLabel: string;
  pub: CensusMemberPublicPayload;
  sens: CensusMemberSensitiveFields;
  incoming: IncomingCensusMember;
}

function parsePublicPayload(raw: unknown): CensusHouseholdPublicPayload {
  const obj = (raw ?? {}) as Partial<CensusHouseholdPublicPayload>;
  const fallbackMain: CensusMemberPublicPayload = {
    displayName: "未命名",
    sex: "unknown",
    isLiving: true,
    hasPhone: false,
    hasIdCard: false,
    hasCurrentResidence: false,
  };
  return {
    relationToAnchor: obj.relationToAnchor ?? "child",
    relationNote: obj.relationNote ?? null,
    mainPerson: obj.mainPerson ?? fallbackMain,
    spouse: obj.spouse ?? null,
    children: Array.isArray(obj.children) ? obj.children : [],
  };
}

function flattenHouseholdMembers(
  pub: CensusHouseholdPublicPayload,
  sens: CensusHouseholdSensitiveBundle,
): FlattenedSubmissionMember[] {
  const buildItem = (
    memberKey: string,
    role: "main" | "spouse" | "child",
    roleLabel: string,
    memberPub: CensusMemberPublicPayload,
    memberSens: CensusMemberSensitiveFields | undefined,
  ): FlattenedSubmissionMember => {
    const s = memberSens ?? {};
    return {
      memberKey,
      role,
      roleLabel,
      pub: memberPub,
      sens: s,
      incoming: {
        displayName: memberPub.displayName,
        sex: memberPub.sex,
        generationWord: memberPub.generationWord ?? null,
        courtesyName: memberPub.courtesyName ?? null,
        artName: memberPub.artName ?? null,
        isLiving: memberPub.isLiving ?? true,
        birthDate: memberPub.birthDate ?? null,
        deathDate: memberPub.deathDate ?? null,
        education: memberPub.education ?? null,
        occupation: memberPub.occupation ?? null,
        currentResidence: s.currentResidence ?? null,
        biography: memberPub.biography ?? null,
        phone: s.phone ?? null,
        idCard: s.idCard ?? null,
        avatarMediaId: memberPub.avatarMediaId ?? null,
      },
    };
  };

  const list: FlattenedSubmissionMember[] = [
    buildItem("main", "main", "本人", pub.mainPerson, sens.mainPerson),
  ];
  if (pub.spouse) {
    list.push(buildItem("spouse", "spouse", "配偶", pub.spouse, sens.spouse));
  }
  pub.children.forEach((child, idx) => {
    list.push(
      buildItem(
        `child_${idx}`,
        "child",
        `子女 ${idx + 1}`,
        child,
        sens.children?.[String(idx)],
      ),
    );
  });
  return list;
}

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
        const pub = parsePublicPayload(row.householdPayload);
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
      const sensitiveBundle = openCensusSensitivePayload(
        row.sensitivePayloadEnc,
        keys.encryptionKey,
      );
      const pubPayload = parsePublicPayload(row.householdPayload);
      const flatMembers = flattenHouseholdMembers(pubPayload, sensitiveBundle);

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

export async function approveCensusSubmission(
  userId: string,
  projectId: string,
  submissionId: string,
  input: ApproveCensusSubmissionInput,
): Promise<ApproveCensusSubmissionResult> {
  return withProjectAction(userId, projectId, "write", async ({ db, role }) => {
    const tx: ProjectTx = { db, projectId, userId, role };

    const submissionRows = await db
      .select()
      .from(censusSubmission)
      .where(
        and(
          eq(censusSubmission.id, submissionId),
          eq(censusSubmission.projectId, projectId),
        ),
      )
      .limit(1);

    const sub = submissionRows[0];
    if (!sub) throw notFound();
    if (sub.status !== "pending") {
      throw conflict("该采丁申报已处理或已撤回，不可重复审核");
    }

    const attachParentPersonId = input.attachParentPersonId ?? null;
    if (attachParentPersonId) {
      const parentCheck = await db
        .select({ id: person.id })
        .from(person)
        .where(
          and(
            eq(person.projectId, projectId),
            eq(person.lineageId, sub.lineageId),
            eq(person.id, attachParentPersonId),
            isNull(person.mergedIntoId),
          ),
        )
        .limit(1);
      if (!parentCheck[0]) {
        throw validationError({
          attachParentPersonId: ["所选挂接父节点不存在或不属于该谱系图"],
        });
      }
    }

    const keys = derivePiiKeys();
    const sensitiveBundle = openCensusSensitivePayload(
      sub.sensitivePayloadEnc,
      keys.encryptionKey,
    );
    const pubPayload = parsePublicPayload(sub.householdPayload);
    const flatMembers = flattenHouseholdMembers(pubPayload, sensitiveBundle);

    const decisionMap = new Map(
      input.decisions.map((d) => [d.memberKey, d] as const),
    );

    const { snapshots } = await loadLineagePersonSnapshots(tx, sub.lineageId);
    const snapshotById = new Map(snapshots.map((s) => [s.id, s] as const));

    const resolvedPersonMap: Record<string, string> = {};
    let createdCount = 0;
    let mergedCount = 0;
    let skippedCount = 0;

    for (const member of flatMembers) {
      const decision = decisionMap.get(member.memberKey) ?? {
        memberKey: member.memberKey,
        action: "create" as const,
        targetPersonId: null,
        overrideFields: [],
      };

      if (decision.action === "skip") {
        skippedCount += 1;
        continue;
      }

      if (decision.action === "create") {
        const birthYear = extractYearFromCensusDateText(
          member.incoming.birthDate,
        );
        let deathYear = extractYearFromCensusDateText(
          member.incoming.deathDate,
        );
        if (birthYear !== null && deathYear !== null && deathYear < birthYear) {
          deathYear = null;
        }
        const isLiving = deathYear !== null ? false : member.incoming.isLiving;

        const created = await createPersonMutation(tx, {
          lineageId: sub.lineageId,
          displayName: member.incoming.displayName,
          sex: member.incoming.sex,
          generationWord: member.incoming.generationWord ?? undefined,
          isLiving,
          birthYear: birthYear ?? undefined,
          deathYear: deathYear ?? undefined,
          biography: member.incoming.biography ?? undefined,
        });

        if (member.incoming.courtesyName) {
          await createPersonNameMutation(tx, created.id, {
            kind: "courtesy",
            value: member.incoming.courtesyName,
            isPrimary: false,
          });
        }
        if (member.incoming.artName) {
          await createPersonNameMutation(tx, created.id, {
            kind: "art",
            value: member.incoming.artName,
            isPrimary: false,
          });
        }
        const birthDateStructured = buildGenealogyDateFromCensusText(
          member.incoming.birthDate,
        );
        if (birthDateStructured) {
          await createPersonEventMutation(tx, created.id, {
            type: "birth",
            structuredDate: birthDateStructured,
          });
        }
        const deathDateStructured = buildGenealogyDateFromCensusText(
          member.incoming.deathDate,
        );
        if (deathDateStructured) {
          await createPersonEventMutation(tx, created.id, {
            type: "death",
            structuredDate: deathDateStructured,
          });
        }
        if (member.incoming.education) {
          await createPersonAttributeMutation(tx, created.id, {
            kind: "education_level",
            value: member.incoming.education,
            origin: "asserted",
            sortOrder: 0,
          });
        }
        if (member.incoming.occupation) {
          await createPersonAttributeMutation(tx, created.id, {
            kind: "occupation",
            value: member.incoming.occupation,
            origin: "asserted",
            sortOrder: 0,
          });
        }
        if (member.incoming.phone) {
          await createPersonAttributeMutation(tx, created.id, {
            kind: "phone",
            value: member.incoming.phone,
            origin: "asserted",
            sortOrder: 0,
          });
        }
        if (member.incoming.idCard) {
          await createPersonAttributeMutation(tx, created.id, {
            kind: "id_card",
            value: member.incoming.idCard,
            origin: "asserted",
            sortOrder: 0,
          });
        }
        if (member.incoming.currentResidence) {
          await createPersonAddressMutation(tx, created.id, {
            kind: "current",
            streetLine: member.incoming.currentResidence,
            isPrimary: true,
            sortOrder: 0,
          });
        }

        await attachAvatarIfExists(
          tx,
          created.id,
          member.incoming.avatarMediaId,
        );
        resolvedPersonMap[member.memberKey] = created.id;
        createdCount += 1;
        continue;
      }

      // action === "merge"
      const targetPersonId = decision.targetPersonId;
      if (!targetPersonId) {
        throw validationError({
          decisions: [
            `成员「${member.roleLabel}」选择合并时必须指定目标谱系人物`,
          ],
        });
      }
      const existingSnapshot = snapshotById.get(targetPersonId);
      if (!existingSnapshot) {
        throw validationError({
          decisions: [
            `成员「${member.roleLabel}」指定的合并目标不存在或不属于该谱系图`,
          ],
        });
      }

      const [existingRow] = await db
        .select({ version: person.version })
        .from(person)
        .where(
          and(eq(person.projectId, projectId), eq(person.id, targetPersonId)),
        )
        .limit(1);
      if (!existingRow) throw notFound();

      const mergePlan = computeMemberMergePlan(
        member.incoming,
        existingSnapshot,
        decision.overrideFields ?? [],
      );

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
            {
              value: mergePlan.primaryNameValue,
            },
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

      resolvedPersonMap[member.memberKey] = targetPersonId;
      mergedCount += 1;
    }

    // ---- 在同一租户事务内建立亲属关系边（触发器同步维护 lineage_projection） ----
    const mainPersonId = resolvedPersonMap.main;
    const spousePersonId = resolvedPersonMap.spouse;

    if (mainPersonId && attachParentPersonId) {
      await ensureParentRelation(
        tx,
        attachParentPersonId,
        mainPersonId,
        input.attachRelationKind ?? "biological_parent",
        true,
      );
    }

    if (mainPersonId && spousePersonId) {
      await ensureSpouseRelation(tx, mainPersonId, spousePersonId);
    }

    for (const member of flatMembers) {
      if (member.role !== "child") continue;
      const childPersonId = resolvedPersonMap[member.memberKey];
      if (!childPersonId) continue;
      if (mainPersonId) {
        await ensureParentRelation(
          tx,
          mainPersonId,
          childPersonId,
          "biological_parent",
          true,
        );
      }
      if (spousePersonId) {
        await ensureParentRelation(
          tx,
          spousePersonId,
          childPersonId,
          "biological_parent",
          !mainPersonId,
        );
      }
    }

    const now = new Date();
    const [updated] = await db
      .update(censusSubmission)
      .set({
        status: "approved",
        rejectReason: null,
        reviewedBy: userId,
        reviewedAt: now,
        resolvedPersonMap,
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
        status: censusSubmission.status,
        reviewedAt: censusSubmission.reviewedAt,
      });

    if (!updated) {
      throw conflict("该采丁申报已被其他修谱人处理，请刷新后重试");
    }

    await recordAuditLog(db, {
      projectId,
      actorUserId: userId,
      action: "census.submission.approve",
      entityType: "census_submission",
      entityId: submissionId,
      payload: {
        taskId: sub.taskId,
        lineageId: sub.lineageId,
        attachParentPersonId,
        resolvedPersonMap,
        createdCount,
        mergedCount,
        skippedCount,
      },
    });

    return {
      submissionId: updated.id,
      status: updated.status,
      resolvedPersonMap,
      createdCount,
      mergedCount,
      skippedCount,
      reviewedAt: (updated.reviewedAt ?? now).toISOString(),
    };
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
