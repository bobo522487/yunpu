/**
 * 谱系自绑定与人物编辑权限纯谓词（ADR-0077 / ADR-0085）。
 * Web 与微信小程序共享同一套判定规则，避免双端漂移。
 */

export interface CoreBoundPersonRef {
  personId?: string | null;
  lineageId?: string | null;
}

/**
 * ADR-0077：仅当已绑定「我」且位于当前激活谱系内时允许展示「定位到我」。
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
 * 人物编辑权限：owner / editor 可编辑任意族人，viewer 仅可编辑已绑定的本人资料。
 */
export function canEditPerson(
  myRole: string | null | undefined,
  boundPerson: CoreBoundPersonRef | null | undefined,
  personId: string | null | undefined,
): boolean {
  if (!personId) return false;
  if (myRole === "owner" || myRole === "editor") return true;
  return Boolean(
    myRole === "viewer" &&
      boundPerson?.personId &&
      boundPerson.personId === personId,
  );
}

/**
 * 添加亲属 / 始祖权限：仅 owner / editor 可执行。
 */
export function canAddRelative(myRole: string | null | undefined): boolean {
  return myRole === "owner" || myRole === "editor";
}
