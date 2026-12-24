import { z } from "zod";
import { LINEAGE_PARENT_RELATION_KINDS, PERSON_SEXES } from "./enums";

export const CN_MOBILE_REGEX = /^1\d{10}$/;

export const CENSUS_TASK_STATUSES = ["active", "paused", "closed"] as const;
export type CensusTaskStatus = (typeof CENSUS_TASK_STATUSES)[number];
export const CensusTaskStatusSchema = z.enum(CENSUS_TASK_STATUSES);

export const CENSUS_SUBMISSION_STATUSES = [
  "pending",
  "approved",
  "rejected",
  "withdrawn",
] as const;
export type CensusSubmissionStatus =
  (typeof CENSUS_SUBMISSION_STATUSES)[number];
export const CensusSubmissionStatusSchema = z.enum(CENSUS_SUBMISSION_STATUSES);

export const CENSUS_ANCHOR_RELATIONS = [
  "child",
  "grandchild",
  "sibling",
  "parent",
  "self",
  "other",
] as const;
export type CensusAnchorRelation = (typeof CENSUS_ANCHOR_RELATIONS)[number];
export const CensusAnchorRelationSchema = z.enum(CENSUS_ANCHOR_RELATIONS);

export const CENSUS_MERGEABLE_FIELDS = [
  "displayName",
  "sex",
  "generationWord",
  "courtesyName",
  "artName",
  "isLiving",
  "birthDate",
  "deathDate",
  "education",
  "occupation",
  "currentResidence",
  "biography",
  "phone",
  "idCard",
  "avatarMediaId",
] as const;
export type CensusMergeableField = (typeof CENSUS_MERGEABLE_FIELDS)[number];
export const CensusMergeableFieldSchema = z.enum(CENSUS_MERGEABLE_FIELDS);

export const CensusTaskFieldConfigSchema = z.object({
  collectIdCard: z.boolean().default(false),
});
export type CensusTaskFieldConfig = z.infer<typeof CensusTaskFieldConfigSchema>;

export const CensusTaskSchema = z.object({
  id: z.uuid(),
  projectId: z.uuid(),
  lineageId: z.uuid(),
  lineageName: z.string(),
  anchorPersonId: z.uuid().nullable(),
  anchorPersonName: z.string().nullable(),
  code: z.string(),
  title: z.string(),
  status: CensusTaskStatusSchema,
  expiresAt: z.string().nullable(),
  hasPasscode: z.boolean(),
  fieldConfig: CensusTaskFieldConfigSchema,
  pendingCount: z.number().int().nonnegative(),
  approvedCount: z.number().int().nonnegative(),
  createdBy: z.uuid(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type CensusTaskDto = z.infer<typeof CensusTaskSchema>;

export const CensusTaskQrSchema = z.object({
  code: z.string(),
  qrUrl: z.string(),
  qrImageDataUrl: z.string().optional(),
  mode: z.enum(["h5", "miniprogram", "dev", "fallback"]),
  fallbackReason: z.string().nullable().optional(),
});
export type CensusTaskQrDto = z.infer<typeof CensusTaskQrSchema>;

export const CensusTaskIdParamsSchema = z.object({
  projectId: z.uuid(),
  taskId: z.uuid(),
});

export const CensusSubmissionIdParamsSchema = z.object({
  projectId: z.uuid(),
  submissionId: z.uuid(),
});

export const ListCensusSubmissionsQuerySchema = z.object({
  taskId: z.uuid().optional(),
  status: CensusSubmissionStatusSchema.optional(),
});
export type ListCensusSubmissionsQuery = z.infer<
  typeof ListCensusSubmissionsQuerySchema
>;

export const CensusPendingCountSchema = z.object({
  pendingCount: z.number().int().nonnegative(),
});
export type CensusPendingCountDto = z.infer<typeof CensusPendingCountSchema>;

const CensusPasscodeInputSchema = z
  .string()
  .trim()
  .min(4, "访问口令至少 4 位")
  .max(16, "访问口令最多 16 位");

export const CreateCensusTaskSchema = z.object({
  lineageId: z.uuid(),
  anchorPersonId: z.uuid().nullable().optional(),
  title: z
    .string()
    .trim()
    .min(1, "请填写采丁任务名称")
    .max(80, "名称最多 80 字"),
  expiresAt: z.string().datetime({ offset: true }).nullable().optional(),
  passcode: CensusPasscodeInputSchema.nullable().optional(),
  fieldConfig: z
    .object({
      collectIdCard: z.boolean().optional(),
    })
    .optional(),
});
export type CreateCensusTaskInput = z.infer<typeof CreateCensusTaskSchema>;

export const UpdateCensusTaskSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "请填写采丁任务名称")
    .max(80, "名称最多 80 字")
    .optional(),
  status: CensusTaskStatusSchema.optional(),
  expiresAt: z.string().datetime({ offset: true }).nullable().optional(),
  passcode: CensusPasscodeInputSchema.nullable().optional(),
  fieldConfig: z
    .object({
      collectIdCard: z.boolean().optional(),
    })
    .optional(),
});
export type UpdateCensusTaskInput = z.infer<typeof UpdateCensusTaskSchema>;

const optionalShortText = (max: number) =>
  z.string().trim().max(max).nullable().optional();

export const CensusMemberPayloadSchema = z.object({
  displayName: z.string().trim().min(1, "请填写姓名").max(64, "姓名最多 64 字"),
  sex: z.enum(PERSON_SEXES),
  generationWord: optionalShortText(8),
  courtesyName: optionalShortText(32),
  artName: optionalShortText(32),
  isLiving: z.boolean().optional().default(true),
  birthDate: optionalShortText(32),
  deathDate: optionalShortText(32),
  education: optionalShortText(64),
  occupation: optionalShortText(64),
  currentResidence: optionalShortText(160),
  biography: optionalShortText(2000),
  phone: optionalShortText(32),
  idCard: optionalShortText(32),
  avatarMediaId: z.uuid().nullable().optional(),
});
export type CensusMemberPayload = z.infer<typeof CensusMemberPayloadSchema>;

export const CensusHouseholdPayloadSchema = z.object({
  relationToAnchor: CensusAnchorRelationSchema.default("child"),
  relationNote: optionalShortText(120),
  mainPerson: CensusMemberPayloadSchema,
  spouse: CensusMemberPayloadSchema.nullable().optional(),
  children: z.array(CensusMemberPayloadSchema).max(20).optional().default([]),
});
export type CensusHouseholdPayload = z.infer<
  typeof CensusHouseholdPayloadSchema
>;

export const MpCensusSessionInputSchema = z.object({
  jsCode: z.string().trim().min(1, "缺少微信登录凭证").max(128),
});
export type MpCensusSessionInput = z.infer<typeof MpCensusSessionInputSchema>;

export const MpCensusSessionSchema = z.object({
  mpToken: z.string(),
  expiresAt: z.string(),
});
export type MpCensusSessionDto = z.infer<typeof MpCensusSessionSchema>;

export const H5CensusSessionInputSchema = z.object({
  submitterToken: z.string().trim().min(16).max(160).optional(),
});
export type H5CensusSessionInput = z.infer<typeof H5CensusSessionInputSchema>;

export const H5CensusSessionSchema = z.object({
  mpToken: z.string(),
  expiresAt: z.string(),
  submitterToken: z.string(),
});
export type H5CensusSessionDto = z.infer<typeof H5CensusSessionSchema>;

export const H5CensusRecoverSendCodeInputSchema = z.object({
  phone: z
    .string()
    .trim()
    .regex(CN_MOBILE_REGEX, "请输入有效的 11 位中国大陆手机号"),
});
export type H5CensusRecoverSendCodeInput = z.infer<
  typeof H5CensusRecoverSendCodeInputSchema
>;

export const H5CensusRecoverVerifyInputSchema = z.object({
  phone: z
    .string()
    .trim()
    .regex(CN_MOBILE_REGEX, "请输入有效的 11 位中国大陆手机号"),
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "请输入 6 位短信验证码"),
});
export type H5CensusRecoverVerifyInput = z.infer<
  typeof H5CensusRecoverVerifyInputSchema
>;

export const H5CensusRecoverVerifyResultSchema = z.object({
  mpToken: z.string(),
  expiresAt: z.string(),
  submitterToken: z.string().nullable().optional(),
});
export type H5CensusRecoverVerifyResult = z.infer<
  typeof H5CensusRecoverVerifyResultSchema
>;

export const MpCensusInspectInputSchema = z.object({
  code: z.string().trim().min(6, "无效的任务码").max(32),
  passcode: z.string().trim().max(32).optional(),
});
export type MpCensusInspectInput = z.infer<typeof MpCensusInspectInputSchema>;

export const MpCensusAnchorSummarySchema = z.object({
  displayName: z.string(),
  generationWord: z.string().nullable(),
});

export const MpCensusTaskPublicSummarySchema = z.object({
  taskId: z.uuid(),
  code: z.string(),
  title: z.string(),
  status: CensusTaskStatusSchema,
  accepting: z.boolean(),
  unavailableReason: z.enum(["paused", "closed", "expired"]).nullable(),
  requiresPasscode: z.boolean(),
  passcodeVerified: z.boolean(),
  familyName: z.string(),
  hallName: z.string().nullable(),
  lineageName: z.string(),
  anchorPersonSummary: MpCensusAnchorSummarySchema.nullable(),
  fieldConfig: CensusTaskFieldConfigSchema,
  expiresAt: z.string().nullable(),
});
export type MpCensusTaskPublicSummary = z.infer<
  typeof MpCensusTaskPublicSummarySchema
>;

export const MpCensusSubmitInputSchema = z.object({
  mpToken: z.string().trim().min(10, "微信会话已过期，请重新进入"),
  code: z.string().trim().min(6).max(32),
  passcode: z.string().trim().max(32).optional(),
  submitterPhone: optionalShortText(32),
  household: CensusHouseholdPayloadSchema,
});
export type MpCensusSubmitInput = z.infer<typeof MpCensusSubmitInputSchema>;

export const MpCensusSubmissionReceiptSchema = z.object({
  id: z.uuid(),
  taskId: z.uuid(),
  status: CensusSubmissionStatusSchema,
  memberCount: z.number().int().positive(),
  submitterPhoneMasked: z.string().nullable(),
  createdAt: z.string(),
});
export type MpCensusSubmissionReceipt = z.infer<
  typeof MpCensusSubmissionReceiptSchema
>;

// ---- PC 端采丁审核队列与入谱契约 ----

export const CensusExistingPersonSnapshotSchema = z.object({
  id: z.uuid(),
  displayName: z.string(),
  sex: z.enum(PERSON_SEXES),
  generationWord: z.string().nullable(),
  courtesyName: z.string().nullable(),
  artName: z.string().nullable(),
  isLiving: z.boolean(),
  birthYear: z.number().int().nullable(),
  deathYear: z.number().int().nullable(),
  education: z.string().nullable(),
  occupation: z.string().nullable(),
  currentResidence: z.string().nullable(),
  biography: z.string().nullable(),
  phoneMasked: z.string().nullable(),
  idCardMasked: z.string().nullable(),
  avatarAssetId: z.uuid().nullable(),
});
export type CensusExistingPersonSnapshot = z.infer<
  typeof CensusExistingPersonSnapshotSchema
>;

export const CensusDuplicateCandidateSchema =
  CensusExistingPersonSnapshotSchema.extend({
    matchScore: z.number().int().nonnegative(),
    matchReasons: z.array(z.string()),
  });
export type CensusDuplicateCandidate = z.infer<
  typeof CensusDuplicateCandidateSchema
>;

export const CensusReviewMemberSchema = z.object({
  memberKey: z.string(),
  role: z.enum(["main", "spouse", "child"]),
  roleLabel: z.string(),
  displayName: z.string(),
  sex: z.enum(PERSON_SEXES),
  generationWord: z.string().nullable(),
  courtesyName: z.string().nullable(),
  artName: z.string().nullable(),
  isLiving: z.boolean(),
  birthDate: z.string().nullable(),
  deathDate: z.string().nullable(),
  education: z.string().nullable(),
  occupation: z.string().nullable(),
  currentResidence: z.string().nullable(),
  biography: z.string().nullable(),
  phone: z.string().nullable(),
  phoneMasked: z.string().nullable(),
  idCard: z.string().nullable(),
  idCardMasked: z.string().nullable(),
  avatarMediaId: z.uuid().nullable(),
  avatarPreviewUrl: z.string().nullable().optional(),
  duplicateCandidates: z.array(CensusDuplicateCandidateSchema),
});
export type CensusReviewMemberDto = z.infer<typeof CensusReviewMemberSchema>;

export const CensusLineagePersonOptionSchema = z.object({
  id: z.uuid(),
  displayName: z.string(),
  sex: z.enum(PERSON_SEXES),
  generationWord: z.string().nullable(),
  birthYear: z.number().int().nullable(),
});
export type CensusLineagePersonOption = z.infer<
  typeof CensusLineagePersonOptionSchema
>;

export const CensusSubmissionSummarySchema = z.object({
  id: z.uuid(),
  projectId: z.uuid(),
  lineageId: z.uuid(),
  lineageName: z.string(),
  taskId: z.uuid(),
  taskTitle: z.string(),
  anchorPersonId: z.uuid().nullable(),
  anchorPersonName: z.string().nullable(),
  mainPersonName: z.string(),
  mainPersonSex: z.enum(PERSON_SEXES),
  hasSpouse: z.boolean(),
  childrenCount: z.number().int().nonnegative(),
  memberCount: z.number().int().positive(),
  relationToAnchor: CensusAnchorRelationSchema,
  relationNote: z.string().nullable(),
  submitterPhoneMasked: z.string().nullable(),
  status: CensusSubmissionStatusSchema,
  rejectReason: z.string().nullable(),
  reviewedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type CensusSubmissionSummaryDto = z.infer<
  typeof CensusSubmissionSummarySchema
>;

export const CensusSubmissionDetailSchema = z.object({
  id: z.uuid(),
  projectId: z.uuid(),
  lineageId: z.uuid(),
  lineageName: z.string(),
  taskId: z.uuid(),
  taskTitle: z.string(),
  anchorPersonId: z.uuid().nullable(),
  anchorPersonName: z.string().nullable(),
  relationToAnchor: CensusAnchorRelationSchema,
  relationNote: z.string().nullable(),
  submitterPhone: z.string().nullable(),
  submitterPhoneMasked: z.string().nullable(),
  status: CensusSubmissionStatusSchema,
  rejectReason: z.string().nullable(),
  reviewedBy: z.uuid().nullable(),
  reviewedAt: z.string().nullable(),
  resolvedPersonMap: z.record(z.string(), z.uuid()),
  members: z.array(CensusReviewMemberSchema),
  parentOptions: z.array(CensusLineagePersonOptionSchema),
  defaultAttachParentPersonId: z.uuid().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type CensusSubmissionDetailDto = z.infer<
  typeof CensusSubmissionDetailSchema
>;

export const CensusMemberReviewDecisionSchema = z
  .object({
    memberKey: z.string().min(1).max(32),
    action: z.enum(["create", "merge", "skip"]),
    targetPersonId: z.uuid().nullable().optional(),
    overrideFields: z.array(CensusMergeableFieldSchema).optional().default([]),
  })
  .superRefine((val, ctx) => {
    if (val.action === "merge" && !val.targetPersonId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["targetPersonId"],
        message: "选择合并时必须指定目标世系人物",
      });
    }
  });
export type CensusMemberReviewDecision = z.infer<
  typeof CensusMemberReviewDecisionSchema
>;

export const ApproveCensusSubmissionInputSchema = z.object({
  attachParentPersonId: z.uuid().nullable().optional(),
  attachRelationKind: z
    .enum(LINEAGE_PARENT_RELATION_KINDS)
    .optional()
    .default("biological_parent"),
  decisions: z.array(CensusMemberReviewDecisionSchema).min(1),
});
export type ApproveCensusSubmissionInput = z.infer<
  typeof ApproveCensusSubmissionInputSchema
>;

export const ApproveCensusSubmissionResultSchema = z.object({
  submissionId: z.uuid(),
  status: CensusSubmissionStatusSchema,
  resolvedPersonMap: z.record(z.string(), z.uuid()),
  createdCount: z.number().int().nonnegative(),
  mergedCount: z.number().int().nonnegative(),
  skippedCount: z.number().int().nonnegative(),
  reviewedAt: z.string(),
});
export type ApproveCensusSubmissionResult = z.infer<
  typeof ApproveCensusSubmissionResultSchema
>;

export const RejectCensusSubmissionInputSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(1, "请填写驳回原因")
    .max(500, "驳回原因最多 500 字"),
});
export type RejectCensusSubmissionInput = z.infer<
  typeof RejectCensusSubmissionInputSchema
>;

// ---- 小程序「我的申报」状态追踪、修改重提与撤回契约（Issue #208） ----

export const MpCensusMyListInputSchema = z.object({
  mpToken: z.string().trim().min(10, "微信会话已过期，请重新进入"),
  code: z.string().trim().min(6).max(32).optional(),
});
export type MpCensusMyListInput = z.infer<typeof MpCensusMyListInputSchema>;

export const MpCensusMySubmissionSchema = z.object({
  id: z.uuid(),
  taskId: z.uuid(),
  taskCode: z.string(),
  taskTitle: z.string(),
  taskAccepting: z.boolean(),
  familyName: z.string(),
  hallName: z.string().nullable(),
  lineageName: z.string(),
  anchorPersonName: z.string().nullable(),
  status: CensusSubmissionStatusSchema,
  rejectReason: z.string().nullable(),
  submitterPhone: z.string().nullable(),
  submitterPhoneMasked: z.string().nullable(),
  memberCount: z.number().int().positive(),
  household: CensusHouseholdPayloadSchema,
  collectIdCard: z.boolean(),
  canEdit: z.boolean(),
  canWithdraw: z.boolean(),
  isLockedReadOnly: z.boolean(),
  reviewedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type MpCensusMySubmissionDto = z.infer<
  typeof MpCensusMySubmissionSchema
>;

export const MpCensusMyUpdateInputSchema = z.object({
  mpToken: z.string().trim().min(10, "微信会话已过期，请重新进入"),
  submissionId: z.uuid(),
  passcode: z.string().trim().max(32).optional(),
  submitterPhone: optionalShortText(32),
  household: CensusHouseholdPayloadSchema,
});
export type MpCensusMyUpdateInput = z.infer<typeof MpCensusMyUpdateInputSchema>;

export const MpCensusMyWithdrawInputSchema = z.object({
  mpToken: z.string().trim().min(10, "微信会话已过期，请重新进入"),
  submissionId: z.uuid(),
});
export type MpCensusMyWithdrawInput = z.infer<
  typeof MpCensusMyWithdrawInputSchema
>;

export const MpCensusMyWithdrawResultSchema = z.object({
  id: z.uuid(),
  taskId: z.uuid(),
  status: CensusSubmissionStatusSchema,
  updatedAt: z.string(),
});
export type MpCensusMyWithdrawResult = z.infer<
  typeof MpCensusMyWithdrawResultSchema
>;

// ---- 小程序采丁头像暂存上传与预览契约（Issue #207） ----

export const MpCensusAvatarUploadInputSchema = z.object({
  mpToken: z.string().trim().min(10, "微信会话已过期，请重新进入"),
  code: z.string().trim().min(6, "无效的任务码").max(32),
  passcode: z.string().trim().max(32).optional(),
  contentType: z.string().trim().min(1, "缺少图片类型").max(64),
  dataBase64: z
    .string()
    .trim()
    .min(16, "缺少图片内容")
    .max(3_200_000, "头像图片超过大小上限"),
});
export type MpCensusAvatarUploadInput = z.infer<
  typeof MpCensusAvatarUploadInputSchema
>;

export const MpCensusAvatarUploadResultSchema = z.object({
  assetId: z.uuid(),
  mimeType: z.string(),
  sizeBytes: z.number().int().positive(),
  deduplicated: z.boolean(),
});
export type MpCensusAvatarUploadResult = z.infer<
  typeof MpCensusAvatarUploadResultSchema
>;

export const MpCensusAvatarPreviewInputSchema = z.object({
  mpToken: z.string().trim().min(10, "微信会话已过期，请重新进入"),
  code: z.string().trim().min(6, "无效的任务码").max(32),
  passcode: z.string().trim().max(32).optional(),
  assetId: z.uuid(),
});
export type MpCensusAvatarPreviewInput = z.infer<
  typeof MpCensusAvatarPreviewInputSchema
>;

export const MpCensusAvatarPreviewResultSchema = z.object({
  assetId: z.uuid(),
  mimeType: z.string(),
  dataUrl: z.string(),
});
export type MpCensusAvatarPreviewResult = z.infer<
  typeof MpCensusAvatarPreviewResultSchema
>;
