"use strict";
/**
 * 谱系自绑定与人物编辑权限纯谓词（ADR-0077 / ADR-0085）。
 * Web 与微信小程序共享同一套判定规则，避免双端漂移。
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.canLocateSelfInLineage = canLocateSelfInLineage;
exports.canEditPerson = canEditPerson;
exports.canAddRelative = canAddRelative;
/**
 * ADR-0077：仅当已绑定「我」且位于当前激活谱系内时允许展示「定位到我」。
 */
function canLocateSelfInLineage(boundPerson, currentLineageId) {
    return Boolean((boundPerson === null || boundPerson === void 0 ? void 0 : boundPerson.personId) &&
        currentLineageId &&
        boundPerson.lineageId === currentLineageId);
}
/**
 * 人物编辑权限：owner / editor 可编辑任意族人，viewer 仅可编辑已绑定的本人资料。
 */
function canEditPerson(myRole, boundPerson, personId) {
    if (!personId)
        return false;
    if (myRole === "owner" || myRole === "editor")
        return true;
    return Boolean(myRole === "viewer" &&
        (boundPerson === null || boundPerson === void 0 ? void 0 : boundPerson.personId) &&
        boundPerson.personId === personId);
}
/**
 * 添加亲属 / 始祖权限：仅 owner / editor 可执行。
 */
function canAddRelative(myRole) {
    return myRole === "owner" || myRole === "editor";
}
