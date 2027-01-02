import { z } from "zod";
import {
  ACCOUNT_PRIVACY_LEVELS,
  ACCOUNT_PROFILE_SEXES,
  API_RELATION_KINDS,
  ARTICLE_DOC_TYPES,
  ARTICLE_PRIVACIES,
  ARTICLE_REVISION_KINDS,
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
  MEMBER_INVITE_POLICIES,
  MEMBER_ROLES,
  PERSON_ATTRIBUTE_KINDS,
  PERSON_BINDING_VERIFICATION_METHODS,
  PERSON_EVENT_TYPES,
  PERSON_NAME_KINDS,
  PERSON_SEXES,
  PROJECT_STATUSES,
  VISIBILITY_LEVELS,
} from "./enums.ts";
import {
  ArticleCitationSchema,
  ArticleContentJsonSchema,
  BookLayoutConfigSchema,
  BookPublishingMetaSchema,
  BookSectionsSchema,
  CompiledPageSchema,
  CropRectSchema,
  FamilyLayoutConfigSchema,
  GenealogyDateSchema,
  GenealogyPlaceSchema,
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

// ---- Account ----

export const AccountProfileSchema = z.object({
  sex: z.enum(ACCOUNT_PROFILE_SEXES).nullable().optional(),
  birthDate: z.string().trim().max(40).nullable().optional(),
  birthPlace: z.string().trim().max(200).nullable().optional(),
  alias: z.string().trim().max(60).nullable().optional(),
  education: z.string().trim().max(80).nullable().optional(),
  occupation: z.string().trim().max(120).nullable().optional(),
  phone: z.string().trim().max(32).nullable().optional(),
  email: z.string().trim().max(120).nullable().optional(),
  currentResidence: z.string().trim().max(200).nullable().optional(),
  biography: z.string().trim().max(2000).nullable().optional(),
});
export type AccountProfile = z.infer<typeof AccountProfileSchema>;

export const AccountSchema = z.object({
  id,
  email: z.string(),
  name: z.string(),
  phoneNumber: z.string().nullable().optional(),
  wechatBound: z.boolean().optional(),
  hasPassword: z.boolean().optional(),
  profile: AccountProfileSchema.nullable().optional(),
  profilePrivacy: z.enum(ACCOUNT_PRIVACY_LEVELS).optional(),
});
export type AccountRecord = z.infer<typeof AccountSchema>;

export const BoundPersonSummarySchema = z.object({
  personId: id,
  lineageId: id,
  lineageName: z.string().nullable().optional(),
  displayName: z.string(),
  verificationMethod: z.enum(PERSON_BINDING_VERIFICATION_METHODS).optional(),
});
export type BoundPersonSummary = z.infer<typeof BoundPersonSummarySchema>;

export const PERSON_BINDING_REQUEST_STATUS_VALUES = [
  "pending",
  "approved",
  "rejected",
] as const;

export const PersonBindingRequestSchema = z.object({
  id,
  projectId: id,
  userId: id,
  userName: z.string(),
  userEmail: z.string(),
  userPhone: z.string().nullable().optional(),
  contactPhone: z.string().nullable().optional(),
  verificationNote: z.string().nullable().optional(),
  personId: id,
  personName: z.string(),
  lineageId: id,
  lineageName: z.string().nullable().optional(),
  generation: z.number().int().nullable().optional(),
  birthYear: z.number().int().nullable().optional(),
  generationWord: z.string().nullable().optional(),
  fatherName: z.string().nullable().optional(),
  motherName: z.string().nullable().optional(),
  spouseNames: z.array(z.string()).optional(),
  personPhone: z.string().nullable().optional(),
  phoneMatched: z.boolean().optional(),
  status: z.enum(PERSON_BINDING_REQUEST_STATUS_VALUES),
  rejectionReason: z.string().nullable().optional(),
  createdAt: timestamp,
});
export type PersonBindingRequestRecord = z.infer<
  typeof PersonBindingRequestSchema
>;

export const MyPendingPersonBindingRequestSchema = z.object({
  id,
  personId: id,
  personName: z.string(),
  lineageId: id,
  lineageName: z.string().nullable().optional(),
  contactPhone: z.string().nullable().optional(),
  verificationNote: z.string().nullable().optional(),
  createdAt: timestamp,
});
export type MyPendingPersonBindingRequest = z.infer<
  typeof MyPendingPersonBindingRequestSchema
>;

export const MyRejectedPersonBindingRequestSchema = z.object({
  id,
  personId: id,
  personName: z.string(),
  lineageId: id,
  lineageName: z.string().nullable().optional(),
  rejectionReason: z.string().nullable().optional(),
  reviewedAt: timestamp.nullable().optional(),
});
export type MyRejectedPersonBindingRequest = z.infer<
  typeof MyRejectedPersonBindingRequestSchema
>;

export const PersonBindingSmsSendPayloadSchema = z.object({
  matched: z.boolean(),
  message: z.string(),
  expiresInSeconds: z.number().int().optional(),
  resendAfterSeconds: z.number().int().optional(),
  devCode: z.string().optional(),
});
export type PersonBindingSmsSendPayload = z.infer<
  typeof PersonBindingSmsSendPayloadSchema
>;

export const MyPersonBindingPayloadSchema = z.object({
  boundPerson: BoundPersonSummarySchema.nullable(),
  suggestedBindPerson: BoundPersonSummarySchema.nullable(),
  pendingRequest: MyPendingPersonBindingRequestSchema.nullable().optional(),
  lastRejectedRequest:
    MyRejectedPersonBindingRequestSchema.nullable().optional(),
  canReviewBindingRequests: z.boolean().optional(),
  boundPersonIds: z.array(id).optional(),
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
  boundPerson: BoundPersonSummarySchema.nullable().optional(),
  joinedAt: timestamp,
});
export type ProjectMemberRecord = z.infer<typeof ProjectMemberSchema>;

export const InviteSchema = z.object({
  id,
  projectId: id,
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
  projectId: id,
  projectName: z.string(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  role: z.enum(MEMBER_ROLES),
  expiresAt: timestamp,
  createdAt: timestamp,
});
export type MyPendingInvite = z.infer<typeof MyPendingInviteSchema>;

export const JoinRequestApplicantProfileSchema = z.object({
  displayName: z.string().trim().min(1, "请输入姓名").max(60),
  surname: z.string().trim().max(30).nullable().optional(),
  generationWord: z.string().trim().max(30).nullable().optional(),
  sex: z.enum(ACCOUNT_PROFILE_SEXES).default("unknown"),
  birthYear: z.number().int().min(1850).max(2100).nullable().optional(),
  birthDate: z.string().trim().max(40).nullable().optional(),
  birthPlace: z.string().trim().max(200).nullable().optional(),
  alias: z.string().trim().max(60).nullable().optional(),
  courtesyName: z.string().trim().max(60).nullable().optional(),
  artName: z.string().trim().max(60).nullable().optional(),
  education: z.string().trim().max(80).nullable().optional(),
  occupation: z.string().trim().max(120).nullable().optional(),
  currentResidence: z.string().trim().max(200).nullable().optional(),
  phone: z.string().trim().max(32).nullable().optional(),
  email: z.string().trim().max(120).nullable().optional(),
  wechat: z.string().trim().max(80).nullable().optional(),
  biography: z.string().trim().max(2000).nullable().optional(),
});
export type JoinRequestApplicantProfile = z.infer<
  typeof JoinRequestApplicantProfileSchema
>;

export const JoinRequestInviterSchema = z.object({
  userId: id,
  userName: z.string(),
  role: z.enum(MEMBER_ROLES).nullable(),
  personId: id.nullable(),
  personName: z.string().nullable(),
  generation: z.number().int().nullable(),
  lineageName: z.string().nullable(),
});
export type JoinRequestInviter = z.infer<typeof JoinRequestInviterSchema>;

export const JoinRequestSchema = z.object({
  id,
  projectId: id,
  projectName: z.string().nullable().optional(),
  inviteId: id,
  userId: id,
  userName: z.string(),
  userEmail: z.string(),
  userPhone: z.string().nullable(),
  role: z.enum(MEMBER_ROLES),
  status: z.enum(JOIN_REQUEST_STATUSES),
  note: z.string().nullable(),
  applicantProfile: JoinRequestApplicantProfileSchema.nullable().optional(),
  inviter: JoinRequestInviterSchema.nullable().optional(),
  reviewedAt: timestamp.nullable(),
  createdAt: timestamp,
});
export type JoinRequestRecord = z.infer<typeof JoinRequestSchema>;

export const DelegatedUnboundRelativeSchema = z.object({
  personId: id,
  displayName: z.string(),
  sex: z.enum(PERSON_SEXES),
  generation: z.number().int().nullable(),
  lineageId: id,
  lineageName: z.string().nullable(),
  relationLabel: z.string(),
});
export type DelegatedUnboundRelative = z.infer<
  typeof DelegatedUnboundRelativeSchema
>;

export const DelegatedPendingJoinRequestSchema = z.object({
  id,
  projectId: id,
  inviteId: id,
  userId: id,
  userName: z.string(),
  role: z.enum(MEMBER_ROLES),
  status: z.enum(JOIN_REQUEST_STATUSES),
  note: z.string().nullable(),
  applicantProfile: JoinRequestApplicantProfileSchema.nullable(),
  createdAt: timestamp,
});
export type DelegatedPendingJoinRequest = z.infer<
  typeof DelegatedPendingJoinRequestSchema
>;

export const DelegatedApprovalsOverviewSchema = z.object({
  policy: z.enum(MEMBER_INVITE_POLICIES),
  canApprove: z.boolean(),
  unboundRelatives: z.array(DelegatedUnboundRelativeSchema),
  pendingRequests: z.array(DelegatedPendingJoinRequestSchema),
});
export type DelegatedApprovalsOverview = z.infer<
  typeof DelegatedApprovalsOverviewSchema
>;

export const AcceptInvitePayloadSchema = z.object({
  status: z.enum(["accepted", "already_member", "pending_approval"]),
  projectId: id,
  projectName: z.string().nullable().optional(),
  role: z.enum(MEMBER_ROLES).optional(),
  joinRequestId: id.nullable().optional(),
});
export type AcceptInvitePayload = z.infer<typeof AcceptInvitePayloadSchema>;

export const InvitePreviewPayloadSchema = z.object({
  projectId: id,
  projectName: z.string(),
  role: z.enum(MEMBER_ROLES),
  kind: z.enum(INVITE_KINDS),
  requireApproval: z.boolean(),
  status: z.enum(INVITE_STATUSES),
  expiresAt: timestamp,
  isExpired: z.boolean(),
  isExhausted: z.boolean(),
  alreadyMember: z.boolean(),
  joinRequestId: id.nullable(),
  joinRequestStatus: z.enum(JOIN_REQUEST_STATUSES).nullable(),
  applicantProfile: JoinRequestApplicantProfileSchema.nullable(),
  inviterDisplayName: z.string().nullable().optional(),
});
export type InvitePreviewPayload = z.infer<typeof InvitePreviewPayloadSchema>;

export const InviteSelfVerifySmsSendPayloadSchema = z.object({
  matched: z.boolean(),
  reason: z.enum(["matched", "not_found", "already_bound", "multiple"]),
  message: z.string(),
  expiresInSeconds: z.number().int().optional(),
  resendAfterSeconds: z.number().int().optional(),
  devCode: z.string().optional(),
});
export type InviteSelfVerifySmsSendPayload = z.infer<
  typeof InviteSelfVerifySmsSendPayloadSchema
>;

export const InviteSelfVerifyConfirmPayloadSchema = z.object({
  status: z.literal("verified"),
  projectId: id,
  projectName: z.string(),
  role: z.enum(MEMBER_ROLES),
  personId: id,
  lineageId: id,
  displayName: z.string(),
  joinRequestId: id.nullable(),
});
export type InviteSelfVerifyConfirmPayload = z.infer<
  typeof InviteSelfVerifyConfirmPayloadSchema
>;

export const AuthInviteOutcomeSchema = z.object({
  accepted: z.boolean(),
  reason: z
    .enum([
      "email_mismatch",
      "expired",
      "revoked",
      "already_used",
      "pending_approval",
    ])
    .optional(),
});
export type AuthInviteOutcome = z.infer<typeof AuthInviteOutcomeSchema>;

export const AuthDataSchema = z.object({
  user: AccountSchema,
  invite: AuthInviteOutcomeSchema.optional(),
});
export type AuthDataPayload = z.infer<typeof AuthDataSchema>;

export const SessionDataSchema = z.object({
  user: AccountSchema.nullable(),
});
export type SessionDataPayload = z.infer<typeof SessionDataSchema>;

export const WechatMpSessionResultSchema = z.object({
  bound: z.boolean(),
  token: z.string().nullable(),
  expiresAt: z.string().nullable(),
  user: AccountSchema.nullable(),
});
export type WechatMpSessionResult = z.infer<typeof WechatMpSessionResultSchema>;

export const WechatMpLoginResultSchema = z.object({
  token: z.string(),
  expiresAt: z.string(),
  user: AccountSchema,
  boundWechat: z.boolean(),
});
export type WechatMpLoginResult = z.infer<typeof WechatMpLoginResultSchema>;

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
  shortCode: z
    .string()
    .regex(/^\d{6}$/)
    .optional(),
  qrFallback: z.boolean().optional(),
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

export const ProjectLatestBookCoverSchema = z.object({
  bookName: z.string(),
  hallName: z.string(),
  compilationDate: z.string().optional(),
  layoutConfig: z.record(z.string(), z.unknown()),
});
export type ProjectLatestBookCover = z.infer<
  typeof ProjectLatestBookCoverSchema
>;

export const ProjectSchema = z.object({
  id,
  name: z.string(),
  status: z.enum(PROJECT_STATUSES),
  surname: nullableText,
  ancestor: nullableText,
  junwang: nullableText,
  hallName: nullableText,
  generationWords: z.array(z.string()),
  originText: nullableText,
  description: nullableText,
  projectLevel: z.number().int(),
  iconKey: nullableText,
  memberInvitePolicy: z.enum(MEMBER_INVITE_POLICIES).optional(),
  version: z.number().int().positive(),
  myRole: z.enum(MEMBER_ROLES),
  myBoundPerson: BoundPersonSummarySchema.nullable().optional(),
  suggestedBindPerson: BoundPersonSummarySchema.nullable().optional(),
  personCount: z.number().int().nonnegative().optional(),
  lineageCount: z.number().int().nonnegative().optional(),
  articleCount: z.number().int().nonnegative().optional(),
  bookCount: z.number().int().nonnegative().optional(),
  latestBookCover: ProjectLatestBookCoverSchema.nullable().optional(),
  ownerName: nullableText.optional(),
  createdAt: timestamp,
  updatedAt: timestamp,
});
export type ProjectRecord = z.infer<typeof ProjectSchema>;

export const VisibleProjectsPayloadSchema = z.object({
  items: z.array(ProjectSchema),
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
  kind: z.enum(ARTICLE_REVISION_KINDS),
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
  publishingMeta: BookPublishingMetaSchema.optional(),
  startPageNo: z.number().int().min(1).max(99999).optional(),
  layoutConfig: BookLayoutConfigSchema,
  seq: z.number().int().nonnegative(),
  version: z.number().int().positive(),
  latestPublishedEditionId: id.nullable().optional(),
  latestPublishedHasPdf: z.boolean().optional(),
  createdAt: timestamp,
  updatedAt: timestamp,
});
export type BookDto = z.infer<typeof BookSchema>;

export const FamilyLayoutConfigRecordSchema = z.object({
  projectId: id,
  layoutConfig: FamilyLayoutConfigSchema,
  version: z.number().int().positive(),
  updatedAt: timestamp,
});
export type FamilyLayoutConfigRecord = z.infer<
  typeof FamilyLayoutConfigRecordSchema
>;

const bookEditionSummaryShape = {
  id,
  projectId: id,
  bookId: id,
  editionSeq: z.number().int().positive().optional(),
  bindingStyle: z.enum(BOOK_BINDING_STYLES),
  lineageStyle: z.enum(BOOK_LINEAGE_STYLES),
  paperSize: z.enum(BOOK_PAPER_SIZES),
  pageCount: z.number().int().nonnegative(),
  memberCount: z.number().int().nonnegative(),
  wordCount: z.number().int().nonnegative(),
  printStatus: z.enum(BOOK_EDITION_PRINT_STATUSES),
  publishedAt: timestamp.nullable(),
  contentHash: z.string().nullable().optional(),
  hasPdf: z.boolean().optional(),
  hasPrintPdf: z.boolean().optional(),
  layoutSnapshot: BookLayoutConfigSchema,
  createdAt: timestamp,
};

export const BookEditionSummarySchema = z.object(bookEditionSummaryShape);
export type BookEditionSummaryDto = z.infer<typeof BookEditionSummarySchema>;

export const BookEditionSchema = z.object({
  ...bookEditionSummaryShape,
  pages: z.array(CompiledPageSchema),
});
export type BookEditionDto = z.infer<typeof BookEditionSchema>;

export const BOOK_PRINT_JOB_STATUSES = [
  "queued",
  "running",
  "completed",
  "failed",
] as const;
export const BookPrintJobStatusSchema = z.enum(BOOK_PRINT_JOB_STATUSES);
export type BookPrintJobStatus = z.infer<typeof BookPrintJobStatusSchema>;

export const BookPrintFallbackGlyphSchema = z.object({
  char: z.string(),
  codePoint: z.string(),
  requestedFont: z.string(),
  fallbackFont: z.string(),
  count: z.number().int().positive(),
});
export type BookPrintFallbackGlyphDto = z.infer<
  typeof BookPrintFallbackGlyphSchema
>;

export const BookPrintMissingImageSchema = z.object({
  imageRef: z.string(),
  pageIndex: z.number().int().nonnegative(),
  reason: z.string(),
});
export type BookPrintMissingImageDto = z.infer<
  typeof BookPrintMissingImageSchema
>;

export const BookPdfExportProfileSchema = z.enum(["print", "digital"]);
export type BookPdfExportProfile = z.infer<typeof BookPdfExportProfileSchema>;

export const BookPrintJobSchema = z.object({
  jobId: id,
  projectId: id,
  bookId: id,
  editionId: id,
  profile: BookPdfExportProfileSchema.optional(),
  status: BookPrintJobStatusSchema,
  includeCropMarks: z.boolean(),
  pageCount: z.number().int().nonnegative().nullable(),
  errorMessage: z.string().nullable(),
  fallbackGlyphs: z.array(BookPrintFallbackGlyphSchema).optional(),
  missingImages: z.array(BookPrintMissingImageSchema).optional(),
  createdAt: timestamp,
  startedAt: timestamp.nullable(),
  completedAt: timestamp.nullable(),
});
export type BookPrintJobDto = z.infer<typeof BookPrintJobSchema>;

// ---- Genealogy: Lineage, Person, Relation, Projection ----

export const LineageSchema = z.object({
  id,
  projectId: id,
  folderId: id.nullable(),
  name: z.string(),
  surname: nullableText,
  hallName: nullableText,
  progenitor: nullableText,
  startGeneration: z.number().int().positive(),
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
  place: nullableText.optional(),
  structuredPlace: GenealogyPlaceSchema.nullable(),
  cause: nullableText.optional(),
  agency: nullableText.optional(),
  source: nullableText.optional(),
  description: nullableText,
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
  visibility: z.enum(VISIBILITY_LEVELS),
  origin: z.enum(DATA_ORIGINS),
  validPeriod: GenealogyDateSchema.nullable(),
  metadata: z.record(z.string(), z.unknown()).nullable(),
  sortOrder: z.number().int().nonnegative(),
  createdAt: timestamp,
  updatedAt: timestamp,
});
export type PersonAttributeDto = z.infer<typeof PersonAttributeSchema>;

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

export const DerivedPersonAvatarSchema = z.object({
  avatarKey: nullableText,
  avatarAssetId: id.nullable(),
});
export type DerivedPersonAvatar = z.infer<typeof DerivedPersonAvatarSchema>;

export const PersonSchema = z.object({
  id,
  projectId: id,
  lineageId: id,
  lineageName: z.string().nullable().optional(),
  displayName: z.string(),
  sex: z.enum(PERSON_SEXES),
  surname: nullableText,
  birthYear: z.number().int().nullable(),
  deathYear: z.number().int().nullable(),
  isLiving: z.boolean(),
  generationWord: nullableText,
  relationTitle: nullableText,
  biography: nullableText,
  biographyManual: z.boolean().optional(),
  notes: nullableText,
  avatarKey: nullableText,
  avatarAssetId: id.nullable().optional(),
  privacyLevel: z.enum(VISIBILITY_LEVELS).optional(),
  privacyRestricted: z.enum(["partial", "private"]).optional(),
  mergedIntoId: id.nullable().optional(),
  extras: z.record(z.string(), z.unknown()).nullable().optional(),
  version: z.number().int().positive(),
  createdAt: timestamp,
  updatedAt: timestamp,
  names: z.array(PersonNameSchema).optional(),
  events: z.array(PersonEventSchema).optional(),
  attributes: z.array(PersonAttributeSchema).optional(),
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
  parentCounts: z.record(z.string(), z.number().int().nonnegative()).optional(),
});
export type LineageGraphPayload = z.infer<typeof LineageGraphPayloadSchema>;

export const SubgraphPayloadSchema = z.object({
  rootPersonId: id.nullable(),
  persons: z.array(PersonSchema),
  relations: z.array(RelationSchema),
  hasMoreAncestors: z.boolean(),
  hasMoreDescendants: z.boolean(),
  parentCounts: z.record(z.string(), z.number().int().nonnegative()).optional(),
  childCounts: z.record(z.string(), z.number().int().nonnegative()).optional(),
  generations: z.record(z.string(), z.number().int().positive()).optional(),
});
export type SubgraphPayload = z.infer<typeof SubgraphPayloadSchema>;

export const GedcomProvenanceSchema = z.object({
  uid: z.string().trim().min(1).max(128).optional(),
  exids: z
    .array(
      z.object({
        value: z.string().trim().min(1).max(256),
        type: z.string().trim().min(1).max(256).optional(),
      }),
    )
    .optional(),
  sourceSystem: z.string().trim().min(1).max(120).optional(),
  lastXref: z.string().trim().min(1).max(64).optional(),
  lastChan: z.string().trim().min(1).max(64).optional(),
  namePrefix: z.string().trim().min(1).max(64).optional(),
  nameSuffix: z.string().trim().min(1).max(64).optional(),
  citations: z
    .array(
      z.object({
        source: z.string().trim().min(1).max(500),
        page: z.string().trim().min(1).max(500).optional(),
        text: z.string().trim().min(1).max(10000).optional(),
      }),
    )
    .optional(),
  extensions: z
    .array(
      z.object({
        tag: z.string().trim().min(1).max(64),
        value: z.string().max(2000),
        uri: z.string().trim().min(1).max(500).optional(),
      }),
    )
    .optional(),
});
export type GedcomProvenance = z.infer<typeof GedcomProvenanceSchema>;

export const GedcomDiagnosticSeveritySchema = z.enum([
  "error",
  "warning",
  "info",
]);
export type GedcomDiagnosticSeverity = z.infer<
  typeof GedcomDiagnosticSeveritySchema
>;

export const GedcomDiagnosticCodeSchema = z.enum([
  "EMPTY_FILE",
  "NO_VALID_PERSONS",
  "INVALID_SYNTAX",
  "INVALID_LEVEL",
  "MISSING_HEADER",
  "MISSING_TRAILER",
  "MISSING_INDI_XREF",
  "DUPLICATE_XREF",
  "DANGLING_XREF",
  "SELF_RELATION",
  "CYCLE_DETECTED",
  "DUPLICATE_RELATION",
  "DUPLICATE_SINGLETON_EVENT",
  "DATE_FALLBACK",
  "UNKNOWN_SEX",
  "MISSING_NAME",
  "UNKNOWN_TAG_SUMMARY",
  "UNSUPPORTED_RECORD_SKIPPED",
  "META_DETECTED",
  "ENCODING_DETECTED",
  "POSSIBLE_DUPLICATE",
  "WRITE_FAILED",
]);
export type GedcomDiagnosticCode = z.infer<typeof GedcomDiagnosticCodeSchema>;

export const GedcomDiagnosticSchema = z.object({
  severity: GedcomDiagnosticSeveritySchema,
  code: GedcomDiagnosticCodeSchema,
  message: z.string(),
  lineNumber: z.number().int().min(1).optional(),
  rawLine: z.string().optional(),
  xref: z.string().optional(),
  personName: z.string().optional(),
  suggestion: z.string().optional(),
});
export type GedcomDiagnostic = z.infer<typeof GedcomDiagnosticSchema>;

export const GedcomUnknownTagSummarySchema = z.object({
  tag: z.string(),
  count: z.number().int().min(1),
  sampleLineNumber: z.number().int().min(1).optional(),
});
export type GedcomUnknownTagSummary = z.infer<
  typeof GedcomUnknownTagSummarySchema
>;

export const GedcomPreviewPersonSchema = z.object({
  xref: z.string(),
  displayName: z.string(),
  surname: z.string().optional(),
  sex: z.enum(["male", "female", "other", "unknown"]),
  isLiving: z.boolean(),
  birthYear: z.number().int().nullable().optional(),
  deathYear: z.number().int().nullable().optional(),
  eventCount: z.number().int().min(0),
});
export type GedcomPreviewPerson = z.infer<typeof GedcomPreviewPersonSchema>;

export const PreviewGedcomPayloadSchema = z.object({
  canImport: z.boolean(),
  meta: z.object({
    sourceVersion: z.string().optional(),
    declaredCharset: z.string().optional(),
    lineCount: z.number().int().min(0),
    surname: z.string().optional(),
  }),
  stats: z.object({
    personCount: z.number().int().min(0),
    relationCount: z.number().int().min(0),
    eventCount: z.number().int().min(0),
    rootCount: z.number().int().min(0),
    estimatedGenerations: z.number().int().min(0),
    errorCount: z.number().int().min(0),
    warningCount: z.number().int().min(0),
    infoCount: z.number().int().min(0),
  }),
  samplePersons: z.array(GedcomPreviewPersonSchema),
  diagnostics: z.array(GedcomDiagnosticSchema),
  diagnosticsTruncated: z.boolean(),
  totalDiagnosticCount: z.number().int().min(0),
  unknownTagSummary: z.array(GedcomUnknownTagSummarySchema),
  targetLineagePersonCount: z.number().int().min(0).optional(),
  mergePreview: z
    .object({
      existingPersonCount: z.number().int().min(0),
      newPersonCount: z.number().int().min(0),
      matchedPersonCount: z.number().int().min(0),
      newRelationCount: z.number().int().min(0),
      duplicateRelationCount: z.number().int().min(0),
      cycleSkippedCount: z.number().int().min(0),
      possibleDuplicateCount: z.number().int().min(0),
      matchedPersons: z.array(
        z.object({
          xref: z.string(),
          displayName: z.string(),
          existingPersonId: z.string(),
          existingDisplayName: z.string(),
          birthYear: z.number().int().nullable().optional(),
          deathYear: z.number().int().nullable().optional(),
          matchedAnchors: z.array(
            z.enum([
              "birthYear",
              "deathYear",
              "parentName",
              "uid",
              "exid",
              "sourceXref",
            ]),
          ),
          fillFields: z.array(z.string()),
          addedNameCount: z.number().int().min(0),
          addedEventCount: z.number().int().min(0),
          relationCount: z.number().int().min(0),
        }),
      ),
      matchedPersonsTruncated: z.boolean(),
      possibleDuplicates: z.array(
        z.object({
          xref: z.string(),
          displayName: z.string(),
          sex: z.enum(["male", "female", "other", "unknown"]),
          birthYear: z.number().int().nullable().optional(),
          deathYear: z.number().int().nullable().optional(),
          parentNames: z.array(z.string()),
          relationCount: z.number().int().min(0),
          reason: z.string(),
          candidates: z.array(
            z.object({
              existingPersonId: z.string(),
              displayName: z.string(),
              sex: z.enum(["male", "female", "other", "unknown"]),
              birthYear: z.number().int().nullable().optional(),
              deathYear: z.number().int().nullable().optional(),
              parentNames: z.array(z.string()),
              matchedAnchors: z.array(
                z.enum([
                  "birthYear",
                  "deathYear",
                  "parentName",
                  "uid",
                  "exid",
                  "sourceXref",
                ]),
              ),
            }),
          ),
        }),
      ),
      possibleDuplicatesTruncated: z.boolean(),
      newPersons: z.array(
        z.object({
          xref: z.string(),
          displayName: z.string(),
          sex: z.enum(["male", "female", "other", "unknown"]),
          birthYear: z.number().int().nullable().optional(),
          deathYear: z.number().int().nullable().optional(),
          relationCount: z.number().int().min(0),
          eventCount: z.number().int().min(0),
        }),
      ),
      newPersonsTruncated: z.boolean(),
    })
    .optional(),
});
export type PreviewGedcomPayload = z.infer<typeof PreviewGedcomPayloadSchema>;

export const TabularRowDiagnosticSchema = z.object({
  rowNumber: z.number().int().min(1),
  column: z.string(),
  severity: z.enum(["error", "warning"]),
  code: z.enum([
    "MISSING_HEADER",
    "MISSING_NAME",
    "DUPLICATE_CODE",
    "AMBIGUOUS_REF",
    "UNRESOLVED_REF",
    "SELF_REFERENCE",
    "PARENT_CYCLE",
    "INVALID_DATE",
    "INVALID_PHONE",
  ]),
  message: z.string(),
});
export type TabularRowDiagnosticDto = z.infer<
  typeof TabularRowDiagnosticSchema
>;

export const PreviewExcelLineagePayloadSchema = z.object({
  rowCount: z.number().int().min(0),
  personCount: z.number().int().min(0),
  relationCount: z.number().int().min(0),
  diagnostics: z.array(TabularRowDiagnosticSchema),
  hasBlockingErrors: z.boolean(),
  gedcomPreview: PreviewGedcomPayloadSchema.nullable(),
});
export type PreviewExcelLineagePayload = z.infer<
  typeof PreviewExcelLineagePayloadSchema
>;

export type GedcomMergePreview = NonNullable<
  PreviewGedcomPayload["mergePreview"]
>;
export type GedcomMergeMatch = GedcomMergePreview["matchedPersons"][number];
export type GedcomMergePossibleDuplicate =
  GedcomMergePreview["possibleDuplicates"][number];
export type GedcomMergeCandidate =
  GedcomMergePossibleDuplicate["candidates"][number];
export type GedcomMergeNewPerson = GedcomMergePreview["newPersons"][number];

export const ImportGedcomStatsSchema = z.object({
  personCount: z.number().int().min(0),
  relationCount: z.number().int().min(0),
  eventCount: z.number().int().min(0),
  newPersonCount: z.number().int().min(0).optional(),
  matchedPersonCount: z.number().int().min(0).optional(),
  skippedPersonCount: z.number().int().min(0).optional(),
  skippedDuplicateRelationCount: z.number().int().min(0).optional(),
  skippedCycleRelationCount: z.number().int().min(0).optional(),
  skippedByUserRelationCount: z.number().int().min(0).optional(),
});
export type ImportGedcomStats = z.infer<typeof ImportGedcomStatsSchema>;

export const ImportGedcomPayloadSchema = z.object({
  lineage: LineageSchema,
  stats: ImportGedcomStatsSchema,
  warnings: z.array(z.string()),
  diagnostics: z.array(GedcomDiagnosticSchema).optional(),
  diagnosticsTruncated: z.boolean().optional(),
  totalDiagnosticCount: z.number().int().min(0).optional(),
  unknownTagSummary: z.array(GedcomUnknownTagSummarySchema).optional(),
});
export type ImportGedcomPayload = z.infer<typeof ImportGedcomPayloadSchema>;

export const PersonPagePayloadSchema = z.object({
  persons: z.array(PersonSchema),
  nextCursor: z.string().nullable(),
});
export type PersonPagePayload = z.infer<typeof PersonPagePayloadSchema>;

export const PersonAggregatePayloadSchema = z.object({
  person: PersonSchema,
  relations: z.array(RelationSchema),
  projection: ProjectionSchema.nullable(),
});
export type PersonAggregatePayload = z.infer<
  typeof PersonAggregatePayloadSchema
>;

export const CreateRelativePayloadSchema = z.object({
  person: PersonSchema,
  companionPerson: PersonSchema.nullable(),
  relations: z.array(RelationSchema),
  anchorEvents: z.array(PersonEventSchema),
});
export type CreateRelativePayload = z.infer<typeof CreateRelativePayloadSchema>;

export const MediaUploadPayloadSchema = z.object({
  key: z.string(),
  url: z.string(),
  asset: MediaAssetSchema.optional(),
});
export type MediaUploadPayload = z.infer<typeof MediaUploadPayloadSchema>;

export const MediaLinkItemSchema = z.object({
  link: MediaLinkSchema,
  asset: MediaAssetSchema,
  linkedEventIds: z.array(z.string()).optional(),
});
export type MediaLinkItem = z.infer<typeof MediaLinkItemSchema>;

export const ArticleMediaLibraryPayloadSchema = z.object({
  folders: z.array(FolderSchema),
  assets: z.array(MediaAssetSchema),
});
export type ArticleMediaLibraryPayload = z.infer<
  typeof ArticleMediaLibraryPayloadSchema
>;

export const FAMILY_CALENDAR_EVENT_KINDS = [
  "birthday",
  "milestone_birthday",
  "death_anniversary",
  "traditional_festival",
] as const;

export const FAMILY_ACTIVITY_TYPES = [
  "book_published",
  "article_published",
  "newborn_added",
  "person_added",
  "member_joined",
  "gedcom_imported",
] as const;

export const LATEST_UPDATE_TAGS = [
  "announcement",
  "added",
  "updated",
  "birthday",
  "memorial",
  "festival",
] as const;
export type LatestUpdateTag = (typeof LATEST_UPDATE_TAGS)[number];

export const FamilyCalendarEventSchema = z.object({
  id: z.string(),
  kind: z.enum(FAMILY_CALENDAR_EVENT_KINDS),
  title: z.string(),
  subtitle: z.string(),
  solarDate: z.string(),
  lunarLabel: z.string(),
  daysUntil: z.number().int().min(0),
  personId: z.string().uuid().nullable(),
  personName: z.string().nullable(),
  lineageId: z.string().uuid().nullable(),
  isMilestone: z.boolean(),
  age: z.number().int().nullable(),
  xuSui: z.number().int().nullable(),
  calendarOrigin: z.enum(["gregorian", "lunar", "festival"]),
});
export type FamilyCalendarEvent = z.infer<typeof FamilyCalendarEventSchema>;

export const FamilyActivitySchema = z.object({
  id: z.string().uuid(),
  projectId: z.string().uuid(),
  type: z.enum(FAMILY_ACTIVITY_TYPES),
  lineageId: z.string().uuid().nullable(),
  targetPersonId: z.string().uuid().nullable(),
  targetBookId: z.string().uuid().nullable(),
  targetEditionId: z.string().uuid().nullable(),
  title: z.string(),
  summary: z.string(),
  createdAt: z.string(),
});
export type FamilyActivity = z.infer<typeof FamilyActivitySchema>;

export const FamilyReminderHighlightSchema = z.object({
  kind: z.enum(["calendar", "activity"]),
  label: z.string(),
  count: z.number().int().min(1),
});
export type FamilyReminderHighlight = z.infer<
  typeof FamilyReminderHighlightSchema
>;

export const FamilyAnnouncementSchema = z.object({
  id: z.string().uuid(),
  projectId: z.string().uuid(),
  title: z.string(),
  content: z.string(),
  isPinned: z.boolean(),
  createdBy: z.string().uuid(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type FamilyAnnouncement = z.infer<typeof FamilyAnnouncementSchema>;

export const CreateFamilyAnnouncementSchema = z.object({
  title: z.string().trim().min(1, "请输入公告标题").max(40, "标题最多 40 字"),
  content: z
    .string()
    .trim()
    .min(1, "请输入公告正文")
    .max(1000, "正文最多 1000 字"),
  isPinned: z.boolean().optional().default(false),
  notifyWechat: z.boolean().optional().default(true),
});
export type CreateFamilyAnnouncementInput = z.infer<
  typeof CreateFamilyAnnouncementSchema
>;

export const UpdateFamilyAnnouncementSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "请输入公告标题")
    .max(40, "标题最多 40 字")
    .optional(),
  content: z
    .string()
    .trim()
    .min(1, "请输入公告正文")
    .max(1000, "正文最多 1000 字")
    .optional(),
  isPinned: z.boolean().optional(),
});
export type UpdateFamilyAnnouncementInput = z.infer<
  typeof UpdateFamilyAnnouncementSchema
>;

export const LatestUpdateItemSchema = z.object({
  id: z.string(),
  tag: z.enum(LATEST_UPDATE_TAGS),
  tagLabel: z.string(),
  title: z.string(),
  summary: z.string(),
  isPinned: z.boolean(),
  occurredAt: z.string(),
  daysUntil: z.number().int().nullable(),
  isMilestone: z.boolean(),
  targetKind: z.enum(["announcement", "person", "book", "article", "calendar"]),
  targetId: z.string().nullable(),
  lineageId: z.string().uuid().nullable(),
  announcementContent: z.string().nullable(),
  isUnread: z.boolean().optional(),
});
export type LatestUpdateItem = z.infer<typeof LatestUpdateItemSchema>;

export const SubscribedPersonItemSchema = z.object({
  personId: z.string().uuid(),
  lineageId: z.string().uuid().nullable(),
  displayName: z.string(),
  generation: z.number().int().nullable(),
  isLiving: z.boolean(),
  birthYear: z.number().int().nullable(),
  deathYear: z.number().int().nullable(),
  createdAt: z.string(),
});
export type SubscribedPersonItem = z.infer<typeof SubscribedPersonItemSchema>;

export const PersonSubscriptionsOverviewSchema = z.object({
  items: z.array(SubscribedPersonItemSchema),
  wechatConfigured: z.boolean(),
  wechatNeedsAuth: z.boolean(),
  templates: z.object({
    calendar: z.string().nullable(),
    activity: z.string().nullable(),
  }),
});
export type PersonSubscriptionsOverview = z.infer<
  typeof PersonSubscriptionsOverviewSchema
>;

export const FamilyRemindersOverviewSchema = z.object({
  windowDays: z.number().int().min(1),
  referenceDate: z.string(),
  scope: z.enum(["wufu", "subscribed", "festival_only"]),
  calendarEvents: z.array(FamilyCalendarEventSchema),
  activities: z.array(FamilyActivitySchema),
  announcements: z.array(FamilyAnnouncementSchema),
  latestUpdates: z.array(LatestUpdateItemSchema),
  subscribedPersonIds: z.array(z.string().uuid()),
  highlight: FamilyReminderHighlightSchema.nullable(),
  unreadCount: z.number().int().min(0).optional(),
  lastReadAt: z.string().nullable().optional(),
});
export type FamilyRemindersOverview = z.infer<
  typeof FamilyRemindersOverviewSchema
>;

export const MarkRemindersReadResponseSchema = z.object({
  lastReadAt: z.string(),
});
export type MarkRemindersReadResponse = z.infer<
  typeof MarkRemindersReadResponseSchema
>;

export const REMINDER_SUBSCRIPTION_CHANNELS = ["calendar", "activity"] as const;

export const ReminderSubscriptionStatusSchema = z.object({
  configured: z.boolean(),
  templates: z.object({
    calendar: z.string().nullable(),
    activity: z.string().nullable(),
  }),
  quotas: z.object({
    calendar: z.number().int().min(0),
    activity: z.number().int().min(0),
  }),
});
export type ReminderSubscriptionStatus = z.infer<
  typeof ReminderSubscriptionStatusSchema
>;

export const GrantReminderSubscriptionSchema = z.object({
  jsCode: z.string().trim().min(1).max(256).optional(),
  grants: z
    .array(
      z.object({
        channel: z.enum(REMINDER_SUBSCRIPTION_CHANNELS),
        templateId: z.string().trim().min(1).max(128),
        accepted: z.boolean(),
      }),
    )
    .min(1)
    .max(4),
});
export type GrantReminderSubscriptionInput = z.infer<
  typeof GrantReminderSubscriptionSchema
>;

/** 全家族数据统计聚合视图（ADR-0143 §3）。 */
export const ProjectStatsSchema = z.object({
  totalPersons: z.number().int().nonnegative(),
  livingCount: z.number().int().nonnegative(),
  deceasedCount: z.number().int().nonnegative(),
  lineageCount: z.number().int().nonnegative(),
  memberCount: z.number().int().nonnegative(),
  boundMemberCount: z.number().int().nonnegative(),
  pendingJoinRequestCount: z.number().int().nonnegative(),
  articleCount: z.number().int().nonnegative(),
  bookCount: z.number().int().nonnegative(),
  sexDistribution: z.object({
    male: z.number().int().nonnegative(),
    female: z.number().int().nonnegative(),
    unknown: z.number().int().nonnegative(),
  }),
  completeness: z.object({
    withBirthYear: z.number().int().nonnegative(),
    withBiography: z.number().int().nonnegative(),
    withAvatar: z.number().int().nonnegative(),
  }),
  lineageDistribution: z.array(
    z.object({
      lineageId: z.string(),
      name: z.string(),
      count: z.number().int().nonnegative(),
    }),
  ),
  generationDistribution: z.array(
    z.object({
      generation: z.number().int(),
      count: z.number().int().nonnegative(),
    }),
  ),
});
export type ProjectStats = z.infer<typeof ProjectStatsSchema>;
