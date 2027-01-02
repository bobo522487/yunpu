import {
  authUser,
  lineage,
  lineageProjection,
  person,
  personAttribute,
  personBindingRequest,
  personRelation,
  project,
  projectMember,
  projectPersonBinding,
} from "@yunpu/db";
import type {
  BoundPersonSummary,
  ConfirmPersonBindingSmsInput,
  CreatePersonBindingRequestInput,
  MyPendingPersonBindingRequest,
  MyPersonBindingPayload,
  MyRejectedPersonBindingRequest,
  PersonBindingRequestRecord,
  PersonBindingSmsSendPayload,
  SendPersonBindingSmsInput,
} from "@yunpu/shared";
import { and, asc, desc, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { withProjectAction } from "../../access";
import type { TxDatabase } from "../../db/with-tenant-transaction";
import { recordAuditLog } from "../../lib/audit";
import { AppError, conflict, forbidden, notFound } from "../../lib/errors";
import { isoTimestamp as timestamp } from "../../lib/sql";
import {
  assertLoginAllowed,
  createLoginRateLimiter,
} from "../../middleware/login-rate-limit";
import { sendSmsCode, verifyAndConsumeSmsCode } from "../auth/sms-service";
import { normalizePhoneForMatch } from "./helpers";

const bindingPhoneMatchLimiter = createLoginRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxFailures: 10,
  escalating: false,
});

const PARENT_RELATION_KINDS = [
  "biological_parent",
  "adoptive_parent",
  "step_parent",
] as const;

function trimOrNull(value?: string | null): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

async function checkTargetPersonPhoneMatchInTx(
  db: TxDatabase,
  projectId: string,
  personId: string,
  normalizedPhone: string,
): Promise<boolean> {
  const res = await db.execute<{ matched: boolean }>(
    sql`SELECT app.match_person_binding_phone(${projectId}::uuid, ${personId}::uuid, ${normalizedPhone}::text) AS matched`,
  );
  return Boolean(
    (res as unknown as { rows?: { matched: boolean }[] }).rows?.[0]?.matched,
  );
}

async function hasDelegatedReviewAccessInTx(
  db: TxDatabase,
  projectId: string,
  userId: string,
): Promise<boolean> {
  const [projRow] = await db
    .select({ memberInvitePolicy: project.memberInvitePolicy })
    .from(project)
    .where(and(eq(project.id, projectId), isNull(project.deletedAt)))
    .limit(1);
  if (projRow?.memberInvitePolicy !== "delegated_approval") {
    return false;
  }
  const [bindingRow] = await db
    .select({ personId: projectPersonBinding.personId })
    .from(projectPersonBinding)
    .where(
      and(
        eq(projectPersonBinding.projectId, projectId),
        eq(projectPersonBinding.userId, userId),
      ),
    )
    .limit(1);
  return Boolean(bindingRow?.personId);
}

async function loadTargetPersonForBind(
  db: TxDatabase,
  projectId: string,
  personId: string,
): Promise<{
  id: string;
  lineageId: string;
  lineageName: string | null;
  displayName: string;
  isLiving: boolean;
  mergedIntoId: string | null;
}> {
  const [row] = await db
    .select({
      id: person.id,
      lineageId: person.lineageId,
      lineageName: lineage.name,
      displayName: person.displayName,
      isLiving: person.isLiving,
      mergedIntoId: person.mergedIntoId,
    })
    .from(person)
    .leftJoin(
      lineage,
      and(
        eq(lineage.projectId, person.projectId),
        eq(lineage.id, person.lineageId),
      ),
    )
    .where(and(eq(person.projectId, projectId), eq(person.id, personId)))
    .limit(1);

  if (!row) throw notFound();
  if (row.mergedIntoId !== null) {
    throw new AppError("VALIDATION", "该人物已合并，无法绑定");
  }
  if (!row.isLiving) {
    throw new AppError("VALIDATION", "仅允许绑定在世的世系人物");
  }
  return row;
}

async function assertPersonUnboundForUser(
  db: TxDatabase,
  projectId: string,
  personId: string,
  targetUserId: string,
): Promise<void> {
  const [existing] = await db
    .select({ userId: projectPersonBinding.userId })
    .from(projectPersonBinding)
    .where(
      and(
        eq(projectPersonBinding.projectId, projectId),
        eq(projectPersonBinding.personId, personId),
      ),
    )
    .limit(1);

  if (existing && existing.userId !== targetUserId) {
    throw conflict("该世系人物已被其他账号绑定");
  }
}

/** 判定当前用户是否在指定家族已生效绑定了某个人物（供 viewer 本人敏感字段例外使用）。 */
export async function isUserBoundToPerson(
  db: TxDatabase,
  projectId: string,
  userId: string,
  personId: string,
): Promise<boolean> {
  const [row] = await db
    .select({ personId: projectPersonBinding.personId })
    .from(projectPersonBinding)
    .where(
      and(
        eq(projectPersonBinding.projectId, projectId),
        eq(projectPersonBinding.userId, userId),
        eq(projectPersonBinding.personId, personId),
      ),
    )
    .limit(1);
  return Boolean(row);
}

/** 批量查询用户在多个家族下的当前绑定状态（供 GET /projects 与单家族详情使用）。 */
export async function getMyPersonBindingMapForProjects(
  db: TxDatabase,
  userId: string,
  projectIds: readonly string[],
): Promise<Map<string, MyPersonBindingPayload>> {
  const result = new Map<string, MyPersonBindingPayload>();
  if (projectIds.length === 0) return result;

  for (const pid of projectIds) {
    result.set(pid, { boundPerson: null, suggestedBindPerson: null });
  }

  const boundRows = await db
    .select({
      projectId: projectPersonBinding.projectId,
      personId: projectPersonBinding.personId,
      verificationMethod: projectPersonBinding.verificationMethod,
      lineageId: person.lineageId,
      lineageName: lineage.name,
      displayName: person.displayName,
    })
    .from(projectPersonBinding)
    .innerJoin(
      person,
      and(
        eq(person.projectId, projectPersonBinding.projectId),
        eq(person.id, projectPersonBinding.personId),
      ),
    )
    .leftJoin(
      lineage,
      and(
        eq(lineage.projectId, person.projectId),
        eq(lineage.id, person.lineageId),
      ),
    )
    .where(
      and(
        eq(projectPersonBinding.userId, userId),
        inArray(projectPersonBinding.projectId, [...projectIds]),
      ),
    );

  for (const row of boundRows) {
    result.set(row.projectId, {
      boundPerson: {
        personId: row.personId,
        lineageId: row.lineageId,
        lineageName: row.lineageName ?? null,
        displayName: row.displayName,
        verificationMethod: row.verificationMethod,
      },
      suggestedBindPerson: null,
    });
  }

  return result;
}

/** 查询某家族所有成员的绑定人物映射（供成员列表展示）。 */
export async function getProjectMemberBindingsMap(
  db: TxDatabase,
  projectId: string,
): Promise<Map<string, BoundPersonSummary>> {
  const rows = await db
    .select({
      userId: projectPersonBinding.userId,
      personId: projectPersonBinding.personId,
      verificationMethod: projectPersonBinding.verificationMethod,
      lineageId: person.lineageId,
      lineageName: lineage.name,
      displayName: person.displayName,
    })
    .from(projectPersonBinding)
    .innerJoin(
      person,
      and(
        eq(person.projectId, projectPersonBinding.projectId),
        eq(person.id, projectPersonBinding.personId),
      ),
    )
    .leftJoin(
      lineage,
      and(
        eq(lineage.projectId, person.projectId),
        eq(lineage.id, person.lineageId),
      ),
    )
    .where(eq(projectPersonBinding.projectId, projectId));

  const map = new Map<string, BoundPersonSummary>();
  for (const row of rows) {
    map.set(row.userId, {
      personId: row.personId,
      lineageId: row.lineageId,
      lineageName: row.lineageName ?? null,
      displayName: row.displayName,
      verificationMethod: row.verificationMethod,
    });
  }
  return map;
}

async function getMyPendingRequest(
  db: TxDatabase,
  projectId: string,
  userId: string,
): Promise<MyPendingPersonBindingRequest | null> {
  const [row] = await db
    .select({
      id: personBindingRequest.id,
      personId: personBindingRequest.personId,
      personName: person.displayName,
      lineageId: person.lineageId,
      lineageName: lineage.name,
      contactPhone: personBindingRequest.contactPhone,
      verificationNote: personBindingRequest.verificationNote,
      createdAt: timestamp(personBindingRequest.createdAt),
    })
    .from(personBindingRequest)
    .innerJoin(
      person,
      and(
        eq(person.projectId, personBindingRequest.projectId),
        eq(person.id, personBindingRequest.personId),
      ),
    )
    .leftJoin(
      lineage,
      and(
        eq(lineage.projectId, person.projectId),
        eq(lineage.id, person.lineageId),
      ),
    )
    .where(
      and(
        eq(personBindingRequest.projectId, projectId),
        eq(personBindingRequest.userId, userId),
        eq(personBindingRequest.status, "pending"),
      ),
    )
    .limit(1);

  if (!row) return null;
  return {
    id: row.id,
    personId: row.personId,
    personName: row.personName,
    lineageId: row.lineageId,
    lineageName: row.lineageName ?? null,
    contactPhone: row.contactPhone ?? null,
    verificationNote: row.verificationNote ?? null,
    createdAt: row.createdAt,
  };
}

async function getMyLastRejectedRequest(
  db: TxDatabase,
  projectId: string,
  userId: string,
): Promise<MyRejectedPersonBindingRequest | null> {
  const [row] = await db
    .select({
      id: personBindingRequest.id,
      personId: personBindingRequest.personId,
      personName: person.displayName,
      lineageId: person.lineageId,
      lineageName: lineage.name,
      rejectionReason: personBindingRequest.rejectionReason,
      reviewedAt: personBindingRequest.reviewedAt,
    })
    .from(personBindingRequest)
    .innerJoin(
      person,
      and(
        eq(person.projectId, personBindingRequest.projectId),
        eq(person.id, personBindingRequest.personId),
      ),
    )
    .leftJoin(
      lineage,
      and(
        eq(lineage.projectId, person.projectId),
        eq(lineage.id, person.lineageId),
      ),
    )
    .where(
      and(
        eq(personBindingRequest.projectId, projectId),
        eq(personBindingRequest.userId, userId),
        eq(personBindingRequest.status, "rejected"),
      ),
    )
    .orderBy(
      desc(personBindingRequest.reviewedAt),
      desc(personBindingRequest.createdAt),
    )
    .limit(1);

  if (!row) return null;
  return {
    id: row.id,
    personId: row.personId,
    personName: row.personName,
    lineageId: row.lineageId,
    lineageName: row.lineageName ?? null,
    rejectionReason: row.rejectionReason ?? null,
    reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
  };
}

export async function getMyPersonBinding(
  userId: string,
  projectId: string,
): Promise<MyPersonBindingPayload> {
  return withProjectAction(userId, projectId, "read", async ({ db, role }) => {
    // 单连接事务内严禁 Promise.all（docs/architecture.md §3.4）
    const map = await getMyPersonBindingMapForProjects(db, userId, [projectId]);
    const pendingRequest = await getMyPendingRequest(db, projectId, userId);
    const base = map.get(projectId) ?? {
      boundPerson: null,
      suggestedBindPerson: null,
    };
    const lastRejectedRequest =
      !base.boundPerson && !pendingRequest
        ? await getMyLastRejectedRequest(db, projectId, userId)
        : null;
    const canReviewBindingRequests =
      role === "owner" || role === "admin"
        ? true
        : base.boundPerson !== null
          ? await hasDelegatedReviewAccessInTx(db, projectId, userId)
          : false;
    const boundRows = await db
      .select({ personId: projectPersonBinding.personId })
      .from(projectPersonBinding)
      .where(eq(projectPersonBinding.projectId, projectId));

    return {
      ...base,
      pendingRequest,
      lastRejectedRequest,
      canReviewBindingRequests,
      boundPersonIds: boundRows.map((row) => row.personId),
    };
  });
}

async function upsertMemberBindingInTx(
  db: TxDatabase,
  projectId: string,
  actorUserId: string,
  targetUserId: string,
  personId: string,
  verificationMethod: "direct" | "sms_phone" = "direct",
): Promise<BoundPersonSummary> {
  const target = await loadTargetPersonForBind(db, projectId, personId);
  await assertPersonUnboundForUser(db, projectId, personId, targetUserId);

  await db
    .insert(projectPersonBinding)
    .values({
      projectId,
      userId: targetUserId,
      personId,
      verificationMethod,
      boundBy: actorUserId,
    })
    .onConflictDoUpdate({
      target: [projectPersonBinding.projectId, projectPersonBinding.userId],
      set: {
        personId,
        verificationMethod,
        boundBy: actorUserId,
        updatedAt: new Date(),
      },
    });

  await recordAuditLog(db, {
    projectId,
    actorUserId,
    action: "person.bind",
    entityType: "person",
    entityId: personId,
    payload: { targetUserId, verificationMethod },
  });

  return {
    personId: target.id,
    lineageId: target.lineageId,
    lineageName: target.lineageName ?? null,
    displayName: target.displayName,
    verificationMethod,
  };
}

/** 协作者（owner / admin / editor）在人物详情页一键将当前在世未绑定人物绑定为本人。 */
export async function selfBindPerson(
  actorUserId: string,
  projectId: string,
  personId: string,
): Promise<BoundPersonSummary> {
  return withProjectAction(
    actorUserId,
    projectId,
    "write",
    async ({ db }) => {
      const bound = await upsertMemberBindingInTx(
        db,
        projectId,
        actorUserId,
        actorUserId,
        personId,
        "direct",
      );
      await db
        .delete(personBindingRequest)
        .where(
          and(
            eq(personBindingRequest.projectId, projectId),
            eq(personBindingRequest.userId, actorUserId),
            eq(personBindingRequest.status, "pending"),
          ),
        );
      return bound;
    },
    { readOnly: false },
  );
}

/**
 * 已入族成员（主要面向 viewer）提交或更新绑定申请（ADR-0244）：
 * - L1 账号已验证手机号命中目标人物谱内预留 phone 时直接免审生效（sms_phone）；
 * - 否则保存联系手机与身份核验说明，进入待审批列表（管理员或委托近亲审批）。
 */
export async function createPersonBindingRequest(
  userId: string,
  projectId: string,
  input: CreatePersonBindingRequestInput,
): Promise<{
  autoApproved: boolean;
  boundPerson: BoundPersonSummary | null;
  request: MyPendingPersonBindingRequest | null;
}> {
  return withProjectAction(
    userId,
    projectId,
    "read",
    async ({ db }) => {
      const [existingSelfBinding] = await db
        .select({ personId: projectPersonBinding.personId })
        .from(projectPersonBinding)
        .where(
          and(
            eq(projectPersonBinding.projectId, projectId),
            eq(projectPersonBinding.userId, userId),
          ),
        )
        .limit(1);
      if (existingSelfBinding) {
        throw conflict("您已绑定世系人物");
      }

      const target = await loadTargetPersonForBind(
        db,
        projectId,
        input.personId,
      );
      await assertPersonUnboundForUser(db, projectId, input.personId, userId);

      const [accountRow] = await db
        .select({ phoneNumber: authUser.phoneNumber })
        .from(authUser)
        .where(eq(authUser.id, userId))
        .limit(1);

      const normalizedAccountPhone = normalizePhoneForMatch(
        accountRow?.phoneNumber,
      );

      // L1：账号本身已验证手机号与目标人物谱内预留手机号唯一匹配 -> 自动直通绑定
      if (normalizedAccountPhone) {
        const matched = await checkTargetPersonPhoneMatchInTx(
          db,
          projectId,
          input.personId,
          normalizedAccountPhone,
        );
        if (matched) {
          const bound = await upsertMemberBindingInTx(
            db,
            projectId,
            userId,
            userId,
            input.personId,
            "sms_phone",
          );
          await db
            .delete(personBindingRequest)
            .where(
              and(
                eq(personBindingRequest.projectId, projectId),
                eq(personBindingRequest.userId, userId),
                eq(personBindingRequest.status, "pending"),
              ),
            );
          return {
            autoApproved: true,
            boundPerson: bound,
            request: null,
          };
        }
      }

      const rawContactPhone = trimOrNull(input.contactPhone);
      if (rawContactPhone && !normalizePhoneForMatch(rawContactPhone)) {
        throw new AppError("VALIDATION", "请输入有效的联系手机号");
      }
      const contactPhone =
        rawContactPhone ?? trimOrNull(accountRow?.phoneNumber);
      const verificationNote = trimOrNull(input.verificationNote);

      // 替换本人既有待审申请（RLS 允许本人 delete/insert，不允许本人 update）。
      await db
        .delete(personBindingRequest)
        .where(
          and(
            eq(personBindingRequest.projectId, projectId),
            eq(personBindingRequest.userId, userId),
            eq(personBindingRequest.status, "pending"),
          ),
        );

      const [inserted] = await db
        .insert(personBindingRequest)
        .values({
          projectId,
          userId,
          personId: input.personId,
          status: "pending",
          contactPhone,
          verificationNote,
        })
        .returning({
          id: personBindingRequest.id,
          createdAt: timestamp(personBindingRequest.createdAt),
        });

      return {
        autoApproved: false,
        boundPerson: null,
        request: {
          id: inserted.id,
          personId: target.id,
          personName: target.displayName,
          lineageId: target.lineageId,
          lineageName: target.lineageName ?? null,
          contactPhone,
          verificationNote,
          createdAt: inserted.createdAt,
        },
      };
    },
    { readOnly: false },
  );
}

/** L2 步骤 1：静默比对手机号是否命中目标人物谱内预留手机号，命中则发送 bind_person 短信验证码。 */
export async function sendPersonBindingVerifySms(
  userId: string,
  projectId: string,
  input: SendPersonBindingSmsInput,
  meta?: { ipAddress?: string; requestId?: string },
): Promise<PersonBindingSmsSendPayload> {
  const rateKey = `person_bind_phone_match:${userId}`;
  assertLoginAllowed(bindingPhoneMatchLimiter, rateKey);

  const normalizedPhone = normalizePhoneForMatch(input.phone);
  if (!normalizedPhone) {
    throw new AppError("VALIDATION", "请输入有效的 11 位手机号");
  }

  const matched = await withProjectAction(
    userId,
    projectId,
    "read",
    async ({ db }) => {
      const [existingSelfBinding] = await db
        .select({ personId: projectPersonBinding.personId })
        .from(projectPersonBinding)
        .where(
          and(
            eq(projectPersonBinding.projectId, projectId),
            eq(projectPersonBinding.userId, userId),
          ),
        )
        .limit(1);
      if (existingSelfBinding) {
        throw conflict("您已绑定世系人物");
      }

      await loadTargetPersonForBind(db, projectId, input.personId);
      await assertPersonUnboundForUser(db, projectId, input.personId, userId);

      return checkTargetPersonPhoneMatchInTx(
        db,
        projectId,
        input.personId,
        normalizedPhone,
      );
    },
  );

  if (!matched) {
    bindingPhoneMatchLimiter.recordFailure(rateKey);
    return {
      matched: false,
      message: "该手机号未与谱内预留手机号匹配，请填写核验说明提交人工审批",
    };
  }

  const sms = await sendSmsCode(
    { phone: normalizedPhone, purpose: "bind_person" },
    meta,
  );
  bindingPhoneMatchLimiter.clear(rateKey);

  return {
    matched: true,
    message: "手机号与谱内预留一致，验证码已发送",
    expiresInSeconds: sms.expiresInSeconds,
    resendAfterSeconds: sms.cooldownSeconds,
    ...(sms.devCode ? { devCode: sms.devCode } : {}),
  };
}

/** L2 步骤 2：校验短信验证码并原子完成绑定生效。 */
export async function confirmPersonBindingVerifySms(
  userId: string,
  projectId: string,
  input: ConfirmPersonBindingSmsInput,
): Promise<BoundPersonSummary> {
  const normalizedPhone = normalizePhoneForMatch(input.phone);
  if (!normalizedPhone) {
    throw new AppError("VALIDATION", "请输入有效的 11 位手机号");
  }

  await verifyAndConsumeSmsCode(normalizedPhone, "bind_person", input.code);

  return withProjectAction(
    userId,
    projectId,
    "read",
    async ({ db }) => {
      const [existingSelfBinding] = await db
        .select({ personId: projectPersonBinding.personId })
        .from(projectPersonBinding)
        .where(
          and(
            eq(projectPersonBinding.projectId, projectId),
            eq(projectPersonBinding.userId, userId),
          ),
        )
        .limit(1);
      if (existingSelfBinding) {
        throw conflict("您已绑定世系人物");
      }

      const stillMatched = await checkTargetPersonPhoneMatchInTx(
        db,
        projectId,
        input.personId,
        normalizedPhone,
      );
      if (!stillMatched) {
        throw conflict("该人物预留手机号已变更或已被绑定，请提交人工审批");
      }

      const bound = await upsertMemberBindingInTx(
        db,
        projectId,
        userId,
        userId,
        input.personId,
        "sms_phone",
      );

      await db
        .delete(personBindingRequest)
        .where(
          and(
            eq(personBindingRequest.projectId, projectId),
            eq(personBindingRequest.userId, userId),
            eq(personBindingRequest.status, "pending"),
          ),
        );

      return bound;
    },
    { readOnly: false },
  );
}

/** 申请人撤回自己的待审绑定申请。 */
export async function withdrawPersonBindingRequest(
  userId: string,
  projectId: string,
  requestId: string,
): Promise<void> {
  await withProjectAction(
    userId,
    projectId,
    "read",
    async ({ db }) => {
      const deleted = await db
        .delete(personBindingRequest)
        .where(
          and(
            eq(personBindingRequest.projectId, projectId),
            eq(personBindingRequest.id, requestId),
            eq(personBindingRequest.userId, userId),
            eq(personBindingRequest.status, "pending"),
          ),
        )
        .returning({ id: personBindingRequest.id });
      if (deleted.length === 0) throw notFound();
    },
    { readOnly: false },
  );
}

/** 管理员或直系委托近亲查询待审批绑定申请（含目标人物亲属锚点、联系手机、核验说明与手机比对状态）。 */
export async function listPendingPersonBindingRequests(
  actorUserId: string,
  projectId: string,
): Promise<PersonBindingRequestRecord[]> {
  return withProjectAction(
    actorUserId,
    projectId,
    "read",
    async ({ db, role }) => {
      const isAdmin = role === "owner" || role === "admin";
      if (!isAdmin) {
        const canDelegate = await hasDelegatedReviewAccessInTx(
          db,
          projectId,
          actorUserId,
        );
        if (!canDelegate) {
          throw forbidden(
            "仅家族管理员或开启委托审批后的直系近亲可查看绑定申请",
          );
        }
      }

      const conditions = [
        eq(personBindingRequest.projectId, projectId),
        eq(personBindingRequest.status, "pending"),
      ];
      if (!isAdmin) {
        conditions.push(ne(personBindingRequest.userId, actorUserId));
      }

      const rows = await db
        .select({
          id: personBindingRequest.id,
          projectId: personBindingRequest.projectId,
          userId: personBindingRequest.userId,
          userName: authUser.name,
          userEmail: authUser.email,
          userPhone: authUser.phoneNumber,
          contactPhone: personBindingRequest.contactPhone,
          verificationNote: personBindingRequest.verificationNote,
          personId: personBindingRequest.personId,
          personName: person.displayName,
          lineageId: person.lineageId,
          lineageName: lineage.name,
          generation: lineageProjection.generation,
          birthYear: person.birthYear,
          generationWord: person.generationWord,
          status: personBindingRequest.status,
          rejectionReason: personBindingRequest.rejectionReason,
          createdAt: timestamp(personBindingRequest.createdAt),
        })
        .from(personBindingRequest)
        .innerJoin(authUser, eq(authUser.id, personBindingRequest.userId))
        .innerJoin(
          person,
          and(
            eq(person.projectId, personBindingRequest.projectId),
            eq(person.id, personBindingRequest.personId),
          ),
        )
        .leftJoin(
          lineage,
          and(
            eq(lineage.projectId, person.projectId),
            eq(lineage.id, person.lineageId),
          ),
        )
        .leftJoin(
          lineageProjection,
          and(
            eq(lineageProjection.projectId, person.projectId),
            eq(lineageProjection.personId, person.id),
          ),
        )
        .where(and(...conditions))
        .orderBy(asc(personBindingRequest.createdAt));

      if (rows.length === 0) return [];

      const targetPersonIds = [...new Set(rows.map((r) => r.personId))];

      // 批量查询目标人物的父母与配偶关系（单连接事务内顺序执行）
      const relRows = await db
        .select({
          fromPersonId: personRelation.fromPersonId,
          toPersonId: personRelation.toPersonId,
          kind: personRelation.kind,
        })
        .from(personRelation)
        .where(
          and(
            eq(personRelation.projectId, projectId),
            or(
              and(
                inArray(personRelation.toPersonId, targetPersonIds),
                inArray(personRelation.kind, [...PARENT_RELATION_KINDS]),
              ),
              and(
                eq(personRelation.kind, "spouse"),
                or(
                  inArray(personRelation.fromPersonId, targetPersonIds),
                  inArray(personRelation.toPersonId, targetPersonIds),
                ),
              ),
            ),
          ),
        );

      const relatedPersonIds = new Set<string>();
      for (const rel of relRows) {
        if (!targetPersonIds.includes(rel.fromPersonId)) {
          relatedPersonIds.add(rel.fromPersonId);
        }
        if (!targetPersonIds.includes(rel.toPersonId)) {
          relatedPersonIds.add(rel.toPersonId);
        }
      }
      // 同一批次的目标人物互相也可能存在配偶/父母关系
      for (const id of targetPersonIds) {
        relatedPersonIds.add(id);
      }

      const relatedPersonMap = new Map<
        string,
        { displayName: string; sex: string }
      >();
      if (relatedPersonIds.size > 0) {
        const relatedPersons = await db
          .select({
            id: person.id,
            displayName: person.displayName,
            sex: person.sex,
          })
          .from(person)
          .where(
            and(
              eq(person.projectId, projectId),
              inArray(person.id, [...relatedPersonIds]),
            ),
          );
        for (const p of relatedPersons) {
          relatedPersonMap.set(p.id, {
            displayName: p.displayName,
            sex: p.sex,
          });
        }
      }

      const anchorMap = new Map<
        string,
        {
          fatherName: string | null;
          motherName: string | null;
          spouseNames: string[];
        }
      >();
      for (const pid of targetPersonIds) {
        anchorMap.set(pid, {
          fatherName: null,
          motherName: null,
          spouseNames: [],
        });
      }

      for (const rel of relRows) {
        if (rel.kind === "spouse") {
          const fromAnchor = anchorMap.get(rel.fromPersonId);
          if (fromAnchor) {
            const sp = relatedPersonMap.get(rel.toPersonId);
            if (
              sp?.displayName &&
              !fromAnchor.spouseNames.includes(sp.displayName)
            ) {
              fromAnchor.spouseNames.push(sp.displayName);
            }
          }
          const toAnchor = anchorMap.get(rel.toPersonId);
          if (toAnchor) {
            const sp = relatedPersonMap.get(rel.fromPersonId);
            if (
              sp?.displayName &&
              !toAnchor.spouseNames.includes(sp.displayName)
            ) {
              toAnchor.spouseNames.push(sp.displayName);
            }
          }
        } else {
          const childAnchor = anchorMap.get(rel.toPersonId);
          const parentInfo = relatedPersonMap.get(rel.fromPersonId);
          if (childAnchor && parentInfo?.displayName) {
            if (parentInfo.sex === "female") {
              if (!childAnchor.motherName) {
                childAnchor.motherName = parentInfo.displayName;
              }
            } else if (!childAnchor.fatherName) {
              childAnchor.fatherName = parentInfo.displayName;
            }
          }
        }
      }

      // 仅管理员可读取目标人物谱内预留的 editors_only phone 原文
      const personPhoneMap = new Map<string, string>();
      if (isAdmin) {
        const phoneAttrs = await db
          .select({
            personId: personAttribute.personId,
            valuePlain: personAttribute.valuePlain,
          })
          .from(personAttribute)
          .where(
            and(
              eq(personAttribute.projectId, projectId),
              eq(personAttribute.kind, "phone"),
              inArray(personAttribute.personId, targetPersonIds),
            ),
          );
        for (const attr of phoneAttrs) {
          const cleaned = trimOrNull(attr.valuePlain);
          if (cleaned && !personPhoneMap.has(attr.personId)) {
            personPhoneMap.set(attr.personId, cleaned);
          }
        }
      }

      const enriched: PersonBindingRequestRecord[] = [];
      for (const row of rows) {
        const anchors = anchorMap.get(row.personId);
        const personPhone = isAdmin
          ? (personPhoneMap.get(row.personId) ?? null)
          : null;
        const normalizedTargetPhone = normalizePhoneForMatch(personPhone);
        const normalizedUserPhone = normalizePhoneForMatch(row.userPhone);
        const normalizedContactPhone = normalizePhoneForMatch(row.contactPhone);

        let phoneMatched = false;
        if (isAdmin && normalizedTargetPhone) {
          phoneMatched =
            (normalizedUserPhone !== null &&
              normalizedUserPhone === normalizedTargetPhone) ||
            (normalizedContactPhone !== null &&
              normalizedContactPhone === normalizedTargetPhone);
        } else if (!isAdmin) {
          const phoneToCheck = normalizedUserPhone ?? normalizedContactPhone;
          if (phoneToCheck) {
            phoneMatched = await checkTargetPersonPhoneMatchInTx(
              db,
              projectId,
              row.personId,
              phoneToCheck,
            );
          }
        }

        enriched.push({
          ...row,
          userName: row.userName || "",
          userEmail: row.userEmail || "",
          userPhone: row.userPhone ?? null,
          contactPhone: row.contactPhone ?? null,
          verificationNote: row.verificationNote ?? null,
          lineageName: row.lineageName ?? null,
          generation: row.generation ?? null,
          fatherName: anchors?.fatherName ?? null,
          motherName: anchors?.motherName ?? null,
          spouseNames: anchors?.spouseNames ?? [],
          personPhone,
          phoneMatched,
          rejectionReason: row.rejectionReason ?? null,
        });
      }

      return enriched;
    },
  );
}

export async function approvePersonBindingRequest(
  actorUserId: string,
  projectId: string,
  requestId: string,
): Promise<BoundPersonSummary> {
  return withProjectAction(
    actorUserId,
    projectId,
    "read",
    async ({ db, role }) => {
      const isAdmin = role === "owner" || role === "admin";
      if (!isAdmin) {
        const canDelegate = await hasDelegatedReviewAccessInTx(
          db,
          projectId,
          actorUserId,
        );
        if (!canDelegate) {
          throw forbidden(
            "仅家族管理员或开启委托审批后的直系近亲可审批绑定申请",
          );
        }
      }

      const [req] = await db
        .select({
          id: personBindingRequest.id,
          userId: personBindingRequest.userId,
          personId: personBindingRequest.personId,
          status: personBindingRequest.status,
        })
        .from(personBindingRequest)
        .where(
          and(
            eq(personBindingRequest.projectId, projectId),
            eq(personBindingRequest.id, requestId),
          ),
        )
        .for("update");
      if (!req || req.status !== "pending") throw notFound();
      if (!isAdmin && req.userId === actorUserId) {
        throw forbidden("不可审批本人提交的绑定申请");
      }

      // 先在同一事务内将申请标记为已通过，再写入绑定：
      // 避免 delegated_approval 下人物变为已绑定后，person_binding_request 的 RLS
      // 校验 app.can_review_person_binding_request(project_id, person_id) 判定为 false。
      await db
        .update(personBindingRequest)
        .set({
          status: "approved",
          reviewedBy: actorUserId,
          reviewedAt: new Date(),
        })
        .where(
          and(
            eq(personBindingRequest.projectId, projectId),
            eq(personBindingRequest.id, requestId),
          ),
        );

      const bound = await upsertMemberBindingInTx(
        db,
        projectId,
        actorUserId,
        req.userId,
        req.personId,
        "direct",
      );

      return bound;
    },
    { readOnly: false },
  );
}

export async function rejectPersonBindingRequest(
  actorUserId: string,
  projectId: string,
  requestId: string,
  reason?: string | null,
): Promise<void> {
  await withProjectAction(
    actorUserId,
    projectId,
    "read",
    async ({ db, role }) => {
      const isAdmin = role === "owner" || role === "admin";
      if (!isAdmin) {
        const canDelegate = await hasDelegatedReviewAccessInTx(
          db,
          projectId,
          actorUserId,
        );
        if (!canDelegate) {
          throw forbidden(
            "仅家族管理员或开启委托审批后的直系近亲可拒绝绑定申请",
          );
        }
      }

      const [req] = await db
        .select({
          id: personBindingRequest.id,
          userId: personBindingRequest.userId,
          status: personBindingRequest.status,
        })
        .from(personBindingRequest)
        .where(
          and(
            eq(personBindingRequest.projectId, projectId),
            eq(personBindingRequest.id, requestId),
          ),
        )
        .for("update");
      if (!req || req.status !== "pending") throw notFound();
      if (!isAdmin && req.userId === actorUserId) {
        throw forbidden("不可审批本人提交的绑定申请");
      }

      await db
        .update(personBindingRequest)
        .set({
          status: "rejected",
          rejectionReason: trimOrNull(reason),
          reviewedBy: actorUserId,
          reviewedAt: new Date(),
        })
        .where(
          and(
            eq(personBindingRequest.projectId, projectId),
            eq(personBindingRequest.id, requestId),
          ),
        );
    },
    { readOnly: false },
  );
}

export async function adminBindMemberPerson(
  actorUserId: string,
  projectId: string,
  targetUserId: string,
  personId: string,
): Promise<BoundPersonSummary> {
  return withProjectAction(
    actorUserId,
    projectId,
    "manage_members",
    async ({ db }) => {
      const [pmRow] = await db
        .select({ userId: projectMember.userId })
        .from(projectMember)
        .where(
          and(
            eq(projectMember.projectId, projectId),
            eq(projectMember.userId, targetUserId),
          ),
        )
        .limit(1);
      if (!pmRow) {
        throw notFound();
      }

      const bound = await upsertMemberBindingInTx(
        db,
        projectId,
        actorUserId,
        targetUserId,
        personId,
        "direct",
      );
      await db
        .update(personBindingRequest)
        .set({
          status: "approved",
          reviewedBy: actorUserId,
          reviewedAt: new Date(),
        })
        .where(
          and(
            eq(personBindingRequest.projectId, projectId),
            eq(personBindingRequest.userId, targetUserId),
            eq(personBindingRequest.personId, personId),
            eq(personBindingRequest.status, "pending"),
          ),
        );
      await db
        .update(personBindingRequest)
        .set({
          status: "rejected",
          reviewedBy: actorUserId,
          reviewedAt: new Date(),
        })
        .where(
          and(
            eq(personBindingRequest.projectId, projectId),
            eq(personBindingRequest.userId, targetUserId),
            eq(personBindingRequest.status, "pending"),
          ),
        );
      return bound;
    },
    { readOnly: false },
  );
}

export async function adminUnbindMemberPerson(
  actorUserId: string,
  projectId: string,
  targetUserId: string,
): Promise<void> {
  await withProjectAction(
    actorUserId,
    projectId,
    "manage_members",
    async ({ db }) => {
      const deleted = await db
        .delete(projectPersonBinding)
        .where(
          and(
            eq(projectPersonBinding.projectId, projectId),
            eq(projectPersonBinding.userId, targetUserId),
          ),
        )
        .returning({ personId: projectPersonBinding.personId });

      if (deleted.length > 0) {
        await recordAuditLog(db, {
          projectId,
          actorUserId: actorUserId,
          action: "person.unbind",
          entityType: "person",
          entityId: deleted[0].personId,
          payload: { targetUserId },
        });
      }
    },
  );
}
