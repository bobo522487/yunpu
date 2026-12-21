import { z } from "zod";
import {
  API_RELATION_KINDS,
  COUPLE_EVENT_TYPES,
  DATA_ORIGINS,
  FOLDER_KINDS,
  LINEAGE_PARENT_RELATION_KINDS,
  MEDIA_LINK_ROLES,
  MEDIA_LINK_TARGET_TYPES,
  PERSON_ATTRIBUTE_KINDS,
  PERSON_EVENT_TYPES,
  PERSON_NAME_KINDS,
  PERSON_SEXES,
  VISIBILITY_LEVELS,
} from "../enums.ts";
import {
  GenealogyDateSchema,
  GenealogyPlaceSchema,
  optionalNonBlank,
} from "./core-types.ts";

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
    extras: z.record(z.string(), z.unknown()).nullable().optional(),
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

export const LineageGraphQuerySchema = z.object({
  includeDetails: z.enum(["true", "false"]).optional(),
});
export type LineageGraphQueryInput = z.infer<typeof LineageGraphQuerySchema>;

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
