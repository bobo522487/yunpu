export const MEMBER_ROLES = ["admin", "editor", "viewer"] as const;
export type MemberRole = (typeof MEMBER_ROLES)[number];

/** 家族协作者角色（ADR-0076）：仅允许编辑者与查看者，管理者由组织 owner/admin 推导。 */
export const PROJECT_COLLABORATOR_ROLES = ["editor", "viewer"] as const;
export type ProjectCollaboratorRole =
  (typeof PROJECT_COLLABORATOR_ROLES)[number];

/** 组织管理者角色（Better Auth organization 插件 member.role）。 */
export const ORG_MANAGER_ROLES = ["owner", "admin"] as const;
export type OrgManagerRole = (typeof ORG_MANAGER_ROLES)[number];

/** 显式四动作权限模型（ADR-0076）。 */
export const PROJECT_ACTIONS = [
  "read",
  "write",
  "manage_members",
  "delete_project",
] as const;
export type ProjectAction = (typeof PROJECT_ACTIONS)[number];

/** 敏感字段常量（ADR-0076）：viewer 读路径一律剔除。 */
export const SENSITIVE_FIELDS = [
  "id_card",
  "phone",
  "address",
  "email",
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
] as const;

/** 账号绑定谱系人物核验方式（ADR-0077）。 */
export const PERSON_BINDING_VERIFICATION_METHODS = [
  "direct",
  "sms_phone",
] as const;
export type PersonBindingVerificationMethod =
  (typeof PERSON_BINDING_VERIFICATION_METHODS)[number];
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export const ORGANIZATION_STATUSES = ["active", "archived"] as const;
export type OrganizationStatus = (typeof ORGANIZATION_STATUSES)[number];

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

export const PERSON_SEXES = ["male", "female", "unknown", "other"] as const;
export type PersonSex = (typeof PERSON_SEXES)[number];

export const VISIBILITY_LEVELS = ["public", "clan", "editors_only"] as const;
export type VisibilityLevel = (typeof VISIBILITY_LEVELS)[number];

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
  "courtesy",
  "art",
  "milk",
  "genealogy",
  "posthumous",
  "former",
  "other",
] as const;
export type PersonNameKind = (typeof PERSON_NAME_KINDS)[number];

export const PERSON_ATTRIBUTE_KINDS = [
  "id_card",
  "passport",
  "phone",
  "wechat",
  "email",
  "ethnicity",
  "religion",
  "occupation",
  "education_level",
  "clan_code",
  "custom",
] as const;
export type PersonAttributeKind = (typeof PERSON_ATTRIBUTE_KINDS)[number];

export const SENSITIVE_ATTRIBUTE_KINDS = ["id_card", "passport"] as const;
export type SensitiveAttributeKind = (typeof SENSITIVE_ATTRIBUTE_KINDS)[number];

export const PERSON_ADDRESS_KINDS = [
  "current",
  "hukou",
  "ancestral",
  "mailing",
  "work",
  "other",
] as const;
export type PersonAddressKind = (typeof PERSON_ADDRESS_KINDS)[number];

export const PERSON_EVENT_TYPES = [
  "birth",
  "death",
  "burial",
  "cremation",
  "adoption",
  "baptism",
  "education",
  "graduation",
  "degree",
  "career",
  "military_service",
  "retirement",
  "residence",
  "emigration",
  "immigration",
  "census",
  "will",
  "engagement",
  "marriage",
  "divorce",
  "annulment",
  "other",
] as const;
export type PersonEventType = (typeof PERSON_EVENT_TYPES)[number];

export const COUPLE_EVENT_TYPES = [
  "engagement",
  "marriage",
  "divorce",
  "annulment",
] as const;
export type CoupleEventType = (typeof COUPLE_EVENT_TYPES)[number];

export const SINGLETON_VITAL_EVENT_TYPES = [
  "birth",
  "death",
  "burial",
  "cremation",
] as const;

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

export const BOOK_PAPER_SIZES = [
  "thread_185x290",
  "a4_210x297",
  "k16_185x260",
] as const;
export type BookPaperSize = (typeof BOOK_PAPER_SIZES)[number];

export const BOOK_BORDER_STYLES = ["double", "single", "none"] as const;
export type BookBorderStyle = (typeof BOOK_BORDER_STYLES)[number];

export const BOOK_FONT_FAMILIES = ["song", "kai", "fangsong", "hei"] as const;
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

export const BOOK_EDITION_PRINT_STATUSES = ["none", "finalized"] as const;
export type BookEditionPrintStatus =
  (typeof BOOK_EDITION_PRINT_STATUSES)[number];

export const TABLE_NAMES = [
  "organization",
  "organization_member",
  "invite",
  "audit_log",
  "project",
  "folder",
  "lineage",
  "person",
  "person_name",
  "person_attribute",
  "person_address",
  "person_relation",
  "person_event",
  "lineage_projection",
  "media_asset",
  "media_link",
  "article",
  "article_revision",
  "book",
  "book_edition",
] as const;
export type TableName = (typeof TABLE_NAMES)[number];
