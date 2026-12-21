import {
  type AccountProfile,
  AccountProfileSchema,
  type AccountProfileUpdateInput,
  type JoinRequestApplicantProfile,
} from "@yunpu/shared";

function trimOrNull(val: string | null | undefined): string | null {
  if (typeof val !== "string") return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function normalizeAccountProfileInput(
  input: AccountProfileUpdateInput,
): AccountProfile {
  return {
    sex: input.sex,
    birthDate: input.birthDate.trim(),
    birthPlace: trimOrNull(input.birthPlace),
    alias: trimOrNull(input.alias),
    education: trimOrNull(input.education),
    occupation: trimOrNull(input.occupation),
    phone: trimOrNull(input.phone),
    email: trimOrNull(input.email),
    currentResidence: trimOrNull(input.currentResidence),
    biography: trimOrNull(input.biography),
  };
}

export function parseAccountProfile(raw: unknown): AccountProfile | null {
  if (!raw || typeof raw !== "object") return null;
  const parsed = AccountProfileSchema.safeParse(raw);
  if (!parsed.success) return null;
  const d = parsed.data;
  const normalized: AccountProfile = {
    sex: d.sex ?? null,
    birthDate: trimOrNull(d.birthDate),
    birthPlace: trimOrNull(d.birthPlace),
    alias: trimOrNull(d.alias),
    education: trimOrNull(d.education),
    occupation: trimOrNull(d.occupation),
    phone: trimOrNull(d.phone),
    email: trimOrNull(d.email),
    currentResidence: trimOrNull(d.currentResidence),
    biography: trimOrNull(d.biography),
  };
  const hasAnyValue = Object.values(normalized).some((v) => v !== null);
  return hasAnyValue ? normalized : null;
}

/**
 * 提交邀请加入申请后，仅将本次非空字段回填至账号个人资料中的空字段，
 * 不覆盖用户已在个人设置中手动填好的内容（ADR-0140）。
 */
export function mergeInviteProfileBackfill(
  existing: AccountProfile | null,
  submitted: JoinRequestApplicantProfile,
): AccountProfile {
  const base = existing ?? {};
  const existingSex = base.sex ?? null;
  const submittedSex =
    submitted.sex && submitted.sex !== "unknown"
      ? submitted.sex
      : submitted.sex ?? null;

  return {
    sex: existingSex ?? submittedSex,
    birthDate: trimOrNull(base.birthDate) ?? trimOrNull(submitted.birthDate),
    birthPlace: trimOrNull(base.birthPlace) ?? trimOrNull(submitted.birthPlace),
    alias: trimOrNull(base.alias) ?? trimOrNull(submitted.alias),
    education: trimOrNull(base.education) ?? trimOrNull(submitted.education),
    occupation: trimOrNull(base.occupation) ?? trimOrNull(submitted.occupation),
    phone: trimOrNull(base.phone) ?? trimOrNull(submitted.phone),
    email: trimOrNull(base.email) ?? trimOrNull(submitted.email),
    currentResidence:
      trimOrNull(base.currentResidence) ??
      trimOrNull(submitted.currentResidence),
    biography: trimOrNull(base.biography) ?? trimOrNull(submitted.biography),
  };
}

/**
 * 预览邀请链接时构造预填申请资料：
 * 若存在待审/历史加入申请快照，以快照为主，缺失字段回落至账号个人资料；
 * 若尚无申请快照但账号已保存个人资料，则以账号个人资料预填（ADR-0140）。
 */
export function buildInvitePrefillProfile(
  snapshot: JoinRequestApplicantProfile | null,
  accountProfile: AccountProfile | null,
  accountName: string,
  accountPhone: string | null,
  accountEmail: string,
): JoinRequestApplicantProfile | null {
  if (!snapshot && !accountProfile) return null;

  const fallbackPhone =
    trimOrNull(accountProfile?.phone) ?? trimOrNull(accountPhone);
  const fallbackEmail =
    trimOrNull(accountProfile?.email) ?? trimOrNull(accountEmail);

  if (snapshot) {
    return {
      ...snapshot,
      displayName: trimOrNull(snapshot.displayName) ?? accountName.trim(),
      sex: snapshot.sex ?? accountProfile?.sex ?? "unknown",
      birthDate:
        trimOrNull(snapshot.birthDate) ??
        trimOrNull(accountProfile?.birthDate),
      birthPlace:
        trimOrNull(snapshot.birthPlace) ??
        trimOrNull(accountProfile?.birthPlace),
      alias: trimOrNull(snapshot.alias) ?? trimOrNull(accountProfile?.alias),
      education:
        trimOrNull(snapshot.education) ??
        trimOrNull(accountProfile?.education),
      occupation:
        trimOrNull(snapshot.occupation) ??
        trimOrNull(accountProfile?.occupation),
      phone: trimOrNull(snapshot.phone) ?? fallbackPhone,
      email: trimOrNull(snapshot.email) ?? fallbackEmail,
      currentResidence:
        trimOrNull(snapshot.currentResidence) ??
        trimOrNull(accountProfile?.currentResidence),
      biography:
        trimOrNull(snapshot.biography) ??
        trimOrNull(accountProfile?.biography),
    };
  }

  return {
    displayName: accountName.trim() || "",
    sex: accountProfile?.sex ?? "unknown",
    birthDate: trimOrNull(accountProfile?.birthDate),
    birthPlace: trimOrNull(accountProfile?.birthPlace),
    alias: trimOrNull(accountProfile?.alias),
    education: trimOrNull(accountProfile?.education),
    occupation: trimOrNull(accountProfile?.occupation),
    phone: fallbackPhone,
    email: fallbackEmail,
    currentResidence: trimOrNull(accountProfile?.currentResidence),
    biography: trimOrNull(accountProfile?.biography),
  };
}
