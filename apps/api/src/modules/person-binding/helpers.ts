import type { MemberRole } from "@yunpu/shared";

export interface PhoneMatchCandidate {
  personId: string;
  lineageId: string;
  displayName: string;
  isLiving: boolean;
  mergedIntoId: string | null;
  isBound: boolean;
  phoneValue: string | null;
}

/**
 * 规范化手机号用于世系预留手机号与账号手机号比对（ADR-0077）：
 * - 去除空格、连字符、括号、点号
 * - 将中国大陆 +86 / 0086 / 86 前缀的 11 位手机号统一归一化为 11 位数字
 * - 非中国大陆号码保留数字与可选 + 前缀（至少 7 位数字）
 */
export function normalizePhoneForMatch(
  raw: string | null | undefined,
): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const cleaned = trimmed.replace(/[\s\-().]/g, "");
  const cnMatch = /^(?:\+?86|0086)?(1[3-9]\d{9})$/.exec(cleaned);
  if (cnMatch) {
    return cnMatch[1];
  }

  const hasPlus = cleaned.startsWith("+");
  const digits = cleaned.replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15) return null;
  return hasPlus ? `+${digits}` : digits;
}

/**
 * 在候选在世人物中查找唯一手机号匹配（ADR-0077）：
 * - 仅考虑 isLiving === true、未合并（mergedIntoId === null）且尚未绑定（isBound === false）的人物
 * - 同一手机号命中 >= 2 位不同人物时返回 null（多人共用号码不触发自动候选，交由管理员指派）
 */
export function findUniquePhoneMatchCandidate(
  userPhone: string | null | undefined,
  candidates: readonly PhoneMatchCandidate[],
): PhoneMatchCandidate | null {
  const target = normalizePhoneForMatch(userPhone);
  if (!target) return null;

  const matchedByPersonId = new Map<string, PhoneMatchCandidate>();
  for (const candidate of candidates) {
    if (!candidate.isLiving) continue;
    if (candidate.mergedIntoId !== null) continue;
    if (candidate.isBound) continue;
    const candidatePhone = normalizePhoneForMatch(candidate.phoneValue);
    if (candidatePhone !== target) continue;
    if (!matchedByPersonId.has(candidate.personId)) {
      matchedByPersonId.set(candidate.personId, candidate);
    }
  }

  if (matchedByPersonId.size !== 1) return null;
  return matchedByPersonId.values().next().value ?? null;
}

/** owner/admin（映射为 admin）与 editor 可自助直绑，viewer 必须走预留手机号短信核验或管理员指派。 */
export function canDirectBindSelf(role: MemberRole): boolean {
  return role === "owner" || role === "admin" || role === "editor";
}

/** ADR-0077：viewer 仅对「自己已生效绑定的世系人物」放开敏感字段与 reveal，其余一律脱敏/403。 */
export function canReadPersonSensitiveFields(
  role: MemberRole,
  boundPersonId: string | null | undefined,
  targetPersonId: string,
): boolean {
  if (role === "owner" || role === "admin" || role === "editor") return true;
  return Boolean(boundPersonId) && boundPersonId === targetPersonId;
}
