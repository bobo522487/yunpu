import { z } from "zod";
import { MEMBER_INVITE_POLICIES, PROJECT_STATUSES } from "../enums.ts";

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
