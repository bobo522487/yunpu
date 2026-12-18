import { z } from "zod";
import {
  API_RELATION_KINDS,
  ARTICLE_CITATION_SOURCE_TYPES,
  ARTICLE_DOC_TYPES,
  ARTICLE_PRIVACIES,
  ARTICLE_STATUSES,
  BOOK_BINDING_STYLES,
  BOOK_BIOGRAPHY_AGE_CONVENTIONS,
  BOOK_BIOGRAPHY_DATE_STYLES,
  BOOK_BIOGRAPHY_FIELDS,
  BOOK_BIOGRAPHY_ITEM_KEYS,
  BOOK_BIOGRAPHY_PLACE_GRANULARITIES,
  BOOK_BIOGRAPHY_SEPARATORS,
  BOOK_BIRTH_DATE_FORMATS,
  BOOK_BORDER_STYLES,
  BOOK_DEATH_DATE_FORMATS,
  BOOK_DENSITIES,
  BOOK_EDITION_PRINT_STATUSES,
  BOOK_EMPTY_BIO_POLICIES,
  BOOK_FISHTAIL_STYLES,
  BOOK_FONT_FAMILIES,
  BOOK_HEADER_STYLES,
  BOOK_LINEAGE_STYLES,
  BOOK_OPEN_DIRECTIONS,
  BOOK_PAGE_NUMBER_STYLES,
  BOOK_PAPER_SIZES,
  BOOK_PHOTO_DISPLAY_MODES,
  BOOK_PUNCTUATION_STYLES,
  BOOK_WRITING_DIRECTIONS,
  COUPLE_EVENT_TYPES,
  DATA_ORIGINS,
  FOLDER_KINDS,
  INVITE_KINDS,
  INVITE_STATUSES,
  LINEAGE_PARENT_RELATION_KINDS,
  MEDIA_LINK_ROLES,
  MEDIA_LINK_TARGET_TYPES,
  MEMBER_ROLES,
  PERSON_ATTRIBUTE_KINDS,
  PERSON_EVENT_TYPES,
  PERSON_NAME_KINDS,
  PERSON_SEXES,
  PROJECT_COLLABORATOR_ROLES,
  PROJECT_INVITE_ROLES,
  PROJECT_STATUSES,
  VISIBILITY_LEVELS,
} from "./enums.ts";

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

export const UpdateAccountSchema = z.object({
  name: z.string().trim().min(1, "显示名不能为空").max(100),
});
export type UpdateAccountInput = z.infer<typeof UpdateAccountSchema>;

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

const optionalNonBlank = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .refine((value) => value.length > 0, { message: "不能为空白" })
    .optional();

export const GenerationWordsSchema = z
  .array(
    z.string().trim().min(1, "字辈不能为空").max(10, "单个字辈最多 10 个字符"),
  )
  .max(200, "字辈最多设置 200 世");

export const CreateProjectSchema = z.object({
  name: z.string().trim().min(1, "项目名不能为空").max(120),
  status: z.enum(PROJECT_STATUSES).optional(),
  surname: optionalNonBlank(50),
  ancestor: optionalNonBlank(120),
  junwang: optionalNonBlank(50),
  hallName: optionalNonBlank(50),
  generationWords: GenerationWordsSchema.optional(),
  originText: z.string().trim().max(200).optional(),
  description: z.string().trim().max(2000).optional(),
  projectLevel: z.coerce.number().int().min(1).max(5).optional(),
  iconKey: optionalNonBlank(255),
});
export type CreateProjectInput = z.infer<typeof CreateProjectSchema>;

export const UpdateProjectSchema = z
  .object({
    name: z.string().trim().min(1, "项目名不能为空").max(120).optional(),
    status: z.enum(PROJECT_STATUSES).optional(),
    surname: optionalNonBlank(50).nullable().optional(),
    ancestor: optionalNonBlank(120).nullable().optional(),
    junwang: optionalNonBlank(50).nullable().optional(),
    hallName: optionalNonBlank(50).nullable().optional(),
    generationWords: GenerationWordsSchema.optional(),
    originText: z.string().trim().max(200).nullable().optional(),
    description: z.string().trim().max(2000).nullable().optional(),
    projectLevel: z.coerce.number().int().min(1).max(5).optional(),
    iconKey: optionalNonBlank(255).nullable().optional(),
    version: z.coerce.number().int().positive(),
  })
  .refine((value) => Object.keys(value).some((key) => key !== "version"), {
    message: "至少提供一个要修改的字段",
  });
export type UpdateProjectInput = z.infer<typeof UpdateProjectSchema>;

export const GenealogyPlaceSchema = z.object({
  schemaVersion: z.literal(1),
  kind: z.enum(["structured", "phrase"]),
  countryCode: z.string().trim().max(16).optional(),
  country: z.string().trim().max(120).optional(),
  provinceCode: z.string().trim().max(32).optional(),
  province: z.string().trim().max(120).optional(),
  cityCode: z.string().trim().max(32).optional(),
  city: z.string().trim().max(120).optional(),
  districtCode: z.string().trim().max(32).optional(),
  district: z.string().trim().max(120).optional(),
  detail: z.string().trim().max(200).optional(),
  originalText: z.string().trim().max(500).nullable().optional(),
});
export type GenealogyPlaceInput = z.infer<typeof GenealogyPlaceSchema>;
export type GenealogyPlace = GenealogyPlaceInput;

export const CalendarTypeSchema = z.enum([
  "gregorian",
  "chinese_lunisolar",
  "regnal",
  "sexagenary",
]);
export type CalendarType = z.infer<typeof CalendarTypeSchema>;

export const DatePrecisionSchema = z.enum(["year", "month", "day"]);
export type DatePrecision = z.infer<typeof DatePrecisionSchema>;

export const DateQualifierSchema = z.enum([
  "exact",
  "about",
  "before",
  "after",
]);
export type DateQualifier = z.infer<typeof DateQualifierSchema>;

export const TimeBranchSchema = z.enum([
  "zi",
  "chou",
  "yin",
  "mao",
  "chen",
  "si",
  "wu",
  "wei",
  "shen",
  "you",
  "xu",
  "hai",
]);
export type TimeBranch = z.infer<typeof TimeBranchSchema>;

export const SexagenaryBasisSchema = z.enum(["lunar_new_year", "lichun"]);
export type SexagenaryBasis = z.infer<typeof SexagenaryBasisSchema>;

export const CalendarBasisSchema = z.enum([
  "gregorian",
  "julian",
  "julian_gregorian_hybrid",
  "historical_chinese",
]);
export type CalendarBasis = z.infer<typeof CalendarBasisSchema>;

export const GregorianPartsSchema = z
  .object({
    year: z.number().int().min(-5000).max(9999),
    month: z.number().int().min(1).max(12).nullable().optional(),
    day: z.number().int().min(1).max(31).nullable().optional(),
  })
  .strict();
export type GregorianParts = z.infer<typeof GregorianPartsSchema>;

export const LunarPartsSchema = z
  .object({
    year: z.number().int().min(-5000).max(9999),
    month: z.number().int().min(1).max(12).nullable().optional(),
    isLeapMonth: z.boolean().optional(),
    day: z.number().int().min(1).max(30).nullable().optional(),
  })
  .strict();
export type LunarParts = z.infer<typeof LunarPartsSchema>;

/** 历史年号独立定义月日结构，避免混同现代农历置闰规则。 */
export const RegnalPartsSchema = z
  .object({
    dynastyId: z.string().max(64).optional(),
    eraId: z.string().max(64).optional(),
    eraName: z.string().min(1).max(64),
    yearInEra: z.number().int().min(1).max(200),
    month: z.number().int().min(1).max(12).nullable().optional(),
    isLeapMonth: z.boolean().optional(),
    day: z.number().int().min(1).max(31).nullable().optional(),
  })
  .strict();
export type RegnalParts = z.infer<typeof RegnalPartsSchema>;

export const SexagenaryPartsSchema = z
  .object({
    cycleYear: z.string().min(1).max(16),
    cycleIndex: z.number().int().min(0).max(59),
    basis: SexagenaryBasisSchema,
  })
  .strict();
export type SexagenaryParts = z.infer<typeof SexagenaryPartsSchema>;

export const CalendarDatePointSchema = z.discriminatedUnion("calendar", [
  z.object({
    calendar: z.literal("gregorian"),
    precision: DatePrecisionSchema,
    parts: GregorianPartsSchema,
  }),
  z.object({
    calendar: z.literal("chinese_lunisolar"),
    precision: DatePrecisionSchema,
    parts: LunarPartsSchema,
  }),
  z.object({
    calendar: z.literal("regnal"),
    precision: DatePrecisionSchema,
    parts: RegnalPartsSchema,
  }),
  z.object({
    calendar: z.literal("sexagenary"),
    precision: z.literal("year"),
    parts: SexagenaryPartsSchema,
  }),
]);
export type CalendarDatePoint = z.infer<typeof CalendarDatePointSchema>;

export const DateTimeValueSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("traditional_hour"),
    branch: TimeBranchSchema,
    subPeriod: z.enum(["early", "late"]).optional(),
  }),
  z.object({
    type: z.literal("clock"),
    hour: z.number().int().min(0).max(23),
    minute: z.number().int().min(0).max(59),
  }),
]);
export type DateTimeValue = z.infer<typeof DateTimeValueSchema>;

export const NormalizedDateSchema = z.object({
  status: z.enum(["exact", "period", "ambiguous", "unsupported"]),
  calendarBasis: CalendarBasisSchema.optional(),
  start: z.string().max(32).nullable().optional(),
  end: z.string().max(32).nullable().optional(),
  engine: z.string().max(64).optional(),
  engineVersion: z.string().max(64).optional(),
  note: z.string().max(500).optional(),
});
export type NormalizedDate = z.infer<typeof NormalizedDateSchema>;

const singleDateTailShape = {
  schemaVersion: z.literal(1),
  kind: z.literal("date"),
  qualifier: DateQualifierSchema,
  time: DateTimeValueSchema.nullable().optional(),
  originalText: z.string().max(500).nullable().optional(),
  normalized: NormalizedDateSchema.nullable().optional(),
};

const GenealogySingleDateSchema = z.discriminatedUnion("calendar", [
  z.object({
    ...singleDateTailShape,
    calendar: z.literal("gregorian"),
    precision: DatePrecisionSchema,
    parts: GregorianPartsSchema,
  }),
  z.object({
    ...singleDateTailShape,
    calendar: z.literal("chinese_lunisolar"),
    precision: DatePrecisionSchema,
    parts: LunarPartsSchema,
  }),
  z.object({
    ...singleDateTailShape,
    calendar: z.literal("regnal"),
    precision: DatePrecisionSchema,
    parts: RegnalPartsSchema,
  }),
  z.object({
    ...singleDateTailShape,
    calendar: z.literal("sexagenary"),
    precision: z.literal("year"),
    parts: SexagenaryPartsSchema,
  }),
]);

export const GenealogyDateSchema = z.union([
  GenealogySingleDateSchema,
  z.object({
    schemaVersion: z.literal(1),
    kind: z.literal("range"),
    start: CalendarDatePointSchema,
    end: CalendarDatePointSchema,
    time: DateTimeValueSchema.nullable().optional(),
    originalText: z.string().max(500).nullable().optional(),
  }),
  z.object({
    schemaVersion: z.literal(1),
    kind: z.literal("phrase"),
    originalText: z.string().trim().min(1).max(500),
    calendarHint: CalendarTypeSchema.nullable().optional(),
    time: DateTimeValueSchema.nullable().optional(),
  }),
]);
export type GenealogyDateInput = z.infer<typeof GenealogyDateSchema>;
export type GenealogyDate = GenealogyDateInput;

export const CreateFolderSchema = z.object({
  name: z.string().trim().min(1, "分组名不能为空").max(120),
  kind: z.enum(FOLDER_KINDS),
  seq: z.coerce.number().int().min(0).optional(),
});
export type CreateFolderInput = z.infer<typeof CreateFolderSchema>;

export const ListFoldersQuerySchema = z.object({
  kind: z.enum(FOLDER_KINDS).optional(),
});
export type ListFoldersQueryInput = z.infer<typeof ListFoldersQuerySchema>;

export const UpdateFolderSchema = z
  .object({
    name: z.string().trim().min(1, "分组名不能为空").max(120).optional(),
    seq: z.coerce.number().int().min(0).optional(),
  })
  .refine((value) => value.name !== undefined || value.seq !== undefined, {
    message: "至少提供一个要修改的字段",
  });
export type UpdateFolderInput = z.infer<typeof UpdateFolderSchema>;

export const CreateLineageSchema = z.object({
  name: z.string().trim().min(1, "谱系名称不能为空").max(120),
  folderId: z.uuid().nullable().optional(),
  surname: optionalNonBlank(50),
  hallName: optionalNonBlank(50),
  progenitor: optionalNonBlank(120),
  startGeneration: z.coerce
    .number()
    .int()
    .min(1, "起始世代须为正整数")
    .max(999, "起始世代不能超过 999")
    .optional(),
  region: GenealogyPlaceSchema.nullable().optional(),
  seq: z.coerce.number().int().min(0).optional(),
});
export type CreateLineageInput = z.infer<typeof CreateLineageSchema>;

export const UpdateLineageSchema = z
  .object({
    name: z.string().trim().min(1, "谱系名称不能为空").max(120).optional(),
    folderId: z.uuid().nullable().optional(),
    surname: optionalNonBlank(50).nullable().optional(),
    hallName: optionalNonBlank(50).nullable().optional(),
    progenitor: optionalNonBlank(120).nullable().optional(),
    startGeneration: z.coerce
      .number()
      .int()
      .min(1, "起始世代须为正整数")
      .max(999, "起始世代不能超过 999")
      .optional(),
    region: GenealogyPlaceSchema.nullable().optional(),
    seq: z.coerce.number().int().min(0).optional(),
    version: z.coerce.number().int().positive(),
  })
  .refine((value) => Object.keys(value).some((key) => key !== "version"), {
    message: "至少提供一个要修改的字段",
  });
export type UpdateLineageInput = z.infer<typeof UpdateLineageSchema>;

export const CreatePersonSchema = z
  .object({
    lineageId: z.uuid().optional(),
    displayName: z.string().trim().min(1, "显示名不能为空").max(120),
    sex: z.enum(PERSON_SEXES).optional(),
    surname: optionalNonBlank(50),
    birthYear: z.coerce.number().int().min(-5000).max(9999).optional(),
    deathYear: z.coerce.number().int().min(-5000).max(9999).optional(),
    isLiving: z.boolean().optional(),
    generationWord: optionalNonBlank(20),
    relationTitle: optionalNonBlank(50),
    biography: z.string().trim().max(20000).optional(),
    notes: z.string().trim().max(10000).optional(),
  })
  .strict();
export type CreatePersonInput = z.infer<typeof CreatePersonSchema>;

export const PersonScalarPatchSchema = z
  .object({
    sex: z.enum(PERSON_SEXES).optional(),
    surname: optionalNonBlank(50).nullable().optional(),
    birthYear: z.coerce
      .number()
      .int()
      .min(-5000)
      .max(9999)
      .nullable()
      .optional(),
    deathYear: z.coerce
      .number()
      .int()
      .min(-5000)
      .max(9999)
      .nullable()
      .optional(),
    isLiving: z.boolean().optional(),
    generationWord: optionalNonBlank(20).nullable().optional(),
    relationTitle: optionalNonBlank(50).nullable().optional(),
    biography: z.string().trim().max(20000).nullable().optional(),
    biographyManual: z.boolean().optional(),
    notes: z.string().trim().max(10000).nullable().optional(),
    extras: z.record(z.string(), z.unknown()).nullable().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "至少提供一个要修改的字段",
  });
export type PersonScalarPatchInput = z.infer<typeof PersonScalarPatchSchema>;

export const CreatePersonNameSchema = z.object({
  kind: z.enum(PERSON_NAME_KINDS),
  value: z.string().trim().min(1, "名号不能为空").max(120),
  surname: optionalNonBlank(50),
  label: optionalNonBlank(50),
  isPrimary: z.boolean().optional(),
});
export type CreatePersonNameInput = z.infer<typeof CreatePersonNameSchema>;

const personNameUpdateShape = {
  kind: z.enum(PERSON_NAME_KINDS).optional(),
  value: z.string().trim().min(1, "名号不能为空").max(120).optional(),
  surname: optionalNonBlank(50).nullable().optional(),
  label: optionalNonBlank(50).nullable().optional(),
  isPrimary: z.boolean().optional(),
};

export const UpdatePersonNameSchema = z
  .object(personNameUpdateShape)
  .refine((value) => Object.keys(value).length > 0, {
    message: "至少提供一个要修改的字段",
  });
export type UpdatePersonNameInput = z.infer<typeof UpdatePersonNameSchema>;

export const PersonAggregateNameUpdateSchema = z
  .object({
    id: z.uuid(),
    ...personNameUpdateShape,
  })
  .refine((value) => Object.keys(value).some((key) => key !== "id"), {
    message: "至少提供一个要修改的字段",
  });
export type PersonAggregateNameUpdateInput = z.infer<
  typeof PersonAggregateNameUpdateSchema
>;

export const CreateRelationSchema = z
  .object({
    fromPersonId: z.uuid(),
    toPersonId: z.uuid(),
    kind: z.enum(API_RELATION_KINDS),
    fromRoleLabel: optionalNonBlank(50),
    toRoleLabel: optionalNonBlank(50),
    sortOrder: z.coerce.number().int().min(0).optional(),
    isPrimary: z.boolean().optional(),
    note: z.string().trim().max(1000).optional(),
  })
  .strict()
  .refine((value) => value.fromPersonId !== value.toPersonId, {
    message: "关系两端不能是同一人",
    path: ["toPersonId"],
  })
  .refine(
    (value) =>
      !value.isPrimary ||
      (LINEAGE_PARENT_RELATION_KINDS as readonly string[]).includes(value.kind),
    {
      message: "仅血缘/收养/过继亲子关系可设为主脉边",
      path: ["isPrimary"],
    },
  );
export type CreateRelationInput = z.infer<typeof CreateRelationSchema>;

const relationUpdateShape = {
  kind: z.enum(API_RELATION_KINDS).optional(),
  fromRoleLabel: optionalNonBlank(50).nullable().optional(),
  toRoleLabel: optionalNonBlank(50).nullable().optional(),
  sortOrder: z.coerce.number().int().min(0).nullable().optional(),
  isPrimary: z.boolean().optional(),
  note: z.string().trim().max(1000).nullable().optional(),
};

export const UpdateRelationSchema = z
  .object(relationUpdateShape)
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "至少提供一个要修改的字段",
  });
export type UpdateRelationInput = z.infer<typeof UpdateRelationSchema>;

export const ReorderPersonChildrenSchema = z
  .object({
    childIds: z.array(z.uuid()).min(2, "至少需要两位儿女才能调整排行"),
  })
  .strict();
export type ReorderPersonChildrenInput = z.infer<
  typeof ReorderPersonChildrenSchema
>;

export const PersonAggregateRelationUpdateSchema = z
  .object({
    id: z.uuid(),
    ...relationUpdateShape,
  })
  .strict()
  .refine((value) => Object.keys(value).some((key) => key !== "id"), {
    message: "至少提供一个要修改的字段",
  });
export type PersonAggregateRelationUpdateInput = z.infer<
  typeof PersonAggregateRelationUpdateSchema
>;

const isoDateOnly = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "排序日期格式须为 YYYY-MM-DD");

export const PersonEventMetadataSchema = z
  .object({
    /** GEDCOM 7.0 2 AGE（如 "58y" 或数值享年），替代历史 _YUNPU_DEATH_AGE */
    age: z
      .union([
        z.string().trim().max(64),
        z.coerce.number().int().min(0).max(200),
      ])
      .optional(),
    /** 向后兼容旧版 manualAge 字段 */
    manualAge: z.coerce.number().int().min(0).max(200).optional(),
    /** GEDCOM 7.0 2 CAUS */
    cause: z.string().trim().max(500).optional(),
    /** GEDCOM 7.0 2 AGNC（经办机构/学校/单位/官署） */
    agency: z.string().trim().max(200).optional(),
  })
  .strict();
export type PersonEventMetadataInput = z.infer<
  typeof PersonEventMetadataSchema
>;

export const CropRectSchema = z
  .object({
    x: z.number().min(0).max(1),
    y: z.number().min(0).max(1),
    w: z.number().gt(0).max(1),
    h: z.number().gt(0).max(1),
  })
  .strict();
export type CropRectInput = z.infer<typeof CropRectSchema>;

export const CreatePersonAttributeSchema = z
  .object({
    kind: z.enum(PERSON_ATTRIBUTE_KINDS),
    label: z.string().trim().max(80).optional(),
    value: z.string().trim().min(1, "属性值不能为空").max(500),
    visibility: z.enum(VISIBILITY_LEVELS).optional(),
    origin: z.enum(DATA_ORIGINS).optional(),
    validPeriod: GenealogyDateSchema.nullable().optional(),
    metadata: z.record(z.string(), z.unknown()).nullable().optional(),
    sortOrder: z.coerce.number().int().min(0).optional(),
  })
  .refine(
    (v) => v.kind !== "custom" || Boolean(v.label && v.label.trim().length > 0),
    { message: "自定义属性必须填写属性名称 label", path: ["label"] },
  );
export type CreatePersonAttributeInput = z.infer<
  typeof CreatePersonAttributeSchema
>;

export const UpdatePersonAttributeSchema = z
  .object({
    label: z.string().trim().max(80).nullable().optional(),
    value: z.string().trim().min(1).max(500).optional(),
    visibility: z.enum(VISIBILITY_LEVELS).optional(),
    validPeriod: GenealogyDateSchema.nullable().optional(),
    metadata: z.record(z.string(), z.unknown()).nullable().optional(),
    sortOrder: z.coerce.number().int().min(0).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "至少提供一个要修改的字段",
  });
export type UpdatePersonAttributeInput = z.infer<
  typeof UpdatePersonAttributeSchema
>;

export const PersonAggregateAttributeUpdateSchema = z
  .object({
    id: z.uuid(),
    label: z.string().trim().max(80).nullable().optional(),
    value: z.string().trim().min(1).max(500).optional(),
    visibility: z.enum(VISIBILITY_LEVELS).optional(),
    validPeriod: GenealogyDateSchema.nullable().optional(),
    metadata: z.record(z.string(), z.unknown()).nullable().optional(),
    sortOrder: z.coerce.number().int().min(0).optional(),
  })
  .refine((value) => Object.keys(value).some((key) => key !== "id"), {
    message: "至少提供一个要修改的字段",
  });
export type PersonAggregateAttributeUpdateInput = z.infer<
  typeof PersonAggregateAttributeUpdateSchema
>;

export const CreateMediaLinkSchema = z
  .object({
    assetId: z.uuid(),
    targetType: z.enum(MEDIA_LINK_TARGET_TYPES),
    targetId: z.uuid(),
    role: z.enum(MEDIA_LINK_ROLES).optional(),
    cropRect: CropRectSchema.nullable().optional(),
    sortOrder: z.coerce.number().int().min(0).optional(),
  })
  .strict();
export type CreateMediaLinkInput = z.infer<typeof CreateMediaLinkSchema>;

const createPersonEventShape = {
  type: z.enum(PERSON_EVENT_TYPES),
  subType: z.string().trim().max(120).nullable().optional(),
  relationId: z.uuid().nullable().optional(),
  structuredDate: GenealogyDateSchema.nullable().optional(),
  sortDate: isoDateOnly.nullable().optional(),
  structuredPlace: GenealogyPlaceSchema.nullable().optional(),
  description: z.string().trim().max(5000).optional(),
  metadata: PersonEventMetadataSchema.nullable().optional(),
  visibility: z.enum(VISIBILITY_LEVELS).optional(),
  origin: z.enum(DATA_ORIGINS).optional(),
  extras: z.record(z.string(), z.unknown()).nullable().optional(),
  sortOrder: z.coerce.number().int().min(0).optional(),
};

export const CreatePersonEventSchema = z.object(createPersonEventShape).refine(
  (value) => {
    const isCouple = (COUPLE_EVENT_TYPES as readonly string[]).includes(
      value.type,
    );
    return isCouple ? Boolean(value.relationId) : !value.relationId;
  },
  {
    message:
      "订婚/结婚/离婚/婚姻无效事件必须绑定配偶关系 relationId，其余事件不得绑定 relationId",
    path: ["relationId"],
  },
);
export type CreatePersonEventInput = z.infer<typeof CreatePersonEventSchema>;

/**
 * Events nested in POST /relatives. Couple events may omit `relationId` here:
 * the service binds them to the spouse relation created in the same transaction.
 */
export const CreateRelativeEventSchema = z.object(createPersonEventShape);
export type CreateRelativeEventInput = z.infer<
  typeof CreateRelativeEventSchema
>;

const personEventUpdateShape = {
  type: z.enum(PERSON_EVENT_TYPES).optional(),
  subType: z.string().trim().max(120).nullable().optional(),
  relationId: z.uuid().nullable().optional(),
  structuredDate: GenealogyDateSchema.nullable().optional(),
  sortDate: isoDateOnly.nullable().optional(),
  structuredPlace: GenealogyPlaceSchema.nullable().optional(),
  description: z.string().trim().max(5000).nullable().optional(),
  metadata: PersonEventMetadataSchema.nullable().optional(),
  visibility: z.enum(VISIBILITY_LEVELS).optional(),
  origin: z.enum(DATA_ORIGINS).optional(),
  extras: z.record(z.string(), z.unknown()).nullable().optional(),
  sortOrder: z.coerce.number().int().min(0).optional(),
};

export const UpdatePersonEventSchema = z
  .object(personEventUpdateShape)
  .refine((value) => Object.keys(value).length > 0, {
    message: "至少提供一个要修改的字段",
  });
export type UpdatePersonEventInput = z.infer<typeof UpdatePersonEventSchema>;

export const PersonAggregateEventUpdateSchema = z
  .object({
    id: z.uuid(),
    ...personEventUpdateShape,
  })
  .refine((value) => Object.keys(value).some((key) => key !== "id"), {
    message: "至少提供一个要修改的字段",
  });
export type PersonAggregateEventUpdateInput = z.infer<
  typeof PersonAggregateEventUpdateSchema
>;

const hasAggregateOps = (group?: {
  create?: unknown[];
  update?: unknown[];
  deleteIds?: unknown[];
}) =>
  Boolean(
    group &&
      ((group.create?.length ?? 0) > 0 ||
        (group.update?.length ?? 0) > 0 ||
        (group.deleteIds?.length ?? 0) > 0),
  );

export const UpdatePersonAggregateSchema = z
  .object({
    version: z.coerce.number().int().positive(),
    person: PersonScalarPatchSchema.optional(),
    names: z
      .object({
        create: z.array(CreatePersonNameSchema).optional(),
        update: z.array(PersonAggregateNameUpdateSchema).optional(),
        deleteIds: z.array(z.uuid()).optional(),
      })
      .strict()
      .optional(),
    relations: z
      .object({
        create: z.array(CreateRelationSchema).optional(),
        update: z.array(PersonAggregateRelationUpdateSchema).optional(),
        deleteIds: z.array(z.uuid()).optional(),
      })
      .strict()
      .optional(),
    events: z
      .object({
        create: z.array(CreatePersonEventSchema).optional(),
        update: z.array(PersonAggregateEventUpdateSchema).optional(),
        deleteIds: z.array(z.uuid()).optional(),
      })
      .strict()
      .optional(),
    attributes: z
      .object({
        create: z.array(CreatePersonAttributeSchema).optional(),
        update: z.array(PersonAggregateAttributeUpdateSchema).optional(),
        deleteIds: z.array(z.uuid()).optional(),
      })
      .strict()
      .optional(),
  })
  .strict()
  .refine(
    (value) =>
      value.person !== undefined ||
      hasAggregateOps(value.names) ||
      hasAggregateOps(value.relations) ||
      hasAggregateOps(value.events) ||
      hasAggregateOps(value.attributes),
    {
      message: "至少提供一个要修改的字段或子项操作",
    },
  );
export type UpdatePersonAggregateInput = z.infer<
  typeof UpdatePersonAggregateSchema
>;

export const CreateRelativeRelationSchema = z.object({
  otherPersonId: z.uuid().optional(),
  direction: z.enum(["new_to_other", "other_to_new"]),
  kind: z.enum(API_RELATION_KINDS),
  fromRoleLabel: optionalNonBlank(50),
  toRoleLabel: optionalNonBlank(50),
  sortOrder: z.coerce.number().int().min(0).optional(),
  note: z.string().trim().max(1000).optional(),
});
export type CreateRelativeRelationInput = z.infer<
  typeof CreateRelativeRelationSchema
>;

export const CreateRelativeSchema = z.object({
  anchorPersonId: z.uuid(),
  person: CreatePersonSchema,
  names: z.array(CreatePersonNameSchema).optional(),
  events: z.array(CreateRelativeEventSchema).optional(),
  relations: z
    .array(CreateRelativeRelationSchema)
    .min(1, "至少提供一条关联关系"),
  anchorEvents: z.array(CreateRelativeEventSchema).optional(),
  companion: z
    .object({
      person: CreatePersonSchema,
      spouseRelation: z
        .object({
          fromRoleLabel: optionalNonBlank(50),
          toRoleLabel: optionalNonBlank(50),
          sortOrder: z.coerce.number().int().min(0).optional(),
        })
        .optional(),
      childRelation: z.object({
        kind: z.enum(API_RELATION_KINDS),
        toRoleLabel: optionalNonBlank(50),
      }),
    })
    .optional(),
});
export type CreateRelativeInput = z.infer<typeof CreateRelativeSchema>;

export const SubgraphQuerySchema = z
  .object({
    rootPersonId: z.uuid().optional(),
    lineageId: z.uuid().optional(),
    mode: z.enum(["window", "wufu"]).optional(),
    upDepth: z.coerce.number().int().min(0).max(10).optional(),
    downDepth: z.coerce.number().int().min(0).max(20).optional(),
    limit: z.coerce.number().int().min(1).max(1000).optional(),
  })
  .refine((v) => Boolean(v.rootPersonId || v.lineageId), {
    message: "rootPersonId 或 lineageId 至少提供一项",
  });
export type SubgraphQueryInput = z.infer<typeof SubgraphQuerySchema>;

export const ProjectIdParamsSchema = z.object({
  projectId: z.uuid(),
});

export const FolderIdParamsSchema = z.object({
  projectId: z.uuid(),
  folderId: z.uuid(),
});

export const LineageIdParamsSchema = z.object({
  projectId: z.uuid(),
  lineageId: z.uuid(),
});

export const ProjectMediaParamsSchema = z.object({
  projectId: z.uuid(),
  fileName: z
    .string()
    .regex(/^[0-9a-f-]{36}\.(png|jpg|jpeg|webp|gif)$/, "媒体文件名不合法"),
});

export const PersonIdParamsSchema = z.object({
  projectId: z.uuid(),
  personId: z.uuid(),
});

export const PersonNameIdParamsSchema = z.object({
  projectId: z.uuid(),
  personId: z.uuid(),
  nameId: z.uuid(),
});

export const PersonEventIdParamsSchema = z.object({
  projectId: z.uuid(),
  personId: z.uuid(),
  eventId: z.uuid(),
});

export const RelationIdParamsSchema = z.object({
  projectId: z.uuid(),
  relationId: z.uuid(),
});

export const PersonAttributeIdParamsSchema = z.object({
  projectId: z.uuid(),
  personId: z.uuid(),
  attributeId: z.uuid(),
});

export const MediaLinkIdParamsSchema = z.object({
  projectId: z.uuid(),
  linkId: z.uuid(),
});

export const PageQuerySchema = z.object({
  cursor: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
});

export const ListPersonsQuerySchema = PageQuerySchema.extend({
  lineageId: z.uuid().optional(),
  q: optionalNonBlank(100),
});

export const ListProjectsQuerySchema = PageQuerySchema.extend({
  sort: z.literal("recent").optional(),
});

// ---- Article & ArticleRevision ----

export const ArticleCitationSchema = z.object({
  id: z.string().trim().min(1).max(120),
  label: z.string().max(240),
  sourceType: z.enum(ARTICLE_CITATION_SOURCE_TYPES),
  detail: z.string().max(2000).optional(),
  mediaAssetId: z.string().max(255).optional(),
});
export type ArticleCitationInput = z.infer<typeof ArticleCitationSchema>;

export const ArticleContentJsonSchema = z
  .object({
    type: z.string().min(1),
  })
  .passthrough();
export type ArticleContentJson = z.infer<typeof ArticleContentJsonSchema>;

export const CreateArticleSchema = z.object({
  folderId: z.uuid().nullable().optional(),
  seq: z.coerce.number().int().min(0).optional(),
  title: z.string().trim().min(1, "谱文标题不能为空").max(200),
  subtitle: z.string().trim().max(300).optional(),
  author: z.string().trim().max(120).optional(),
  docType: z.enum(ARTICLE_DOC_TYPES).optional(),
  status: z.enum(ARTICLE_STATUSES).optional(),
  privacy: z.enum(ARTICLE_PRIVACIES).optional(),
  contentJson: ArticleContentJsonSchema.optional(),
  citations: z.array(ArticleCitationSchema).optional(),
  wordCount: z.coerce.number().int().min(0).optional(),
});
export type CreateArticleInput = z.infer<typeof CreateArticleSchema>;

export const UpdateArticleSchema = z
  .object({
    version: z.coerce.number().int().positive(),
    folderId: z.uuid().nullable().optional(),
    seq: z.coerce.number().int().min(0).optional(),
    title: z.string().trim().min(1, "谱文标题不能为空").max(200).optional(),
    subtitle: z.string().trim().max(300).optional(),
    author: z.string().trim().max(120).optional(),
    docType: z.enum(ARTICLE_DOC_TYPES).optional(),
    status: z.enum(ARTICLE_STATUSES).optional(),
    privacy: z.enum(ARTICLE_PRIVACIES).optional(),
    contentJson: ArticleContentJsonSchema.optional(),
    citations: z.array(ArticleCitationSchema).optional(),
    wordCount: z.coerce.number().int().min(0).optional(),
  })
  .refine((value) => Object.keys(value).some((key) => key !== "version"), {
    message: "至少提供一个要修改的字段",
  });
export type UpdateArticleInput = z.infer<typeof UpdateArticleSchema>;

export const CreateArticleRevisionSchema = z.object({
  summary: z.string().trim().max(300).optional(),
  authorName: z.string().trim().max(120).optional(),
});
export type CreateArticleRevisionInput = z.infer<
  typeof CreateArticleRevisionSchema
>;

export const RestoreArticleRevisionSchema = z.object({
  version: z.coerce.number().int().positive(),
  authorName: z.string().trim().max(120).optional(),
});
export type RestoreArticleRevisionInput = z.infer<
  typeof RestoreArticleRevisionSchema
>;

export const ListArticlesQuerySchema = z.object({
  personId: z.uuid().optional(),
  lineageId: z.uuid().optional(),
});
export type ListArticlesQuery = z.infer<typeof ListArticlesQuerySchema>;

export const ArticleIdParamsSchema = z.object({
  projectId: z.uuid(),
  articleId: z.uuid(),
});

export const ArticleRevisionIdParamsSchema = z.object({
  projectId: z.uuid(),
  articleId: z.uuid(),
  revisionId: z.uuid(),
});

// ---- Book & BookEdition ----

export const LineageSubTableConfigSchema = z.object({
  enabled: z.boolean(),
  inToc: z.boolean(),
  tocTitle: z.string().max(120),
});
export type LineageSubTableConfig = z.infer<typeof LineageSubTableConfigSchema>;

export const CatalogArticleNodeSchema = z.object({
  id: z.string().min(1).max(120),
  nodeType: z.literal("article"),
  sourceArticleId: z.string().max(120),
  sourceTitle: z.string().max(300),
  displayTitle: z.string().max(300),
  templateId: z.string().max(120).optional(),
  inToc: z.boolean().optional(),
  pageBreakBefore: z.boolean().optional(),
});
export type CatalogArticleNode = z.infer<typeof CatalogArticleNodeSchema>;

export const SYSTEM_BOOK_NODE_KINDS = ["zibei", "title_page"] as const;
export type SystemBookNodeKind = (typeof SYSTEM_BOOK_NODE_KINDS)[number];

export const CatalogSystemNodeSchema = z.object({
  id: z.string().min(1).max(120),
  nodeType: z.literal("system"),
  kind: z.enum(SYSTEM_BOOK_NODE_KINDS),
  displayTitle: z.string().min(1).max(300),
  inToc: z.boolean().optional(),
  pageBreakBefore: z.boolean().optional(),
});
export type CatalogSystemNode = z.infer<typeof CatalogSystemNodeSchema>;

export const CatalogLineageNodeSchema = z.object({
  id: z.string().min(1).max(120),
  nodeType: z.literal("lineage"),
  totalTitle: z.string().max(300),
  eyebrowTitle: z.string().max(300),
  chartId: z.string().min(1).max(120),
  chartName: z.string().max(200),
  startMemberId: z.string().min(1).max(120),
  startMemberName: z.string().max(200),
  descendantScope: z.enum(["all", "member", "member_inclusive", "generations"]),
  endMemberId: z.string().max(120).optional(),
  endMemberName: z.string().max(200).optional(),
  maxGenerations: z.coerce.number().int().min(1).max(100).optional(),
  indexConfig: LineageSubTableConfigSchema,
  diaoxianConfig: LineageSubTableConfigSchema,
  shixiConfig: LineageSubTableConfigSchema,
});
export type CatalogLineageNode = z.infer<typeof CatalogLineageNodeSchema>;
export type DescendantScope = CatalogLineageNode["descendantScope"];

export const CatalogLeafNodeSchema = z.discriminatedUnion("nodeType", [
  CatalogArticleNodeSchema,
  CatalogLineageNodeSchema,
  CatalogSystemNodeSchema,
]);
export type CatalogLeafNode = z.infer<typeof CatalogLeafNodeSchema>;

export const CatalogChapterNodeSchema = z.object({
  id: z.string().min(1).max(120),
  nodeType: z.literal("chapter"),
  title: z.string().min(1).max(200),
  collapsed: z.boolean().optional(),
  inToc: z.boolean().optional(),
  pageBreakBefore: z.boolean().optional(),
  children: z.array(CatalogLeafNodeSchema),
});
export type CatalogChapterNode = z.infer<typeof CatalogChapterNodeSchema>;

export const CatalogNodeSchema = z.discriminatedUnion("nodeType", [
  CatalogChapterNodeSchema,
  CatalogArticleNodeSchema,
  CatalogLineageNodeSchema,
  CatalogSystemNodeSchema,
]);
export type CatalogNode = z.infer<typeof CatalogNodeSchema>;

export const CatalogSectionStateSchema = z.object({
  code: z.enum(["preface", "body", "lineage", "appendix"]),
  label: z.string().max(60),
  hint: z.string().max(200),
  collapsed: z.boolean(),
  items: z.array(CatalogNodeSchema),
});
export type CatalogSectionState = z.infer<typeof CatalogSectionStateSchema>;
export type CatalogSectionCode = CatalogSectionState["code"];

export const CatalogVolumeSchema = z.object({
  id: z.string().min(1).max(80),
  title: z.string().trim().min(1).max(80),
  collapsed: z.boolean(),
  items: z.array(CatalogNodeSchema),
});
export type CatalogVolume = z.infer<typeof CatalogVolumeSchema>;

export const BookSectionsSchema = z.object({
  preface: CatalogSectionStateSchema,
  body: CatalogSectionStateSchema,
  lineage: CatalogSectionStateSchema,
  appendix: CatalogSectionStateSchema,
  /** 自定义有序分卷列表（ADR-0106）；存在时作为目录唯一真相源，缺省时由读路径从四段旧结构无损迁移。 */
  volumes: z.array(CatalogVolumeSchema).max(60).optional(),
});
export type BookSectionsInput = z.infer<typeof BookSectionsSchema>;

export const BOOK_FRONT_MATTER_STYLES = [
  "pine_gold",
  "indigo_gold",
  "ochre_ivory",
  "cinnabar_gold",
  "traditional",
  "song_landscape",
  "palace_dragon",
  "modern",
] as const;
export const BookFrontMatterStyleSchema = z.enum(BOOK_FRONT_MATTER_STYLES);
export type BookFrontMatterStyle = z.infer<typeof BookFrontMatterStyleSchema>;

export const FRONT_MATTER_FONT_FAMILIES = [
  "qijic",
  "song",
  "kai",
  "fangsong",
  "mashanzheng",
  "hei",
] as const;
export const FrontMatterFontFamilySchema = z.enum(FRONT_MATTER_FONT_FAMILIES);
export type FrontMatterFontFamily = z.infer<typeof FrontMatterFontFamilySchema>;

export const FrontMatterFieldTypographySchema = z.object({
  fontFamily: FrontMatterFontFamilySchema.optional(),
  fontSize: z.coerce.number().min(8).max(72).optional(),
  letterSpacing: z.coerce.number().min(-4).max(40).optional(),
});
export type FrontMatterFieldTypography = z.infer<
  typeof FrontMatterFieldTypographySchema
>;

export const BookPageTemplatesSchema = z.object({
  cover: BookFrontMatterStyleSchema.optional(),
  title: BookFrontMatterStyleSchema.optional(),
});
export type BookPageTemplates = z.infer<typeof BookPageTemplatesSchema>;

export const BookPublishingMetaSchema = z.object({
  showCoverPage: z.boolean().optional(),
  showTitlePage: z.boolean().optional(),
  junwang: z.string().max(120).optional(),
  coverSubtitle: z.string().max(80).optional(),
  ancestorLine: z.string().max(60).optional(),
  editionNo: z.coerce.number().int().min(1).max(99).optional(),
  subtitleOverride: z.string().max(80).optional(),
  editionRound: z.string().max(60).optional(),
  summary: z.string().max(400).optional(),
  responsibleEditor: z.string().max(60).optional(),
  editorialBoard: z.string().max(1200).optional(),
  publisher: z.string().max(200).optional(),
  archiveCode: z.string().max(120).optional(),
  issueDate: z.string().max(60).optional(),
  hiddenFields: z.array(z.string().max(40)).max(60).optional(),
  pageTemplates: BookPageTemplatesSchema.optional(),
  fieldStyles: z
    .record(z.string().max(40), FrontMatterFieldTypographySchema)
    .optional(),
});
export type BookPublishingMeta = z.infer<typeof BookPublishingMetaSchema>;

export const BookBiographyItemFormatSchema = z.object({
  dateStyle: z.enum(BOOK_BIOGRAPHY_DATE_STYLES).optional(),
  includeTime: z.boolean().optional(),
  missingPolicy: z.enum(["mark", "omit"]).optional(),
  ageConvention: z.enum(BOOK_BIOGRAPHY_AGE_CONVENTIONS).optional(),
  placeGranularity: z.enum(BOOK_BIOGRAPHY_PLACE_GRANULARITIES).optional(),
  childrenPunctuation: z.enum(BOOK_PUNCTUATION_STYLES).optional(),
});
export type BookBiographyItemFormat = z.infer<
  typeof BookBiographyItemFormatSchema
>;

export const BookBiographyItemConfigSchema = z.object({
  key: z.enum(BOOK_BIOGRAPHY_ITEM_KEYS),
  enabled: z.boolean(),
  prefix: z.string().max(12).optional(),
  suffix: z.string().max(12).optional(),
  separator: z.enum(BOOK_BIOGRAPHY_SEPARATORS).optional(),
  newline: z.boolean().optional(),
  space: z.boolean().optional(),
  bold: z.boolean().optional(),
  format: BookBiographyItemFormatSchema.optional(),
});
export type BookBiographyItemConfig = z.infer<
  typeof BookBiographyItemConfigSchema
>;

export const BookBiographyTemplateSchema = z.object({
  splitByGender: z.boolean().optional(),
  overrideManualBiography: z.boolean().optional(),
  customized: z.boolean().optional(),
  member: z.array(BookBiographyItemConfigSchema).optional(),
  spouse: z.array(BookBiographyItemConfigSchema).optional(),
  maleMember: z.array(BookBiographyItemConfigSchema).optional(),
  femaleMember: z.array(BookBiographyItemConfigSchema).optional(),
  maleSpouse: z.array(BookBiographyItemConfigSchema).optional(),
  femaleSpouse: z.array(BookBiographyItemConfigSchema).optional(),
});
export type BookBiographyTemplate = z.infer<typeof BookBiographyTemplateSchema>;

export const BookLayoutConfigSchema = z.object({
  bindingStyle: z.enum(BOOK_BINDING_STYLES),
  lineageStyle: z.enum(BOOK_LINEAGE_STYLES),
  paperSize: z.enum(BOOK_PAPER_SIZES),
  borderStyle: z.enum(BOOK_BORDER_STYLES),
  fontFamily: z.enum(BOOK_FONT_FAMILIES),
  density: z.enum(BOOK_DENSITIES),
  fishtailStyle: z.enum(BOOK_FISHTAIL_STYLES),
  showHallName: z.boolean(),
  showHeaderName: z.boolean(),
  pageNumberStyle: z.enum(BOOK_PAGE_NUMBER_STYLES),
  /** 内页逻辑起始页码（正整数 >= 1，缺省为 1）；仅偏移编号内页及目录/跨页引用，不影响封面/扉页/版权/封底与物理对页 */
  startPageNo: z.coerce.number().int().min(1).max(99999).optional(),
  // 封面字段级显示开关（ADR-0100）：缺省视为 true，兼容历史快照与已有草稿。
  // 仅影响封面页渲染，不改变 book 数据本身，保证预览与输出同源。
  showCoverHallName: z.boolean().optional(),
  showCoverVolume: z.boolean().optional(),
  showCoverEditor: z.boolean().optional(),
  showCoverCompilationDate: z.boolean().optional(),
  publishingMeta: BookPublishingMetaSchema.optional(),
  // 精细版式配置（ADR-0109）：全部可选，兼容历史草稿与已发布快照
  openDirection: z.enum(BOOK_OPEN_DIRECTIONS).optional(),
  tocStyle: z.enum(BOOK_WRITING_DIRECTIONS).optional(),
  headerStyle: z.enum(BOOK_HEADER_STYLES).optional(),
  showIndexTable: z.boolean().optional(),
  indexTableStyle: z.enum(BOOK_WRITING_DIRECTIONS).optional(),
  indexTableColumns: z
    .union([z.literal(3), z.literal(4), z.literal(6)])
    .optional(),
  lineageTreeStyle: z.enum(BOOK_WRITING_DIRECTIONS).optional(),
  lineageTreeGenerations: z.coerce.number().int().min(5).max(10).optional(),
  showTreeSpouse: z.boolean().optional(),
  showBiography: z.boolean().optional(),
  biographyFields: z.array(z.enum(BOOK_BIOGRAPHY_FIELDS)).optional(),
  biographyPunctuation: z.enum(BOOK_PUNCTUATION_STYLES).optional(),
  childrenPunctuation: z.enum(BOOK_PUNCTUATION_STYLES).optional(),
  photoDisplayMode: z.enum(BOOK_PHOTO_DISPLAY_MODES).optional(),
  emptyBiographyPolicy: z.enum(BOOK_EMPTY_BIO_POLICIES).optional(),
  birthDateFormat: z.enum(BOOK_BIRTH_DATE_FORMATS).optional(),
  deathDateFormat: z.enum(BOOK_DEATH_DATE_FORMATS).optional(),
  biographyTemplate: BookBiographyTemplateSchema.optional(),
});
export type BookLayoutConfigInput = z.infer<typeof BookLayoutConfigSchema>;

export const CreateBookSchema = z.object({
  folderId: z.uuid().nullable().optional(),
  seq: z.coerce.number().int().min(0).optional(),
  bookName: z.string().trim().min(1, "谱书名称不能为空").max(200),
  headerName: z.string().trim().max(200).optional(),
  hallName: z.string().trim().max(120).optional(),
  volumeNo: z.string().trim().max(60).optional(),
  editor: z.string().trim().max(120).optional(),
  compilationDate: z.string().trim().max(40).optional(),
  sections: BookSectionsSchema.optional(),
  layoutConfig: BookLayoutConfigSchema.optional(),
});
export type CreateBookInput = z.infer<typeof CreateBookSchema>;

export const UpdateBookSchema = z
  .object({
    version: z.coerce.number().int().positive(),
    folderId: z.uuid().nullable().optional(),
    seq: z.coerce.number().int().min(0).optional(),
    bookName: z.string().trim().min(1, "谱书名称不能为空").max(200).optional(),
    headerName: z.string().trim().max(200).optional(),
    hallName: z.string().trim().max(120).optional(),
    volumeNo: z.string().trim().max(60).optional(),
    editor: z.string().trim().max(120).optional(),
    compilationDate: z.string().trim().max(40).optional(),
    sections: BookSectionsSchema.optional(),
    layoutConfig: BookLayoutConfigSchema.optional(),
  })
  .refine((value) => Object.keys(value).some((key) => key !== "version"), {
    message: "至少提供一个要修改的字段",
  });
export type UpdateBookInput = z.infer<typeof UpdateBookSchema>;

export const ReorderBooksSchema = z.object({
  bookIds: z.array(z.uuid()).min(1),
});
export type ReorderBooksInput = z.infer<typeof ReorderBooksSchema>;

export const CompiledPageSchema = z
  .object({
    pageNo: z.coerce.number().int().positive(),
    sourceNodeId: z.string().optional(),
    type: z.enum([
      "cover",
      "title_page",
      "copyright",
      "back_cover",
      "toc",
      "article",
      "lineage_index",
      "lineage_tree",
      "lineage_table",
    ]),
    sectionCode: z.enum([
      "preface",
      "body",
      "lineage",
      "appendix",
      "cover",
      "title_page",
      "copyright",
      "back_cover",
      "toc",
    ]),
    headerTitle: z.string(),
    eyebrowTitle: z.string(),
    hallName: z.string(),
  })
  .passthrough();
export type CompiledPage = z.infer<typeof CompiledPageSchema>;

export const CreateBookEditionSchema = z.object({
  pageCount: z.coerce.number().int().min(0),
  memberCount: z.coerce.number().int().min(0),
  wordCount: z.coerce.number().int().min(0),
  layoutSnapshot: BookLayoutConfigSchema,
  pages: z.array(CompiledPageSchema),
  publishToMobile: z.boolean().optional(),
});
export type CreateBookEditionInput = z.infer<typeof CreateBookEditionSchema>;

export const UpdateBookEditionSchema = z
  .object({
    printStatus: z.enum(BOOK_EDITION_PRINT_STATUSES).optional(),
    publishToMobile: z.boolean().optional(),
  })
  .refine(
    (value) =>
      value.printStatus !== undefined || value.publishToMobile !== undefined,
    { message: "至少提供一个要修改的字段" },
  );
export type UpdateBookEditionInput = z.infer<typeof UpdateBookEditionSchema>;

export const PublishedOnlyQuerySchema = z.object({
  publishedOnly: z.enum(["true", "false", "1", "0"]).optional(),
});
export type PublishedOnlyQuery = z.infer<typeof PublishedOnlyQuerySchema>;

export const BookIdParamsSchema = z.object({
  projectId: z.uuid(),
  bookId: z.uuid(),
});

export const BookEditionIdParamsSchema = z.object({
  projectId: z.uuid(),
  bookId: z.uuid(),
  editionId: z.uuid(),
});

export const BookQrCodeResponseSchema = z.object({
  code: z.string(),
  qrUrl: z.string(),
  qrImageDataUrl: z.string().optional(),
  mode: z.enum(["miniprogram", "dev", "fallback"]),
  fallbackReason: z.string().nullable().optional(),
});
export type BookQrCodeResponse = z.infer<typeof BookQrCodeResponseSchema>;

export const ImportGedcomSchema = z.object({
  name: z.string().trim().min(1, "谱系名称不能为空").max(120).optional(),
  folderId: z.uuid().nullable().optional(),
  gedcomText: z
    .string()
    .min(1, "GEDCOM 文件内容不能为空")
    .max(10 * 1024 * 1024, "GEDCOM 文件不能超过 10MB"),
});
export type ImportGedcomInput = z.infer<typeof ImportGedcomSchema>;

// ---- Person Binding (ADR-0077 / ADR-0104) ----

export const AdminBindMemberPersonSchema = z.object({
  personId: z.uuid(),
});
export type AdminBindMemberPersonInput = z.infer<
  typeof AdminBindMemberPersonSchema
>;

// ---- OpenAPI Codegen Type Helpers (ADR-0120) ----

export type SchemaOutput<S extends z.ZodType> = z.output<S>;
