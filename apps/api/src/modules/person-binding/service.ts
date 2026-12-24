import {
  authUser,
  lineage,
  person,
  personBindingRequest,
  projectMember,
  projectPersonBinding,
} from "@yunpu/db";
import type {
  BoundPersonSummary,
  MyPendingPersonBindingRequest,
  MyPersonBindingPayload,
  PersonBindingRequestRecord,
} from "@yunpu/shared";
import { and, asc, eq, inArray } from "drizzle-orm";
import { withProjectAction } from "../../access";
import type { TxDatabase } from "../../db/with-tenant-transaction";
import { recordAuditLog } from "../../lib/audit";
import { AppError, conflict, notFound } from "../../lib/errors";
import { isoTimestamp as timestamp } from "../../lib/sql";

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
    createdAt: row.createdAt,
  };
}

export async function getMyPersonBinding(
  userId: string,
  projectId: string,
): Promise<MyPersonBindingPayload> {
  return withProjectAction(userId, projectId, "read", async ({ db }) => {
    // 单连接事务内严禁 Promise.all（docs/architecture.md §3.4）
    const map = await getMyPersonBindingMapForProjects(db, userId, [projectId]);
    const pendingRequest = await getMyPendingRequest(db, projectId, userId);
    const boundRows = await db
      .select({ personId: projectPersonBinding.personId })
      .from(projectPersonBinding)
      .where(eq(projectPersonBinding.projectId, projectId));
    const base = map.get(projectId) ?? {
      boundPerson: null,
      suggestedBindPerson: null,
    };
    return {
      ...base,
      pendingRequest,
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
): Promise<BoundPersonSummary> {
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
    lineageName: target.lineageName ?? null,
    displayName: target.displayName,
    verificationMethod: "direct",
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

/** 已入族成员（主要面向 viewer）提交或更新绑定申请，由 owner / admin 审批通过。 */
export async function createPersonBindingRequest(
  userId: string,
  projectId: string,
  personId: string,
): Promise<MyPendingPersonBindingRequest> {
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
        throw conflict("您已绑定谱系人物");
      }

      const target = await loadTargetPersonForBind(db, projectId, personId);
      await assertPersonUnboundForUser(db, projectId, personId, userId);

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
          personId,
          status: "pending",
        })
        .returning({
          id: personBindingRequest.id,
          createdAt: timestamp(personBindingRequest.createdAt),
        });

      return {
        id: inserted.id,
        personId: target.id,
        personName: target.displayName,
        lineageId: target.lineageId,
        lineageName: target.lineageName ?? null,
        createdAt: inserted.createdAt,
      };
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

/** 管理员查询待审批绑定申请（含所属谱系名称，消除多谱系重名歧义）。 */
export async function listPendingPersonBindingRequests(
  actorUserId: string,
  projectId: string,
): Promise<PersonBindingRequestRecord[]> {
  return withProjectAction(
    actorUserId,
    projectId,
    "manage_members",
    async ({ db }) => {
      const rows = await db
        .select({
          id: personBindingRequest.id,
          projectId: personBindingRequest.projectId,
          userId: personBindingRequest.userId,
          userName: authUser.name,
          userEmail: authUser.email,
          userPhone: authUser.phoneNumber,
          personId: personBindingRequest.personId,
          personName: person.displayName,
          lineageId: person.lineageId,
          lineageName: lineage.name,
          birthYear: person.birthYear,
          generationWord: person.generationWord,
          status: personBindingRequest.status,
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
        .where(
          and(
            eq(personBindingRequest.projectId, projectId),
            eq(personBindingRequest.status, "pending"),
          ),
        )
        .orderBy(asc(personBindingRequest.createdAt));

      return rows.map((row) => ({
        ...row,
        userName: row.userName || "",
        userEmail: row.userEmail || "",
        userPhone: row.userPhone ?? null,
        lineageName: row.lineageName ?? null,
      }));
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
    "manage_members",
    async ({ db }) => {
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

      const bound = await upsertMemberBindingInTx(
        db,
        projectId,
        actorUserId,
        req.userId,
        req.personId,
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
            eq(personBindingRequest.id, requestId),
          ),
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
): Promise<void> {
  await withProjectAction(
    actorUserId,
    projectId,
    "manage_members",
    async ({ db }) => {
      const updated = await db
        .update(personBindingRequest)
        .set({
          status: "rejected",
          reviewedBy: actorUserId,
          reviewedAt: new Date(),
        })
        .where(
          and(
            eq(personBindingRequest.projectId, projectId),
            eq(personBindingRequest.id, requestId),
            eq(personBindingRequest.status, "pending"),
          ),
        )
        .returning({ id: personBindingRequest.id });
      if (updated.length === 0) throw notFound();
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
