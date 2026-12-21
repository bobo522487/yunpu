import { z } from "zod";
import {
  ACCOUNT_PRIVACY_LEVELS,
  INVITE_KINDS,
  INVITE_STATUSES,
  MEMBER_ROLES,
  PROJECT_COLLABORATOR_ROLES,
  PROJECT_INVITE_ROLES,
} from "../enums.ts";

const normalizedEmail = z.string().trim().toLowerCase().pipe(z.email());

const CN_PHONE_RE = /^1[3-9]\d{9}$/;

export const normalizedCnPhone = z
  .string()
  .trim()
  .overwrite((value) => value.replace(/[\s-]/g, "").replace(/^\+?86/, ""))
  .refine((value) => CN_PHONE_RE.test(value), {
    message: "请输入有效的 11 位中国大陆手机号",
  });

const signInIdentifier = z
  .string()
  .trim()
  .min(1, "请输入邮箱或手机号")
  .overwrite((value) => {
    const cleaned = value.replace(/[\s-]/g, "").replace(/^\+?86/, "");
    if (CN_PHONE_RE.test(cleaned)) return cleaned;
    return value.toLowerCase();
  })
  .refine(
    (value) => CN_PHONE_RE.test(value) || z.email().safeParse(value).success,
    { message: "请输入有效的邮箱或 11 位手机号" },
  );

// FR-002：空密码、纯空白密码与少于 8 个字符的密码都必须拒绝，且提示里要说明最低要求。
// 密码本身不做 trim —— 首尾空格是合法字符，只拒绝「整体无实义」的输入。
const password = z
  .string()
  .min(8, "密码至少 8 个字符")
  .max(128, "密码最多 128 个字符")
  .refine((value) => value.trim().length > 0, {
    message: "密码不能为空或全为空白字符，至少 8 个字符",
  });

export const SignUpSchema = z.object({
  email: normalizedEmail,
  password,
  inviteToken: z.string().trim().min(1).optional(),
});
export type SignUpInput = z.infer<typeof SignUpSchema>;

export const SignInSchema = z.object({
  email: signInIdentifier,
  password: z.string().min(1, "请输入密码").max(128),
});
export type SignInInput = z.infer<typeof SignInSchema>;

export const SmsPurposeSchema = z.enum([
  "login",
  "reset_password",
  "bind_phone",
  "bind_person",
  "census_recover",
]);
export type SmsPurpose = z.infer<typeof SmsPurposeSchema>;

export const SendSmsCodeSchema = z.object({
  phone: normalizedCnPhone,
  purpose: SmsPurposeSchema.default("login"),
});
export type SendSmsCodeInput = z.infer<typeof SendSmsCodeSchema>;

export const SmsSignInSchema = z.object({
  phone: normalizedCnPhone,
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "请输入 6 位数字验证码"),
  inviteToken: z.string().trim().min(1).optional(),
});
export type SmsSignInInput = z.infer<typeof SmsSignInSchema>;

export const ResetPasswordBySmsSchema = z.object({
  phone: normalizedCnPhone,
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "请输入 6 位数字验证码"),
  newPassword: password,
});
export type ResetPasswordBySmsInput = z.infer<typeof ResetPasswordBySmsSchema>;

export const CreateWechatQrSchema = z.object({
  inviteToken: z.string().trim().min(1).optional(),
  purpose: z.enum(["login", "bind"]).default("login"),
});
export type CreateWechatQrInput = z.infer<typeof CreateWechatQrSchema>;

export const WechatQrTicketParamsSchema = z.object({
  ticket: z.string().trim().min(8).max(128),
});
export type WechatQrTicketParams = z.infer<typeof WechatQrTicketParamsSchema>;

export const WechatDevActionSchema = z.object({
  ticket: z.string().trim().min(8).max(128),
  action: z.enum(["scan", "confirm"]),
  nickname: z.string().trim().min(1).max(40).optional(),
});
export type WechatDevActionInput = z.infer<typeof WechatDevActionSchema>;

export const WechatCallbackQuerySchema = z.object({
  code: z.string().trim().min(1),
  state: z.string().trim().min(8).max(128),
});
export type WechatCallbackQuery = z.infer<typeof WechatCallbackQuerySchema>;

export const WechatMpScanSchema = z
  .object({
    ticket: z.string().trim().min(6).max(32).optional(),
    shortCode: z
      .string()
      .trim()
      .regex(/^\d{6}$/, "口令需为 6 位数字")
      .optional(),
  })
  .refine((v) => Boolean(v.ticket || v.shortCode), {
    message: "ticket 或 shortCode 至少提供一个",
  });
export type WechatMpScanInput = z.infer<typeof WechatMpScanSchema>;

export const WechatMpConfirmSchema = z
  .object({
    ticket: z.string().trim().min(6).max(32).optional(),
    shortCode: z
      .string()
      .trim()
      .regex(/^\d{6}$/, "口令需为 6 位数字")
      .optional(),
    jsCode: z.string().trim().min(1).max(256),
    nickname: z.string().trim().min(1).max(40).optional(),
  })
  .refine((v) => Boolean(v.ticket || v.shortCode), {
    message: "ticket 或 shortCode 至少提供一个",
  });
export type WechatMpConfirmInput = z.infer<typeof WechatMpConfirmSchema>;

export const WechatMpSessionInputSchema = z.object({
  jsCode: z.string().trim().min(1, "缺少微信登录凭证").max(256),
});
export type WechatMpSessionInput = z.infer<typeof WechatMpSessionInputSchema>;

export const WechatMpLoginInputSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("sms"),
    phone: z
      .string()
      .trim()
      .regex(/^1[3-9]\d{9}$/, "请输入有效的 11 位中国大陆手机号"),
    code: z
      .string()
      .trim()
      .regex(/^\d{6}$/, "请输入 6 位短信验证码"),
    jsCode: z.string().trim().min(1).max(256).optional(),
  }),
  z.object({
    mode: z.literal("password"),
    email: z.string().trim().min(1, "请输入邮箱或手机号").max(160),
    password: z.string().min(1, "请输入密码").max(128),
    jsCode: z.string().trim().min(1).max(256).optional(),
  }),
]);
export type WechatMpLoginInput = z.infer<typeof WechatMpLoginInputSchema>;

export const AcceptInviteSchema = z.object({
  token: z.string().trim().min(1, "邀请 token 不能为空"),
});
export type AcceptInviteInput = z.infer<typeof AcceptInviteSchema>;

export const InvitePreviewQuerySchema = z.object({
  token: z.string().trim().min(1, "邀请 token 不能为空"),
});
export type InvitePreviewQuery = z.infer<typeof InvitePreviewQuerySchema>;

export const SubmitInviteProfileSchema = z.object({
  token: z.string().trim().min(1, "邀请 token 不能为空"),
  profile: z.object({
    displayName: z.string().trim().min(1, "请输入姓名").max(60),
    surname: z.string().trim().max(30).nullable().optional(),
    generationWord: z.string().trim().max(30).nullable().optional(),
    sex: z.enum(["male", "female", "other", "unknown"]).default("unknown"),
    birthYear: z.number().int().min(1850).max(2100).nullable().optional(),
    birthDate: z.string().trim().min(1, "请选择出生日期").max(40),
    birthPlace: z.string().trim().max(200).nullable().optional(),
    alias: z.string().trim().max(60).nullable().optional(),
    courtesyName: z.string().trim().max(60).nullable().optional(),
    artName: z.string().trim().max(60).nullable().optional(),
    education: z.string().trim().max(80).nullable().optional(),
    occupation: z.string().trim().max(120).nullable().optional(),
    currentResidence: z.string().trim().max(200).nullable().optional(),
    phone: z.string().trim().max(32).nullable().optional(),
    email: z.string().trim().max(120).nullable().optional(),
    wechat: z.string().trim().max(80).nullable().optional(),
    biography: z.string().trim().max(2000).nullable().optional(),
  }),
  note: z.string().trim().max(200).nullable().optional(),
});
export type SubmitInviteProfileInput = z.infer<
  typeof SubmitInviteProfileSchema
>;

export const InviteSelfVerifySendSmsSchema = z.object({
  token: z.string().trim().min(1, "邀请 token 不能为空"),
  phone: z.string().trim().min(1, "请输入手机号").max(32),
});
export type InviteSelfVerifySendSmsInput = z.infer<
  typeof InviteSelfVerifySendSmsSchema
>;

export const InviteSelfVerifyConfirmSchema = z.object({
  token: z.string().trim().min(1, "邀请 token 不能为空"),
  phone: z.string().trim().min(1, "请输入手机号").max(32),
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "请输入 6 位数字验证码"),
});
export type InviteSelfVerifyConfirmInput = z.infer<
  typeof InviteSelfVerifyConfirmSchema
>;

export const ApproveJoinRequestSchema = z
  .object({
    mode: z
      .enum(["approve_only", "bind_existing", "create_person"])
      .default("approve_only"),
    personId: z.uuid().optional(),
    lineageId: z.uuid().optional(),
    relativePersonId: z.uuid().optional(),
    relativeRole: z.enum(["father", "mother", "spouse"]).optional(),
  })
  .superRefine((val, ctx) => {
    if (val.mode === "bind_existing" && !val.personId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["personId"],
        message: "请选择要绑定的已有族人",
      });
    }
    if (val.mode === "create_person" && !val.lineageId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["lineageId"],
        message: "请选择新族人归属的谱系",
      });
    }
    if (val.relativePersonId && !val.relativeRole) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["relativeRole"],
        message: "请选择亲属关系",
      });
    }
  });
export type ApproveJoinRequestInput = z.infer<typeof ApproveJoinRequestSchema>;

export const MyInviteParamsSchema = z.object({
  inviteId: z.uuid(),
});
export type MyInviteParams = z.infer<typeof MyInviteParamsSchema>;

export const ProjectMemberParamsSchema = z.object({
  projectId: z.uuid(),
  userId: z.uuid(),
});
export type ProjectMemberParams = z.infer<typeof ProjectMemberParamsSchema>;

export const ProjectInviteParamsSchema = z.object({
  projectId: z.uuid(),
  inviteId: z.uuid(),
});
export type ProjectInviteParams = z.infer<typeof ProjectInviteParamsSchema>;

export const ProjectJoinRequestParamsSchema = z.object({
  projectId: z.uuid(),
  requestId: z.uuid(),
});
export type ProjectJoinRequestParams = z.infer<
  typeof ProjectJoinRequestParamsSchema
>;

export const MediaPathParamsSchema = z.object({
  path: z.string(),
});
export type MediaPathParams = z.infer<typeof MediaPathParamsSchema>;

export const RoleSchema = z.enum(MEMBER_ROLES);
export const ProjectCollaboratorRoleSchema = z.enum(PROJECT_COLLABORATOR_ROLES);
export const ProjectInviteRoleSchema = z.enum(PROJECT_INVITE_ROLES);
export const InviteStatusSchema = z.enum(INVITE_STATUSES);

export const AccountProfileUpdateSchema = z.object({
  sex: z.enum(["male", "female", "other", "unknown"], {
    message: "请选择性别",
  }),
  birthDate: z.string().trim().min(1, "请选择出生日期").max(40),
  birthPlace: z.string().trim().max(200).nullable().optional(),
  alias: z.string().trim().max(60).nullable().optional(),
  education: z.string().trim().max(80).nullable().optional(),
  occupation: z.string().trim().max(120).nullable().optional(),
  phone: z.string().trim().max(32).nullable().optional(),
  email: z.string().trim().max(120).nullable().optional(),
  currentResidence: z.string().trim().max(200).nullable().optional(),
  biography: z.string().trim().max(2000).nullable().optional(),
});
export type AccountProfileUpdateInput = z.infer<
  typeof AccountProfileUpdateSchema
>;

export const UpdateAccountSchema = z.object({
  name: z.string().trim().min(1, "请输入姓名").max(100),
  profile: AccountProfileUpdateSchema.optional(),
});
export type UpdateAccountInput = z.infer<typeof UpdateAccountSchema>;

export const UpdateAccountPrivacySchema = z.object({
  profilePrivacy: z.enum(ACCOUNT_PRIVACY_LEVELS),
});
export type UpdateAccountPrivacyInput = z.infer<
  typeof UpdateAccountPrivacySchema
>;

export const ChangePasswordSchema = z.object({
  currentPassword: z.string().min(1, "请输入当前密码").max(128).optional(),
  newPassword: password,
});

export const BindAccountPhoneSchema = z.object({
  phone: normalizedCnPhone,
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "请输入 6 位数字验证码"),
});
export type BindAccountPhoneInput = z.infer<typeof BindAccountPhoneSchema>;

export const UpdateAccountEmailSchema = z.object({
  email: normalizedEmail,
});
export type UpdateAccountEmailInput = z.infer<typeof UpdateAccountEmailSchema>;

export const BindAccountWechatSchema = z.object({
  ticket: z.string().trim().min(8).max(128),
});
export type BindAccountWechatInput = z.infer<typeof BindAccountWechatSchema>;
export type ChangePasswordInput = z.infer<typeof ChangePasswordSchema>;

export const CreateInviteSchema = z
  .object({
    kind: z.enum(INVITE_KINDS).optional(),
    /** 统一精准输入：支持中国大陆 11 位手机号或邮箱（兼容仅传 email）。 */
    identifier: signInIdentifier.optional(),
    email: normalizedEmail.optional(),
    phone: normalizedCnPhone.optional(),
    role: RoleSchema.optional().meta({ default: "viewer" }),
    /** 链接邀请有效期（小时，默认 168 = 7 天，最大 720 = 30 天）。 */
    expiresInHours: z.coerce.number().int().min(1).max(720).optional(),
    /** 链接邀请最大使用次数；null 表示不限次数，缺省为 1。 */
    maxUses: z.coerce.number().int().min(1).max(1000).nullable().optional(),
    /** 链接邀请是否需要管理员审批后入组（默认 false）。 */
    requireApproval: z.boolean().optional(),
  })
  .refine(
    (value) =>
      value.kind === "link" ||
      Boolean(value.identifier || value.email || value.phone),
    { message: "请输入有效的手机号或邮箱，或选择链接/二维码邀请" },
  );
export type CreateInviteInput = z.infer<typeof CreateInviteSchema>;

export const UpdateMemberRoleSchema = z.object({
  role: RoleSchema,
});
export type UpdateMemberRoleInput = z.infer<typeof UpdateMemberRoleSchema>;

export const UpdateProjectMemberRoleSchema = z.object({
  role: ProjectCollaboratorRoleSchema,
});
export type UpdateProjectMemberRoleInput = z.infer<
  typeof UpdateProjectMemberRoleSchema
>;

export const CreateProjectInviteSchema = z
  .object({
    kind: z.enum(INVITE_KINDS).default("targeted"),
    identifier: z.string().trim().optional(),
    email: normalizedEmail.optional(),
    phone: normalizedCnPhone.optional(),
    role: ProjectInviteRoleSchema.default("viewer"),
    maxUses: z.coerce.number().int().min(1).max(1000).nullable().optional(),
    expiresInHours: z.coerce
      .number()
      .int()
      .min(1)
      .max(24 * 30)
      .optional(),
    requireApproval: z.boolean().default(false),
  })
  .refine(
    (value) =>
      value.kind === "link" ||
      Boolean(value.identifier || value.email || value.phone),
    { message: "请输入有效的手机号或邮箱，或选择链接/二维码邀请" },
  );
export type CreateProjectInviteInput = z.infer<
  typeof CreateProjectInviteSchema
>;

export const TransferOwnerSchema = z.object({
  newOwnerUserId: z.uuid(),
});
export type TransferOwnerInput = z.infer<typeof TransferOwnerSchema>;


export const DelegatedApproveJoinRequestSchema = z.object({
  personId: z.string().uuid(),
});
export type DelegatedApproveJoinRequestInput = z.infer<
  typeof DelegatedApproveJoinRequestSchema
>;
