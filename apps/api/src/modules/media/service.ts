import { organization } from "@yunpu/db";
import type {
  CreateMediaLinkInput,
  DerivedPersonAvatar,
  FolderDto,
  MediaAssetDto,
  MediaLinkDto,
} from "@yunpu/shared";
import { eq } from "drizzle-orm";
import { requireProjectMember } from "../../access";
import { withTenantTransaction } from "../../db/with-tenant-transaction";
import { AppError } from "../../lib/errors";
import { withProjectMember } from "../../lib/with-project-member";
import { getObject, putObject } from "../../storage";
import {
  createMediaLinkInTx,
  deleteMediaLinkInTx,
  deleteProjectMediaAssetInTx,
  listMediaLinksForTargetInTx,
  listProjectMediaLibraryInTx,
  updateProjectMediaAssetInTx,
  upsertImageMediaAssetInTx,
} from "./assets";
import {
  buildMediaPublicUrl,
  downloadMediaWithAdapter,
  type MediaNamespace,
  type MediaUploadResult,
  uploadMediaWithAdapter,
} from "./core";
import type { MediaStorageAdapter } from "./storage-adapter";

export {
  assertValidImageMagicBytes,
  buildMediaResponseHeaders,
  detectImageExtension,
  type MediaNamespace,
  type MediaUploadResult,
  resolveDeclaredImageType,
  SUPPORTED_IMAGE_MIME_TO_EXT,
  type SupportedImageExt,
} from "./core";

export type ProjectMediaUploadResult =
  | (Extract<MediaUploadResult, { ok: true }> & { asset?: MediaAssetDto })
  | Extract<MediaUploadResult, { ok: false }>;

const s3MediaStorageAdapter: MediaStorageAdapter = {
  putObject,
  getObject: async (key) => (await getObject(key)) ?? null,
};

export async function assertProjectMediaAccess(
  userId: string,
  projectId: string,
  mode: "read" | "write",
): Promise<{ organizationId: string }> {
  return withTenantTransaction({ userId, readOnly: true }, async (db) => {
    const { organizationId } = await requireProjectMember(
      db,
      projectId,
      userId,
      mode === "write" ? "editor" : null,
    );
    if (mode === "write") {
      const rows = await db
        .select({ status: organization.status })
        .from(organization)
        .where(eq(organization.id, organizationId))
        .limit(1);
      if (rows[0]?.status === "archived") {
        throw new AppError("CONFLICT", "组织已归档，无法写入", 409, {
          sqlstate: "GX012",
        });
      }
    }
    return { organizationId };
  });
}

export async function uploadProjectMedia(params: {
  userId: string;
  projectId: string;
  namespace: MediaNamespace;
  request: Request;
  folderId?: string | null;
  title?: string | null;
  storage?: MediaStorageAdapter;
}): Promise<ProjectMediaUploadResult> {
  await assertProjectMediaAccess(params.userId, params.projectId, "write");
  const uploaded = await uploadMediaWithAdapter({
    namespace: params.namespace,
    projectId: params.projectId,
    request: params.request,
    storage: params.storage ?? s3MediaStorageAdapter,
  });
  if (!uploaded.ok) return uploaded;

  const { asset } = await withProjectMember(
    params.userId,
    params.projectId,
    { role: "editor", needsOrganizationId: true },
    (db, orgId, role) =>
      upsertImageMediaAssetInTx(
        { db, organizationId: orgId, projectId: params.projectId, role },
        {
          namespace: params.namespace,
          folderId: params.folderId ?? null,
          title: params.title ?? null,
          objectKey: uploaded.objectKey,
          mimeType: uploaded.mimeType,
          sizeBytes: uploaded.sizeBytes,
          sha256: uploaded.sha256,
        },
      ),
  );

  const canonicalKey = asset.objectKey.split("/").pop() ?? uploaded.key;
  return {
    ...uploaded,
    key: canonicalKey,
    url: buildMediaPublicUrl(params.namespace, params.projectId, canonicalKey),
    asset,
  };
}

export async function listArticleMediaLibrary(
  userId: string,
  projectId: string,
): Promise<{ folders: FolderDto[]; assets: MediaAssetDto[] }> {
  return withProjectMember(
    userId,
    projectId,
    { role: null, readOnly: true, needsOrganizationId: true },
    (db, orgId, role) =>
      listProjectMediaLibraryInTx(
        { db, organizationId: orgId, projectId, role },
        "article-assets",
      ),
  );
}

export async function updateArticleMediaAsset(
  userId: string,
  projectId: string,
  assetId: string,
  patch: { folderId?: string | null; title?: string | null },
): Promise<MediaAssetDto> {
  return withProjectMember(
    userId,
    projectId,
    { role: "editor", needsOrganizationId: true },
    (db, orgId, role) =>
      updateProjectMediaAssetInTx(
        { db, organizationId: orgId, projectId, role },
        assetId,
        patch,
      ),
  );
}

export async function deleteArticleMediaAsset(
  userId: string,
  projectId: string,
  assetId: string,
): Promise<string> {
  return withProjectMember(
    userId,
    projectId,
    { role: "editor", needsOrganizationId: true },
    (db, orgId, role) =>
      deleteProjectMediaAssetInTx(
        { db, organizationId: orgId, projectId, role },
        assetId,
        "article-assets",
      ),
  );
}

export async function downloadProjectMedia(params: {
  userId: string;
  projectId: string;
  namespace: MediaNamespace;
  fileName: string;
  storage?: MediaStorageAdapter;
}): Promise<Response> {
  await assertProjectMediaAccess(params.userId, params.projectId, "read");
  return downloadMediaWithAdapter({
    namespace: params.namespace,
    projectId: params.projectId,
    fileName: params.fileName,
    storage: params.storage ?? s3MediaStorageAdapter,
  });
}

export function createMediaLinkForProject(
  userId: string,
  projectId: string,
  input: CreateMediaLinkInput,
): Promise<{ link: MediaLinkDto; avatar?: DerivedPersonAvatar }> {
  return withProjectMember(
    userId,
    projectId,
    { role: "editor", needsOrganizationId: true },
    (db, organizationId, role) =>
      createMediaLinkInTx({ db, organizationId, projectId, role }, input),
  );
}

export function deleteMediaLinkForProject(
  userId: string,
  projectId: string,
  linkId: string,
): Promise<{ avatar?: DerivedPersonAvatar }> {
  return withProjectMember(
    userId,
    projectId,
    { role: "editor", needsOrganizationId: true },
    (db, organizationId, role) =>
      deleteMediaLinkInTx({ db, organizationId, projectId, role }, linkId),
  );
}

export function listPersonMediaLinksForProject(
  userId: string,
  projectId: string,
  personId: string,
): Promise<Array<{ link: MediaLinkDto; asset: MediaAssetDto }>> {
  return withProjectMember(
    userId,
    projectId,
    { role: null, readOnly: true, needsOrganizationId: true },
    (db, organizationId, role) =>
      listMediaLinksForTargetInTx(
        { db, organizationId, projectId, role },
        "person",
        personId,
      ),
  );
}
