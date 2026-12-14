import type { UpdatePersonAggregateInput } from "@yunpu/shared";
import { forbidden } from "../../lib/errors";

/**
 * 校验只读成员（viewer）修改已绑定本人资料的严格白名单（ADR-0082 修订二）：
 * 仅允许更新本人基础资料标量字段及现有主姓名，严禁通过聚合接口变更亲属关系、事件或增删别名。
 */
export function assertViewerSelfEditAllowed(
  body: UpdatePersonAggregateInput,
): void {
  if (body.relations !== undefined) {
    throw forbidden("只读成员仅可修改本人基本资料，无权修改亲属关系");
  }
  if (body.events !== undefined) {
    throw forbidden("只读成员仅可修改本人基本资料，无权修改生平事件");
  }
  if (body.person && body.person.extras !== undefined) {
    throw forbidden("只读成员无权修改扩展字段");
  }
  if (body.names !== undefined) {
    if (body.names.create && body.names.create.length > 0) {
      throw forbidden("只读成员仅可更新现有主姓名，无权新增别名");
    }
    if (body.names.deleteIds && body.names.deleteIds.length > 0) {
      throw forbidden("只读成员无权删除姓名记录");
    }
    if (body.names.update && body.names.update.length > 1) {
      throw forbidden("只读成员一次仅可更新主姓名");
    }
    if (body.names.update) {
      for (const item of body.names.update) {
        if (item.isPrimary === false) {
          throw forbidden("只读成员不可取消主姓名标记");
        }
        if (item.kind !== undefined) {
          throw forbidden("只读成员仅可修改主姓名");
        }
      }
    }
  }
}
