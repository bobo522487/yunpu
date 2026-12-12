import { z } from "zod";

export const CENSUS_TASK_STATUSES = ["active", "paused", "closed"] as const;
export type CensusTaskStatus = (typeof CENSUS_TASK_STATUSES)[number];
export const CensusTaskStatusSchema = z.enum(CENSUS_TASK_STATUSES);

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
