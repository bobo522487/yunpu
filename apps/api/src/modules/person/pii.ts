import {
  type MemberRole,
  type PersonAttributeKind,
  SENSITIVE_FIELDS,
  type VisibilityLevel,
} from "@yunpu/shared";

const EDITORS_ONLY_DEFAULT_KINDS = new Set<PersonAttributeKind>([
  "phone",
  "wechat",
  "email",
  "address",
]);

export function defaultVisibilityForAttributeKind(
  kind: PersonAttributeKind,
): VisibilityLevel {
  return EDITORS_ONLY_DEFAULT_KINDS.has(kind) ? "editors_only" : "clan";
}

export function canViewVisibility(
  role: MemberRole,
  visibility: VisibilityLevel = "clan",
): boolean {
  if (visibility === "editors_only") {
    return role === "owner" || role === "admin" || role === "editor";
  }
  return true;
}

export function filterVisibleItems<
  T extends { visibility?: VisibilityLevel | null },
>(items: readonly T[], role: MemberRole): T[] {
  return items.filter((item) =>
    canViewVisibility(role, item.visibility ?? "clan"),
  );
}

/**
 * 统一白名单脱敏函数（ADR-0076）：
 * - 挑白名单（fail-closed），默认空数组返回空对象；
 * - 强制排除 `SENSITIVE_FIELDS`，即便白名单误填敏感字段也绝不放行。
 */
export function redact<T extends Record<string, unknown>>(
  entity: T,
  allowList: readonly string[] | null | undefined,
  forbiddenFields: readonly string[] = SENSITIVE_FIELDS,
): Partial<T> {
  if (!allowList || allowList.length === 0) return {};
  const forbidden = new Set(forbiddenFields);
  const out: Partial<T> = {};
  for (const key of allowList) {
    if (forbidden.has(key)) continue;
    if (Object.hasOwn(entity, key)) {
      out[key as keyof T] = entity[key as keyof T];
    }
  }
  return out;
}

/** ADR-0076 / ADR-0086：viewer 读路径硬剔除的高敏属性类型（对应 SENSITIVE_FIELDS）。 */
export function isViewerSensitiveAttributeKind(
  kind: PersonAttributeKind,
): boolean {
  return EDITORS_ONLY_DEFAULT_KINDS.has(kind);
}

/**
 * 按角色过滤人物扩展属性（ADR-0076 / ADR-0077 / ADR-0086）：
 * - owner/editor 全量可见；
 * - viewer 仅当 isSelfBound=true（已核验绑定的本人节点）时全量可见，否则剔除全部高敏属性（phone/wechat/email/address）与 editors_only 项。
 */
export function filterAttributesForRole<
  T extends { kind: PersonAttributeKind; visibility?: VisibilityLevel | null },
>(
  items: readonly T[],
  role: MemberRole,
  options?: { isSelfBound?: boolean },
): T[] {
  if (
    role === "owner" ||
    role === "admin" ||
    role === "editor" ||
    options?.isSelfBound
  ) {
    return [...items];
  }
  return items.filter(
    (item) =>
      !isViewerSensitiveAttributeKind(item.kind) &&
      canViewVisibility(role, item.visibility ?? "clan"),
  );
}
