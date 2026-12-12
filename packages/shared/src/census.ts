import { z } from "zod";
import { PERSON_SEXES } from "./enums";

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
  mode: z.enum(["miniprogram", "dev", "fallback"]),
});
export type CensusTaskQrDto = z.infer<typeof CensusTaskQrSchema>;

export const CensusTaskIdParamsSchema = z.object({
  projectId: z.uuid(),
  taskId: z.uuid(),
});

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
