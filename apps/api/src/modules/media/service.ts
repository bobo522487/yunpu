import { organization } from "@yunpu/db";
import { eq } from "drizzle-orm";
import { requireProjectMember } from "../../access";
import { withTenantTransaction } from "../../db/with-tenant-transaction";
import { AppError } from "../../lib/errors";
import { getObject, putObject } from "../../storage";
import {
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
  storage?: MediaStorageAdapter;
}): Promise<MediaUploadResult> {
  await assertProjectMediaAccess(params.userId, params.projectId, "write");
  return uploadMediaWithAdapter({
    namespace: params.namespace,
    projectId: params.projectId,
    request: params.request,
    storage: params.storage ?? s3MediaStorageAdapter,
  });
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
