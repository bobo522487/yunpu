import { z } from "zod";
import {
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
  BOOK_CHART_MEMBER_SCOPES,
  BOOK_CHILDREN_ORDER_POLICIES,
  BOOK_DEATH_DATE_FORMATS,
  BOOK_DENSITIES,
  BOOK_EDITION_PRINT_STATUSES,
  BOOK_EMPTY_BIO_POLICIES,
  BOOK_EULER_CHART_MODES,
  BOOK_FISHTAIL_STYLES,
  BOOK_FONT_FAMILIES,
  BOOK_GENERATION_TITLE_BORDER_STYLES,
  BOOK_HEADER_STYLES,
  BOOK_LINEAGE_ENTRY_ORDERS,
  BOOK_LINEAGE_LINE_COLORS,
  BOOK_LINEAGE_PERSON_PAGE_REFS,
  BOOK_LINEAGE_STYLES,
  BOOK_LINEAGE_TREE_VARIANTS,
  BOOK_OPEN_DIRECTIONS,
  BOOK_PAGE_NUMBER_STYLES,
  BOOK_PAPER_SIZES,
  BOOK_PHOTO_DISPLAY_MODES,
  BOOK_PUNCTUATION_STYLES,
  BOOK_REGISTER_DIRECTIONS,
  BOOK_REGISTER_STYLES,
  BOOK_SCRIPT_CONVERSIONS,
  BOOK_TOC_PAGE_NUMBER_STYLES,
  BOOK_WRITING_DIRECTIONS,
} from "../enums.ts";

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

/** 单篇谱文轻量篇级版式覆盖（ADR-0205）：零迁移持久化在 book.sections JSONB，缺省继承全书设置。 */
export const ArticleLayoutOverrideSchema = z.object({
  startOnOddPage: z.boolean().optional(),
  endWithEvenPage: z.boolean().optional(),
  fontSizeDeltaPt: z.number().min(-2).max(2).optional(),
  lineHeightDelta: z.number().min(-0.2).max(0.2).optional(),
  // ADR-0208：统一页面属性（排向、背景颜色、背景图片）
  direction: z.enum(BOOK_WRITING_DIRECTIONS).optional(),
  backgroundColor: z.string().max(32).optional(),
  backgroundImage: z.string().max(1000).optional(),
});
export type ArticleLayoutOverride = z.infer<typeof ArticleLayoutOverrideSchema>;

export const CatalogArticleNodeSchema = z.object({
  id: z.string().min(1).max(120),
  nodeType: z.literal("article"),
  sourceArticleId: z.string().max(120),
  sourceTitle: z.string().max(300),
  displayTitle: z.string().max(300),
  templateId: z.string().max(120).optional(),
  inToc: z.boolean().optional(),
  pageBreakBefore: z.boolean().optional(),
  layoutOverride: ArticleLayoutOverrideSchema.optional(),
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
  inToc: z.boolean().optional(),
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

export const BOOK_CANVAS_GRID_LAYOUTS = [
  "single",
  "two_col",
  "hero_two_col",
] as const;
export type BookCanvasGridLayout = (typeof BOOK_CANVAS_GRID_LAYOUTS)[number];

export const BOOK_IMAGE_FIT_MODES = ["cover", "contain", "fill"] as const;
export const BookImageFitModeSchema = z.enum(BOOK_IMAGE_FIT_MODES);
export type BookImageFitMode = z.infer<typeof BookImageFitModeSchema>;

export const BOOK_TEXT_ALIGNS = ["left", "center", "right"] as const;
export const BookTextAlignSchema = z.enum(BOOK_TEXT_ALIGNS);
export type BookTextAlign = z.infer<typeof BookTextAlignSchema>;

export const BOOK_FONT_WEIGHTS = ["normal", "bold"] as const;
export const BookFontWeightSchema = z.enum(BOOK_FONT_WEIGHTS);
export type BookFontWeight = z.infer<typeof BookFontWeightSchema>;

export const BOOK_FONT_STYLES = ["normal", "italic"] as const;
export const BookFontStyleSchema = z.enum(BOOK_FONT_STYLES);
export type BookFontStyle = z.infer<typeof BookFontStyleSchema>;

export const BOOK_WIDGET_TYPES = [
  "text",
  "image",
  "heading_plaque",
  "rich_text",
  "family_stats",
  "timeline",
  "qr_card",
  "seal_divider",
  "lineage_excerpt",
  "person_roster",
  "generation_poem",
] as const;
export type BookWidgetType = (typeof BOOK_WIDGET_TYPES)[number];

export const BookWidgetTimelineItemSchema = z.object({
  id: z.string().min(1).max(60),
  year: z.string().max(40),
  title: z.string().max(120),
  description: z.string().max(300).optional(),
});
export type BookWidgetTimelineItem = z.infer<
  typeof BookWidgetTimelineItemSchema
>;

export const BookWidgetInstanceSchema = z.object({
  id: z.string().min(1).max(120),
  type: z.enum(BOOK_WIDGET_TYPES),
  hidden: z.boolean().optional(),
  span: z.union([z.literal(1), z.literal(2)]).optional(),
  title: z.string().max(120).optional(),
  subtitle: z.string().max(200).optional(),
  body: z.string().max(2000).optional(),
  align: z.enum(["left", "center", "right"]).optional(),
  variant: z.string().max(40).optional(),
  metrics: z
    .array(z.enum(["members", "generations", "charts", "articles"]))
    .max(4)
    .optional(),
  items: z.array(BookWidgetTimelineItemSchema).max(20).optional(),
  sealText: z.string().max(24).optional(),
  caption: z.string().max(200).optional(),
  chartId: z.string().max(120).optional(),
  startMemberId: z.string().max(120).optional(),
  maxGenerations: z.coerce.number().int().min(1).max(6).optional(),
  personIds: z.array(z.string().max(120)).max(24).optional(),
  generationStart: z.coerce.number().int().min(1).max(99).optional(),
  generationEnd: z.coerce.number().int().min(1).max(99).optional(),
  columns: z.union([z.literal(2), z.literal(3)]).optional(),
  charsPerLine: z
    .union([z.literal(4), z.literal(5), z.literal(7), z.literal(8)])
    .optional(),
  showLifespan: z.boolean().optional(),
  showSpouse: z.boolean().optional(),
  // ADR-0207：全组件通用位置/尺寸（物理毫米 mm，可选覆写）与外观样式
  x: z.coerce.number().min(0).max(500).optional(),
  y: z.coerce.number().min(0).max(500).optional(),
  width: z.coerce.number().min(1).max(500).optional(),
  height: z.coerce.number().min(1).max(500).optional(),
  backgroundColor: z.string().max(32).optional(),
  backgroundImage: z.string().max(1000).optional(),
  // ADR-0211：横排/竖排与图层透明度（0–100）
  writingMode: z.enum(["horizontal", "vertical"]).optional(),
  opacity: z.coerce.number().min(0).max(100).optional(),
  // ADR-0207：文本个性化样式
  color: z.string().max(32).optional(),
  fontFamily: z
    .enum([
      "zhaohua",
      "kinghwa",
      "song",
      "hei",
      "qijic",
      "kai",
      "mashanzheng",
      "fangsong",
    ])
    .optional(),
  fontSize: z.coerce.number().min(8).max(72).optional(),
  textAlign: BookTextAlignSchema.optional(),
  fontWeight: BookFontWeightSchema.optional(),
  fontStyle: BookFontStyleSchema.optional(),
  letterSpacing: z.coerce.number().min(-4).max(40).optional(),
  // ADR-0207：图片个性化属性
  imageUrl: z.string().max(1000).optional(),
  imageFit: BookImageFitModeSchema.optional(),
});
export type BookWidgetInstance = z.infer<typeof BookWidgetInstanceSchema>;

export const CatalogCanvasPageNodeSchema = z.object({
  id: z.string().min(1).max(120),
  nodeType: z.literal("canvas_page"),
  displayTitle: z.string().min(1).max(300),
  inToc: z.boolean().optional(),
  pageBreakBefore: z.boolean().optional(),
  gridLayout: z.enum(BOOK_CANVAS_GRID_LAYOUTS).optional(),
  // ADR-0208：统一页面属性（预设、排向、背景颜色、背景图片）
  preset: z.string().max(60).optional(),
  direction: z.enum(BOOK_WRITING_DIRECTIONS).optional(),
  backgroundColor: z.string().max(32).optional(),
  backgroundImage: z.string().max(1000).optional(),
  widgets: z.array(BookWidgetInstanceSchema).max(24),
});
export type CatalogCanvasPageNode = z.infer<typeof CatalogCanvasPageNodeSchema>;

export const CatalogLeafNodeSchema = z.discriminatedUnion("nodeType", [
  CatalogArticleNodeSchema,
  CatalogLineageNodeSchema,
  CatalogSystemNodeSchema,
  CatalogCanvasPageNodeSchema,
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
  CatalogCanvasPageNodeSchema,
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
  /** 是否计入谱书总目（ADR-0236）；缺省时 `id === 'preface'` 为 false，其余为 true */
  inToc: z.boolean().optional(),
  items: z.array(CatalogNodeSchema),
});
export type CatalogVolume = z.infer<typeof CatalogVolumeSchema>;

export const FIXED_BOOK_PAGE_KEYS = [
  "cover",
  "title_page",
  "toc",
  "index",
  "back_cover",
] as const;
export const FixedBookPageKeySchema = z.enum(FIXED_BOOK_PAGE_KEYS);
export type FixedBookPageKey = z.infer<typeof FixedBookPageKeySchema>;

export const FIXED_BOOK_SUB_PAGE_KEYS = [
  "cover",
  "cover_inside",
  "title_page",
  "copyright",
  "back_cover_inside",
  "back_cover",
] as const;
export const FixedBookSubPageKeySchema = z.enum(FIXED_BOOK_SUB_PAGE_KEYS);
export type FixedBookSubPageKey = z.infer<typeof FixedBookSubPageKeySchema>;

export const BookSectionsSchema = z.object({
  preface: CatalogSectionStateSchema,
  body: CatalogSectionStateSchema,
  lineage: CatalogSectionStateSchema,
  appendix: CatalogSectionStateSchema,
  /** 自定义有序分卷列表（ADR-0106 / ADR-0236）；存在时作为目录唯一真相源，缺省时由读路径从四段旧结构无损迁移。 */
  volumes: z.array(CatalogVolumeSchema).max(60).optional(),
  /** 已按需启用的固定页清单（ADR-0204）；缺省（undefined）视为存量老谱书兼容全部固定页，空数组 [] 表示 0 页空容器。 */
  enabledFixedPages: z.array(FixedBookPageKeySchema).max(5).optional(),
  /** 固定文件夹/固定页自定义显示名覆盖（ADR-0236），如 `folder:front_cover`、`binding:cover`、`binding:toc` */
  fixedLabels: z
    .record(z.string().min(1).max(80), z.string().trim().min(1).max(80))
    .optional(),
  /** 固定页/固定文件夹「计入目录」开关覆盖（ADR-0236） */
  fixedInToc: z.record(z.string().min(1).max(80), z.boolean()).optional(),
  /** 单面被单独移出的装帧固定页清单（ADR-0236） */
  disabledFixedSubPages: z.array(FixedBookSubPageKeySchema).max(6).optional(),
  /** 顶层节点自定义编译与侧边栏顺序（ADR-0236）：如 `folder:front_cover`、`vol:<id>`、`binding:toc`、`binding:index`、`folder:back_cover` */
  topLevelOrder: z.array(z.string().min(1).max(100)).max(80).optional(),
  /** 是否已启用普适性自由目录树（ADR-0236）：为 true 时保留用户自定义顶层卷的增删改名，不再强制还原四段卷 */
  freeformCatalog: z.boolean().optional(),
});
export type BookSectionsInput = z.infer<typeof BookSectionsSchema>;

export const BOOK_FRONT_MATTER_STYLES = [
  "none",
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
  "zhaohua",
  "kinghwa",
  "song",
  "hei",
  "qijic",
  "kai",
  "mashanzheng",
  "fangsong",
] as const;
export const FrontMatterFontFamilySchema = z.enum(FRONT_MATTER_FONT_FAMILIES);
export type FrontMatterFontFamily = z.infer<typeof FrontMatterFontFamilySchema>;

export const FrontMatterFieldTypographySchema = z.object({
  fontFamily: FrontMatterFontFamilySchema.optional(),
  fontSize: z.coerce.number().min(8).max(72).optional(),
  letterSpacing: z.coerce.number().min(-4).max(40).optional(),
  // ADR-0207：完整文本样式扩展
  color: z.string().max(32).optional(),
  textAlign: BookTextAlignSchema.optional(),
  fontWeight: BookFontWeightSchema.optional(),
  fontStyle: BookFontStyleSchema.optional(),
  // ADR-0207：全组件通用位置/尺寸（物理毫米 mm，可选覆写）与外观样式
  x: z.coerce.number().min(0).max(500).optional(),
  y: z.coerce.number().min(0).max(500).optional(),
  width: z.coerce.number().min(1).max(500).optional(),
  height: z.coerce.number().min(1).max(500).optional(),
  backgroundColor: z.string().max(32).optional(),
  backgroundImage: z.string().max(1000).optional(),
  // ADR-0211：横排/竖排与图层透明度（0–100）
  writingMode: z.enum(["horizontal", "vertical"]).optional(),
  opacity: z.coerce.number().min(0).max(100).optional(),
});
export type FrontMatterFieldTypography = z.infer<
  typeof FrontMatterFieldTypographySchema
>;

export const BookPageTemplatesSchema = z.object({
  cover: BookFrontMatterStyleSchema.optional(),
  title: BookFrontMatterStyleSchema.optional(),
  cover_inside: z.enum(["none", "cover_inside"]).optional(),
  back_cover_inside: z.enum(["none", "back_cover_inside"]).optional(),
});
export type BookPageTemplates = z.infer<typeof BookPageTemplatesSchema>;

export const BOOK_COVER_PATTERNS = [
  "none",
  "pattern_1",
  "pattern_2",
  "pattern_3",
  "pattern_4",
] as const;
export const BookCoverPatternSchema = z.enum(BOOK_COVER_PATTERNS);
export type BookCoverPattern = z.infer<typeof BookCoverPatternSchema>;

export const BOOK_COVER_TITLE_SLIP_STYLES = ["white", "gold"] as const;
export const BookCoverTitleSlipStyleSchema = z.enum(
  BOOK_COVER_TITLE_SLIP_STYLES,
);
export type BookCoverTitleSlipStyle = z.infer<
  typeof BookCoverTitleSlipStyleSchema
>;

export const FRONT_MATTER_BG_PAGE_KEYS = [
  "cover",
  "cover_inside",
  "back_cover_inside",
  "back_cover",
  "title_page",
  "copyright",
] as const;
export const FrontMatterBgPageKeySchema = z.enum(FRONT_MATTER_BG_PAGE_KEYS);
export type FrontMatterBgPageKey = z.infer<typeof FrontMatterBgPageKeySchema>;

export const FrontMatterBgModesSchema = z.object({
  cover: z.enum(["default", "custom"]).optional(),
  cover_inside: z.enum(["default", "custom"]).optional(),
  back_cover_inside: z.enum(["default", "custom"]).optional(),
  back_cover: z.enum(["default", "custom"]).optional(),
  title_page: z.enum(["default", "custom"]).optional(),
  copyright: z.enum(["default", "custom"]).optional(),
});
export const FrontMatterBgImagesSchema = z.object({
  cover: z.string().max(1000).optional(),
  cover_inside: z.string().max(1000).optional(),
  back_cover_inside: z.string().max(1000).optional(),
  back_cover: z.string().max(1000).optional(),
  title_page: z.string().max(1000).optional(),
  copyright: z.string().max(1000).optional(),
});
export const FrontMatterBgColorsSchema = z.object({
  cover: z.string().max(32).optional(),
  cover_inside: z.string().max(32).optional(),
  back_cover_inside: z.string().max(32).optional(),
  back_cover: z.string().max(32).optional(),
  title_page: z.string().max(32).optional(),
  copyright: z.string().max(32).optional(),
});
export type FrontMatterBgColors = z.infer<typeof FrontMatterBgColorsSchema>;
export const FrontMatterPageDirectionsSchema = z.object({
  cover: z.enum(BOOK_WRITING_DIRECTIONS).optional(),
  cover_inside: z.enum(BOOK_WRITING_DIRECTIONS).optional(),
  back_cover_inside: z.enum(BOOK_WRITING_DIRECTIONS).optional(),
  back_cover: z.enum(BOOK_WRITING_DIRECTIONS).optional(),
  title_page: z.enum(BOOK_WRITING_DIRECTIONS).optional(),
  copyright: z.enum(BOOK_WRITING_DIRECTIONS).optional(),
});
export const FrontMatterPageWidgetsSchema = z.object({
  cover: z.array(BookWidgetInstanceSchema).max(24).optional(),
  cover_inside: z.array(BookWidgetInstanceSchema).max(24).optional(),
  back_cover_inside: z.array(BookWidgetInstanceSchema).max(24).optional(),
  back_cover: z.array(BookWidgetInstanceSchema).max(24).optional(),
  title_page: z.array(BookWidgetInstanceSchema).max(24).optional(),
  copyright: z.array(BookWidgetInstanceSchema).max(24).optional(),
});
export type FrontMatterPageWidgets = z.infer<
  typeof FrontMatterPageWidgetsSchema
>;
export type FrontMatterPageDirections = z.infer<
  typeof FrontMatterPageDirectionsSchema
>;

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
  prefix: z.string().max(20).optional(),
  suffix: z.string().max(20).optional(),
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

export const BookPageMarginsSchema = z.object({
  topMm: z.coerce.number().int().min(0).max(80),
  bottomMm: z.coerce.number().int().min(0).max(80),
  spineMm: z.coerce.number().int().min(0).max(80),
  foreEdgeMm: z.coerce.number().int().min(0).max(80),
});
export type BookPageMarginsMm = z.infer<typeof BookPageMarginsSchema>;

/** 全局自定义页边距（天头/地脚/左边/右边，单位 mm）：渲染期等比缩放版心、排版与分页不变。 */
export const BookCustomPageMarginsSchema = z.object({
  topMm: z.coerce.number().min(0).max(60),
  bottomMm: z.coerce.number().min(0).max(60),
  leftMm: z.coerce.number().min(0).max(60),
  rightMm: z.coerce.number().min(0).max(60),
});
export type BookCustomPageMarginsMm = z.infer<
  typeof BookCustomPageMarginsSchema
>;

export const BookProseTextStyleSchema = z.object({
  fontFamily: z.enum(BOOK_FONT_FAMILIES),
  fontSizePt: z.coerce.number().min(8).max(72),
});
export type BookProseTextStyle = z.infer<typeof BookProseTextStyleSchema>;

/** 谱文默认排版体例（正文、标题 1–3 字体字号与行距），带入谱文编辑器与成书渲染 */
export const BookProseTypographySchema = z.object({
  body: BookProseTextStyleSchema.optional(),
  h1: BookProseTextStyleSchema.optional(),
  h2: BookProseTextStyleSchema.optional(),
  h3: BookProseTextStyleSchema.optional(),
  lineHeight: z.coerce.number().min(1).max(3).optional(),
});
export type BookProseTypography = z.infer<typeof BookProseTypographySchema>;

/** 目录分级字体字号设置（标题、章节、条目），Web 预览与 PDF 导出同步生效 */
export const BookTocTypographySchema = z.object({
  title: BookProseTextStyleSchema.optional(),
  chapter: BookProseTextStyleSchema.optional(),
  entry: BookProseTextStyleSchema.optional(),
});
export type BookTocTypography = z.infer<typeof BookTocTypographySchema>;

/** 目录制表符前导符样式（ADR-0216）：none=纯文本无前导符，dotted=点线，dashed=虚线，solid=实线 */
export const BOOK_TOC_LEADER_STYLES = [
  "none",
  "dotted",
  "dashed",
  "solid",
] as const;
export type BookTocLeaderStyle = (typeof BOOK_TOC_LEADER_STYLES)[number];

/** 目录单级标题配置（显隐开关 + 缩进毫米数，ADR-0216） */
export const BookTocLevelConfigSchema = z.object({
  visible: z.boolean().optional(),
  indentMm: z.coerce.number().min(0).max(40).optional(),
});
export type BookTocLevelConfig = z.infer<typeof BookTocLevelConfigSchema>;

/** 目录 1/2/3 级标题配置（ADR-0216） */
export const BookTocLevelsConfigSchema = z.object({
  level1: BookTocLevelConfigSchema.optional(),
  level2: BookTocLevelConfigSchema.optional(),
  level3: BookTocLevelConfigSchema.optional(),
});
export type BookTocLevelsConfig = z.infer<typeof BookTocLevelsConfigSchema>;

/** 单册谱书可选体例/版式覆写（ADR-0171）：新建选不同谱例或单册微调时存入 publishingMeta，缺省继承家族默认母版。 */
export const BookLayoutOverrideSchema = z.object({
  bindingStyle: z.enum(BOOK_BINDING_STYLES).optional(),
  lineageStyle: z.enum(BOOK_LINEAGE_STYLES).optional(),
  paperSize: z.enum(BOOK_PAPER_SIZES).optional(),
  borderStyle: z.enum(BOOK_BORDER_STYLES).optional(),
  fontFamily: z.enum(BOOK_FONT_FAMILIES).optional(),
  density: z.enum(BOOK_DENSITIES).optional(),
  fishtailStyle: z.enum(BOOK_FISHTAIL_STYLES).optional(),
  showHallName: z.boolean().optional(),
  showHeaderName: z.boolean().optional(),
  pageNumberStyle: z.enum(BOOK_PAGE_NUMBER_STYLES).optional(),
  openDirection: z.enum(BOOK_OPEN_DIRECTIONS).optional(),
  showToc: z.boolean().optional(),
  tocStyle: z.enum(BOOK_WRITING_DIRECTIONS).optional(),
  tocPageNumberStyle: z.enum(BOOK_TOC_PAGE_NUMBER_STYLES).optional(),
  tocShowPageNumbers: z.boolean().optional(),
  tocLeaderStyle: z.enum(BOOK_TOC_LEADER_STYLES).optional(),
  tocLevels: BookTocLevelsConfigSchema.optional(),
  tocTypography: BookTocTypographySchema.optional(),
  articleDirection: z.enum(BOOK_WRITING_DIRECTIONS).optional(),
  headerStyle: z.enum(BOOK_HEADER_STYLES).optional(),
  showDiaoxian: z.boolean().optional(),
  showShixi: z.boolean().optional(),
  showIndexTable: z.boolean().optional(),
  indexTableStyle: z.enum(BOOK_WRITING_DIRECTIONS).optional(),
  indexTableColumns: z
    .union([z.literal(3), z.literal(4), z.literal(5), z.literal(6)])
    .optional(),
  scriptConversion: z.enum(BOOK_SCRIPT_CONVERSIONS).optional(),
  generationTitleBorderStyle: z
    .enum(BOOK_GENERATION_TITLE_BORDER_STYLES)
    .optional(),
  lineageTreeStyle: z.enum(BOOK_WRITING_DIRECTIONS).optional(),
  lineageTreeVariant: z.enum(BOOK_LINEAGE_TREE_VARIANTS).optional(),
  lineageLineColor: z.enum(BOOK_LINEAGE_LINE_COLORS).optional(),
  lineagePersonPageRef: z.enum(BOOK_LINEAGE_PERSON_PAGE_REFS).optional(),
  lineageTreeGenerations: z.coerce.number().int().min(5).max(10).optional(),
  showTreeSpouse: z.boolean().optional(),
  chartMemberScope: z.enum(BOOK_CHART_MEMBER_SCOPES).optional(),
  registerStyle: z.enum(BOOK_REGISTER_STYLES).optional(),
  registerDirection: z.enum(BOOK_REGISTER_DIRECTIONS).optional(),
  eulerChartMode: z.enum(BOOK_EULER_CHART_MODES).optional(),
  showBiography: z.boolean().optional(),
  biographyFields: z.array(z.enum(BOOK_BIOGRAPHY_FIELDS)).optional(),
  biographyPunctuation: z.enum(BOOK_PUNCTUATION_STYLES).optional(),
  childrenPunctuation: z.enum(BOOK_PUNCTUATION_STYLES).optional(),
  photoDisplayMode: z.enum(BOOK_PHOTO_DISPLAY_MODES).optional(),
  emptyBiographyPolicy: z.enum(BOOK_EMPTY_BIO_POLICIES).optional(),
  lineageEntryOrder: z.enum(BOOK_LINEAGE_ENTRY_ORDERS).optional(),
  childrenOrderPolicy: z.enum(BOOK_CHILDREN_ORDER_POLICIES).optional(),
  birthDateFormat: z.enum(BOOK_BIRTH_DATE_FORMATS).optional(),
  deathDateFormat: z.enum(BOOK_DEATH_DATE_FORMATS).optional(),
  biographyTemplate: BookBiographyTemplateSchema.optional(),
  pageMarginsMm: BookPageMarginsSchema.optional(),
  customPageMargins: BookCustomPageMarginsSchema.optional(),
  proseTypography: BookProseTypographySchema.optional(),
});
export type BookLayoutOverride = z.infer<typeof BookLayoutOverrideSchema>;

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
  receiptNoMode: z.enum(["hidden", "blank", "manual"]).optional(),
  coverPattern: BookCoverPatternSchema.optional(),
  coverTitleSlipStyle: BookCoverTitleSlipStyleSchema.optional(),
  volumeTitle: z.string().max(80).optional(),
  customPageBgModes: FrontMatterBgModesSchema.optional(),
  customPageImages: FrontMatterBgImagesSchema.optional(),
  customPageBackgroundColors: FrontMatterBgColorsSchema.optional(),
  customPageDirections: FrontMatterPageDirectionsSchema.optional(),
  customPageWidgets: FrontMatterPageWidgetsSchema.optional(),
  coverInsideText: z.string().max(600).optional(),
  backCoverInsideText: z.string().max(600).optional(),
  bookFormat: z.string().max(60).optional(),
  printSheets: z.string().max(40).optional(),
  printRun: z.string().max(40).optional(),
  issueDate: z.string().max(60).optional(),
  hiddenFields: z.array(z.string().max(40)).max(60).optional(),
  pageTemplates: BookPageTemplatesSchema.optional(),
  fieldStyles: z
    .record(z.string().max(40), FrontMatterFieldTypographySchema)
    .optional(),
  showCoverJunwang: z.boolean().optional(),
  showCoverHallName: z.boolean().optional(),
  showCoverVolume: z.boolean().optional(),
  showCoverEditor: z.boolean().optional(),
  showCoverBookName: z.boolean().optional(),
  showCoverVolumeNo: z.boolean().optional(),
  showCoverVolumeTitle: z.boolean().optional(),
  showCoverEditionRound: z.boolean().optional(),
  showCoverCompilationDate: z.boolean().optional(),
  showTitlePageBookName: z.boolean().optional(),
  showTitlePageVolumeTitle: z.boolean().optional(),
  showTitlePageVolumeNo: z.boolean().optional(),
  showTitlePageJunwang: z.boolean().optional(),
  showTitlePageHallName: z.boolean().optional(),
  coverYear: z.string().max(40).optional(),
  showBackCoverJunwang: z.boolean().optional(),
  showBackCoverHallName: z.boolean().optional(),
  showBackCoverSeal: z.boolean().optional(),
  showBackCoverCustodyNote: z.boolean().optional(),
  showCopyrightQr: z.boolean().optional(),
  copyrightQrImageUrl: z.string().max(1000).optional(),
  /** 单册可选体例/版式覆写（ADR-0171） */
  layoutOverride: BookLayoutOverrideSchema.optional(),
});
export type BookPublishingMeta = z.infer<typeof BookPublishingMetaSchema>;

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
  showCoverJunwang: z.boolean().optional(),
  showCoverHallName: z.boolean().optional(),
  showCoverVolume: z.boolean().optional(),
  showCoverEditor: z.boolean().optional(),
  showCoverBookName: z.boolean().optional(),
  showCoverVolumeNo: z.boolean().optional(),
  showCoverVolumeTitle: z.boolean().optional(),
  showCoverEditionRound: z.boolean().optional(),
  showCoverCompilationDate: z.boolean().optional(),
  showTitlePageBookName: z.boolean().optional(),
  showTitlePageVolumeTitle: z.boolean().optional(),
  showTitlePageVolumeNo: z.boolean().optional(),
  showTitlePageJunwang: z.boolean().optional(),
  showTitlePageHallName: z.boolean().optional(),
  showBackCoverJunwang: z.boolean().optional(),
  showBackCoverHallName: z.boolean().optional(),
  showBackCoverSeal: z.boolean().optional(),
  showBackCoverCustodyNote: z.boolean().optional(),
  coverPattern: BookCoverPatternSchema.optional(),
  coverTitleSlipStyle: BookCoverTitleSlipStyleSchema.optional(),
  publishingMeta: BookPublishingMetaSchema.optional(),
  // 精细版式配置（ADR-0109）：全部可选，兼容历史草稿与已发布快照
  openDirection: z.enum(BOOK_OPEN_DIRECTIONS).optional(),
  showToc: z.boolean().optional(),
  tocStyle: z.enum(BOOK_WRITING_DIRECTIONS).optional(),
  tocPageNumberStyle: z.enum(BOOK_TOC_PAGE_NUMBER_STYLES).optional(),
  tocShowPageNumbers: z.boolean().optional(),
  tocLeaderStyle: z.enum(BOOK_TOC_LEADER_STYLES).optional(),
  tocLevels: BookTocLevelsConfigSchema.optional(),
  tocTypography: BookTocTypographySchema.optional(),
  /** 谱文默认排向（ADR-0185）：与装订方式解耦；缺省按欧/苏竖排、现代/精装横排回退 */
  articleDirection: z.enum(BOOK_WRITING_DIRECTIONS).optional(),
  headerStyle: z.enum(BOOK_HEADER_STYLES).optional(),
  showDiaoxian: z.boolean().optional(),
  showShixi: z.boolean().optional(),
  showIndexTable: z.boolean().optional(),
  indexTableStyle: z.enum(BOOK_WRITING_DIRECTIONS).optional(),
  indexTableColumns: z
    .union([z.literal(3), z.literal(4), z.literal(5), z.literal(6)])
    .optional(),
  scriptConversion: z.enum(BOOK_SCRIPT_CONVERSIONS).optional(),
  generationTitleBorderStyle: z
    .enum(BOOK_GENERATION_TITLE_BORDER_STYLES)
    .optional(),
  lineageTreeStyle: z.enum(BOOK_WRITING_DIRECTIONS).optional(),
  lineageTreeVariant: z.enum(BOOK_LINEAGE_TREE_VARIANTS).optional(),
  lineageLineColor: z.enum(BOOK_LINEAGE_LINE_COLORS).optional(),
  lineagePersonPageRef: z.enum(BOOK_LINEAGE_PERSON_PAGE_REFS).optional(),
  lineageTreeGenerations: z.coerce.number().int().min(5).max(10).optional(),
  showTreeSpouse: z.boolean().optional(),
  chartMemberScope: z.enum(BOOK_CHART_MEMBER_SCOPES).optional(),
  registerStyle: z.enum(BOOK_REGISTER_STYLES).optional(),
  registerDirection: z.enum(BOOK_REGISTER_DIRECTIONS).optional(),
  eulerChartMode: z.enum(BOOK_EULER_CHART_MODES).optional(),
  showBiography: z.boolean().optional(),
  biographyFields: z.array(z.enum(BOOK_BIOGRAPHY_FIELDS)).optional(),
  biographyPunctuation: z.enum(BOOK_PUNCTUATION_STYLES).optional(),
  childrenPunctuation: z.enum(BOOK_PUNCTUATION_STYLES).optional(),
  photoDisplayMode: z.enum(BOOK_PHOTO_DISPLAY_MODES).optional(),
  emptyBiographyPolicy: z.enum(BOOK_EMPTY_BIO_POLICIES).optional(),
  lineageEntryOrder: z.enum(BOOK_LINEAGE_ENTRY_ORDERS).optional(),
  childrenOrderPolicy: z.enum(BOOK_CHILDREN_ORDER_POLICIES).optional(),
  birthDateFormat: z.enum(BOOK_BIRTH_DATE_FORMATS).optional(),
  deathDateFormat: z.enum(BOOK_DEATH_DATE_FORMATS).optional(),
  biographyTemplate: BookBiographyTemplateSchema.optional(),
  /** 可选物理页边距覆盖（单位 mm，ADR-0127）；缺省按装订方式自动取默认物理页边距 */
  pageMarginsMm: BookPageMarginsSchema.optional(),
  /** 全局自定义页边距（天头/地脚/左边/右边，单位 mm）：渲染期等比缩放版心，排版与分页不变 */
  customPageMargins: BookCustomPageMarginsSchema.optional(),
  /** 谱文默认字体字号与行距（正文、标题 1–3、行距），带入谱文编辑与成书渲染 */
  proseTypography: BookProseTypographySchema.optional(),
});
export type BookLayoutConfigInput = z.infer<typeof BookLayoutConfigSchema>;

/** 家族级封面与扉页公共版权默认文案（ADR-0155）：归家族唯一配置，单本谱书自动继承。 */
export const FamilyFrontMatterDefaultsSchema = z.object({
  showCoverPage: z.boolean().optional(),
  showTitlePage: z.boolean().optional(),
  bookName: z.string().max(200).optional(),
  coverSubtitle: z.string().max(80).optional(),
  editionRound: z.string().max(60).optional(),
  coverYear: z.string().max(40).optional(),
  compilationDate: z.string().max(40).optional(),
  editor: z.string().max(120).optional(),
  responsibleEditor: z.string().max(60).optional(),
  editorialBoard: z.string().max(1200).optional(),
  publisher: z.string().max(200).optional(),
  summary: z.string().max(400).optional(),
  receiptNoMode: z.enum(["hidden", "blank", "manual"]).optional(),
  archiveCode: z.string().max(120).optional(),
  issueDate: z.string().max(60).optional(),
  coverInsideText: z.string().max(600).optional(),
  backCoverInsideText: z.string().max(600).optional(),
  bookFormat: z.string().max(60).optional(),
  printSheets: z.string().max(40).optional(),
  printRun: z.string().max(40).optional(),
  volumeTitle: z.string().max(80).optional(),
  customPageBgModes: FrontMatterBgModesSchema.optional(),
  customPageImages: FrontMatterBgImagesSchema.optional(),
  customPageBackgroundColors: FrontMatterBgColorsSchema.optional(),
  customPageDirections: FrontMatterPageDirectionsSchema.optional(),
  customPageWidgets: FrontMatterPageWidgetsSchema.optional(),
  showCopyrightQr: z.boolean().optional(),
  copyrightQrImageUrl: z.string().max(1000).optional(),
  hiddenFields: z.array(z.string().max(40)).max(60).optional(),
});
export type FamilyFrontMatterDefaults = z.infer<
  typeof FamilyFrontMatterDefaultsSchema
>;

/** 单套标准体例下独立保存的个性化参数桶（ADR-0194）。 */
export const BookPresetProfileSchema = z.object({
  bindingStyle: z.enum(BOOK_BINDING_STYLES).optional(),
  paperSize: z.enum(BOOK_PAPER_SIZES).optional(),
  borderStyle: z.enum(BOOK_BORDER_STYLES).optional(),
  generationTitleBorderStyle: z
    .enum(BOOK_GENERATION_TITLE_BORDER_STYLES)
    .optional(),
  headerStyle: z.enum(BOOK_HEADER_STYLES).optional(),
  pageNumberStyle: z.enum(BOOK_PAGE_NUMBER_STYLES).optional(),
  lineageTreeStyle: z.enum(BOOK_WRITING_DIRECTIONS).optional(),
  lineageTreeVariant: z.enum(BOOK_LINEAGE_TREE_VARIANTS).optional(),
  lineageLineColor: z.enum(BOOK_LINEAGE_LINE_COLORS).optional(),
  lineagePersonPageRef: z.enum(BOOK_LINEAGE_PERSON_PAGE_REFS).optional(),
  lineageTreeGenerations: z.coerce.number().int().min(5).max(10).optional(),
  registerStyle: z.enum(BOOK_REGISTER_STYLES).optional(),
  eulerChartMode: z.enum(BOOK_EULER_CHART_MODES).optional(),
  photoDisplayMode: z.enum(BOOK_PHOTO_DISPLAY_MODES).optional(),
});
export type BookPresetProfileInput = z.infer<typeof BookPresetProfileSchema>;

/** 5 套标准体例个性化参数显式映射表（避免 z.record(enum) 影响 OpenAPI 生成）。 */
export const BookPresetProfilesMapSchema = z.object({
  modern_horizontal: BookPresetProfileSchema.optional(),
  euler_vertical: BookPresetProfileSchema.optional(),
  euler_horizontal: BookPresetProfileSchema.optional(),
  su_vertical: BookPresetProfileSchema.optional(),
  su_horizontal: BookPresetProfileSchema.optional(),
});
export type BookPresetProfilesMap = z.infer<typeof BookPresetProfilesMapSchema>;

/** 家族级 1:1 成书体例与生成母版配置（ADR-0154 / ADR-0155 / ADR-0194）：剥离单本卷册 publishingMeta / startPageNo。 */
export const FamilyLayoutConfigSchema = BookLayoutConfigSchema.omit({
  startPageNo: true,
  publishingMeta: true,
}).extend({
  pageTemplates: BookPageTemplatesSchema.optional(),
  frontMatterFieldStyles: z
    .record(z.string().max(40), FrontMatterFieldTypographySchema)
    .optional(),
  frontMatterDefaults: FamilyFrontMatterDefaultsSchema.optional(),
  /** 5 套标准体例各自独立的个性化参数桶（ADR-0194，JSONB 零 SQL 迁移） */
  presetProfiles: BookPresetProfilesMapSchema.optional(),
  /** 家族默认成书起始页码（缺省为 1，新建谱书自动继承） */
  defaultVolumeNo: z.string().trim().max(40).optional(),
  defaultStartPageNo: z.coerce.number().int().min(1).max(99999).optional(),
});
export type FamilyLayoutConfigInput = z.infer<typeof FamilyLayoutConfigSchema>;

export const PartialFamilyLayoutConfigSchema =
  FamilyLayoutConfigSchema.partial();
export type PartialFamilyLayoutConfigInput = z.infer<
  typeof PartialFamilyLayoutConfigSchema
>;

export const UpdateFamilyLayoutConfigSchema = z.object({
  version: z.coerce.number().int().positive(),
  layoutConfig: FamilyLayoutConfigSchema,
});
export type UpdateFamilyLayoutConfigInput = z.infer<
  typeof UpdateFamilyLayoutConfigSchema
>;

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
  publishingMeta: BookPublishingMetaSchema.optional(),
  startPageNo: z.coerce.number().int().min(1).max(99999).optional(),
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
    publishingMeta: BookPublishingMetaSchema.optional(),
    startPageNo: z.coerce.number().int().min(1).max(99999).optional(),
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
      "cover_inside",
      "title_page",
      "copyright",
      "back_cover_inside",
      "back_cover",
      "blank_spacer",
      "toc",
      "article",
      "lineage_index",
      "lineage_tree",
      "lineage_table",
      "canvas_page",
    ]),
    sectionCode: z.enum([
      "preface",
      "body",
      "lineage",
      "appendix",
      "cover",
      "cover_inside",
      "title_page",
      "copyright",
      "back_cover_inside",
      "back_cover",
      "blank_spacer",
      "toc",
    ]),
    headerTitle: z.string(),
    eyebrowTitle: z.string(),
    hallName: z.string(),
    /** 谱文实际排向（ADR-0185）：历史快照缺省时由版式 articleDirection / 装订方式兜底 */
    writingDirection: z.enum(BOOK_WRITING_DIRECTIONS).optional(),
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

export const BookPrintJobIdParamsSchema = z.object({
  projectId: z.uuid(),
  bookId: z.uuid(),
  editionId: z.uuid(),
  jobId: z.uuid(),
});

export const CreateBookPrintJobSchema = z.object({
  /** 导出档位：`print` = 印刷级 PDF/X-4（CMYK/300DPI 无损 ZIP/3mm 出血）；`digital` = 电子版/分享版（RGB/120DPI/无出血/可搜索文字层）。 */
  profile: z.enum(["print", "digital"]).optional().default("print"),
  includeCropMarks: z.boolean().optional().default(false),
  /**
   * 前端统一绘制管线实时录制的逐页矢量绘制指令流（BookDisplayList JSON 经 gzip+base64 压缩，ADR-0152 Slice B）。
   */
  displayListGzipBase64: z
    .string()
    .min(1)
    .max(25 * 1024 * 1024)
    .optional(),
});
export type CreateBookPrintJobInput = z.infer<typeof CreateBookPrintJobSchema>;

export const BookQrCodeResponseSchema = z.object({
  code: z.string(),
  qrUrl: z.string(),
  qrImageDataUrl: z.string().optional(),
  mode: z.enum(["miniprogram", "dev", "fallback"]),
  fallbackReason: z.string().nullable().optional(),
});
export type BookQrCodeResponse = z.infer<typeof BookQrCodeResponseSchema>;

export const GEDCOM_PREVIEW_MODES = ["create", "replace", "merge"] as const;
export type GedcomPreviewMode = (typeof GEDCOM_PREVIEW_MODES)[number];

export const GEDCOM_EXISTING_IMPORT_MODES = ["replace", "merge"] as const;
export type GedcomExistingImportMode =
  (typeof GEDCOM_EXISTING_IMPORT_MODES)[number];

export const PreviewGedcomSchema = z.object({
  gedcomText: z
    .string()
    .min(1, "GEDCOM 文件内容不能为空")
    .max(10 * 1024 * 1024, "GEDCOM 文件不能超过 10MB"),
  encoding: z.string().trim().max(120).optional(),
  mode: z.enum(GEDCOM_PREVIEW_MODES).optional(),
  targetLineageId: z.uuid().optional(),
});
export type PreviewGedcomInput = z.infer<typeof PreviewGedcomSchema>;

export const ImportGedcomSchema = z.object({
  name: z.string().trim().min(1, "世系名称不能为空").max(120).optional(),
  folderId: z.uuid().nullable().optional(),
  gedcomText: z
    .string()
    .min(1, "GEDCOM 文件内容不能为空")
    .max(10 * 1024 * 1024, "GEDCOM 文件不能超过 10MB"),
  encoding: z.string().trim().max(120).optional(),
  mode: z.enum(GEDCOM_EXISTING_IMPORT_MODES).optional(),
});
export type ImportGedcomInput = z.infer<typeof ImportGedcomSchema>;

export const GEDCOM_MERGE_DECISION_ACTIONS = [
  "merge",
  "create",
  "skip",
] as const;
export type GedcomMergeDecisionAction =
  (typeof GEDCOM_MERGE_DECISION_ACTIONS)[number];

export const GedcomMergeDecisionSchema = z
  .object({
    xref: z.string().trim().min(1).max(64),
    action: z.enum(GEDCOM_MERGE_DECISION_ACTIONS),
    targetPersonId: z.uuid().optional(),
  })
  .superRefine((val, ctx) => {
    if (val.action === "merge" && !val.targetPersonId) {
      ctx.addIssue({
        code: "custom",
        path: ["targetPersonId"],
        message: "选择合并到已有族人时必须指定目标族人 ID",
      });
    }
  });
export type GedcomMergeDecision = z.infer<typeof GedcomMergeDecisionSchema>;

export const MergeGedcomSchema = z.object({
  gedcomText: z
    .string()
    .min(1, "GEDCOM 文件内容不能为空")
    .max(10 * 1024 * 1024, "GEDCOM 文件不能超过 10MB"),
  encoding: z.string().trim().max(120).optional(),
  decisions: z.array(GedcomMergeDecisionSchema).max(5000).optional(),
});
export type MergeGedcomInput = z.infer<typeof MergeGedcomSchema>;

export const EXCEL_IMPORT_MODES = ["create", "merge"] as const;
export type ExcelImportMode = (typeof EXCEL_IMPORT_MODES)[number];

export const PreviewExcelLineageSchema = z.object({
  fileName: z.string().trim().min(1, "文件名不能为空").max(255),
  contentBase64: z
    .string()
    .min(1, "表格文件内容不能为空")
    .max(8 * 1024 * 1024, "表格文件不能超过 5MB"),
  lineageName: z.string().trim().min(1).max(120).optional(),
  mode: z.enum(EXCEL_IMPORT_MODES).optional(),
  targetLineageId: z.uuid().optional(),
});
export type PreviewExcelLineageInput = z.infer<
  typeof PreviewExcelLineageSchema
>;

export const CommitExcelLineageSchema = z
  .object({
    fileName: z.string().trim().min(1, "文件名不能为空").max(255),
    contentBase64: z
      .string()
      .min(1, "表格文件内容不能为空")
      .max(8 * 1024 * 1024, "表格文件不能超过 5MB"),
    lineageName: z
      .string()
      .trim()
      .min(1, "世系名称不能为空")
      .max(120)
      .optional(),
    folderId: z.uuid().nullable().optional(),
    mode: z.enum(EXCEL_IMPORT_MODES).default("create"),
    targetLineageId: z.uuid().optional(),
  })
  .superRefine((val, ctx) => {
    if (val.mode === "merge" && !val.targetLineageId) {
      ctx.addIssue({
        code: "custom",
        path: ["targetLineageId"],
        message: "追加合并到已有世系时必须指定目标世系",
      });
    }
  });
export type CommitExcelLineageInput = z.infer<typeof CommitExcelLineageSchema>;

// ---- Person Binding (ADR-0077 / ADR-0104) ----

export const AdminBindMemberPersonSchema = z.object({
  personId: z.uuid(),
});
export type AdminBindMemberPersonInput = z.infer<
  typeof AdminBindMemberPersonSchema
>;

export const CreatePersonBindingRequestSchema = z.object({
  personId: z.uuid(),
  contactPhone: z.string().trim().max(32).optional(),
  verificationNote: z.string().trim().max(500).optional(),
});
export type CreatePersonBindingRequestInput = z.infer<
  typeof CreatePersonBindingRequestSchema
>;

export const RejectPersonBindingRequestSchema = z.object({
  reason: z.string().trim().max(200).optional(),
});
export type RejectPersonBindingRequestInput = z.infer<
  typeof RejectPersonBindingRequestSchema
>;

export const SendPersonBindingSmsSchema = z.object({
  personId: z.uuid(),
  phone: z.string().trim().min(7).max(32),
});
export type SendPersonBindingSmsInput = z.infer<
  typeof SendPersonBindingSmsSchema
>;

export const ConfirmPersonBindingSmsSchema = z.object({
  personId: z.uuid(),
  phone: z.string().trim().min(7).max(32),
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "请输入 6 位数字验证码"),
});
export type ConfirmPersonBindingSmsInput = z.infer<
  typeof ConfirmPersonBindingSmsSchema
>;

export const PersonBindingRequestIdParamsSchema = z.object({
  projectId: z.uuid(),
  requestId: z.uuid(),
});

// ---- OpenAPI Codegen Type Helpers (ADR-0120) ----

export type SchemaOutput<S extends z.ZodType> = z.output<S>;
