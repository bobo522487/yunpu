import {
  AccountSchema,
  ArticleIdParamsSchema,
  ArticleRevisionIdParamsSchema,
  ArticleRevisionSchema,
  ArticleSchema,
  BookEditionIdParamsSchema,
  BookEditionSchema,
  BookIdParamsSchema,
  BookSchema,
  CensusTaskIdParamsSchema,
  CensusTaskQrSchema,
  CensusTaskSchema,
  ErrorResponseSchema,
  FolderIdParamsSchema,
  FolderSchema,
  InviteSchema,
  LineageIdParamsSchema,
  LineageSchema,
  PersonEventIdParamsSchema,
  PersonEventSchema,
  PersonIdParamsSchema,
  PersonNameIdParamsSchema,
  PersonNameSchema,
  PersonSchema,
  ProjectIdParamsSchema,
  ProjectInviteParamsSchema,
  ProjectionSchema,
  ProjectMediaParamsSchema,
  ProjectMemberParamsSchema,
  ProjectSchema,
  RelationIdParamsSchema,
  RelationSchema,
} from "@yunpu/shared";
import type { z } from "zod";
import { AUTH_ACCOUNT_OPERATIONS } from "./operations/auth-account";
import { CENSUS_OPERATIONS } from "./operations/census";
import { CONTENT_OPERATIONS } from "./operations/content";
import { GENEALOGY_OPERATIONS } from "./operations/genealogy";
import { PROJECT_OPERATIONS } from "./operations/project";
import type { OpenApiOperation } from "./operations/types";

export type { OpenApiOperation };

export const CONTRACT_OPERATIONS = [
  ...AUTH_ACCOUNT_OPERATIONS,
  ...PROJECT_OPERATIONS,
  ...GENEALOGY_OPERATIONS,
  ...CONTENT_OPERATIONS,
  ...CENSUS_OPERATIONS,
] as const satisfies readonly OpenApiOperation[];

export const OPENAPI_OPERATIONS: OpenApiOperation[] = [...CONTRACT_OPERATIONS];

export type ContractOperation = (typeof CONTRACT_OPERATIONS)[number];

export const OPENAPI_SCHEMAS: Record<string, z.ZodType> = {
  Account: AccountSchema,
  Invite: InviteSchema,
  Project: ProjectSchema,
  Folder: FolderSchema,
  Lineage: LineageSchema,
  Article: ArticleSchema,
  ArticleRevision: ArticleRevisionSchema,
  Book: BookSchema,
  BookEdition: BookEditionSchema,
  CensusTask: CensusTaskSchema,
  CensusTaskQr: CensusTaskQrSchema,
  PersonName: PersonNameSchema,
  PersonEvent: PersonEventSchema,
  Person: PersonSchema,
  Relation: RelationSchema,
  Projection: ProjectionSchema,
  ErrorResponse: ErrorResponseSchema,
  ProjectParams: ProjectIdParamsSchema,
  FolderParams: FolderIdParamsSchema,
  LineageParams: LineageIdParamsSchema,
  ProjectMediaParams: ProjectMediaParamsSchema,
  ArticleParams: ArticleIdParamsSchema,
  ArticleRevisionParams: ArticleRevisionIdParamsSchema,
  BookParams: BookIdParamsSchema,
  BookEditionParams: BookEditionIdParamsSchema,
  PersonParams: PersonIdParamsSchema,
  MemberParams: ProjectMemberParamsSchema,
  InviteParams: ProjectInviteParamsSchema,
  PersonNameParams: PersonNameIdParamsSchema,
  PersonEventParams: PersonEventIdParamsSchema,
  RelationParams: RelationIdParamsSchema,
  CensusTaskParams: CensusTaskIdParamsSchema,
};
