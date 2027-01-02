/** 家族成员单表四角色（ADR-0078 / ADR-0154）：owner / admin / editor / viewer。 */
export {
  MEMBER_ROLES,
  type MemberRole,
  PROJECT_ACTIONS,
  type ProjectAction,
} from "@yunpu/genealogy-core";

/** 家族成员角色列表（owner / admin / editor / viewer）；owner / admin 通过成员管理升任。 */
export const PROJECT_COLLABORATOR_ROLES = [
  "owner",
  "admin",
  "editor",
  "viewer",
] as const;
export type ProjectCollaboratorRole =
  (typeof PROJECT_COLLABORATOR_ROLES)[number];

/** 邀请只能授予 editor / viewer；owner 必须通过成员管理升任（ADR-0078）。 */
export const PROJECT_INVITE_ROLES = ["editor", "viewer"] as const;
export type ProjectInviteRole = (typeof PROJECT_INVITE_ROLES)[number];

/** 敏感字段常量（ADR-0076）：viewer 读路径一律剔除。 */
export const SENSITIVE_FIELDS = [
  "phone",
  "wechat",
  "email",
  "address",
] as const;
export type SensitiveField = (typeof SENSITIVE_FIELDS)[number];

/** 审计留痕固定动作枚举（ADR-0076 / ADR-0077）。 */
export const AUDIT_ACTIONS = [
  "member.grant",
  "member.revoke",
  "member.role_change",
  "project.delete",
  "person.bind",
  "person.unbind",
  "census.task.create",
  "census.task.update",
  "census.submission.approve",
  "census.submission.reject",
] as const;

/** 账号绑定世系人物核验方式（ADR-0077）。 */
export const PERSON_BINDING_VERIFICATION_METHODS = [
  "direct",
  "sms_phone",
] as const;
export type PersonBindingVerificationMethod =
  (typeof PERSON_BINDING_VERIFICATION_METHODS)[number];
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export const INVITE_STATUSES = ["pending", "accepted", "revoked"] as const;
export type InviteStatus = (typeof INVITE_STATUSES)[number];

export const INVITE_KINDS = ["targeted", "link"] as const;
export type InviteKind = (typeof INVITE_KINDS)[number];

export const JOIN_REQUEST_STATUSES = [
  "pending",
  "approved",
  "rejected",
] as const;
export type JoinRequestStatus = (typeof JOIN_REQUEST_STATUSES)[number];

export const INVITE_DELIVERY_CHANNELS = ["sms", "email", "link"] as const;
export type InviteDeliveryChannel = (typeof INVITE_DELIVERY_CHANNELS)[number];

export const PROJECT_STATUSES = [
  "planning",
  "in_progress",
  "completed",
] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

/** 家族成员邀请下放策略（ADR-0136）。 */
export const MEMBER_INVITE_POLICIES = [
  "disabled",
  "invite_only",
  "delegated_approval",
] as const;
export type MemberInvitePolicy = (typeof MEMBER_INVITE_POLICIES)[number];

export const PERSON_SEXES = ["male", "female", "unknown", "other"] as const;
export type PersonSex = (typeof PERSON_SEXES)[number];

export const VISIBILITY_LEVELS = ["public", "clan", "editors_only"] as const;
export type VisibilityLevel = (typeof VISIBILITY_LEVELS)[number];

export const ACCOUNT_PRIVACY_LEVELS = ["public", "partial", "private"] as const;
export type AccountPrivacyLevel = (typeof ACCOUNT_PRIVACY_LEVELS)[number];

// ADR-0147: account profile / join-request profile sex converges to the same
// three values as the person editor (male | female | unknown).
export const ACCOUNT_PROFILE_SEXES = ["male", "female", "unknown"] as const;
export type AccountProfileSex = (typeof ACCOUNT_PROFILE_SEXES)[number];

export function normalizeAccountPrivacy(
  value: string | null | undefined,
): AccountPrivacyLevel {
  return value === "partial" || value === "private" ? value : "public";
}

export const DATA_ORIGINS = ["asserted", "imported", "inferred"] as const;
export type DataOrigin = (typeof DATA_ORIGINS)[number];

export const RELATION_KINDS = [
  "biological_parent",
  "adoptive_parent",
  "ritual_heir",
  "step_parent",
  "foster_parent",
  "spouse",
  "partner",
] as const;
export type RelationKind = (typeof RELATION_KINDS)[number];

/** API write subset now exposes all 7 database RELATION_KINDS. */
export const LINEAGE_PARENT_RELATION_KINDS = [
  "biological_parent",
  "adoptive_parent",
  "ritual_heir",
] as const;
export type LineageParentRelationKind =
  (typeof LINEAGE_PARENT_RELATION_KINDS)[number];

export const API_RELATION_KINDS = RELATION_KINDS;
export type ApiRelationKind = RelationKind;

export const PERSON_NAME_KINDS = [
  "formal",
  "common",
  "aka",
  "courtesy",
  "art",
  "milk",
  "genealogy",
  "title",
  "posthumous",
  "former",
  "other",
] as const;

export const EDUCATION_LEVEL_OPTIONS = [
  "小学",
  "初中",
  "高中",
  "中专",
  "大专",
  "本科",
  "硕士",
  "博士",
  "其他",
] as const;
export type EducationLevelOption = (typeof EDUCATION_LEVEL_OPTIONS)[number];
export type PersonNameKind = (typeof PERSON_NAME_KINDS)[number];

export const PERSON_ATTRIBUTE_KINDS = [
  "phone",
  "wechat",
  "email",
  "address",
  "custom",
] as const;
export type PersonAttributeKind = (typeof PERSON_ATTRIBUTE_KINDS)[number];

export const PERSON_EVENT_TYPES = [
  "birth",
  "death",
  "burial",
  "reburial",
  "cremation",
  "adoption",
  "engagement",
  "marriage",
  "divorce",
  "education",
  "degree",
  "graduation",
  "career",
  "military_service",
  "retirement",
  "residence",
  "emigration",
  "immigration",
  "other",
] as const;
export type PersonEventType = (typeof PERSON_EVENT_TYPES)[number];

/** ADR-0147 / ADR-0158：UI 新建选择器展示的 11 个个人核心事件（含迁葬）。 */
export const PRIMARY_PERSON_EVENT_TYPES = [
  "birth",
  "death",
  "burial",
  "reburial",
  "cremation",
  "adoption",
  "career",
  "residence",
  "education",
  "retirement",
  "other",
] as const;

/** ADR-0147：保留数据库与 GEDCOM 兼容、新建选择器默认隐藏的 5 个历史/细分事件。 */
export const COMPAT_PERSON_EVENT_TYPES = [
  "degree",
  "graduation",
  "military_service",
  "emigration",
  "immigration",
] as const;

export const COUPLE_EVENT_TYPES = [
  "engagement",
  "marriage",
  "divorce",
] as const;
export type CoupleEventType = (typeof COUPLE_EVENT_TYPES)[number];

export const SINGLETON_VITAL_EVENT_TYPES = ["birth", "death"] as const;

export const MEDIA_NAMESPACES = ["projects", "article-assets"] as const;
export type MediaNamespaceKind = (typeof MEDIA_NAMESPACES)[number];

export const MEDIA_IMAGE_MIME_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
] as const;
export type MediaImageMimeType = (typeof MEDIA_IMAGE_MIME_TYPES)[number];

export const MEDIA_LINK_TARGET_TYPES = [
  "person",
  "person_event",
  "person_relation",
] as const;
export type MediaLinkTargetType = (typeof MEDIA_LINK_TARGET_TYPES)[number];

export const MEDIA_LINK_ROLES = [
  "avatar",
  "gallery",
  "document",
  "tombstone",
] as const;
export type MediaLinkRole = (typeof MEDIA_LINK_ROLES)[number];

export const FOLDER_KINDS = ["lineage", "article", "book", "media"] as const;
export type FolderKind = (typeof FOLDER_KINDS)[number];

export const ARTICLE_DOC_TYPES = [
  "preface",
  "rules",
  "origin",
  "motto",
  "biography",
  "inscription",
  "custom",
] as const;
export type ArticleDocType = (typeof ARTICLE_DOC_TYPES)[number];

export const ARTICLE_STATUSES = ["draft", "review", "approved"] as const;
export type ArticleStatus = (typeof ARTICLE_STATUSES)[number];

export const ARTICLE_REVISION_KINDS = ["manual", "auto"] as const;
export type ArticleRevisionKind = (typeof ARTICLE_REVISION_KINDS)[number];

export const ARTICLE_PRIVACIES = ["public", "clan", "editors"] as const;
export type ArticlePrivacy = (typeof ARTICLE_PRIVACIES)[number];

export const ARTICLE_CITATION_SOURCE_TYPES = [
  "old_genealogy",
  "stele",
  "gazetteer",
  "oral",
  "archive",
] as const;
export type ArticleCitationSourceType =
  (typeof ARTICLE_CITATION_SOURCE_TYPES)[number];

export const BOOK_BINDING_STYLES = ["thread", "hardcover"] as const;
export type BookBindingStyle = (typeof BOOK_BINDING_STYLES)[number];

export const BOOK_LINEAGE_STYLES = ["euler", "su", "modern_double"] as const;
export type BookLineageStyle = (typeof BOOK_LINEAGE_STYLES)[number];

export const BOOK_STYLE_PRESET_IDS = [
  "modern_horizontal",
  "euler_vertical",
  "euler_horizontal",
  "su_vertical",
  "su_horizontal",
] as const;
export type BookStylePresetId = (typeof BOOK_STYLE_PRESET_IDS)[number];

export const BOOK_PAPER_SIZES = [
  "thread_185x290",
  "d16_210x285",
  "k16_185x260",
] as const;
export type BookPaperSize = (typeof BOOK_PAPER_SIZES)[number];

export const BOOK_BORDER_STYLES = [
  "double",
  "single",
  "ornate",
  "none",
] as const;
export type BookBorderStyle = (typeof BOOK_BORDER_STYLES)[number];

export const BOOK_FONT_FAMILIES = [
  "song",
  "hei",
  "zhaohua",
  "kinghwa",
  "kai",
  "fangsong",
] as const;
export type BookFontFamily = (typeof BOOK_FONT_FAMILIES)[number];

export const BOOK_DENSITIES = ["loose", "standard", "compact"] as const;
export type BookDensity = (typeof BOOK_DENSITIES)[number];

export const BOOK_FISHTAIL_STYLES = [
  "black",
  "white",
  "double",
  "none",
] as const;
export type BookFishtailStyle = (typeof BOOK_FISHTAIL_STYLES)[number];

export const BOOK_PAGE_NUMBER_STYLES = ["chinese", "arabic"] as const;
export type BookPageNumberStyle = (typeof BOOK_PAGE_NUMBER_STYLES)[number];

export const BOOK_TOC_PAGE_NUMBER_STYLES = [
  "arabic",
  "chinese_circle",
  "chinese_zero",
] as const;
export type BookTocPageNumberStyle =
  (typeof BOOK_TOC_PAGE_NUMBER_STYLES)[number];

export const BOOK_EDITION_PRINT_STATUSES = ["none", "finalized"] as const;
export type BookEditionPrintStatus =
  (typeof BOOK_EDITION_PRINT_STATUSES)[number];

export const BOOK_OPEN_DIRECTIONS = ["right", "left"] as const;
export type BookOpenDirection = (typeof BOOK_OPEN_DIRECTIONS)[number];

export const BOOK_WRITING_DIRECTIONS = ["vertical", "horizontal"] as const;
export type BookWritingDirection = (typeof BOOK_WRITING_DIRECTIONS)[number];

export const BOOK_CHART_MEMBER_SCOPES = [
  "all_members",
  "male_only_in_chart",
] as const;
export type BookChartMemberScope = (typeof BOOK_CHART_MEMBER_SCOPES)[number];

export const BOOK_REGISTER_DIRECTIONS = ["vertical", "horizontal"] as const;
export type BookRegisterDirection = (typeof BOOK_REGISTER_DIRECTIONS)[number];

export const BOOK_REGISTER_STYLES = [
  "euler_grid",
  "flow",
  "modern_table",
] as const;
export type BookRegisterStyle = (typeof BOOK_REGISTER_STYLES)[number];

export const BOOK_EULER_CHART_MODES = ["split", "inline_brief"] as const;
export type BookEulerChartMode = (typeof BOOK_EULER_CHART_MODES)[number];

export const BOOK_LINEAGE_TREE_VARIANTS = [
  "euler",
  "style_1",
  "style_2",
  "style_3",
] as const;
export type BookLineageTreeVariant =
  (typeof BOOK_LINEAGE_TREE_VARIANTS)[number];

export const BOOK_LINEAGE_LINE_COLORS = ["black", "red"] as const;
export type BookLineageLineColor = (typeof BOOK_LINEAGE_LINE_COLORS)[number];

export const BOOK_LINEAGE_PERSON_PAGE_REFS = [
  "below_arabic",
  "beside_chinese",
  "none",
] as const;
export type BookLineagePersonPageRef =
  (typeof BOOK_LINEAGE_PERSON_PAGE_REFS)[number];

export const BOOK_HEADER_STYLES = [
  "style_1",
  "style_2",
  "classical_3",
  "style_3",
  "tongzi",
  "tongzi_center",
  "none",
] as const;
export type BookHeaderStyle = (typeof BOOK_HEADER_STYLES)[number];

export const BOOK_INDEX_COLUMNS = [3, 4, 5, 6] as const;

export const BOOK_SCRIPT_CONVERSIONS = [
  "none",
  "simplified",
  "traditional",
] as const;
export type BookScriptConversion = (typeof BOOK_SCRIPT_CONVERSIONS)[number];

export const BOOK_GENERATION_TITLE_BORDER_STYLES = [
  "style_1",
  "style_2",
  "style_3",
  "style_4",
  "style_5",
  "style_6",
  "style_7",
  "style_8",
  "none",
] as const;
export type BookGenerationTitleBorderStyle =
  (typeof BOOK_GENERATION_TITLE_BORDER_STYLES)[number];
export type BookIndexColumnCount = (typeof BOOK_INDEX_COLUMNS)[number];

export const BOOK_BIOGRAPHY_FIELDS = [
  "aliases",
  "rank",
  "birth_date",
  "birth_place",
  "spouses",
  "children",
  "life_facts",
  "death_date",
  "age",
  "burial_place",
] as const;
export type BookBiographyField = (typeof BOOK_BIOGRAPHY_FIELDS)[number];

export const BOOK_BIOGRAPHY_ITEM_KEYS = [
  "rank",
  "zi",
  "hao",
  "generation_word",
  "title",
  "common_name",
  "other_names",
  "birth_date",
  "birth_place",
  "education",
  "career",
  "residence",
  "death_date",
  "age",
  "posthumous",
  "burial_place",
  "cremation",
  "reburial",
  "spouses",
  "children",
  "other_facts",
] as const;
export type BookBiographyItemKey = (typeof BOOK_BIOGRAPHY_ITEM_KEYS)[number];

export const BOOK_BIOGRAPHY_SPOUSE_ITEM_KEYS = [
  "zi",
  "hao",
  "title",
  "common_name",
  "other_names",
  "birth_date",
  "birth_place",
  "education",
  "career",
  "residence",
  "death_date",
  "age",
  "posthumous",
  "burial_place",
  "cremation",
  "reburial",
] as const;
export type BookBiographySpouseItemKey =
  (typeof BOOK_BIOGRAPHY_SPOUSE_ITEM_KEYS)[number];

export const BOOK_BIOGRAPHY_PREFIXABLE_KEYS = [
  "zi",
  "hao",
  "common_name",
  "other_names",
  "birth_place",
  "education",
  "career",
  "residence",
  "other_facts",
  "posthumous",
  "burial_place",
] as const;
export type BookBiographyPrefixableKey =
  (typeof BOOK_BIOGRAPHY_PREFIXABLE_KEYS)[number];

export const BOOK_BIOGRAPHY_SEPARATORS = [
  "auto",
  "space",
  "newline",
  "none",
] as const;
export type BookBiographySeparator = (typeof BOOK_BIOGRAPHY_SEPARATORS)[number];

export const BOOK_BIOGRAPHY_DATE_STYLES = [
  "three_era",
  "gregorian",
  "lunar",
] as const;
export type BookBiographyDateStyle =
  (typeof BOOK_BIOGRAPHY_DATE_STYLES)[number];

export const BOOK_BIOGRAPHY_PLACE_GRANULARITIES = [
  "full",
  "detail_only",
  "region_only",
] as const;
export type BookBiographyPlaceGranularity =
  (typeof BOOK_BIOGRAPHY_PLACE_GRANULARITIES)[number];

export const BOOK_BIOGRAPHY_AGE_CONVENTIONS = ["virtual", "actual"] as const;
export type BookBiographyAgeConvention =
  (typeof BOOK_BIOGRAPHY_AGE_CONVENTIONS)[number];

export const BOOK_PUNCTUATION_STYLES = [
  "space",
  "punctuation",
  "punctuation_no_period",
  "punctuation_ellipsis",
  "none",
] as const;
export type BookPunctuationStyle = (typeof BOOK_PUNCTUATION_STYLES)[number];

export const BOOK_PHOTO_DISPLAY_MODES = [
  "none",
  "inline_euler",
  "standalone",
] as const;
export type BookPhotoDisplayMode = (typeof BOOK_PHOTO_DISPLAY_MODES)[number];

export const BOOK_EMPTY_BIO_POLICIES = [
  "all",
  "male_only",
  "female_only",
  "none",
  "self_none",
] as const;
export type BookEmptyBioPolicy = (typeof BOOK_EMPTY_BIO_POLICIES)[number];

export const BOOK_BIRTH_DATE_FORMATS = [
  "born_in",
  "date_born",
  "born_date",
] as const;
export type BookBirthDateFormat = (typeof BOOK_BIRTH_DATE_FORMATS)[number];

export const BOOK_DEATH_DATE_FORMATS = [
  "died_in",
  "date_died",
  "zu_date",
] as const;
export type BookDeathDateFormat = (typeof BOOK_DEATH_DATE_FORMATS)[number];

export const BOOK_LINEAGE_ENTRY_ORDERS = [
  "by_branch",
  "by_generation",
] as const;
export type BookLineageEntryOrder = (typeof BOOK_LINEAGE_ENTRY_ORDERS)[number];

export const BOOK_CHILDREN_ORDER_POLICIES = [
  "sons_first",
  "birth_mixed",
] as const;
export type BookChildrenOrderPolicy =
  (typeof BOOK_CHILDREN_ORDER_POLICIES)[number];
