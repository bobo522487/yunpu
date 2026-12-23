import type {
  CreateMediaLinkInput,
  DerivedPersonAvatar,
  FolderDto,
  MediaAssetDto,
  MediaLinkDto,
} from "@yunpu/shared";
import { sql } from "drizzle-orm";
import { withProjectAction } from "../../access";
import { notFound } from "../../lib/errors";
import { defaultObjectStorage, type ObjectStorageAdapter } from "../../storage";
import { isPersonMediaHiddenByAccountPrivacy } from "../person/profile-privacy";
import {
  createMediaLinkInTx,
  deleteMediaLinkInTx,
  deleteProjectMediaAssetInTx,
  listMediaLinksForTargetInTx,
  listPersonMediaLinksWithEventsInTx,
  listProjectMediaLibraryInTx,
  updateProjectMediaAssetInTx,
  upsertImageMediaAssetInTx,
} from "./assets";
import {
  buildMediaObjectKey,
  buildMediaPublicUrl,
  downloadMediaWithAdapter,
  type MediaNamespace,
  type MediaUploadResult,
  uploadMediaWithAdapter,
} from "./core";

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

export async function assertProjectMediaAccess(
  userId: string,
  projectId: string,
  mode: "read" | "write",
): Promise<void> {
  await withProjectAction(userId, projectId, mode, async () => {}, {
    readOnly: true,
  });
}

export async function uploadProjectMedia(params: {
  userId: string;
  projectId: string;
  namespace: MediaNamespace;
  request: Request;
  folderId?: string | null;
  title?: string | null;
  storage?: ObjectStorageAdapter;
}): Promise<ProjectMediaUploadResult> {
  await assertProjectMediaAccess(params.userId, params.projectId, "write");
  const uploaded = await uploadMediaWithAdapter({
    namespace: params.namespace,
    projectId: params.projectId,
    request: params.request,
    storage: params.storage ?? defaultObjectStorage,
  });
  if (!uploaded.ok) return uploaded;

  const { asset } = await withProjectAction(
    params.userId,
    params.projectId,
    "write",
    (tx) =>
      upsertImageMediaAssetInTx(tx, {
        namespace: params.namespace,
        folderId: params.folderId ?? null,
        title: params.title ?? null,
        objectKey: uploaded.objectKey,
        mimeType: uploaded.mimeType,
        sizeBytes: uploaded.sizeBytes,
        sha256: uploaded.sha256,
      }),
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
  return withProjectAction(userId, projectId, "read", (tx) =>
    listProjectMediaLibraryInTx(tx, "article-assets"),
  );
}

export async function updateArticleMediaAsset(
  userId: string,
  projectId: string,
  assetId: string,
  patch: { folderId?: string | null; title?: string | null },
): Promise<MediaAssetDto> {
  return withProjectAction(userId, projectId, "write", (tx) =>
    updateProjectMediaAssetInTx(tx, assetId, patch),
  );
}

export async function deleteArticleMediaAsset(
  userId: string,
  projectId: string,
  assetId: string,
): Promise<string> {
  return withProjectAction(userId, projectId, "write", (tx) =>
    deleteProjectMediaAssetInTx(tx, assetId, "article-assets"),
  );
}

export async function assertProjectMediaDownloadAccess(
  userId: string,
  projectId: string,
  namespace: MediaNamespace,
  fileName: string,
): Promise<void> {
  const objectKey = buildMediaObjectKey(namespace, projectId, fileName);
  await withProjectAction(
    userId,
    projectId,
    "read",
    async ({ db }) => {
      const res = await db.execute<{ allowed: boolean }>(
        sql`SELECT app.can_download_project_media(${projectId}::uuid, ${objectKey}::text) AS allowed`,
      );
      const allowed =
        (res as unknown as { rows?: Array<{ allowed: boolean }> }).rows?.[0]
          ?.allowed === true;
      if (!allowed) throw notFound();
    },
    { readOnly: true },
  );
}

export async function downloadProjectMedia(params: {
  userId: string;
  projectId: string;
  namespace: MediaNamespace;
  fileName: string;
  storage?: ObjectStorageAdapter;
}): Promise<Response> {
  await assertProjectMediaDownloadAccess(
    params.userId,
    params.projectId,
    params.namespace,
    params.fileName,
  );
  return downloadMediaWithAdapter({
    namespace: params.namespace,
    projectId: params.projectId,
    fileName: params.fileName,
    storage: params.storage ?? defaultObjectStorage,
  });
}

export function createMediaLinkForProject(
  userId: string,
  projectId: string,
  input: CreateMediaLinkInput,
): Promise<{ link: MediaLinkDto; avatar?: DerivedPersonAvatar }> {
  return withProjectAction(userId, projectId, "write", (tx) =>
    createMediaLinkInTx(tx, input),
  );
}

export function deleteMediaLinkForProject(
  userId: string,
  projectId: string,
  linkId: string,
): Promise<{ avatar?: DerivedPersonAvatar }> {
  return withProjectAction(userId, projectId, "write", (tx) =>
    deleteMediaLinkInTx(tx, linkId),
  );
}

export function listPersonMediaLinksForProject(
  userId: string,
  projectId: string,
  personId: string,
): Promise<
  Array<{ link: MediaLinkDto; asset: MediaAssetDto; linkedEventIds?: string[] }>
> {
  return withProjectAction(userId, projectId, "read", async (tx) => {
    if (await isPersonMediaHiddenByAccountPrivacy(tx, personId)) {
      return [];
    }
    return listPersonMediaLinksWithEventsInTx(tx, personId);
  });
}

export function listTargetMediaLinksForProject(
  userId: string,
  projectId: string,
  targetType: "person" | "person_event" | "person_relation",
  targetId: string,
): Promise<
  Array<{ link: MediaLinkDto; asset: MediaAssetDto; linkedEventIds?: string[] }>
> {
  return withProjectAction(userId, projectId, "read", async (tx) => {
    if (targetType === "person") {
      if (await isPersonMediaHiddenByAccountPrivacy(tx, targetId)) {
        return [];
      }
      return listPersonMediaLinksWithEventsInTx(tx, targetId);
    }
    return listMediaLinksForTargetInTx(tx, targetType, targetId);
  });
}
