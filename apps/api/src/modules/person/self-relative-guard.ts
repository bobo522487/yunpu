import { personRelation, projectPersonBinding } from "@yunpu/db";
import type { CreateRelativeInput } from "@yunpu/shared";

const SELF_RELATIVE_PARENT_CHILD_KINDS = [
  "biological_parent",
  "adoptive_parent",
  "ritual_heir",
  "step_parent",
  "foster_parent",
] as const;

import { and, eq, or } from "drizzle-orm";
import type { TxDatabase } from "../../db/with-tenant-transaction";
import { forbidden } from "../../lib/errors";

const PARENT_CHILD_KIND_SET = new Set<string>(SELF_RELATIVE_PARENT_CHILD_KINDS);
const DIRECT_SELF_ALLOWED_KINDS = new Set<string>([
  ...SELF_RELATIVE_PARENT_CHILD_KINDS,
  "spouse",
  "sibling",
]);

/**
 * 已绑定查看者（viewer）单跳直系近亲补录的上下文（ADR-0242）。
 * 仅封装权限校验所需的最小图邻域：本人节点 ID、已有父母 ID 集合、已有配偶 ID 集合。
 */
export interface SelfRelativeContext {
  boundPersonId: string;
  existingParentIds: ReadonlySet<string>;
  existingSpouseIds: ReadonlySet<string>;
}

/**
 * 纯函数守卫：校验查看者（viewer）发起的 `createRelative` 载荷是否严格满足 ADR-0242 单跳直系近亲不变量。
 *
 * 允许的 4 类单跳直系新增：
 * 1. 父母：与本人建立 `new_to_other` 亲子关系，且可选与本人已有另一位父母建立 `spouse` 关系；
 * 2. 配偶：与本人建立 `spouse` 关系（可选携带 `marriage` 锚点事件）；
 * 3. 儿女：与本人建立 `other_to_new` 亲子关系，且可选与本人已有配偶建立 `other_to_new` 亲子关系或通过 `companion` 同步创建配偶；
 * 4. 兄妹：与本人已有父母建立 `other_to_new` 亲子关系，或与本人直接建立 `sibling` 关系。
 */
export function assertViewerSelfRelativeAllowed(
  ctx: SelfRelativeContext,
  input: CreateRelativeInput,
): void {
  if (input.anchorPersonId !== ctx.boundPersonId) {
    throw forbidden(
      "查看者仅可为已绑定的本人添加直系近亲（父母、配偶、兄妹、儿女）",
    );
  }

  if (!input.relations || input.relations.length === 0) {
    throw forbidden("查看者添加近亲必须提供有效的直系关系");
  }

  for (const rel of input.relations) {
    const otherId = rel.otherPersonId ?? input.anchorPersonId;

    // 1. 直接关联到本人节点：允许父母、儿女、配偶、兄妹
    if (otherId === ctx.boundPersonId) {
      if (!DIRECT_SELF_ALLOWED_KINDS.has(rel.kind)) {
        throw forbidden(
          `查看者仅可添加父母、配偶、兄妹或儿女，不支持关系类型：${rel.kind}`,
        );
      }
      continue;
    }

    // 2. 关联到本人已有父母：允许新增同父/同母兄妹（other_to_new 亲子）或另一位父母（spouse）
    if (ctx.existingParentIds.has(otherId)) {
      const isSiblingViaParent =
        rel.direction === "other_to_new" && PARENT_CHILD_KIND_SET.has(rel.kind);
      const isCoParentSpouse = rel.kind === "spouse";
      if (!isSiblingViaParent && !isCoParentSpouse) {
        throw forbidden("查看者关联本人父母时仅支持新增兄妹或另一位父母");
      }
      continue;
    }

    // 3. 关联到本人已有配偶：仅允许将新录入子女关联至本人配偶（other_to_new 亲子）
    if (ctx.existingSpouseIds.has(otherId)) {
      const isChildViaSpouse =
        rel.direction === "other_to_new" && PARENT_CHILD_KIND_SET.has(rel.kind);
      if (!isChildViaSpouse) {
        throw forbidden("查看者关联本人配偶时仅支持新增子女");
      }
      continue;
    }

    throw forbidden(
      "查看者仅可添加本人的父母、配偶、兄妹或儿女，不可关联其他族人",
    );
  }

  if (input.companion) {
    if (!PARENT_CHILD_KIND_SET.has(input.companion.childRelation.kind)) {
      throw forbidden("查看者新增子女伴随配偶时必须提供有效的亲子关系");
    }
  }

  if (input.anchorEvents && input.anchorEvents.length > 0) {
    for (const ev of input.anchorEvents) {
      if (ev.type !== "marriage") {
        throw forbidden(
          "查看者添加近亲时仅允许写入配偶婚姻事件，不可修改本人其他事件",
        );
      }
    }
  }
}

/**
 * 加载查看者在本家族中的已绑定本人 ID 及其已有父母 / 配偶集合。
 * 未完成人物绑定时返回 `null`。
 */
export async function loadViewerSelfRelativeContext(
  db: TxDatabase,
  projectId: string,
  userId: string,
): Promise<SelfRelativeContext | null> {
  const [binding] = await db
    .select({ personId: projectPersonBinding.personId })
    .from(projectPersonBinding)
    .where(
      and(
        eq(projectPersonBinding.projectId, projectId),
        eq(projectPersonBinding.userId, userId),
      ),
    )
    .limit(1);

  if (!binding) return null;

  const boundPersonId = binding.personId;
  const rows = await db
    .select({
      fromPersonId: personRelation.fromPersonId,
      toPersonId: personRelation.toPersonId,
      kind: personRelation.kind,
    })
    .from(personRelation)
    .where(
      and(
        eq(personRelation.projectId, projectId),
        or(
          eq(personRelation.fromPersonId, boundPersonId),
          eq(personRelation.toPersonId, boundPersonId),
        ),
      ),
    );

  const existingParentIds = new Set<string>();
  const existingSpouseIds = new Set<string>();

  for (const row of rows) {
    if (row.kind === "spouse") {
      if (row.fromPersonId === boundPersonId) {
        existingSpouseIds.add(row.toPersonId);
      } else if (row.toPersonId === boundPersonId) {
        existingSpouseIds.add(row.fromPersonId);
      }
    } else if (
      PARENT_CHILD_KIND_SET.has(row.kind) &&
      row.toPersonId === boundPersonId
    ) {
      existingParentIds.add(row.fromPersonId);
    }
  }

  return {
    boundPersonId,
    existingParentIds,
    existingSpouseIds,
  };
}
