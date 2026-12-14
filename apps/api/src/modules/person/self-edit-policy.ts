import type { UpdatePersonAggregateInput } from "@yunpu/shared";
import { forbidden } from "../../lib/errors";

const ALLOWED_VIEWER_PERSON_KEYS = new Set([
  "sex",
  "surname",
  "birthYear",
  "deathYear",
  "isLiving",
  "generationWord",
  "relationTitle",
  "biography",
]);

const ALLOWED_VIEWER_NAME_UPDATE_KEYS = new Set(["id", "value"]);

/**
 * 校验查看者（viewer）修改已绑定本人资料的严格白名单（ADR-0082 修订二）：
 * 1. 仅允许更新白名单内的基础资料标量字段，严禁变更亲属关系、事件、备注或扩展字段；
 * 2. 禁止查看者将已绑定的本人标记为已故（维护 project_person_binding 在世不变量）；
 * 3. 人物名号仅允许更新单条现有主姓名的 value，不得增删名号或篡改 isPrimary/kind/其他字段。
 */
export function assertViewerSelfEditAllowed(
  body: UpdatePersonAggregateInput,
): void {
  if (body.relations !== undefined) {
    throw forbidden("查看者仅可修改本人基本资料，无权修改亲属关系");
  }
  if (body.events !== undefined) {
    throw forbidden("查看者仅可修改本人基本资料，无权修改生平事件");
  }
  if (body.person !== undefined) {
    for (const [key, value] of Object.entries(body.person)) {
      if (value === undefined) continue;
      if (!ALLOWED_VIEWER_PERSON_KEYS.has(key)) {
        throw forbidden(`查看者无权修改字段：${key}`);
      }
    }
    if (body.person.isLiving === false) {
      throw forbidden("查看者不可将已绑定的本人标记为已故");
    }
  }
  if (body.names !== undefined) {
    if (body.names.create && body.names.create.length > 0) {
      throw forbidden("查看者仅可更新现有主姓名，无权新增人物名号");
    }
    if (body.names.deleteIds && body.names.deleteIds.length > 0) {
      throw forbidden("查看者无权删除人物名号记录");
    }
    if (body.names.update && body.names.update.length > 1) {
      throw forbidden("查看者一次仅可更新主姓名");
    }
    if (body.names.update) {
      for (const item of body.names.update) {
        for (const [key, value] of Object.entries(item)) {
          if (value === undefined) continue;
          if (!ALLOWED_VIEWER_NAME_UPDATE_KEYS.has(key)) {
            throw forbidden("查看者仅可更新主姓名文本");
          }
        }
      }
    }
  }
}
