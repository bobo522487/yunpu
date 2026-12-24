import { z } from "zod";
import { MEMBER_INVITE_POLICIES, PROJECT_STATUSES } from "../enums.ts";
import { PartialFamilyLayoutConfigSchema } from "./books.ts";

export const optionalNonBlank = (max: number) =>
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
  /** 新建家族时可选附带的初始封面/扉页与体例预设（ADR-0155），与家族主记录在同一事务内原子写入。 */
  initialLayoutConfig: PartialFamilyLayoutConfigSchema.optional(),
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
    memberInvitePolicy: z.enum(MEMBER_INVITE_POLICIES).optional(),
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

/** 双历法枚举（ADR-0149）：公历 / 农历。 */
export const CalendarTypeSchema = z.enum(["gregorian", "lunar"]);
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

/** 公历坐标字符串：支持 YYYY / YYYY-MM / YYYY-MM-DD 及公元前负年份 -YYYY。 */
export const GregorianIsoDateSchema = z
  .string()
  .regex(
    /^-?\d{1,4}(?:-(?:0[1-9]|1[0-2])(?:-(?:0[1-9]|[12]\d|3[01]))?)?$/,
    "无效的公历日期格式",
  )
  .max(16);
export type GregorianIsoDate = z.infer<typeof GregorianIsoDateSchema>;

export const LunarPartsSchema = z
  .object({
    year: z.number().int().min(-5000).max(9999),
    month: z.number().int().min(1).max(12).nullable().optional(),
    isLeapMonth: z.boolean().optional(),
    day: z.number().int().min(1).max(30).nullable().optional(),
  })
  .strict();
export type LunarParts = z.infer<typeof LunarPartsSchema>;

export const CalendarDatePointSchema = z.discriminatedUnion("calendar", [
  z.object({
    calendar: z.literal("gregorian"),
    precision: DatePrecisionSchema,
    date: GregorianIsoDateSchema,
  }),
  z.object({
    calendar: z.literal("lunar"),
    precision: DatePrecisionSchema,
    date: GregorianIsoDateSchema.nullable().optional(),
    lunar: LunarPartsSchema,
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

const singleDateBaseShape = {
  schemaVersion: z.literal(2),
  kind: z.literal("date"),
  qualifier: DateQualifierSchema,
  precision: DatePrecisionSchema,
  phrase: z.string().max(500).nullable().optional(),
  time: DateTimeValueSchema.nullable().optional(),
};

const GenealogySingleDateSchema = z.discriminatedUnion("calendar", [
  z.object({
    ...singleDateBaseShape,
    calendar: z.literal("gregorian"),
    date: GregorianIsoDateSchema,
  }),
  z.object({
    ...singleDateBaseShape,
    calendar: z.literal("lunar"),
    date: GregorianIsoDateSchema.nullable().optional(),
    lunar: LunarPartsSchema,
  }),
]);

export const GenealogyDateSchema = z.union([
  GenealogySingleDateSchema,
  z.object({
    schemaVersion: z.literal(2),
    kind: z.literal("range"),
    start: CalendarDatePointSchema,
    end: CalendarDatePointSchema.nullable().optional(),
    phrase: z.string().max(500).nullable().optional(),
    time: DateTimeValueSchema.nullable().optional(),
  }),
  z.object({
    schemaVersion: z.literal(2),
    kind: z.literal("phrase"),
    phrase: z.string().trim().min(1).max(500),
    calendarHint: CalendarTypeSchema.nullable().optional(),
    time: DateTimeValueSchema.nullable().optional(),
  }),
]);
export type GenealogyDateInput = z.infer<typeof GenealogyDateSchema>;
export type GenealogyDate = GenealogyDateInput;
