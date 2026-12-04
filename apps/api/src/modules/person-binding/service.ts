import {
  authMember,
  authUser,
  person,
  personAttribute,
  projectMember,
  projectPersonBinding,
} from "@yunpu/db";
import type {
  BoundPersonSummary,
  MyPersonBindingPayload,
  SendPersonBindingSmsInput,
  SmsSendResult,
  VerifyPersonBindingSmsInput,
} from "@yunpu/shared";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { requireProjectAction } from "../../access";
import { isManagerOrgRole } from "../../access-helpers";
import {
  type TxDatabase,
  withTenantTransaction,
} from "../../db/with-tenant-transaction";
import { recordAuditLog } from "../../lib/audit";
import { AppError, conflict, forbidden, notFound } from "../../lib/errors";
import {
  assertLoginAllowed,
  createLoginRateLimiter,
} from "../../middleware/login-rate-limit";
import { authDb } from "../auth/better-auth";
import { sendSmsCode, verifyAndConsumeSmsCode } from "../auth/sms-service";
import {
  canDirectBindSelf,
  findUniquePhoneMatchCandidate,
  normalizePhoneForMatch,
  type PhoneMatchCandidate,
} from "./helpers";

const personPhoneMatchLimiter = createLoginRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxFailures: 8,
  escalating: false,
});

async function loadTargetPersonForBind(
  db: TxDatabase,
  projectId: string,
  personId: string,
): Promise<{
  id: string;
  lineageId: string;
  displayName: string;
  isLiving: boolean;
  mergedIntoId: string | null;
}> {
  const [row] = await db
    .select({
      id: person.id,
      lineageId: person.lineageId,
      displayName: person.displayName,
      isLiving: person.isLiving,
      mergedIntoId: person.mergedIntoId,
    })
    .from(person)
    .where(and(eq(person.projectId, projectId), eq(person.id, personId)))
    .limit(1);

  if (!row) throw notFound();
  if (row.mergedIntoId !== null) {
    throw new AppError("VALIDATION", "该人物已合并，无法绑定");
  }
  if (!row.isLiving) {
    throw new AppError("VALIDATION", "仅允许绑定在世的谱系人物");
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
    throw conflict("该谱系人物已被其他账号绑定");
  }
}

async function personHasMatchingPhone(
  db: TxDatabase,
  projectId: string,
  personId: string,
  normalizedPhone: string,
): Promise<boolean> {
  const attrs = await db
    .select({ valuePlain: personAttribute.valuePlain })
    .from(personAttribute)
    .where(
      and(
        eq(personAttribute.projectId, projectId),
        eq(personAttribute.personId, personId),
        eq(personAttribute.kind, "phone"),
      ),
    );

  return attrs.some(
    (attr) => normalizePhoneForMatch(attr.valuePlain) === normalizedPhone,
  );
}

async function resolveUserPhone(
  userId: string,
  explicitPhone?: string,
): Promise<string> {
  if (explicitPhone) {
    const normalized = normalizePhoneForMatch(explicitPhone);
    if (!normalized) throw new AppError("VALIDATION", "请输入有效的手机号");
    return normalized;
  }

  const [userRow] = await authDb
    .select({
      phoneNumber: authUser.phoneNumber,
      phoneNumberVerified: authUser.phoneNumberVerified,
    })
    .from(authUser)
    .where(eq(authUser.id, userId))
    .limit(1);

  const normalized = normalizePhoneForMatch(userRow?.phoneNumber);
  if (!normalized || !userRow?.phoneNumberVerified) {
    throw new AppError("VALIDATION", "请先输入该人物预留的手机号");
  }
  return normalized;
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

/** 批量查询用户在多个家族下的当前绑定与唯一手机号候选（供 GET /projects 与单家族详情使用）。 */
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

  // 1. 查当前用户在这些家族已生效的绑定
  const boundRows = await db
    .select({
      projectId: projectPersonBinding.projectId,
      personId: projectPersonBinding.personId,
      verificationMethod: projectPersonBinding.verificationMethod,
      lineageId: person.lineageId,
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
    .where(
      and(
        eq(projectPersonBinding.userId, userId),
        inArray(projectPersonBinding.projectId, [...projectIds]),
      ),
    );

  const unboundProjectIds: string[] = [];
  const boundSet = new Set<string>();
  for (const row of boundRows) {
    boundSet.add(row.projectId);
    result.set(row.projectId, {
      boundPerson: {
        personId: row.personId,
        lineageId: row.lineageId,
        displayName: row.displayName,
        verificationMethod: row.verificationMethod,
      },
      suggestedBindPerson: null,
    });
  }
  for (const pid of projectIds) {
    if (!boundSet.has(pid)) unboundProjectIds.push(pid);
  }

  if (unboundProjectIds.length === 0) return result;

  // 2. 对尚未绑定的家族，若当前账号有已验证手机号，查唯一在世未绑定候选
  const [userRow] = await authDb
    .select({
      phoneNumber: authUser.phoneNumber,
      phoneNumberVerified: authUser.phoneNumberVerified,
    })
    .from(authUser)
    .where(eq(authUser.id, userId))
    .limit(1);

  const userPhone = userRow?.phoneNumberVerified
    ? normalizePhoneForMatch(userRow.phoneNumber)
    : null;
  if (!userPhone) return result;

  const existingBindings = await db
    .select({
      projectId: projectPersonBinding.projectId,
      personId: projectPersonBinding.personId,
    })
    .from(projectPersonBinding)
    .where(inArray(projectPersonBinding.projectId, unboundProjectIds));

  const boundPersonKeySet = new Set(
    existingBindings.map((b) => `${b.projectId}:${b.personId}`),
  );

  const phoneRows = await db
    .select({
      projectId: person.projectId,
      personId: person.id,
      lineageId: person.lineageId,
      displayName: person.displayName,
      isLiving: person.isLiving,
      mergedIntoId: person.mergedIntoId,
      phoneValue: personAttribute.valuePlain,
    })
    .from(personAttribute)
    .innerJoin(
      person,
      and(
        eq(person.projectId, personAttribute.projectId),
        eq(person.id, personAttribute.personId),
      ),
    )
    .where(
      and(
        inArray(personAttribute.projectId, unboundProjectIds),
        eq(personAttribute.kind, "phone"),
        eq(person.isLiving, true),
        isNull(person.mergedIntoId),
      ),
    );

  const byProject = new Map<string, PhoneMatchCandidate[]>();
  for (const row of phoneRows) {
    const list = byProject.get(row.projectId) ?? [];
    list.push({
      personId: row.personId,
      lineageId: row.lineageId,
      displayName: row.displayName,
      isLiving: row.isLiving,
      mergedIntoId: row.mergedIntoId,
      isBound: boundPersonKeySet.has(`${row.projectId}:${row.personId}`),
      phoneValue: row.phoneValue,
    });
    byProject.set(row.projectId, list);
  }

  for (const pid of unboundProjectIds) {
    const candidate = findUniquePhoneMatchCandidate(
      userPhone,
      byProject.get(pid) ?? [],
    );
    if (candidate) {
      result.set(pid, {
        boundPerson: null,
        suggestedBindPerson: {
          personId: candidate.personId,
          lineageId: candidate.lineageId,
          displayName: candidate.displayName,
        },
      });
    }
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
    .where(eq(projectPersonBinding.projectId, projectId));

  const map = new Map<string, BoundPersonSummary>();
  for (const row of rows) {
    map.set(row.userId, {
      personId: row.personId,
      lineageId: row.lineageId,
      displayName: row.displayName,
      verificationMethod: row.verificationMethod,
    });
  }
  return map;
}

export async function getMyPersonBinding(
  userId: string,
  projectId: string,
): Promise<MyPersonBindingPayload> {
  return withTenantTransaction({ userId, readOnly: true }, async (db) => {
    await requireProjectAction(db, projectId, userId, "read");
    const map = await getMyPersonBindingMapForProjects(db, userId, [projectId]);
    return (
      map.get(projectId) ?? { boundPerson: null, suggestedBindPerson: null }
    );
  });
}

export async function bindSelfPersonDirect(
  userId: string,
  projectId: string,
  personId: string,
): Promise<BoundPersonSummary> {
  return withTenantTransaction({ userId }, async (db) => {
    const access = await requireProjectAction(db, projectId, userId, "read");
    if (!canDirectBindSelf(access.role)) {
      throw forbidden("只读成员请通过预留手机号短信验证码完成绑定");
    }

    const target = await loadTargetPersonForBind(db, projectId, personId);
    await assertPersonUnboundForUser(db, projectId, personId, userId);

    await db
      .insert(projectPersonBinding)
      .values({
        projectId,
        organizationId: access.organizationId,
        userId,
        personId,
        verificationMethod: "direct",
        boundBy: userId,
      })
      .onConflictDoUpdate({
        target: [projectPersonBinding.projectId, projectPersonBinding.userId],
        set: {
          personId,
          verificationMethod: "direct",
          boundBy: userId,
          updatedAt: new Date(),
        },
      });

    await recordAuditLog(db, {
      organizationId: access.organizationId,
      projectId,
      actorUserId: userId,
      action: "person.bind",
      entityType: "person",
      entityId: personId,
      payload: { targetUserId: userId, verificationMethod: "direct" },
    });

    return {
      personId: target.id,
      lineageId: target.lineageId,
      displayName: target.displayName,
      verificationMethod: "direct",
    };
  });
}

export async function unbindSelfPerson(
  userId: string,
  projectId: string,
): Promise<void> {
  await withTenantTransaction({ userId }, async (db) => {
    const access = await requireProjectAction(db, projectId, userId, "read");
    const deleted = await db
      .delete(projectPersonBinding)
      .where(
        and(
          eq(projectPersonBinding.projectId, projectId),
          eq(projectPersonBinding.userId, userId),
        ),
      )
      .returning({ personId: projectPersonBinding.personId });

    if (deleted.length > 0) {
      await recordAuditLog(db, {
        organizationId: access.organizationId,
        projectId,
        actorUserId: userId,
        action: "person.unbind",
        entityType: "person",
        entityId: deleted[0].personId,
        payload: { targetUserId: userId },
      });
    }
  });
}

export async function adminBindMemberPerson(
  actorUserId: string,
  projectId: string,
  targetUserId: string,
  personId: string,
): Promise<BoundPersonSummary> {
  return withTenantTransaction({ userId: actorUserId }, async (db) => {
    const access = await requireProjectAction(
      db,
      projectId,
      actorUserId,
      "manage_members",
    );

    // 校验目标用户确为该家族有效成员（组织管理者 或 家族协作者）
    const [orgMemberRow] = await db
      .select({ role: authMember.role })
      .from(authMember)
      .where(
        and(
          eq(authMember.organizationId, access.organizationId),
          eq(authMember.userId, targetUserId),
        ),
      )
      .limit(1);

    const isOrgMgr = Boolean(
      orgMemberRow && isManagerOrgRole(orgMemberRow.role),
    );
    if (!isOrgMgr) {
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
    }

    const target = await loadTargetPersonForBind(db, projectId, personId);
    await assertPersonUnboundForUser(db, projectId, personId, targetUserId);

    await db
      .insert(projectPersonBinding)
      .values({
        projectId,
        organizationId: access.organizationId,
        userId: targetUserId,
        personId,
        verificationMethod: "direct",
        boundBy: actorUserId,
      })
      .onConflictDoUpdate({
        target: [projectPersonBinding.projectId, projectPersonBinding.userId],
        set: {
          personId,
          verificationMethod: "direct",
          boundBy: actorUserId,
          updatedAt: new Date(),
        },
      });

    await recordAuditLog(db, {
      organizationId: access.organizationId,
      projectId,
      actorUserId,
      action: "person.bind",
      entityType: "person",
      entityId: personId,
      payload: { targetUserId, verificationMethod: "direct" },
    });

    return {
      personId: target.id,
      lineageId: target.lineageId,
      displayName: target.displayName,
      verificationMethod: "direct",
    };
  });
}

export async function adminUnbindMemberPerson(
  actorUserId: string,
  projectId: string,
  targetUserId: string,
): Promise<void> {
  await withTenantTransaction({ userId: actorUserId }, async (db) => {
    const access = await requireProjectAction(
      db,
      projectId,
      actorUserId,
      "manage_members",
    );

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
        organizationId: access.organizationId,
        projectId,
        actorUserId,
        action: "person.unbind",
        entityType: "person",
        entityId: deleted[0].personId,
        payload: { targetUserId },
      });
    }
  });
}

export async function sendPersonBindingSms(
  userId: string,
  projectId: string,
  input: SendPersonBindingSmsInput,
  meta?: { ipAddress?: string; requestId?: string },
): Promise<SmsSendResult> {
  const rateKey = `person_bind_match:${projectId}:${userId}`;
  assertLoginAllowed(personPhoneMatchLimiter, rateKey);

  const normalizedPhone = await resolveUserPhone(userId, input.phone);

  await withTenantTransaction({ userId, readOnly: true }, async (db) => {
    await requireProjectAction(db, projectId, userId, "read");
    await loadTargetPersonForBind(db, projectId, input.personId);
    await assertPersonUnboundForUser(db, projectId, input.personId, userId);

    const matched = await personHasMatchingPhone(
      db,
      projectId,
      input.personId,
      normalizedPhone,
    );
    if (!matched) {
      personPhoneMatchLimiter.recordFailure(rateKey);
      throw new AppError(
        "VALIDATION",
        "该手机号与谱系中预留手机号不匹配，请联系家族管理员补录或直接指派",
      );
    }
  });

  return sendSmsCode({ phone: normalizedPhone, purpose: "bind_person" }, meta);
}

export async function verifyPersonBindingSms(
  userId: string,
  projectId: string,
  input: VerifyPersonBindingSmsInput,
): Promise<BoundPersonSummary> {
  const normalizedPhone = await resolveUserPhone(userId, input.phone);

  await verifyAndConsumeSmsCode(normalizedPhone, "bind_person", input.code);

  return withTenantTransaction({ userId }, async (db) => {
    const access = await requireProjectAction(db, projectId, userId, "read");
    const target = await loadTargetPersonForBind(db, projectId, input.personId);
    await assertPersonUnboundForUser(db, projectId, input.personId, userId);

    const matched = await personHasMatchingPhone(
      db,
      projectId,
      input.personId,
      normalizedPhone,
    );
    if (!matched) {
      throw new AppError(
        "VALIDATION",
        "该手机号与谱系中预留手机号不匹配，请联系家族管理员补录或直接指派",
      );
    }

    await db
      .insert(projectPersonBinding)
      .values({
        projectId,
        organizationId: access.organizationId,
        userId,
        personId: input.personId,
        verificationMethod: "sms_phone",
        boundBy: userId,
      })
      .onConflictDoUpdate({
        target: [projectPersonBinding.projectId, projectPersonBinding.userId],
        set: {
          personId: input.personId,
          verificationMethod: "sms_phone",
          boundBy: userId,
          updatedAt: new Date(),
        },
      });

    await recordAuditLog(db, {
      organizationId: access.organizationId,
      projectId,
      actorUserId: userId,
      action: "person.bind",
      entityType: "person",
      entityId: input.personId,
      payload: { targetUserId: userId, verificationMethod: "sms_phone" },
    });

    return {
      personId: target.id,
      lineageId: target.lineageId,
      displayName: target.displayName,
      verificationMethod: "sms_phone",
    };
  });
}
