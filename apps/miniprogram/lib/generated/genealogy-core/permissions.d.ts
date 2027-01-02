/**
 * 家族四角色权限与世系自绑定纯谓词单一真相源（ADR-0077 / ADR-0078 / ADR-0085 / ADR-0136 / ADR-0154）。
 * 零外部运行时依赖：API / Web（经 `@yunpu/shared` 复用）与微信小程序（经 `pnpm core:cjs:gen` 派生）
 * 执行同一份实现，杜绝双端角色口径漂移。
 */
export declare const MEMBER_ROLES: readonly ["owner", "admin", "editor", "viewer"];
export type MemberRole = (typeof MEMBER_ROLES)[number];
export declare const PROJECT_ACTIONS: readonly ["read", "write", "manage_members", "delete_project"];
export type ProjectAction = (typeof PROJECT_ACTIONS)[number];
/** 单表四角色到显式四动作的静态映射（ADR-0078 / ADR-0154：零组织层，零角色表）。 */
export declare const ROLE_ALLOW: Record<MemberRole, readonly ProjectAction[]>;
export declare const ROLE_LABELS: Readonly<Record<MemberRole, string>>;
export declare const DEFAULT_ROLE_LABEL: string;
export declare function parseMemberRole(value: unknown): MemberRole | null;
export declare function formatRoleLabel(role: string | null | undefined): string;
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
export declare function evaluateProjectAction(facts: ProjectPermissionFacts, action: ProjectAction): boolean;
/** 仅按成员角色查询是否允许指定动作（默认拒绝未知或缺失角色）。 */
export declare function roleAllowsProjectAction(role: string | null | undefined, action: ProjectAction): boolean;
/**
 * 角色层级治理判定（ADR-0154）：
 * - owner 可管理任意成员角色（含 owner / admin / editor / viewer）；
 * - admin 仅可管理 editor / viewer，不可操作 owner 或其他 admin。
 */
export declare function canManageTargetRole(actorRole: string | null | undefined, targetRole: string | null | undefined): boolean;
/**
 * 角色分配权限判定（ADR-0154）：
 * - owner 可授予任意角色（owner / admin / editor / viewer）；
 * - admin 仅可授予 editor / viewer。
 */
export declare function canAssignMemberRole(actorRole: string | null | undefined, nextRole: string | null | undefined): boolean;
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
/**
 * 全栈统一的家族成员角色能力派生（ADR-0078 / ADR-0154）：
 * 由唯一的 ROLE_ALLOW 动作矩阵衍生 API / Web / 小程序共用的能力布尔值，消除裸角色字面量判断。
 */
export declare function resolveProjectCapabilities(role: string | null | undefined): ProjectRoleCapabilities;
export interface CoreBoundPersonRef {
    personId?: string | null;
    id?: string | null;
    lineageId?: string | null;
}
/**
 * ADR-0077：仅当已绑定「我」且位于当前激活世系内时允许展示「定位到我」。
 */
export declare function canLocateSelfInLineage(boundPerson: CoreBoundPersonRef | null | undefined, currentLineageId: string | null | undefined): boolean;
/**
 * 人物编辑权限：owner / admin / editor（具备 write 权限）可编辑任意族人，
 * viewer 仅可编辑已绑定的本人资料。
 */
export declare function canEditPerson(myRole: string | null | undefined, boundPerson: CoreBoundPersonRef | null | undefined, personId: string | null | undefined): boolean;
/**
 * 添加亲属权限（ADR-0242）：
 * - owner / admin / editor（具备 write 权限）可为任意族人添加亲属；
 * - viewer 仅可在已绑定的本人节点（anchorPersonId === boundPerson.personId）添加直系近亲（父母、配偶、兄妹、儿女）。
 */
export declare function canAddRelative(myRole: string | null | undefined, boundPerson?: CoreBoundPersonRef | null, anchorPersonId?: string | null): boolean;
/**
 * 谱书 PDF 转发/保存权限：owner / admin / editor（具备 write 权限）允许，viewer 仅在线只读。
 */
export declare function canExportBookPdf(myRole: string | null | undefined): boolean;
/**
 * 发起受限家族邀请的资格（ADR-0136 / ADR-0154）：
 * - owner / admin（具备 manage_members）始终可发起邀请；
 * - 其余角色需家族策略不为 disabled 且本人已完成人物绑定。
 */
export declare function canMemberInvite(project: {
    id?: string | null;
    myRole?: string | null;
    memberInvitePolicy?: string | null;
    myBoundPerson?: CoreBoundPersonRef | null;
} | null | undefined, boundPerson?: CoreBoundPersonRef | null): boolean;
