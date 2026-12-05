import { project, projectMember } from "@yunpu/db";
import type { MemberRole, ProjectAction } from "@yunpu/shared";
import { and, eq, isNull } from "drizzle-orm";
import {
  evaluateProjectAction,
  parseMemberRole,
  ROLE_ALLOW,
} from "./access-helpers";
import {
  type TxDatabase,
  withTenantTransaction,
} from "./db/with-tenant-transaction";
import { forbidden, notFound } from "./lib/errors";

export { evaluateProjectAction, parseMemberRole, ROLE_ALLOW };

export interface ProjectAccessContext {
  projectId: string;
  role: MemberRole;
  isOwner: boolean;
}

export interface ProjectActionTx extends ProjectAccessContext {
  db: TxDatabase;
  userId: string;
}

/**
 * 显式单条家族鉴权查询（ADR-0078）：
 * 只查 public.project_member + public.project(deleted_at IS NULL) 一张关系表。
 */
export async function getProjectAccess(
  db: TxDatabase,
  projectId: string,
  userId: string,
): Promise<ProjectAccessContext | null> {
  const rows = await db
    .select({
      projectId: project.id,
      deletedAt: project.deletedAt,
      role: projectMember.role,
    })
    .from(project)
    .innerJoin(
      projectMember,
      and(
        eq(projectMember.projectId, project.id),
        eq(projectMember.userId, userId),
      ),
    )
    .where(and(eq(project.id, projectId), isNull(project.deletedAt)))
    .limit(1);

  const row = rows[0];
  if (!row) return null;
  const role = parseMemberRole(row.role);
  if (!role) return null;

  return {
    projectId: row.projectId,
    role,
    isOwner: role === "owner",
  };
}

/** ADR-0078：显式四动作单条鉴权唯一入口 can(user, action, project)。 */
export async function can(
  db: TxDatabase,
  userId: string,
  action: ProjectAction,
  projectId: string,
): Promise<boolean> {
  const access = await getProjectAccess(db, projectId, userId);
  if (!access) return false;
  return evaluateProjectAction({ deletedAt: null, role: access.role }, action);
}

/**
 * 鉴权并抛出精准语义错误：
 * - 非该家族成员或家族已软删 → 404（不泄露家族存在性）
 * - 是成员但无该动作权限 → 403
 */
export async function requireProjectAction(
  db: TxDatabase,
  projectId: string,
  userId: string,
  action: ProjectAction,
): Promise<ProjectAccessContext> {
  const access = await getProjectAccess(db, projectId, userId);
  if (!access) throw notFound();
  if (!evaluateProjectAction({ deletedAt: null, role: access.role }, action)) {
    throw forbidden();
  }
  return access;
}

/**
 * 家族业务统一事务与鉴权 Seam：
 * - 自动按 `action === "read"` 强制只读事务（除非显式覆盖）；
 * - 统一开启 PG18 租户 RLS 事务并完成单表四动作鉴权；
 * - 向回调注入 `{ db, projectId, userId, role, isOwner }`（直接兼容 `ProjectTx`）。
 */
export function withProjectAction<T>(
  userId: string,
  projectId: string,
  action: ProjectAction,
  fn: (tx: ProjectActionTx) => Promise<T>,
  options?: { readOnly?: boolean },
): Promise<T> {
  return withTenantTransaction(
    { userId, readOnly: options?.readOnly ?? action === "read" },
    async (db) => {
      const access = await requireProjectAction(db, projectId, userId, action);
      return fn({ ...access, db, userId });
    },
  );
}
