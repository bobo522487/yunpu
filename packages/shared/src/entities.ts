import { z } from "zod";
import {
  API_RELATION_KINDS,
  ARTICLE_DOC_TYPES,
  ARTICLE_PRIVACIES,
  ARTICLE_STATUSES,
  BOOK_BINDING_STYLES,
  BOOK_EDITION_PRINT_STATUSES,
  BOOK_LINEAGE_STYLES,
  BOOK_PAPER_SIZES,
  DATA_ORIGINS,
  FOLDER_KINDS,
  INVITE_DELIVERY_CHANNELS,
  INVITE_KINDS,
  INVITE_STATUSES,
  JOIN_REQUEST_STATUSES,
  MEDIA_IMAGE_MIME_TYPES,
  MEDIA_LINK_ROLES,
  MEDIA_LINK_TARGET_TYPES,
  MEDIA_NAMESPACES,
  MEMBER_ROLES,
  ORGANIZATION_STATUSES,
  PERSON_ADDRESS_KINDS,
  PERSON_ATTRIBUTE_KINDS,
  PERSON_BINDING_VERIFICATION_METHODS,
  PERSON_EVENT_TYPES,
  PERSON_NAME_KINDS,
  PERSON_SEXES,
  PROJECT_COLLABORATOR_ROLES,
  PROJECT_STATUSES,
  VISIBILITY_LEVELS,
} from "./enums.ts";
import {
  ArticleCitationSchema,
  ArticleContentJsonSchema,
  BookLayoutConfigSchema,
  BookSectionsSchema,
  CompiledPageSchema,
  CropRectSchema,
  GenealogyDateSchema,
  GenealogyPlaceSchema,
  PersonBirthInfoSchema,
  PersonDeathInfoSchema,
  PersonEventMetadataSchema,
} from "./schemas.ts";

const id = z.uuid();
const timestamp = z.iso.datetime();
const nullableText = z.string().nullable();

export const ErrorResponseSchema = z.object({
  ok: z.literal(false),
  code: z.string(),
  message: z.string(),
  details: z.unknown().optional(),
});
export type ErrorResponseDto = z.infer<typeof ErrorResponseSchema>;

export const okOnlySchema = z.object({ ok: z.literal(true) });

export const okDataSchema = <T extends z.ZodType>(data: T) =>
  z.object({ ok: z.literal(true), data });

export type Page<T> = {
  items: T[];
  nextCursor: string | null;
};

export function createPageSchema<T extends z.ZodType>(item: T, key = "items") {
  return z.object({
    [key]: z.array(item),
    nextCursor: z.string().nullable(),
  });
}

// ---- Account & Organization ----

export const AccountSchema = z.object({
  id,
  email: z.string(),
  name: z.string(),
  phoneNumber: z.string().nullable().optional(),
  wechatBound: z.boolean().optional(),
  hasPassword: z.boolean().optional(),
});
export type AccountRecord = z.infer<typeof AccountSchema>;

export const OrganizationSummarySchema = z.object({
  id,
  name: z.string(),
  role: z.enum(MEMBER_ROLES),
  isOwner: z.boolean(),
  isCollaboratorOnly: z.boolean().optional(),
});
export type OrganizationSummary = z.infer<typeof OrganizationSummarySchema>;

export const OrganizationListItemSchema = OrganizationSummarySchema.extend({
  lastUsedAt: timestamp.nullable(),
});
export type OrganizationListItem = z.infer<typeof OrganizationListItemSchema>;

export const OrganizationsPayloadSchema = z.object({
  organizations: z.array(OrganizationListItemSchema),
  defaultOrganizationId: id.nullable(),
});
export type OrganizationsPayload = z.infer<typeof OrganizationsPayloadSchema>;

export const OrganizationDetailSchema = OrganizationSummarySchema.omit({
  role: true,
}).extend({
  status: z.enum(ORGANIZATION_STATUSES),
  ownerUserId: id,
  myRole: z.enum(MEMBER_ROLES),
  memberCount: z.number().int().nonnegative(),
  pendingInviteCount: z.number().int().nonnegative(),
  projectCount: z.number().int().nonnegative(),
});
export type OrganizationDetail = z.infer<typeof OrganizationDetailSchema>;

export const MemberSchema = z.object({
  userId: id,
  name: z.string(),
  email: z.string(),
  phoneNumber: z.string().nullable().optional(),
  role: z.enum(MEMBER_ROLES),
  isOwner: z.boolean(),
  joinedAt: timestamp,
});
export type MemberRecord = z.infer<typeof MemberSchema>;

export const BoundPersonSummarySchema = z.object({
  personId: id,
  lineageId: id,
  displayName: z.string(),
  verificationMethod: z.enum(PERSON_BINDING_VERIFICATION_METHODS).optional(),
});
export type BoundPersonSummary = z.infer<typeof BoundPersonSummarySchema>;

export const MyPersonBindingPayloadSchema = z.object({
  boundPerson: BoundPersonSummarySchema.nullable(),
  suggestedBindPerson: BoundPersonSummarySchema.nullable(),
});
export type MyPersonBindingPayload = z.infer<
  typeof MyPersonBindingPayloadSchema
>;

export const ProjectMemberSchema = z.object({
  userId: id,
  name: z.string(),
  email: z.string(),
  phoneNumber: z.string().nullable().optional(),
  role: z.enum(MEMBER_ROLES),
  source: z.enum(["project", "organization"]),
  isOrgOwner: z.boolean().optional(),
  boundPerson: BoundPersonSummarySchema.nullable().optional(),
  joinedAt: timestamp,
});
export type ProjectMemberRecord = z.infer<typeof ProjectMemberSchema>;

export const OrgCollaboratorProjectSchema = z.object({
  projectId: id,
  projectName: z.string(),
  role: z.enum(MEMBER_ROLES),
  joinedAt: timestamp,
});
export type OrgCollaboratorProject = z.infer<
  typeof OrgCollaboratorProjectSchema
>;

export const OrgCollaboratorSummarySchema = z.object({
  userId: id,
  name: z.string(),
  email: z.string(),
  phoneNumber: z.string().nullable().optional(),
  projects: z.array(OrgCollaboratorProjectSchema),
});
export type OrgCollaboratorSummary = z.infer<
  typeof OrgCollaboratorSummarySchema
>;

export const InviteSchema = z.object({
  id,
  projectId: id.nullable().optional(),
  kind: z.enum(INVITE_KINDS),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  role: z.enum(MEMBER_ROLES),
  status: z.enum(INVITE_STATUSES),
  maxUses: z.number().int().positive().nullable(),
  usedCount: z.number().int().nonnegative(),
  requireApproval: z.boolean(),
  lastSentAt: timestamp.nullable(),
  expiresAt: timestamp,
  createdAt: timestamp,
});
export type InviteRecord = z.infer<typeof InviteSchema>;

export const InviteDeliverySchema = z.object({
  channel: z.enum(INVITE_DELIVERY_CHANNELS),
  sent: z.boolean(),
});
export type InviteDelivery = z.infer<typeof InviteDeliverySchema>;

export const CreateInviteResultSchema = z.object({
  outcome: z.enum(["added_member", "already_member", "invited"]),
  member: MemberSchema.optional(),
  projectMember: ProjectMemberSchema.optional(),
  invite: InviteSchema.optional(),
  inviteUrl: z.string().optional(),
  delivery: InviteDeliverySchema.optional(),
});
export type CreateInviteResult = z.infer<typeof CreateInviteResultSchema>;

export const ResendInviteResultSchema = z.object({
  invite: InviteSchema,
  inviteUrl: z.string(),
  delivery: InviteDeliverySchema,
});
export type ResendInviteResult = z.infer<typeof ResendInviteResultSchema>;

export const MyPendingInviteSchema = z.object({
  id,
  organizationId: id,
  organizationName: z.string(),
  projectId: id.nullable().optional(),
  projectName: z.string().nullable().optional(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  role: z.enum(MEMBER_ROLES),
  expiresAt: timestamp,
  createdAt: timestamp,
});
export type MyPendingInvite = z.infer<typeof MyPendingInviteSchema>;

export const JoinRequestSchema = z.object({
  id,
  organizationId: id,
  projectId: id.nullable().optional(),
  projectName: z.string().nullable().optional(),
  inviteId: id,
  userId: id,
  userName: z.string(),
  userEmail: z.string(),
  userPhone: z.string().nullable(),
  role: z.enum(MEMBER_ROLES),
  status: z.enum(JOIN_REQUEST_STATUSES),
  note: z.string().nullable(),
  reviewedAt: timestamp.nullable(),
  createdAt: timestamp,
});
export type JoinRequestRecord = z.infer<typeof JoinRequestSchema>;

export const AcceptInvitePayloadSchema = z.object({
  status: z.enum(["accepted", "already_member", "pending_approval"]),
  organization: OrganizationSummarySchema.nullable(),
  organizationName: z.string().optional(),
  projectId: id.nullable().optional(),
  projectName: z.string().nullable().optional(),
  defaultOrganizationChanged: z.boolean(),
});
export type AcceptInvitePayload = z.infer<typeof AcceptInvitePayloadSchema>;

export const AuthDataSchema = z.object({
  user: AccountSchema,
  defaultOrganization: OrganizationSummarySchema.nullable(),
  invite: z.unknown().optional(),
  onboarding: z.boolean().optional(),
});
export type AuthDataPayload = z.infer<typeof AuthDataSchema>;

export const SessionDataSchema = z.object({
  user: AccountSchema.nullable(),
  defaultOrganization: OrganizationSummarySchema.nullable(),
  onboarding: z.boolean(),
});
export type SessionDataPayload = z.infer<typeof SessionDataSchema>;

export const SmsSendResultSchema = z.object({
  sent: z.literal(true),
  cooldownSeconds: z.number().int().positive(),
  expiresInSeconds: z.number().int().positive(),
  devCode: z.string().optional(),
});
export type SmsSendResult = z.infer<typeof SmsSendResultSchema>;

export const WechatQrModeSchema = z.enum(["live", "miniprogram", "dev"]);
export type WechatQrMode = z.infer<typeof WechatQrModeSchema>;

export const WechatQrInitSchema = z.object({
  ticket: z.string(),
  mode: WechatQrModeSchema,
  qrUrl: z.string(),
  qrImageDataUrl: z.string().optional(),
  expiresInSeconds: z.number().int().positive(),
});
export type WechatQrInit = z.infer<typeof WechatQrInitSchema>;

export const WechatQrStatusSchema = z.object({
  status: z.enum(["pending", "scanned", "confirmed", "expired"]),
  mode: WechatQrModeSchema,
  auth: AuthDataSchema.optional(),
});
export type WechatQrStatus = z.infer<typeof WechatQrStatusSchema>;

// ---- Project & Folder ----

export const ProjectSchema = z.object({
  id,
  organizationId: id,
  name: z.string(),
  status: z.enum(PROJECT_STATUSES),
  surname: nullableText,
  ancestor: nullableText,
  hallName: nullableText,
  originText: nullableText,
  description: nullableText,
  projectLevel: z.number().int(),
  iconKey: nullableText,
  version: z.number().int().positive(),
  myRole: z.enum(MEMBER_ROLES).optional(),
  isOrgAdmin: z.boolean().optional(),
  organizationStatus: z.enum(ORGANIZATION_STATUSES).optional(),
  myBoundPerson: BoundPersonSummarySchema.nullable().optional(),
  suggestedBindPerson: BoundPersonSummarySchema.nullable().optional(),
  createdAt: timestamp,
  updatedAt: timestamp,
});
export type ProjectRecord = z.infer<typeof ProjectSchema>;

export const CollaboratedProjectSchema = ProjectSchema.extend({
  organizationName: z.string(),
  myRole: z.enum(PROJECT_COLLABORATOR_ROLES),
});
export type CollaboratedProjectRecord = z.infer<
  typeof CollaboratedProjectSchema
>;

export const VisibleProjectsPayloadSchema = z.object({
  ownProjects: z.array(ProjectSchema),
  collaboratedProjects: z.array(CollaboratedProjectSchema),
});
export type VisibleProjectsPayload = z.infer<
  typeof VisibleProjectsPayloadSchema
>;

export const FolderSchema = z.object({
  id,
  projectId: id,
  kind: z.enum(FOLDER_KINDS),
  name: z.string(),
  seq: z.number().int().nonnegative(),
  createdAt: timestamp,
  updatedAt: timestamp,
});
export type FolderDto = z.infer<typeof FolderSchema>;

// ---- Article & Book ----

export const ArticleSchema = z.object({
  id,
  projectId: id,
  folderId: id.nullable(),
  seq: z.number().int().nonnegative(),
  title: z.string(),
  subtitle: z.string(),
  author: z.string(),
  docType: z.enum(ARTICLE_DOC_TYPES),
  status: z.enum(ARTICLE_STATUSES),
  privacy: z.enum(ARTICLE_PRIVACIES),
  contentJson: ArticleContentJsonSchema,
  linkedPersonIds: z.array(z.string()),
  linkedChartIds: z.array(z.string()),
  citations: z.array(ArticleCitationSchema),
  wordCount: z.number().int().nonnegative(),
  version: z.number().int().positive(),
  updatedBy: id.nullable(),
  createdAt: timestamp,
  updatedAt: timestamp,
});
export type ArticleDto = z.infer<typeof ArticleSchema>;

export const ArticleRevisionSchema = z.object({
  id,
  projectId: id,
  articleId: id,
  version: z.number().int().positive(),
  title: z.string(),
  status: z.enum(ARTICLE_STATUSES),
  contentJson: ArticleContentJsonSchema,
  wordCount: z.number().int().nonnegative(),
  summary: z.string(),
  authorName: z.string(),
  createdBy: id.nullable(),
  createdAt: timestamp,
});
export type ArticleRevisionDto = z.infer<typeof ArticleRevisionSchema>;

export const ArticlesDirectoryPayloadSchema = z.object({
  folders: z.array(FolderSchema),
  articles: z.array(ArticleSchema),
});
export type ArticlesDirectoryPayload = z.infer<
  typeof ArticlesDirectoryPayloadSchema
>;

export const BookSchema = z.object({
  id,
  projectId: id,
  folderId: id.nullable(),
  bookName: z.string(),
  headerName: z.string(),
  hallName: z.string(),
  volumeNo: z.string(),
  editor: z.string(),
  compilationDate: z.string(),
  sections: BookSectionsSchema,
  layoutConfig: BookLayoutConfigSchema,
  seq: z.number().int().nonnegative(),
  version: z.number().int().positive(),
  createdAt: timestamp,
  updatedAt: timestamp,
});
export type BookDto = z.infer<typeof BookSchema>;

export const BookEditionSchema = z.object({
  id,
  projectId: id,
  bookId: id,
  bindingStyle: z.enum(BOOK_BINDING_STYLES),
  lineageStyle: z.enum(BOOK_LINEAGE_STYLES),
  paperSize: z.enum(BOOK_PAPER_SIZES),
  pageCount: z.number().int().nonnegative(),
  memberCount: z.number().int().nonnegative(),
  wordCount: z.number().int().nonnegative(),
  printStatus: z.enum(BOOK_EDITION_PRINT_STATUSES),
  layoutSnapshot: BookLayoutConfigSchema,
  pages: z.array(CompiledPageSchema),
  createdAt: timestamp,
});
export type BookEditionDto = z.infer<typeof BookEditionSchema>;

// ---- Genealogy: Lineage, Person, Relation, Projection ----

export const LineageSchema = z.object({
  id,
  projectId: id,
  folderId: id.nullable(),
  name: z.string(),
  surname: nullableText,
  hallName: nullableText,
  progenitor: nullableText,
  region: GenealogyPlaceSchema.nullable(),
  seq: z.number().int().nonnegative(),
  version: z.number().int().positive(),
  createdAt: timestamp,
  updatedAt: timestamp,
});
export type LineageDto = z.infer<typeof LineageSchema>;

export const LineageDirectoryPayloadSchema = z.object({
  folders: z.array(FolderSchema),
  lineages: z.array(LineageSchema),
});
export type LineageDirectoryPayload = z.infer<
  typeof LineageDirectoryPayloadSchema
>;

export const PersonNameSchema = z.object({
  id,
  projectId: id,
  personId: id,
  kind: z.enum(PERSON_NAME_KINDS),
  value: z.string(),
  surname: nullableText,
  romanizedSurname: nullableText,
  romanizedName: nullableText,
  romanizedSuffix: nullableText,
  label: nullableText,
  isPrimary: z.boolean(),
  sortOrder: z.number().int().nonnegative().optional(),
  createdAt: timestamp,
  updatedAt: timestamp,
});
export type PersonNameDto = z.infer<typeof PersonNameSchema>;

export const PersonEventSchema = z.object({
  id,
  projectId: id,
  personId: id.nullable(),
  relationId: id.nullable(),
  type: z.enum(PERSON_EVENT_TYPES),
  subType: nullableText.optional(),
  structuredDate: GenealogyDateSchema.nullable(),
  sortDate: nullableText.optional(),
  structuredPlace: GenealogyPlaceSchema.nullable(),
  description: nullableText,
  metadata: PersonEventMetadataSchema.nullable(),
  visibility: z.enum(VISIBILITY_LEVELS).optional(),
  origin: z.enum(DATA_ORIGINS).optional(),
  extras: z.record(z.string(), z.unknown()).nullable().optional(),
  sortOrder: z.number().int().nonnegative(),
  createdAt: timestamp,
  updatedAt: timestamp,
});
export type PersonEventDto = z.infer<typeof PersonEventSchema>;

export const PersonAttributeSchema = z.object({
  id,
  projectId: id,
  personId: id,
  kind: z.enum(PERSON_ATTRIBUTE_KINDS),
  label: nullableText,
  valuePlain: nullableText,
  isEncrypted: z.boolean(),
  visibility: z.enum(VISIBILITY_LEVELS),
  origin: z.enum(DATA_ORIGINS),
  validPeriod: GenealogyDateSchema.nullable(),
  metadata: z.record(z.string(), z.unknown()).nullable(),
  sortOrder: z.number().int().nonnegative(),
  createdAt: timestamp,
  updatedAt: timestamp,
});
export type PersonAttributeDto = z.infer<typeof PersonAttributeSchema>;

export const PersonAddressSchema = z.object({
  id,
  projectId: id,
  personId: id,
  kind: z.enum(PERSON_ADDRESS_KINDS),
  place: GenealogyPlaceSchema.nullable(),
  streetLine: nullableText,
  postalCode: nullableText,
  isPrimary: z.boolean(),
  visibility: z.enum(VISIBILITY_LEVELS),
  validFrom: GenealogyDateSchema.nullable(),
  validTo: GenealogyDateSchema.nullable(),
  sortOrder: z.number().int().nonnegative(),
  createdAt: timestamp,
  updatedAt: timestamp,
});
export type PersonAddressDto = z.infer<typeof PersonAddressSchema>;

export const MediaAssetSchema = z.object({
  id,
  projectId: id,
  namespace: z.enum(MEDIA_NAMESPACES),
  folderId: id.nullable().optional(),
  objectKey: z.string(),
  mimeType: z.enum(MEDIA_IMAGE_MIME_TYPES),
  sizeBytes: z.number().int().nonnegative(),
  width: z.number().int().positive().nullable(),
  height: z.number().int().positive().nullable(),
  sha256: nullableText,
  title: nullableText,
  caption: nullableText,
  takenAt: GenealogyDateSchema.nullable(),
  takenPlace: GenealogyPlaceSchema.nullable(),
  visibility: z.enum(VISIBILITY_LEVELS),
  createdAt: timestamp,
  updatedAt: timestamp,
});
export type MediaAssetDto = z.infer<typeof MediaAssetSchema>;

export const MediaLinkSchema = z.object({
  id,
  projectId: id,
  assetId: id,
  targetType: z.enum(MEDIA_LINK_TARGET_TYPES),
  targetId: id,
  role: z.enum(MEDIA_LINK_ROLES),
  cropRect: CropRectSchema.nullable(),
  sortOrder: z.number().int().nonnegative(),
  createdAt: timestamp,
  updatedAt: timestamp,
});
export type MediaLinkDto = z.infer<typeof MediaLinkSchema>;

export const PersonSchema = z.object({
  id,
  projectId: id,
  lineageId: id,
  displayName: z.string(),
  sex: z.enum(PERSON_SEXES),
  surname: nullableText,
  givenName: nullableText,
  romanizedSurname: nullableText,
  romanizedName: nullableText,
  romanizedSuffix: nullableText,
  birthYear: z.number().int().nullable(),
  deathYear: z.number().int().nullable(),
  isLiving: z.boolean(),
  birthInfo: PersonBirthInfoSchema.nullable(),
  deathInfo: PersonDeathInfoSchema.nullable(),
  generationWord: nullableText,
  relationTitle: nullableText,
  siblingOrder: z.number().int().nonnegative().nullable(),
  biography: nullableText,
  notes: nullableText,
  avatarKey: nullableText,
  avatarAssetId: id.nullable().optional(),
  privacyLevel: z.enum(VISIBILITY_LEVELS).optional(),
  mergedIntoId: id.nullable().optional(),
  extras: z.record(z.string(), z.unknown()).nullable().optional(),
  version: z.number().int().positive(),
  createdAt: timestamp,
  updatedAt: timestamp,
  names: z.array(PersonNameSchema).optional(),
  events: z.array(PersonEventSchema).optional(),
  attributes: z.array(PersonAttributeSchema).optional(),
  addresses: z.array(PersonAddressSchema).optional(),
});
export type PersonDto = z.infer<typeof PersonSchema>;

export const RelationSchema = z.object({
  id,
  projectId: id,
  fromPersonId: id,
  toPersonId: id,
  kind: z.enum(API_RELATION_KINDS),
  fromRoleLabel: nullableText,
  toRoleLabel: nullableText,
  sortOrder: z.number().int().nonnegative().nullable(),
  isPrimary: z.boolean(),
  note: nullableText,
  createdAt: timestamp,
  updatedAt: timestamp,
});
export type RelationDto = z.infer<typeof RelationSchema>;

export const ProjectionSchema = z.object({
  personId: id,
  primaryPath: z.string(),
  generation: z.number().int().nonnegative(),
});
export type ProjectionDto = z.infer<typeof ProjectionSchema>;

export const LineageGraphPayloadSchema = z.object({
  lineage: LineageSchema,
  persons: z.array(PersonSchema),
  relations: z.array(RelationSchema),
  projections: z.array(ProjectionSchema),
});
export type LineageGraphPayload = z.infer<typeof LineageGraphPayloadSchema>;

export const SubgraphPayloadSchema = z.object({
  rootPersonId: id,
  persons: z.array(PersonSchema),
  relations: z.array(RelationSchema),
  hasMoreAncestors: z.boolean(),
  hasMoreDescendants: z.boolean(),
});
export type SubgraphPayload = z.infer<typeof SubgraphPayloadSchema>;

export const ImportGedcomStatsSchema = z.object({
  personCount: z.number().int().min(0),
  relationCount: z.number().int().min(0),
  eventCount: z.number().int().min(0),
});
export type ImportGedcomStats = z.infer<typeof ImportGedcomStatsSchema>;

export const ImportGedcomPayloadSchema = z.object({
  lineage: LineageSchema,
  stats: ImportGedcomStatsSchema,
  warnings: z.array(z.string()),
});
export type ImportGedcomPayload = z.infer<typeof ImportGedcomPayloadSchema>;
