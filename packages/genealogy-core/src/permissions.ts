/**
 * 家族四角色权限与世系自绑定纯谓词单一真相源（ADR-0077 / ADR-0078 / ADR-0085 / ADR-0136 / ADR-0154）。
 * 零外部运行时依赖：API / Web（经 `@yunpu/shared` 复用）与微信小程序（经 `pnpm core:cjs:gen` 派生）
 * 执行同一份实现，杜绝双端角色口径漂移。
 */

export const MEMBER_ROLES = ["owner", "admin", "editor", "viewer"] as const;
export type MemberRole = (typeof MEMBER_ROLES)[number];

export const PROJECT_ACTIONS = [
  "read",
  "write",
  "manage_members",
  "delete_project",
] as const;
export type ProjectAction = (typeof PROJECT_ACTIONS)[number];

/** 单表四角色到显式四动作的静态映射（ADR-0078 / ADR-0154：零组织层，零角色表）。 */
export const ROLE_ALLOW: Record<MemberRole, readonly ProjectAction[]> = {
  viewer: ["read"],
  editor: ["read", "write"],
  admin: ["read", "write", "manage_members"],
  owner: ["read", "write", "manage_members", "delete_project"],
};

export const ROLE_LABELS: Readonly<Record<MemberRole, string>> = Object.freeze({
  owner: "所有者",
  admin: "管理者",
  editor: "编辑者",
  viewer: "查看者",
});

export const DEFAULT_ROLE_LABEL = ROLE_LABELS.viewer;

export function parseMemberRole(value: unknown): MemberRole | null {
  if (
    typeof value === "string" &&
    (MEMBER_ROLES as readonly string[]).includes(value)
  ) {
    return value as MemberRole;
  }
  return null;
}

export function formatRoleLabel(role: string | null | undefined): string {
  const parsed = parseMemberRole(role);
  return parsed ? ROLE_LABELS[parsed] : DEFAULT_ROLE_LABEL;
}

export interface ProjectPermissionFacts {
  deletedAt: string | Date | null | undefined;
  /** 来自 `public.project_member` 的唯一角色（owner | admin | editor | viewer）。 */
  role: string | null | undefined;
}

/**
 * 显式四动作单条判定纯函数（ADR-0078 / ADR-0154）：
 * - 已软删家族一律拒绝；
 * - 其余仅按 project_member.role（owner / admin / editor / viewer）查静态映射，默认拒绝。
 */
export function evaluateProjectAction(
  facts: ProjectPermissionFacts,
  action: ProjectAction,
): boolean {
  if (facts.deletedAt != null) return false;
  return roleAllowsProjectAction(facts.role, action);
}

/** 仅按成员角色查询是否允许指定动作（默认拒绝未知或缺失角色）。 */
export function roleAllowsProjectAction(
  role: string | null | undefined,
  action: ProjectAction,
): boolean {
  const parsed = parseMemberRole(role);
  return parsed !== null && ROLE_ALLOW[parsed].includes(action);
}

/**
 * 角色层级治理判定（ADR-0154）：
 * - owner 可管理任意成员角色（含 owner / admin / editor / viewer）；
 * - admin 仅可管理 editor / viewer，不可操作 owner 或其他 admin。
 */
export function canManageTargetRole(
  actorRole: string | null | undefined,
  targetRole: string | null | undefined,
): boolean {
  const actor = parseMemberRole(actorRole);
  const target = parseMemberRole(targetRole);
  if (!actor || !target) return false;
  if (actor === "owner") return true;
  if (actor === "admin") return target === "editor" || target === "viewer";
  return false;
}

/**
 * 角色分配权限判定（ADR-0154）：
 * - owner 可授予任意角色（owner / admin / editor / viewer）；
 * - admin 仅可授予 editor / viewer。
 */
export function canAssignMemberRole(
  actorRole: string | null | undefined,
  nextRole: string | null | undefined,
): boolean {
  return canManageTargetRole(actorRole, nextRole);
}

export interface ProjectRoleCapabilities {
  role: MemberRole | null;
  canRead: boolean;
  canWrite: boolean;
  canEdit: boolean;
  canManageMembers: boolean;
  /** 可编辑家族基本信息与家族版式设置（ADR-0154：仅 owner 与 admin）。 */
  canEditFamilyInfo: boolean;
  canEditFamilyLayout: boolean;
  canDeleteProject: boolean;
  canAccessSettings: boolean;
  canDirectBind: boolean;
  /** 可通过小程序菜单转发/保存谱书 PDF（owner / admin / editor）。 */
  canExportBookPdf: boolean;
  isOwner: boolean;
  isAdmin: boolean;
  isViewer: boolean;
  settingsReadonlyReason: string | null;
}

const SETTINGS_READONLY_REASON = "当前角色仅有查看权限，无法访问家族设置";

/**
 * 全栈统一的家族成员角色能力派生（ADR-0078 / ADR-0154）：
 * 由唯一的 ROLE_ALLOW 动作矩阵衍生 API / Web / 小程序共用的能力布尔值，消除裸角色字面量判断。
 */
export function resolveProjectCapabilities(
  role: string | null | undefined,
): ProjectRoleCapabilities {
  const parsed = parseMemberRole(role);
  const canRead = roleAllowsProjectAction(parsed, "read");
  const canWrite = roleAllowsProjectAction(parsed, "write");
  const canManageMembers = roleAllowsProjectAction(parsed, "manage_members");
  const canDeleteProject = roleAllowsProjectAction(parsed, "delete_project");
  const canAccessSettings = canWrite;

  return {
    role: parsed,
    canRead,
    canWrite,
    canEdit: canWrite,
    canManageMembers,
    canEditFamilyInfo: canManageMembers,
    canEditFamilyLayout: canManageMembers,
    canDeleteProject,
    canAccessSettings,
    canDirectBind: canWrite,
    canExportBookPdf: canWrite,
    isOwner: parsed === "owner",
    isAdmin: parsed === "admin",
    isViewer: parsed === "viewer",
    settingsReadonlyReason: canAccessSettings ? null : SETTINGS_READONLY_REASON,
  };
}

export interface CoreBoundPersonRef {
  personId?: string | null;
  id?: string | null;
  lineageId?: string | null;
}

/**
 * ADR-0077：仅当已绑定「我」且位于当前激活世系内时允许展示「定位到我」。
 */
export function canLocateSelfInLineage(
  boundPerson: CoreBoundPersonRef | null | undefined,
  currentLineageId: string | null | undefined,
): boolean {
  return Boolean(
    boundPerson?.personId &&
      currentLineageId &&
      boundPerson.lineageId === currentLineageId,
  );
}

/**
 * 人物编辑权限：owner / admin / editor（具备 write 权限）可编辑任意族人，
 * viewer 仅可编辑已绑定的本人资料。
 */
export function canEditPerson(
  myRole: string | null | undefined,
  boundPerson: CoreBoundPersonRef | null | undefined,
  personId: string | null | undefined,
): boolean {
  if (!personId) return false;
  if (roleAllowsProjectAction(myRole, "write")) return true;
  return Boolean(
    myRole === "viewer" &&
      boundPerson?.personId &&
      boundPerson.personId === personId,
  );
}

/**
 * 添加亲属权限（ADR-0242）：
 * - owner / admin / editor（具备 write 权限）可为任意族人添加亲属；
 * - viewer 仅可在已绑定的本人节点（anchorPersonId === boundPerson.personId）添加直系近亲（父母、配偶、兄妹、儿女）。
 */
export function canAddRelative(
  myRole: string | null | undefined,
  boundPerson?: CoreBoundPersonRef | null,
  anchorPersonId?: string | null,
): boolean {
  if (roleAllowsProjectAction(myRole, "write")) return true;
  return Boolean(
    myRole === "viewer" &&
      anchorPersonId &&
      boundPerson?.personId &&
      boundPerson.personId === anchorPersonId,
  );
}

/**
 * 谱书 PDF 转发/保存权限：owner / admin / editor（具备 write 权限）允许，viewer 仅在线只读。
 */
export function canExportBookPdf(myRole: string | null | undefined): boolean {
  return roleAllowsProjectAction(myRole, "write");
}

/**
 * 发起受限家族邀请的资格（ADR-0136 / ADR-0154）：
 * - owner / admin（具备 manage_members）始终可发起邀请；
 * - 其余角色需家族策略不为 disabled 且本人已完成人物绑定。
 */
export function canMemberInvite(
  project:
    | {
        id?: string | null;
        myRole?: string | null;
        memberInvitePolicy?: string | null;
        myBoundPerson?: CoreBoundPersonRef | null;
      }
    | null
    | undefined,
  boundPerson?: CoreBoundPersonRef | null,
): boolean {
  if (!project || !project.id) return false;
  if (roleAllowsProjectAction(project.myRole, "manage_members")) return true;
  if (project.memberInvitePolicy === "disabled") return false;
  return Boolean(
    boundPerson?.personId ||
      boundPerson?.id ||
      project.myBoundPerson?.personId ||
      project.myBoundPerson?.id,
  );
}
