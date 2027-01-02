"use strict";
/**
 * 家族四角色权限与世系自绑定纯谓词单一真相源（ADR-0077 / ADR-0078 / ADR-0085 / ADR-0136 / ADR-0154）。
 * 零外部运行时依赖：API / Web（经 `@yunpu/shared` 复用）与微信小程序（经 `pnpm core:cjs:gen` 派生）
 * 执行同一份实现，杜绝双端角色口径漂移。
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_ROLE_LABEL = exports.ROLE_LABELS = exports.ROLE_ALLOW = exports.PROJECT_ACTIONS = exports.MEMBER_ROLES = void 0;
exports.parseMemberRole = parseMemberRole;
exports.formatRoleLabel = formatRoleLabel;
exports.evaluateProjectAction = evaluateProjectAction;
exports.roleAllowsProjectAction = roleAllowsProjectAction;
exports.canManageTargetRole = canManageTargetRole;
exports.canAssignMemberRole = canAssignMemberRole;
exports.resolveProjectCapabilities = resolveProjectCapabilities;
exports.canLocateSelfInLineage = canLocateSelfInLineage;
exports.canEditPerson = canEditPerson;
exports.canAddRelative = canAddRelative;
exports.canExportBookPdf = canExportBookPdf;
exports.canMemberInvite = canMemberInvite;
exports.MEMBER_ROLES = ["owner", "admin", "editor", "viewer"];
exports.PROJECT_ACTIONS = [
    "read",
    "write",
    "manage_members",
    "delete_project",
];
/** 单表四角色到显式四动作的静态映射（ADR-0078 / ADR-0154：零组织层，零角色表）。 */
exports.ROLE_ALLOW = {
    viewer: ["read"],
    editor: ["read", "write"],
    admin: ["read", "write", "manage_members"],
    owner: ["read", "write", "manage_members", "delete_project"],
};
exports.ROLE_LABELS = Object.freeze({
    owner: "所有者",
    admin: "管理者",
    editor: "编辑者",
    viewer: "查看者",
});
exports.DEFAULT_ROLE_LABEL = exports.ROLE_LABELS.viewer;
function parseMemberRole(value) {
    if (typeof value === "string" &&
        exports.MEMBER_ROLES.includes(value)) {
        return value;
    }
    return null;
}
function formatRoleLabel(role) {
    const parsed = parseMemberRole(role);
    return parsed ? exports.ROLE_LABELS[parsed] : exports.DEFAULT_ROLE_LABEL;
}
/**
 * 显式四动作单条判定纯函数（ADR-0078 / ADR-0154）：
 * - 已软删家族一律拒绝；
 * - 其余仅按 project_member.role（owner / admin / editor / viewer）查静态映射，默认拒绝。
 */
function evaluateProjectAction(facts, action) {
    if (facts.deletedAt != null)
        return false;
    return roleAllowsProjectAction(facts.role, action);
}
/** 仅按成员角色查询是否允许指定动作（默认拒绝未知或缺失角色）。 */
function roleAllowsProjectAction(role, action) {
    const parsed = parseMemberRole(role);
    return parsed !== null && exports.ROLE_ALLOW[parsed].includes(action);
}
/**
 * 角色层级治理判定（ADR-0154）：
 * - owner 可管理任意成员角色（含 owner / admin / editor / viewer）；
 * - admin 仅可管理 editor / viewer，不可操作 owner 或其他 admin。
 */
function canManageTargetRole(actorRole, targetRole) {
    const actor = parseMemberRole(actorRole);
    const target = parseMemberRole(targetRole);
    if (!actor || !target)
        return false;
    if (actor === "owner")
        return true;
    if (actor === "admin")
        return target === "editor" || target === "viewer";
    return false;
}
/**
 * 角色分配权限判定（ADR-0154）：
 * - owner 可授予任意角色（owner / admin / editor / viewer）；
 * - admin 仅可授予 editor / viewer。
 */
function canAssignMemberRole(actorRole, nextRole) {
    return canManageTargetRole(actorRole, nextRole);
}
const SETTINGS_READONLY_REASON = "当前角色仅有查看权限，无法访问家族设置";
/**
 * 全栈统一的家族成员角色能力派生（ADR-0078 / ADR-0154）：
 * 由唯一的 ROLE_ALLOW 动作矩阵衍生 API / Web / 小程序共用的能力布尔值，消除裸角色字面量判断。
 */
function resolveProjectCapabilities(role) {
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
/**
 * ADR-0077：仅当已绑定「我」且位于当前激活世系内时允许展示「定位到我」。
 */
function canLocateSelfInLineage(boundPerson, currentLineageId) {
    return Boolean((boundPerson === null || boundPerson === void 0 ? void 0 : boundPerson.personId) &&
        currentLineageId &&
        boundPerson.lineageId === currentLineageId);
}
/**
 * 人物编辑权限：owner / admin / editor（具备 write 权限）可编辑任意族人，
 * viewer 仅可编辑已绑定的本人资料。
 */
function canEditPerson(myRole, boundPerson, personId) {
    if (!personId)
        return false;
    if (roleAllowsProjectAction(myRole, "write"))
        return true;
    return Boolean(myRole === "viewer" &&
        (boundPerson === null || boundPerson === void 0 ? void 0 : boundPerson.personId) &&
        boundPerson.personId === personId);
}
/**
 * 添加亲属权限（ADR-0242）：
 * - owner / admin / editor（具备 write 权限）可为任意族人添加亲属；
 * - viewer 仅可在已绑定的本人节点（anchorPersonId === boundPerson.personId）添加直系近亲（父母、配偶、兄妹、儿女）。
 */
function canAddRelative(myRole, boundPerson, anchorPersonId) {
    if (roleAllowsProjectAction(myRole, "write"))
        return true;
    return Boolean(myRole === "viewer" &&
        anchorPersonId &&
        (boundPerson === null || boundPerson === void 0 ? void 0 : boundPerson.personId) &&
        boundPerson.personId === anchorPersonId);
}
/**
 * 谱书 PDF 转发/保存权限：owner / admin / editor（具备 write 权限）允许，viewer 仅在线只读。
 */
function canExportBookPdf(myRole) {
    return roleAllowsProjectAction(myRole, "write");
}
/**
 * 发起受限家族邀请的资格（ADR-0136 / ADR-0154）：
 * - owner / admin（具备 manage_members）始终可发起邀请；
 * - 其余角色需家族策略不为 disabled 且本人已完成人物绑定。
 */
function canMemberInvite(project, boundPerson) {
    var _a, _b;
    if (!project || !project.id)
        return false;
    if (roleAllowsProjectAction(project.myRole, "manage_members"))
        return true;
    if (project.memberInvitePolicy === "disabled")
        return false;
    return Boolean((boundPerson === null || boundPerson === void 0 ? void 0 : boundPerson.personId) ||
        (boundPerson === null || boundPerson === void 0 ? void 0 : boundPerson.id) ||
        ((_a = project.myBoundPerson) === null || _a === void 0 ? void 0 : _a.personId) ||
        ((_b = project.myBoundPerson) === null || _b === void 0 ? void 0 : _b.id));
}
