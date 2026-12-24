import type {
  ApproveCensusSubmissionInput,
  ApproveCensusSubmissionResult,
  CensusExistingPersonSnapshot,
  CensusMemberPayload,
  CensusSubmissionStatus,
  GenealogyDate,
} from "@yunpu/shared";
import { conflict, notFound, validationError } from "../../lib/errors";
import {
  buildGenealogyDateFromCensusText,
  computeMemberMergePlan,
  extractYearFromCensusDateText,
  type MemberMergePlan,
} from "./merge-engine";
import { flattenCensusHousehold } from "./submission-codec";

export interface CensusApprovalSubmissionRecord {
  id: string;
  taskId: string;
  lineageId: string;
  status: CensusSubmissionStatus;
  householdPayload: unknown;
  sensitivePayloadEnc: Buffer | null;
}

export interface NormalizedCreateMemberInput {
  displayName: string;
  sex: CensusMemberPayload["sex"];
  generationWord: string | null;
  courtesyName: string | null;
  artName: string | null;
  isLiving: boolean;
  birthYear: number | null;
  deathYear: number | null;
  birthDateStructured: GenealogyDate | null;
  deathDateStructured: GenealogyDate | null;
  education: string | null;
  occupation: string | null;
  phone: string | null;
  idCard: string | null;
  currentResidence: string | null;
  biography: string | null;
  avatarMediaId: string | null;
}

export interface CensusApprovalPort {
  loadSubmission(
    submissionId: string,
  ): Promise<CensusApprovalSubmissionRecord | null>;
  parentExistsInLineage(lineageId: string, personId: string): Promise<boolean>;
  loadLineageSnapshots(
    lineageId: string,
  ): Promise<CensusExistingPersonSnapshot[]>;
  createPersonFromMember(
    lineageId: string,
    member: NormalizedCreateMemberInput,
  ): Promise<{ id: string }>;
  applyMemberMerge(
    targetPersonId: string,
    mergePlan: MemberMergePlan,
  ): Promise<void>;
  ensureParentRelation(
    parentPersonId: string,
    childPersonId: string,
    relationKind: "biological_parent" | "adoptive_parent" | "ritual_heir",
    isPrimary: boolean,
  ): Promise<void>;
  ensureSpouseRelation(personAId: string, personBId: string): Promise<void>;
  markSubmissionApproved(
    submissionId: string,
    patch: {
      reviewedBy: string;
      reviewedAt: Date;
      resolvedPersonMap: Record<string, string>;
    },
  ): Promise<{
    id: string;
    status: CensusSubmissionStatus;
    reviewedAt: Date | null;
  } | null>;
  recordApprovalAudit(payload: {
    actorUserId: string;
    submissionId: string;
    taskId: string;
    lineageId: string;
    attachParentPersonId: string | null;
    resolvedPersonMap: Record<string, string>;
    createdCount: number;
    mergedCount: number;
    skippedCount: number;
  }): Promise<void>;
}

export interface ExecuteCensusApprovalCommand {
  userId: string;
  submissionId: string;
  input: ApproveCensusSubmissionInput;
  encryptionKey: Buffer;
  now?: () => Date;
}

/**
 * 采丁申报事务入谱引擎（deep module）：
 * 统一封装状态校验、整户解包、新建/合并/跳过编排、父母/配偶/子女连边规则、
 * 并发 CAS 抢占校验与审计记录；持久化通过 CensusApprovalPort seam 注入。
 */
export async function executeCensusApproval(
  port: CensusApprovalPort,
  command: ExecuteCensusApprovalCommand,
): Promise<ApproveCensusSubmissionResult> {
  const { userId, submissionId, input, encryptionKey } = command;
  const nowFn = command.now ?? (() => new Date());

  const sub = await port.loadSubmission(submissionId);
  if (!sub) throw notFound();
  if (sub.status !== "pending") {
    throw conflict("该采丁申报已处理或已撤回，不可重复审核");
  }

  const attachParentPersonId = input.attachParentPersonId ?? null;
  if (attachParentPersonId) {
    const parentExists = await port.parentExistsInLineage(
      sub.lineageId,
      attachParentPersonId,
    );
    if (!parentExists) {
      throw validationError({
        attachParentPersonId: ["所选挂接父节点不存在或不属于该世系图"],
      });
    }
  }

  const { members: flatMembers } = flattenCensusHousehold(
    sub.householdPayload,
    sub.sensitivePayloadEnc,
    encryptionKey,
  );

  const decisionMap = new Map(
    input.decisions.map((d) => [d.memberKey, d] as const),
  );

  const snapshots = await port.loadLineageSnapshots(sub.lineageId);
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
      let deathYear = extractYearFromCensusDateText(member.incoming.deathDate);
      if (birthYear !== null && deathYear !== null && deathYear < birthYear) {
        deathYear = null;
      }
      const isLiving = deathYear !== null ? false : member.incoming.isLiving;

      const created = await port.createPersonFromMember(sub.lineageId, {
        displayName: member.incoming.displayName,
        sex: member.incoming.sex,
        generationWord: member.incoming.generationWord ?? null,
        courtesyName: member.incoming.courtesyName ?? null,
        artName: member.incoming.artName ?? null,
        isLiving,
        birthYear,
        deathYear,
        birthDateStructured: buildGenealogyDateFromCensusText(
          member.incoming.birthDate,
        ),
        deathDateStructured: buildGenealogyDateFromCensusText(
          member.incoming.deathDate,
        ),
        education: member.incoming.education ?? null,
        occupation: member.incoming.occupation ?? null,
        phone: member.incoming.phone ?? null,
        idCard: member.incoming.idCard ?? null,
        currentResidence: member.incoming.currentResidence ?? null,
        biography: member.incoming.biography ?? null,
        avatarMediaId: member.incoming.avatarMediaId ?? null,
      });

      resolvedPersonMap[member.memberKey] = created.id;
      createdCount += 1;
      continue;
    }

    // action === "merge"
    const targetPersonId = decision.targetPersonId;
    if (!targetPersonId) {
      throw validationError({
        decisions: [
          `成员「${member.roleLabel}」选择合并时必须指定目标世系人物`,
        ],
      });
    }
    const existingSnapshot = snapshotById.get(targetPersonId);
    if (!existingSnapshot) {
      throw validationError({
        decisions: [
          `成员「${member.roleLabel}」指定的合并目标不存在或不属于该世系图`,
        ],
      });
    }

    const mergePlan = computeMemberMergePlan(
      member.incoming,
      existingSnapshot,
      decision.overrideFields ?? [],
    );

    await port.applyMemberMerge(targetPersonId, mergePlan);
    resolvedPersonMap[member.memberKey] = targetPersonId;
    mergedCount += 1;
  }

  // ---- 在同一租户事务内建立亲属关系边（触发器同步维护 lineage_projection） ----
  const mainPersonId = resolvedPersonMap.main;
  const spousePersonId = resolvedPersonMap.spouse;

  if (mainPersonId && attachParentPersonId) {
    await port.ensureParentRelation(
      attachParentPersonId,
      mainPersonId,
      input.attachRelationKind ?? "biological_parent",
      true,
    );
  }

  if (mainPersonId && spousePersonId) {
    await port.ensureSpouseRelation(mainPersonId, spousePersonId);
  }

  for (const member of flatMembers) {
    if (member.role !== "child") continue;
    const childPersonId = resolvedPersonMap[member.memberKey];
    if (!childPersonId) continue;
    if (mainPersonId) {
      await port.ensureParentRelation(
        mainPersonId,
        childPersonId,
        "biological_parent",
        true,
      );
    }
    if (spousePersonId) {
      await port.ensureParentRelation(
        spousePersonId,
        childPersonId,
        "biological_parent",
        !mainPersonId,
      );
    }
  }

  const now = nowFn();
  const updated = await port.markSubmissionApproved(submissionId, {
    reviewedBy: userId,
    reviewedAt: now,
    resolvedPersonMap,
  });

  if (!updated) {
    throw conflict("该采丁申报已被其他修谱人处理，请刷新后重试");
  }

  await port.recordApprovalAudit({
    actorUserId: userId,
    submissionId,
    taskId: sub.taskId,
    lineageId: sub.lineageId,
    attachParentPersonId,
    resolvedPersonMap,
    createdCount,
    mergedCount,
    skippedCount,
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
}
