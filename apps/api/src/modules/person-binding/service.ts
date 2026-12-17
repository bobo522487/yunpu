import { person, projectMember, projectPersonBinding } from "@yunpu/db";
import type { BoundPersonSummary, MyPersonBindingPayload } from "@yunpu/shared";
import { and, eq, inArray } from "drizzle-orm";
import { withProjectAction } from "../../access";
import type { TxDatabase } from "../../db/with-tenant-transaction";
import { recordAuditLog } from "../../lib/audit";
import { AppError, conflict, notFound } from "../../lib/errors";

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

  for (const row of boundRows) {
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
        actorUserId: actorUserId,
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
