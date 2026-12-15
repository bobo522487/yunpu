import { censusSubmission, censusTask, lineage, mediaAsset } from "@yunpu/db";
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
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { withProjectAction } from "../../access";
import { recordAuditLog } from "../../lib/audit";
import { conflict, notFound } from "../../lib/errors";
import { decryptSensitiveValue, derivePiiKeys } from "../../lib/pii-crypto";
import { createMediaLinkInTx } from "../media/assets";
import { buildMediaPublicUrl } from "../media/core";
import {
  createPersonWithProfileInTx,
  ensureParentRelationInTx,
  ensureSpouseRelationInTx,
  type LineagePersonDirectoryEntry,
  loadLineagePersonDirectoryInTx,
  loadPersonDisplayNamesInTx,
  loadPersonNeighborIdsInTx,
  mergePersonProfileInTx,
  type ProjectTx,
  personExistsInLineageInTx,
} from "../person/service";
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

function toCensusSnapshotsAndOptions(
  entries: readonly LineagePersonDirectoryEntry[],
): {
  snapshots: CensusExistingPersonSnapshot[];
  options: CensusLineagePersonOption[];
} {
  const snapshots: CensusExistingPersonSnapshot[] = entries.map((p) => ({
    ...p,
    idCardMasked: null,
  }));
  const options: CensusLineagePersonOption[] = entries.map((p) => ({
    id: p.id,
    displayName: p.displayName,
    sex: p.sex,
    generationWord: p.generationWord,
    birthYear: p.birthYear,
  }));
  return { snapshots, options };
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
    async ({ db, role }) => {
      const tx: ProjectTx = { db, projectId, userId, role };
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

      const anchorIds = rows
        .map((row) => row.anchorPersonId)
        .filter((id): id is string => Boolean(id));
      const anchorNameMap = await loadPersonDisplayNamesInTx(tx, anchorIds);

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
          anchorPersonName: row.anchorPersonId
            ? (anchorNameMap.get(row.anchorPersonId) ?? null)
            : null,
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

      const [
        directoryEntries,
        anchorNeighborIds,
        anchorNameMap,
        avatarAssetRows,
      ] = await Promise.all([
        loadLineagePersonDirectoryInTx(tx, row.lineageId),
        loadPersonNeighborIdsInTx(tx, row.anchorPersonId),
        row.anchorPersonId
          ? loadPersonDisplayNamesInTx(tx, [row.anchorPersonId])
          : Promise.resolve(new Map<string, string>()),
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

      const { snapshots, options } =
        toCensusSnapshotsAndOptions(directoryEntries);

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
        anchorPersonName: row.anchorPersonId
          ? (anchorNameMap.get(row.anchorPersonId) ?? null)
          : null,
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

    parentExistsInLineage(lineageId, personId) {
      return personExistsInLineageInTx(tx, lineageId, personId);
    },

    async loadLineageSnapshots(lineageId) {
      const entries = await loadLineagePersonDirectoryInTx(tx, lineageId);
      return toCensusSnapshotsAndOptions(entries).snapshots;
    },

    async createPersonFromMember(
      lineageId: string,
      member: NormalizedCreateMemberInput,
    ) {
      const created = await createPersonWithProfileInTx(tx, {
        lineageId,
        displayName: member.displayName,
        sex: member.sex,
        generationWord: member.generationWord,
        isLiving: member.isLiving,
        birthYear: member.birthYear,
        deathYear: member.deathYear,
        biography: member.biography,
        courtesyName: member.courtesyName,
        artName: member.artName,
        birthDateStructured: member.birthDateStructured,
        deathDateStructured: member.deathDateStructured,
        education: member.education,
        occupation: member.occupation,
        phone: member.phone,
        currentResidence: member.currentResidence,
      });
      await attachAvatarIfExists(tx, created.id, member.avatarMediaId);
      return { id: created.id };
    },

    async applyMemberMerge(targetPersonId: string, mergePlan: MemberMergePlan) {
      await mergePersonProfileInTx(tx, targetPersonId, {
        corePatch: mergePlan.corePatch,
        primaryNameValue: mergePlan.primaryNameValue,
        courtesyName: mergePlan.courtesyName,
        artName: mergePlan.artName,
        birthDateStructured: mergePlan.birthDateText
          ? buildGenealogyDateFromCensusText(mergePlan.birthDateText)
          : null,
        deathDateStructured: mergePlan.deathDateText
          ? buildGenealogyDateFromCensusText(mergePlan.deathDateText)
          : null,
        attributes: mergePlan.attributes,
        currentResidence: mergePlan.currentResidence,
      });
      if (mergePlan.avatarMediaId) {
        await attachAvatarIfExists(tx, targetPersonId, mergePlan.avatarMediaId);
      }
    },

    async ensureParentRelation(
      parentPersonId,
      childPersonId,
      relationKind,
      isPrimary,
    ) {
      await ensureParentRelationInTx(
        tx,
        parentPersonId,
        childPersonId,
        relationKind,
        isPrimary,
      );
    },

    async ensureSpouseRelation(personAId, personBId) {
      await ensureSpouseRelationInTx(tx, personAId, personBId);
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
