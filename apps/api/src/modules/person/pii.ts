import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
} from "node:crypto";
import {
  type MemberRole,
  type PersonAttributeKind,
  SENSITIVE_ATTRIBUTE_KINDS,
  SENSITIVE_FIELDS,
  type SensitiveAttributeKind,
  type VisibilityLevel,
} from "@yunpu/shared";

const CIPHER_VERSION = 1;
const IV_BYTES = 12;
const AUTH_TAG_BYTES = 16;

const EDITORS_ONLY_DEFAULT_KINDS = new Set<PersonAttributeKind>([
  "id_card",
  "passport",
  "phone",
  "wechat",
  "email",
]);

export function isSensitiveAttributeKind(
  kind: PersonAttributeKind,
): kind is SensitiveAttributeKind {
  return (SENSITIVE_ATTRIBUTE_KINDS as readonly string[]).includes(kind);
}

export function defaultVisibilityForAttributeKind(
  kind: PersonAttributeKind,
): VisibilityLevel {
  return EDITORS_ONLY_DEFAULT_KINDS.has(kind) ? "editors_only" : "clan";
}

export function encryptSensitiveValue(plainText: string, key: Buffer): Buffer {
  if (key.length !== 32) {
    throw new Error("AES-256-GCM key must be exactly 32 bytes");
  }
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plainText, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([Buffer.from([CIPHER_VERSION]), iv, tag, encrypted]);
}

export function decryptSensitiveValue(payload: Buffer, key: Buffer): string {
  if (key.length !== 32) {
    throw new Error("AES-256-GCM key must be exactly 32 bytes");
  }
  const minLength = 1 + IV_BYTES + AUTH_TAG_BYTES;
  if (payload.length < minLength) {
    throw new Error("Encrypted payload is truncated");
  }
  const version = payload[0];
  if (version !== CIPHER_VERSION) {
    throw new Error(`Unsupported cipher version: ${version}`);
  }
  const iv = payload.subarray(1, 1 + IV_BYTES);
  const tag = payload.subarray(1 + IV_BYTES, 1 + IV_BYTES + AUTH_TAG_BYTES);
  const ciphertext = payload.subarray(1 + IV_BYTES + AUTH_TAG_BYTES);

  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]).toString("utf8");
}

export function maskSensitiveValue(
  kind: PersonAttributeKind,
  rawValue: string,
): string {
  const value = rawValue.trim();
  if (value.length === 0) return "";
  if (kind === "id_card" && value.length >= 10) {
    return `${value.slice(0, 6)}${"*".repeat(value.length - 10)}${value.slice(-4)}`;
  }
  if (kind === "phone" && value.length >= 7) {
    return `${value.slice(0, 3)}****${value.slice(-4)}`;
  }
  if (value.length <= 4) {
    return "*".repeat(value.length);
  }
  return `${value.slice(0, 2)}${"*".repeat(Math.max(2, value.length - 5))}${value.slice(-3)}`;
}

export function computeAttributeBlindIndex(
  projectId: string,
  kind: PersonAttributeKind,
  rawValue: string,
  pepper: Buffer,
): string {
  const normalized = rawValue.trim().toUpperCase();
  return createHmac("sha256", pepper)
    .update(`${projectId}:${kind}:${normalized}`, "utf8")
    .digest("hex");
}

export function canViewVisibility(
  role: MemberRole,
  visibility: VisibilityLevel = "clan",
): boolean {
  if (visibility === "editors_only") {
    return role === "editor" || role === "admin";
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

/** ADR-0076：viewer 读路径硬剔除的高敏属性类型（对应 SENSITIVE_FIELDS）。 */
export function isViewerSensitiveAttributeKind(
  kind: PersonAttributeKind,
): boolean {
  return EDITORS_ONLY_DEFAULT_KINDS.has(kind);
}

/**
 * 按角色过滤人物扩展属性（ADR-0076 / ADR-0077）：
 * - owner/editor 全量可见；
 * - viewer 仅当 isSelfBound=true（已核验绑定的本人节点）时全量可见，否则剔除全部高敏属性与 editors_only 项。
 */
export function filterAttributesForRole<
  T extends { kind: PersonAttributeKind; visibility?: VisibilityLevel | null },
>(
  items: readonly T[],
  role: MemberRole,
  options?: { isSelfBound?: boolean },
): T[] {
  if (role === "admin" || role === "editor" || options?.isSelfBound) {
    return [...items];
  }
  return items.filter(
    (item) =>
      !isViewerSensitiveAttributeKind(item.kind) &&
      canViewVisibility(role, item.visibility ?? "clan"),
  );
}

/**
 * 按角色过滤人物住址（ADR-0076 / ADR-0077）：
 * - owner/editor 或 viewer 本人已绑定节点全量可见；其余 viewer 一律剔除。
 */
export function filterAddressesForRole<
  T extends { visibility?: VisibilityLevel | null },
>(
  items: readonly T[],
  role: MemberRole,
  options?: { isSelfBound?: boolean },
): T[] {
  if (role === "admin" || role === "editor" || options?.isSelfBound) {
    return [...items];
  }
  return [];
}
