import { logEvent } from "../../lib/logger";
import { authUser, lineage, person, projectPersonBinding } from "@yunpu/db";
import type {
  AcceptInvitePayload,
  ApproveJoinRequestInput,
  GenealogyDateInput,
  GenealogyPlaceInput,
  InvitePreviewPayload,
  InviteSelfVerifyConfirmInput,
  InviteSelfVerifyConfirmPayload,
  InviteSelfVerifySmsSendPayload,
  JoinRequestApplicantProfile,
  MemberRole,
  SubmitInviteProfileInput,
} from "@yunpu/shared";
import { JoinRequestApplicantProfileSchema } from "@yunpu/shared";
import { and, eq, sql } from "drizzle-orm";
import {
  type TxDatabase,
  withAnonymousDefinerTx,
  withTenantTransaction,
} from "../../db/with-tenant-transaction";
import { recordAuditLog } from "../../lib/audit";
import { AppError, conflict } from "../../lib/errors";
import {
  assertLoginAllowed,
  createLoginRateLimiter,
} from "../../middleware/login-rate-limit";
import {
  buildInvitePrefillProfile,
  mergeInviteProfileBackfill,
  parseAccountProfile,
} from "../account/profile-codec";
import { authDb } from "../auth/better-auth";
import { toPublicEmail } from "../auth/session-issuer";
import { sendSmsCode, verifyAndConsumeSmsCode } from "../auth/sms-service";
import {
  createPersonWithProfileInTx,
  ensureParentRelationInTx,
  ensureSpouseRelationInTx,
  mergePersonProfileInTx,
} from "../person/mutations";
import type { ProjectTx } from "../person/person-views";
import { normalizePhoneForMatch } from "../person-binding/helpers";

const invitePhoneMatchLimiter = createLoginRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxFailures: 10,
  escalating: false,
});

function trimOrNull(value?: string | null): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function parseApplicantProfile(
  raw: unknown,
): JoinRequestApplicantProfile | null {
  if (!raw || typeof raw !== "object") return null;
  const parsed = JoinRequestApplicantProfileSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function parseBirthDateFields(
  birthDate?: string | null,
  birthYear?: number | null,
): {
  structuredDate: GenealogyDateInput | null;
  sortDate: string | null;
  year: number | null;
} {
  const raw = trimOrNull(birthDate);
  if (raw) {
    const fullMatch = raw.match(/^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?$/);
    if (fullMatch) {
      const y = Number(fullMatch[1]);
      const m = Number(fullMatch[2]);
      const d = Number(fullMatch[3]);
      if (y >= 1850 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
        const mm = String(m).padStart(2, "0");
        const dd = String(d).padStart(2, "0");
        return {
          structuredDate: {
            schemaVersion: 1,
            kind: "date",
            calendar: "gregorian",
            qualifier: "exact",
            precision: "day",
            parts: { year: y, month: m, day: d },
            originalText: `${y}-${mm}-${dd}`,
          },
          sortDate: `${y}-${mm}-${dd}`,
          year: y,
        };
      }
    }
    const ymMatch = raw.match(/^(\d{4})[-/.年](\d{1,2})月?$/);
    if (ymMatch) {
      const y = Number(ymMatch[1]);
      const m = Number(ymMatch[2]);
      if (y >= 1850 && y <= 2100 && m >= 1 && m <= 12) {
        const mm = String(m).padStart(2, "0");
        return {
          structuredDate: {
            schemaVersion: 1,
            kind: "date",
            calendar: "gregorian",
            qualifier: "exact",
            precision: "month",
            parts: { year: y, month: m },
            originalText: `${y}-${mm}`,
          },
          sortDate: `${y}-${mm}-01`,
          year: y,
        };
      }
    }
    const yMatch = raw.match(/^(\d{4})年?$/);
    if (yMatch) {
      const y = Number(yMatch[1]);
      if (y >= 1850 && y <= 2100) {
        return {
          structuredDate: {
            schemaVersion: 1,
            kind: "date",
            calendar: "gregorian",
            qualifier: "exact",
            precision: "year",
            parts: { year: y },
            originalText: String(y),
          },
          sortDate: `${y}-01-01`,
          year: y,
        };
      }
    }
  }

  if (typeof birthYear === "number" && Number.isInteger(birthYear)) {
    return {
      structuredDate: {
        schemaVersion: 1,
        kind: "date",
        calendar: "gregorian",
        qualifier: "exact",
        precision: "year",
        parts: { year: birthYear },
        originalText: String(birthYear),
      },
      sortDate: `${birthYear}-01-01`,
      year: birthYear,
    };
  }

  return { structuredDate: null, sortDate: null, year: null };
}

export function buildBirthPlaceStructured(
  birthPlace?: string | null,
): GenealogyPlaceInput | null {
  const text = trimOrNull(birthPlace);
  if (!text) return null;
  return {
    schemaVersion: 1,
    kind: "phrase",
    originalText: text,
  };
}

type PreviewRow = {
  project_id: string;
  project_name: string;
  role: MemberRole;
  kind: "targeted" | "link";
  require_approval: boolean;
  status: "pending" | "accepted" | "revoked";
  expires_at: string | Date;
  is_expired: boolean;
  is_exhausted: boolean;
  already_member: boolean;
  join_request_id: string | null;
  join_request_status: "pending" | "approved" | "rejected" | null;
  applicant_profile: unknown;
  inviter_display_name: string | null;
};

function mapPreviewRow(row: PreviewRow): InvitePreviewPayload {
  return {
    projectId: row.project_id,
    projectName: row.project_name,
    role: row.role,
    kind: row.kind,
    requireApproval: Boolean(row.require_approval),
    status: row.status,
    expiresAt:
      row.expires_at instanceof Date
        ? row.expires_at.toISOString()
        : String(row.expires_at),
    isExpired: Boolean(row.is_expired),
    isExhausted: Boolean(row.is_exhausted),
    alreadyMember: Boolean(row.already_member),
    joinRequestId: row.join_request_id ?? null,
    joinRequestStatus: row.join_request_status ?? null,
    applicantProfile: parseApplicantProfile(row.applicant_profile),
    inviterDisplayName: row.inviter_display_name ?? null,
  };
}

/** 预览邀请链接（支持匿名与已登录用户，不泄露任何谱系人物数据）。 */
export async function previewInvite(
  userId: string | null,
  token: string,
): Promise<InvitePreviewPayload> {
  const run = async (db: TxDatabase): Promise<InvitePreviewPayload> => {
    const res = await db.execute<PreviewRow>(
      sql`SELECT * FROM app.preview_invite(${token}::text)`,
    );
    const row = (res as unknown as { rows?: PreviewRow[] }).rows?.[0];
    if (!row) throw new AppError("NOT_FOUND", "邀请链接无效或不存在");
    return mapPreviewRow(row);
  };
  if (!userId) {
    return withAnonymousDefinerTx({ readOnly: true }, run);
  }
  const preview = await withTenantTransaction({ userId, readOnly: true }, run);
  const [userRow] = await authDb
    .select({
      name: authUser.name,
      email: authUser.email,
      phoneNumber: authUser.phoneNumber,
      profile: authUser.profile,
    })
    .from(authUser)
    .where(eq(authUser.id, userId))
    .limit(1);
  if (userRow) {
    const accountProfile = parseAccountProfile(userRow.profile);
    const prefilled = buildInvitePrefillProfile(
      preview.applicantProfile ?? null,
      accountProfile,
      userRow.name ?? "",
      userRow.phoneNumber ?? null,
      toPublicEmail(userRow.email ?? ""),
    );
    if (prefilled) {
      return { ...preview, applicantProfile: prefilled };
    }
  }
  return preview;
}

async function loadAuthUserContactFallback(userId: string): Promise<{
  phone: string | null;
  wechatFallback: string | null;
}> {
  const [row] = await authDb
    .select({
      phoneNumber: authUser.phoneNumber,
      name: authUser.name,
    })
    .from(authUser)
    .where(eq(authUser.id, userId))
    .limit(1);

  return {
    phone: trimOrNull(row?.phoneNumber),
    wechatFallback: trimOrNull(row?.name),
  };
}

/** 受邀人提交个人资料，自动补充账号已绑定的手机号与微信信息，生成待审加入申请。 */
export async function submitInviteProfile(
  userId: string,
  input: SubmitInviteProfileInput,
): Promise<AcceptInvitePayload> {
  const fallback = await loadAuthUserContactFallback(userId);
  const birth = parseBirthDateFields(
    input.profile.birthDate,
    input.profile.birthYear,
  );

  const normalizedProfile: JoinRequestApplicantProfile = {
    displayName: input.profile.displayName.trim(),
    surname: trimOrNull(input.profile.surname),
    generationWord: trimOrNull(input.profile.generationWord),
    sex: input.profile.sex ?? "unknown",
    birthYear: birth.year,
    birthDate: trimOrNull(input.profile.birthDate),
    birthPlace: trimOrNull(input.profile.birthPlace),
    alias: trimOrNull(input.profile.alias),
    courtesyName: trimOrNull(input.profile.courtesyName),
    artName: trimOrNull(input.profile.artName),
    education: trimOrNull(input.profile.education),
    occupation: trimOrNull(input.profile.occupation),
    currentResidence: trimOrNull(input.profile.currentResidence),
    phone: trimOrNull(input.profile.phone) ?? fallback.phone,
    email: trimOrNull(input.profile.email),
    wechat: trimOrNull(input.profile.wechat) ?? fallback.wechatFallback,
    biography: trimOrNull(input.profile.biography),
  };

  const result = await withTenantTransaction({ userId }, async (db) => {
    const res = await db.execute<{
      outcome: "already_member" | "pending_approval";
      project_id: string;
      project_name: string;
      role: MemberRole;
      join_request_id: string | null;
    }>(
      sql`SELECT * FROM app.submit_invite_profile(
        ${input.token}::text,
        ${JSON.stringify(normalizedProfile)}::jsonb,
        ${trimOrNull(input.note)}::text
      )`,
    );

    const row = (
      res as unknown as {
        rows?: Array<{
          outcome: "already_member" | "pending_approval";
          project_id: string;
          project_name: string;
          role: MemberRole;
          join_request_id: string | null;
        }>;
      }
    ).rows?.[0];

    if (!row) throw new AppError("NOT_FOUND", "邀请链接无效或不存在");

    return {
      status:
        row.outcome === "already_member"
          ? "already_member"
          : "pending_approval",
      projectId: row.project_id,
      projectName: row.project_name,
      role: row.role,
      joinRequestId: row.join_request_id,
    } as AcceptInvitePayload;
  });

  // ADR-0140：提交加入申请后，非覆盖回填账号个人资料的空字段
  try {
    const [existingRow] = await authDb
      .select({ profile: authUser.profile })
      .from(authUser)
      .where(eq(authUser.id, userId))
      .limit(1);
    const existingProfile = parseAccountProfile(existingRow?.profile);
    const backfilled = mergeInviteProfileBackfill(
      existingProfile,
      normalizedProfile,
    );
    await authDb
      .update(authUser)
      .set({ profile: backfilled, updatedAt: new Date() })
      .where(eq(authUser.id, userId));
  } catch (err) {
    logEvent({
      event: "account.profile_backfill_failed",
      user_id: userId,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  return result;
}

type PhoneMatchRow = {
  match_status: "matched" | "not_found" | "already_bound" | "multiple";
  project_id: string;
  person_id: string | null;
  lineage_id: string | null;
  display_name: string | null;
};

const MATCH_FAILURE_MESSAGES: Record<
  Exclude<PhoneMatchRow["match_status"], "matched">,
  string
> = {
  not_found:
    "谱系中未找到该手机号对应的族人，您的资料已提交，请等待家族管理员人工审核",
  already_bound: "该手机号对应的族人已绑定账号，请等待家族管理员人工审核处理",
  multiple: "该手机号匹配到多位族人，为确保身份准确，请等待家族管理员人工审核",
};

/** 自助验证步骤 1：查询手机号是否精确命中本家族一位在世未绑定族人，命中则发送短信验证码。 */
export async function sendInviteSelfVerifySms(
  userId: string,
  input: { token: string; phone: string },
  meta?: { ipAddress?: string; requestId?: string },
): Promise<InviteSelfVerifySmsSendPayload> {
  const rateKey = `invite_phone_match:${userId}`;
  assertLoginAllowed(invitePhoneMatchLimiter, rateKey);

  const normalizedPhone = normalizePhoneForMatch(input.phone);
  if (!normalizedPhone) {
    throw new AppError("VALIDATION", "请输入有效的 11 位手机号");
  }

  const match = await withTenantTransaction(
    { userId, readOnly: true },
    async (db) => {
      const res = await db.execute<PhoneMatchRow>(
        sql`SELECT * FROM app.match_invite_phone_candidate(${input.token}::text, ${normalizedPhone}::text)`,
      );
      return (res as unknown as { rows?: PhoneMatchRow[] }).rows?.[0] ?? null;
    },
  );

  if (!match) throw new AppError("NOT_FOUND", "邀请链接无效或不存在");

  if (match.match_status !== "matched") {
    invitePhoneMatchLimiter.recordFailure(rateKey);
    return {
      matched: false,
      reason: match.match_status,
      message: MATCH_FAILURE_MESSAGES[match.match_status],
    };
  }

  const sms = await sendSmsCode(
    { phone: normalizedPhone, purpose: "bind_person" },
    meta,
  );
  invitePhoneMatchLimiter.clear(rateKey);

  return {
    matched: true,
    reason: "matched",
    message: "已匹配到家族族人，验证码已发送至该手机号",
    expiresInSeconds: sms.expiresInSeconds,
    resendAfterSeconds: sms.cooldownSeconds,
    ...(sms.devCode ? { devCode: sms.devCode } : {}),
  };
}

/** 自助验证步骤 2：校验验证码，原子完成入族、绑定与申报资料覆盖写回。 */
export async function confirmInviteSelfVerify(
  userId: string,
  input: InviteSelfVerifyConfirmInput,
): Promise<InviteSelfVerifyConfirmPayload> {
  const normalizedPhone = normalizePhoneForMatch(input.phone);
  if (!normalizedPhone) {
    throw new AppError("VALIDATION", "请输入有效的 11 位手机号");
  }

  await verifyAndConsumeSmsCode(normalizedPhone, "bind_person", input.code);

  const fallback = await loadAuthUserContactFallback(userId);

  return withTenantTransaction({ userId }, async (db) => {
    const matchRes = await db.execute<PhoneMatchRow>(
      sql`SELECT * FROM app.match_invite_phone_candidate(${input.token}::text, ${normalizedPhone}::text)`,
    );
    const match = (matchRes as unknown as { rows?: PhoneMatchRow[] }).rows?.[0];
    if (!match || match.match_status !== "matched" || !match.person_id) {
      const reason =
        match && match.match_status !== "matched"
          ? MATCH_FAILURE_MESSAGES[match.match_status]
          : "未找到可绑定的族人，请等待家族管理员人工审核";
      throw new AppError("CONFLICT", reason);
    }

    // 读取待审申请中的出生日期与出生地，在 TS 层构造标准 GenealogyDate / GenealogyPlace
    const previewRes = await db.execute<PreviewRow>(
      sql`SELECT * FROM app.preview_invite(${input.token}::text)`,
    );
    const previewRow = (previewRes as unknown as { rows?: PreviewRow[] })
      .rows?.[0];
    const profile = parseApplicantProfile(previewRow?.applicant_profile);
    const birth = parseBirthDateFields(profile?.birthDate, profile?.birthYear);
    const birthPlace = buildBirthPlaceStructured(profile?.birthPlace);

    const completeRes = await db.execute<{
      project_id: string;
      project_name: string;
      role: MemberRole;
      person_id: string;
      lineage_id: string;
      display_name: string;
      join_request_id: string | null;
    }>(
      sql`SELECT * FROM app.complete_invite_self_verify(
        ${input.token}::text,
        ${match.person_id}::uuid,
        ${normalizedPhone}::text,
        ${fallback.wechatFallback}::text,
        ${birth.structuredDate ? JSON.stringify(birth.structuredDate) : null}::jsonb,
        ${birth.sortDate}::date,
        ${birthPlace ? JSON.stringify(birthPlace) : null}::jsonb
      )`,
    );

    const row = (
      completeRes as unknown as {
        rows?: Array<{
          project_id: string;
          project_name: string;
          role: MemberRole;
          person_id: string;
          lineage_id: string;
          display_name: string;
          join_request_id: string | null;
        }>;
      }
    ).rows?.[0];

    if (!row) throw new AppError("NOT_FOUND", "邀请验证失败");

    await recordAuditLog(db, {
      projectId: row.project_id,
      actorUserId: userId,
      action: "person.bind",
      entityType: "person",
      entityId: row.person_id,
      payload: {
        targetUserId: userId,
        verificationMethod: "sms_phone",
        via: "invite_self_verify",
        joinRequestId: row.join_request_id,
      },
    });

    return {
      status: "verified",
      projectId: row.project_id,
      projectName: row.project_name,
      role: row.role,
      personId: row.person_id,
      lineageId: row.lineage_id,
      displayName: row.display_name,
      joinRequestId: row.join_request_id,
    };
  });
}

/** 管理员同意加入申请后，在同事务内可选完成「绑定已有族人（覆盖资料）」或「以此新建在世族人并绑定」。 */
export async function applyJoinRequestApprovalActionInTx(
  tx: ProjectTx,
  params: {
    actorUserId: string;
    requestId: string;
    applicantUserId: string;
    applicantProfile: JoinRequestApplicantProfile | null;
    applicantPhoneFallback: string | null;
    applicantWechatFallback: string | null;
    options?: ApproveJoinRequestInput;
  },
): Promise<{ boundPersonId: string | null; createdPersonId: string | null }> {
  const mode = params.options?.mode ?? "approve_only";
  if (mode === "approve_only") {
    return { boundPersonId: null, createdPersonId: null };
  }

  const profile = params.applicantProfile;
  const resolvedPhone =
    trimOrNull(profile?.phone) ?? trimOrNull(params.applicantPhoneFallback);
  const resolvedWechat =
    trimOrNull(profile?.wechat) ?? trimOrNull(params.applicantWechatFallback);
  const birth = parseBirthDateFields(profile?.birthDate, profile?.birthYear);
  const birthPlace = buildBirthPlaceStructured(profile?.birthPlace);

  if (mode === "bind_existing") {
    const targetPersonId = params.options?.personId;
    if (!targetPersonId) {
      throw new AppError("VALIDATION", "请选择要绑定的已有族人");
    }

    const [target] = await tx.db
      .select({
        id: person.id,
        isLiving: person.isLiving,
        mergedIntoId: person.mergedIntoId,
      })
      .from(person)
      .where(
        and(eq(person.projectId, tx.projectId), eq(person.id, targetPersonId)),
      )
      .limit(1);

    if (!target || target.mergedIntoId) {
      throw new AppError("NOT_FOUND", "所选族人不存在");
    }
    if (!target.isLiving) {
      throw new AppError("VALIDATION", "仅可绑定在世族人");
    }

    const [existingBind] = await tx.db
      .select({ userId: projectPersonBinding.userId })
      .from(projectPersonBinding)
      .where(
        and(
          eq(projectPersonBinding.projectId, tx.projectId),
          eq(projectPersonBinding.personId, targetPersonId),
        ),
      )
      .limit(1);

    if (existingBind && existingBind.userId !== params.applicantUserId) {
      throw conflict("该族人已绑定其他账号");
    }

    // 覆盖更新申请人提交的非空字段 + 自动补充手机与微信
    const corePatch: Parameters<typeof mergePersonProfileInTx>[2]["corePatch"] =
      {};
    if (profile?.surname) corePatch.surname = profile.surname;
    if (profile?.sex) corePatch.sex = profile.sex;
    if (profile?.generationWord) {
      corePatch.generationWord = profile.generationWord;
    }
    if (birth.year !== null) corePatch.birthYear = birth.year;
    if (profile?.biography) corePatch.biography = profile.biography;

    const attributes: Array<{
      kind: "education_level" | "occupation" | "phone" | "email" | "wechat";
      value: string;
    }> = [];
    if (profile?.education) {
      attributes.push({ kind: "education_level", value: profile.education });
    }
    if (profile?.occupation) {
      attributes.push({ kind: "occupation", value: profile.occupation });
    }
    if (resolvedPhone) {
      attributes.push({ kind: "phone", value: resolvedPhone });
    }
    if (profile?.email) {
      attributes.push({ kind: "email", value: profile.email });
    }
    if (resolvedWechat) {
      attributes.push({ kind: "wechat", value: resolvedWechat });
    }

    if (
      Object.keys(corePatch).length > 0 ||
      profile?.displayName ||
      profile?.alias ||
      profile?.courtesyName ||
      profile?.artName ||
      birth.structuredDate ||
      birthPlace ||
      attributes.length > 0 ||
      profile?.currentResidence
    ) {
      await mergePersonProfileInTx(tx, targetPersonId, {
        corePatch,
        primaryNameValue: profile?.displayName ?? null,
        alias: profile?.alias ?? null,
        courtesyName: profile?.courtesyName ?? null,
        artName: profile?.artName ?? null,
        birthDateStructured: birth.structuredDate,
        birthPlaceStructured: birthPlace,
        attributes,
        currentResidence: profile?.currentResidence ?? null,
      });
    }

    await tx.db
      .insert(projectPersonBinding)
      .values({
        projectId: tx.projectId,
        userId: params.applicantUserId,
        personId: targetPersonId,
        verificationMethod: "direct",
        boundBy: params.actorUserId,
      })
      .onConflictDoUpdate({
        target: [projectPersonBinding.projectId, projectPersonBinding.userId],
        set: {
          personId: targetPersonId,
          verificationMethod: "direct",
          boundBy: params.actorUserId,
          updatedAt: new Date(),
        },
      });

    await recordAuditLog(tx.db, {
      projectId: tx.projectId,
      actorUserId: params.actorUserId,
      action: "person.bind",
      entityType: "person",
      entityId: targetPersonId,
      payload: {
        targetUserId: params.applicantUserId,
        verificationMethod: "direct",
        joinRequestId: params.requestId,
      },
    });

    return { boundPersonId: targetPersonId, createdPersonId: null };
  }

  // mode === "create_person"
  const targetLineageId = params.options?.lineageId;
  if (!targetLineageId) {
    throw new AppError("VALIDATION", "请选择新族人归属的谱系");
  }

  const [lineageRow] = await tx.db
    .select({ id: lineage.id })
    .from(lineage)
    .where(
      and(eq(lineage.projectId, tx.projectId), eq(lineage.id, targetLineageId)),
    )
    .limit(1);
  if (!lineageRow) {
    throw new AppError("NOT_FOUND", "所选谱系不存在");
  }

  const displayName =
    trimOrNull(profile?.displayName) ??
    trimOrNull(params.applicantWechatFallback) ??
    "未命名族人";

  const created = await createPersonWithProfileInTx(tx, {
    lineageId: targetLineageId,
    displayName,
    surname: profile?.surname ?? null,
    sex: profile?.sex ?? "unknown",
    generationWord: profile?.generationWord ?? null,
    isLiving: true,
    birthYear: birth.year,
    biography: profile?.biography ?? null,
    alias: profile?.alias ?? null,
    courtesyName: profile?.courtesyName ?? null,
    artName: profile?.artName ?? null,
    birthDateStructured: birth.structuredDate,
    birthPlaceStructured: birthPlace,
    education: profile?.education ?? null,
    occupation: profile?.occupation ?? null,
    phone: resolvedPhone,
    email: profile?.email ?? null,
    wechat: resolvedWechat,
    currentResidence: profile?.currentResidence ?? null,
  });

  if (params.options?.relativePersonId && params.options?.relativeRole) {
    const relId = params.options.relativePersonId;
    const role = params.options.relativeRole;
    if (role === "father" || role === "mother") {
      await ensureParentRelationInTx(
        tx,
        relId,
        created.id,
        "biological_parent",
        true,
      );
    } else if (role === "spouse") {
      await ensureSpouseRelationInTx(tx, relId, created.id);
    }
  }

  await tx.db
    .insert(projectPersonBinding)
    .values({
      projectId: tx.projectId,
      userId: params.applicantUserId,
      personId: created.id,
      verificationMethod: "direct",
      boundBy: params.actorUserId,
    })
    .onConflictDoUpdate({
      target: [projectPersonBinding.projectId, projectPersonBinding.userId],
      set: {
        personId: created.id,
        verificationMethod: "direct",
        boundBy: params.actorUserId,
        updatedAt: new Date(),
      },
    });

  await recordAuditLog(tx.db, {
    projectId: tx.projectId,
    actorUserId: params.actorUserId,
    action: "person.bind",
    entityType: "person",
    entityId: created.id,
    payload: {
      targetUserId: params.applicantUserId,
      verificationMethod: "direct",
      createdFromJoinRequest: true,
      joinRequestId: params.requestId,
    },
  });

  return { boundPersonId: created.id, createdPersonId: created.id };
}
