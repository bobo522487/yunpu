import {
  authUser,
  lineage,
  lineageProjection,
  person,
  personAttribute,
  personName,
  personRelation,
  projectMember,
  projectPersonBinding,
} from "@yunpu/db";
import {
  LINEAGE_PARENT_RELATION_KINDS,
  type PersonSex,
  type BoundPersonSummary,
  type MyPersonBindingPayload,
  type PersonBindingCandidatesPayload,
  type PersonBindingCandidatesQuery,
  type SendPersonBindingSmsInput,
  type SmsSendResult,
  type VerifyPersonBindingSmsInput,
} from "@yunpu/shared";
import { and, eq, ilike, inArray, isNull, or, sql } from "drizzle-orm";
import { withProjectAction } from "../../access";
import type { TxDatabase } from "../../db/with-tenant-transaction";
import { recordAuditLog } from "../../lib/audit";
import { AppError, conflict, forbidden, notFound } from "../../lib/errors";
import {
  assertLoginAllowed,
  createLoginRateLimiter,
} from "../../middleware/login-rate-limit";
import { authDb } from "../auth/better-auth";
import { sendSmsCode, verifyAndConsumeSmsCode } from "../auth/sms-service";
import {
  type RawCandidateRecord,
  rankBindingCandidates,
} from "./candidate-matcher";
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

async function assertUserHasNoSelfBinding(
  db: TxDatabase,
  projectId: string,
  userId: string,
): Promise<void> {
  const [existing] = await db
    .select({ personId: projectPersonBinding.personId })
    .from(projectPersonBinding)
    .where(
      and(
        eq(projectPersonBinding.projectId, projectId),
        eq(projectPersonBinding.userId, userId),
      ),
    )
    .limit(1);

  if (existing) {
    throw conflict("当前已绑定谱系人物，请先解除绑定后再重新绑定");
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
  return withProjectAction(userId, projectId, "read", async ({ db }) => {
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
  return withProjectAction(
    userId,
    projectId,
    "read",
    async ({ db, role }) => {
      if (!canDirectBindSelf(role)) {
        throw forbidden("只读成员请通过预留手机号短信验证码完成绑定");
      }

      await assertUserHasNoSelfBinding(db, projectId, userId);
      const target = await loadTargetPersonForBind(db, projectId, personId);
      await assertPersonUnboundForUser(db, projectId, personId, userId);

      await db.insert(projectPersonBinding).values({
        projectId,
        userId,
        personId,
        verificationMethod: "direct",
        boundBy: userId,
      });

      await recordAuditLog(db, {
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
    },
    { readOnly: false },
  );
}

export async function unbindSelfPerson(
  userId: string,
  projectId: string,
): Promise<void> {
  await withProjectAction(
    userId,
    projectId,
    "read",
    async ({ db }) => {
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
          projectId,
          actorUserId: userId,
          action: "person.unbind",
          entityType: "person",
          entityId: deleted[0].personId,
          payload: { targetUserId: userId },
        });
      }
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

      const target = await loadTargetPersonForBind(db, projectId, personId);
      await assertPersonUnboundForUser(db, projectId, personId, targetUserId);

      await db
        .insert(projectPersonBinding)
        .values({
          projectId,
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
          actorUserId,
          action: "person.unbind",
          entityType: "person",
          entityId: deleted[0].personId,
          payload: { targetUserId },
        });
      }
    },
  );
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

  await withProjectAction(userId, projectId, "read", async ({ db }) => {
    await assertUserHasNoSelfBinding(db, projectId, userId);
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

  return withProjectAction(
    userId,
    projectId,
    "read",
    async ({ db }) => {
      await assertUserHasNoSelfBinding(db, projectId, userId);
      const target = await loadTargetPersonForBind(
        db,
        projectId,
        input.personId,
      );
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

      await db.insert(projectPersonBinding).values({
        projectId,
        userId,
        personId: input.personId,
        verificationMethod: "sms_phone",
        boundBy: userId,
      });

      await recordAuditLog(db, {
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
    },
    { readOnly: false },
  );
}

const PARENT_CHILD_KIND_SET = new Set<string>(LINEAGE_PARENT_RELATION_KINDS);
const SPOUSE_KIND_SET = new Set<string>(["spouse", "partner"]);

function escapeLikePattern(raw: string): string {
  return raw.replace(/[%_\\]/g, (ch) => `\\${ch}`);
}

/**
 * ADR-0094：跨全家族多谱系加权检索本人绑定候选人，或按 parentId 展开长辈的直接子女。
 * 严格遵循最小非敏感字段原则，绝不返回手机号、住址、身份证或已绑定用户 ID。
 */
export async function listPersonBindingCandidatesForProject(
  userId: string,
  projectId: string,
  query: PersonBindingCandidatesQuery,
): Promise<PersonBindingCandidatesPayload> {
  return withProjectAction(userId, projectId, "read", async ({ db }) => {
    const q = (query.q ?? "").trim();
    const fatherName = (query.fatherName ?? "").trim();
    const limit = query.limit ?? 20;

    type MatchedPersonRow = {
      id: string;
      lineageId: string;
      displayName: string;
      sex: PersonSex;
      isLiving: boolean;
      birthYear: number | null;
      deathYear: number | null;
      generationWord: string | null;
    };

    let matchedRows: MatchedPersonRow[] = [];

    if (query.parentId) {
      const childRels = await db
        .select({ toPersonId: personRelation.toPersonId })
        .from(personRelation)
        .where(
          and(
            eq(personRelation.projectId, projectId),
            eq(personRelation.fromPersonId, query.parentId),
            inArray(personRelation.kind, [...LINEAGE_PARENT_RELATION_KINDS]),
          ),
        )
        .limit(50);

      const childIds = Array.from(new Set(childRels.map((r) => r.toPersonId)));
      if (childIds.length > 0) {
        matchedRows = await db
          .select({
            id: person.id,
            lineageId: person.lineageId,
            displayName: person.displayName,
            sex: person.sex,
            isLiving: person.isLiving,
            birthYear: person.birthYear,
            deathYear: person.deathYear,
            generationWord: person.generationWord,
          })
          .from(person)
          .where(
            and(
              eq(person.projectId, projectId),
              isNull(person.mergedIntoId),
              inArray(person.id, childIds),
            ),
          )
          .limit(50);
      }
    } else if (q) {
      const pattern = `%${escapeLikePattern(q)}%`;
      const conditions = [
        eq(person.projectId, projectId),
        isNull(person.mergedIntoId),
        or(
          ilike(person.displayName, pattern),
          sql`EXISTS (
            SELECT 1
            FROM ${personName} pn
            WHERE pn.project_id = ${person.projectId}
              AND pn.person_id = ${person.id}
              AND pn.value ILIKE ${pattern}
          )`,
        ),
      ];
      if (query.lineageId) {
        conditions.push(eq(person.lineageId, query.lineageId));
      }
      matchedRows = await db
        .select({
          id: person.id,
          lineageId: person.lineageId,
          displayName: person.displayName,
          sex: person.sex,
          isLiving: person.isLiving,
          birthYear: person.birthYear,
          deathYear: person.deathYear,
          generationWord: person.generationWord,
        })
        .from(person)
        .where(and(...conditions))
        .limit(150);
    } else if (fatherName) {
      const pattern = `%${escapeLikePattern(fatherName)}%`;
      const fatherConditions = [
        eq(person.projectId, projectId),
        isNull(person.mergedIntoId),
        or(
          ilike(person.displayName, pattern),
          sql`EXISTS (
            SELECT 1
            FROM ${personName} pn
            WHERE pn.project_id = ${person.projectId}
              AND pn.person_id = ${person.id}
              AND pn.value ILIKE ${pattern}
          )`,
        ),
      ];
      if (query.lineageId) {
        fatherConditions.push(eq(person.lineageId, query.lineageId));
      }
      const fatherRows = await db
        .select({ id: person.id })
        .from(person)
        .where(and(...fatherConditions))
        .limit(50);
      const fatherIds = fatherRows.map((r) => r.id);
      if (fatherIds.length > 0) {
        const childRels = await db
          .select({ toPersonId: personRelation.toPersonId })
          .from(personRelation)
          .where(
            and(
              eq(personRelation.projectId, projectId),
              inArray(personRelation.fromPersonId, fatherIds),
              inArray(personRelation.kind, [...LINEAGE_PARENT_RELATION_KINDS]),
            ),
          )
          .limit(150);
        const childIds = Array.from(new Set(childRels.map((r) => r.toPersonId)));
        if (childIds.length > 0) {
          matchedRows = await db
            .select({
              id: person.id,
              lineageId: person.lineageId,
              displayName: person.displayName,
              sex: person.sex,
              isLiving: person.isLiving,
              birthYear: person.birthYear,
              deathYear: person.deathYear,
              generationWord: person.generationWord,
            })
            .from(person)
            .where(
              and(
                eq(person.projectId, projectId),
                isNull(person.mergedIntoId),
                inArray(person.id, childIds),
              ),
            )
            .limit(150);
        }
      }
    }

    if (matchedRows.length === 0) {
      return { candidates: [], lineages: [] };
    }

    const personIds = matchedRows.map((r) => r.id);
    const lineageIds = Array.from(new Set(matchedRows.map((r) => r.lineageId)));

    const [
      lineageRows,
      secondaryNameRows,
      projectionRows,
      bindingRows,
      relationRows,
    ] = await Promise.all([
      db
        .select({
          id: lineage.id,
          name: lineage.name,
          startGeneration: lineage.startGeneration,
        })
        .from(lineage)
        .where(
          and(
            eq(lineage.projectId, projectId),
            inArray(lineage.id, lineageIds),
          ),
        ),
      db
        .select({
          personId: personName.personId,
          value: personName.value,
        })
        .from(personName)
        .where(
          and(
            eq(personName.projectId, projectId),
            inArray(personName.personId, personIds),
            eq(personName.isPrimary, false),
          ),
        ),
      db
        .select({
          personId: lineageProjection.personId,
          generation: lineageProjection.generation,
        })
        .from(lineageProjection)
        .where(
          and(
            eq(lineageProjection.projectId, projectId),
            inArray(lineageProjection.personId, personIds),
          ),
        ),
      db
        .select({ personId: projectPersonBinding.personId })
        .from(projectPersonBinding)
        .where(
          and(
            eq(projectPersonBinding.projectId, projectId),
            inArray(projectPersonBinding.personId, personIds),
          ),
        ),
      db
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
              inArray(personRelation.fromPersonId, personIds),
              inArray(personRelation.toPersonId, personIds),
            ),
          ),
        ),
    ]);

    const lineageById = new Map(lineageRows.map((l) => [l.id, l]));
    const secondaryNamesByPerson = new Map<string, string[]>();
    for (const row of secondaryNameRows) {
      const list = secondaryNamesByPerson.get(row.personId) ?? [];
      if (row.value && !list.includes(row.value)) list.push(row.value);
      secondaryNamesByPerson.set(row.personId, list);
    }
    const projGenByPerson = new Map(
      projectionRows.map((p) => [p.personId, p.generation]),
    );
    const boundPersonIds = new Set(bindingRows.map((b) => b.personId));

    const personIdSet = new Set(personIds);
    const parentIdsByPerson = new Map<string, string[]>();
    const spouseIdsByPerson = new Map<string, string[]>();
    const childrenCountByPerson = new Map<string, number>();
    const relatedIds = new Set<string>();

    for (const rel of relationRows) {
      if (PARENT_CHILD_KIND_SET.has(rel.kind)) {
        if (personIdSet.has(rel.toPersonId)) {
          const list = parentIdsByPerson.get(rel.toPersonId) ?? [];
          if (!list.includes(rel.fromPersonId)) list.push(rel.fromPersonId);
          parentIdsByPerson.set(rel.toPersonId, list);
          relatedIds.add(rel.fromPersonId);
        }
        if (personIdSet.has(rel.fromPersonId)) {
          childrenCountByPerson.set(
            rel.fromPersonId,
            (childrenCountByPerson.get(rel.fromPersonId) ?? 0) + 1,
          );
        }
      } else if (SPOUSE_KIND_SET.has(rel.kind)) {
        if (personIdSet.has(rel.fromPersonId)) {
          const list = spouseIdsByPerson.get(rel.fromPersonId) ?? [];
          if (!list.includes(rel.toPersonId)) list.push(rel.toPersonId);
          spouseIdsByPerson.set(rel.fromPersonId, list);
          relatedIds.add(rel.toPersonId);
        }
        if (personIdSet.has(rel.toPersonId)) {
          const list = spouseIdsByPerson.get(rel.toPersonId) ?? [];
          if (!list.includes(rel.fromPersonId)) list.push(rel.fromPersonId);
          spouseIdsByPerson.set(rel.toPersonId, list);
          relatedIds.add(rel.fromPersonId);
        }
      }
    }

    const relatedIdList = Array.from(relatedIds);
    const relatedById = new Map<
      string,
      { displayName: string; sex: PersonSex }
    >();
    const relatedProjGen = new Map<string, number>();

    if (relatedIdList.length > 0) {
      const [relPersons, relProjs] = await Promise.all([
        db
          .select({
            id: person.id,
            displayName: person.displayName,
            sex: person.sex,
          })
          .from(person)
          .where(
            and(
              eq(person.projectId, projectId),
              isNull(person.mergedIntoId),
              inArray(person.id, relatedIdList),
            ),
          ),
        db
          .select({
            personId: lineageProjection.personId,
            generation: lineageProjection.generation,
          })
          .from(lineageProjection)
          .where(
            and(
              eq(lineageProjection.projectId, projectId),
              inArray(lineageProjection.personId, relatedIdList),
            ),
          ),
      ]);
      for (const rp of relPersons) {
        relatedById.set(rp.id, { displayName: rp.displayName, sex: rp.sex });
      }
      for (const rproj of relProjs) {
        relatedProjGen.set(rproj.personId, rproj.generation);
      }
    }

    const rawRecords: RawCandidateRecord[] = matchedRows.map((row) => {
      const lin = lineageById.get(row.lineageId);
      const startGen = lin?.startGeneration ?? 1;
      const pIds = parentIdsByPerson.get(row.id) ?? [];
      const sIds = spouseIdsByPerson.get(row.id) ?? [];

      let fatherName: string | null = null;
      let motherName: string | null = null;
      for (const pid of pIds) {
        const rel = relatedById.get(pid);
        if (!rel) continue;
        if (rel.sex === "female") {
          if (!motherName) motherName = rel.displayName;
        } else {
          if (!fatherName) fatherName = rel.displayName;
        }
      }

      const spouseNames: string[] = [];
      let inheritedRelGen: number | null = null;
      for (const sid of sIds) {
        const rel = relatedById.get(sid);
        if (rel && !spouseNames.includes(rel.displayName)) {
          spouseNames.push(rel.displayName);
        }
        if (inheritedRelGen === null && relatedProjGen.has(sid)) {
          inheritedRelGen = relatedProjGen.get(sid) ?? null;
        }
      }

      const relGen = projGenByPerson.get(row.id) ?? inheritedRelGen;
      const generation =
        typeof relGen === "number" ? startGen + relGen - 1 : null;

      return {
        personId: row.id,
        lineageId: row.lineageId,
        lineageName: lin?.name ?? "主谱系",
        displayName: row.displayName,
        secondaryNames: secondaryNamesByPerson.get(row.id) ?? [],
        sex: row.sex,
        isLiving: row.isLiving,
        birthYear: row.birthYear,
        deathYear: row.deathYear,
        generationWord: row.generationWord,
        generation,
        fatherName,
        motherName,
        spouseNames,
        childrenCount: childrenCountByPerson.get(row.id) ?? 0,
        isBound: boundPersonIds.has(row.id),
      };
    });

    return rankBindingCandidates(
      rawRecords,
      {
        q: query.parentId ? undefined : q,
        sex: query.parentId ? undefined : query.sex,
        birthYear: query.parentId ? undefined : query.birthYear,
        fatherName: query.parentId ? undefined : fatherName,
      },
      limit,
    );
  });
}
