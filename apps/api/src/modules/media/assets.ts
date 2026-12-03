import { createHash } from "node:crypto";
import {
  mediaAsset,
  mediaLink,
  person,
  personEvent,
  personRelation,
} from "@yunpu/db";
import type {
  CreateMediaLinkInput,
  DerivedPersonAvatar,
  MediaAssetDto,
  MediaImageMimeType,
  MediaLinkDto,
  MediaLinkTargetType,
  MediaNamespaceKind,
  MemberRole,
  VisibilityLevel,
} from "@yunpu/shared";
import { and, asc, eq, sql } from "drizzle-orm";
import type { TxDatabase } from "../../db/with-tenant-transaction";
import { notFound } from "../../lib/errors";
import { isoTimestamp as timestamp } from "../../lib/sql";
import { filterVisibleItems } from "../person/pii";

export interface MediaTx {
  db: TxDatabase;
  organizationId: string;
  projectId: string;
  role?: MemberRole;
}

const mediaAssetColumns = {
  id: mediaAsset.id,
  projectId: mediaAsset.projectId,
  namespace: mediaAsset.namespace,
  objectKey: mediaAsset.objectKey,
  mimeType: mediaAsset.mimeType,
  sizeBytes: mediaAsset.sizeBytes,
  width: mediaAsset.width,
  height: mediaAsset.height,
  sha256: mediaAsset.sha256,
  title: mediaAsset.title,
  caption: mediaAsset.caption,
  takenAt: mediaAsset.takenAt,
  takenPlace: mediaAsset.takenPlace,
  visibility: mediaAsset.visibility,
  createdAt: timestamp(mediaAsset.createdAt),
  updatedAt: timestamp(mediaAsset.updatedAt),
};

const mediaLinkColumns = {
  id: mediaLink.id,
  projectId: mediaLink.projectId,
  assetId: mediaLink.assetId,
  targetType: mediaLink.targetType,
  targetId: mediaLink.targetId,
  role: mediaLink.role,
  cropRect: mediaLink.cropRect,
  sortOrder: mediaLink.sortOrder,
  createdAt: timestamp(mediaLink.createdAt),
  updatedAt: timestamp(mediaLink.updatedAt),
};

export function computeImageSha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/**
 * Record an uploaded image into `media_asset` with project-scoped SHA-256 deduplication.
 * If an asset with the same SHA-256 already exists in the project, returns it without duplicating rows.
 */
export async function upsertImageMediaAssetInTx(
  tx: MediaTx,
  input: {
    namespace: MediaNamespaceKind;
    objectKey: string;
    mimeType: MediaImageMimeType;
    sizeBytes: number;
    sha256: string;
    width?: number | null;
    height?: number | null;
    title?: string | null;
    caption?: string | null;
    visibility?: VisibilityLevel;
  },
): Promise<{ asset: MediaAssetDto; deduplicated: boolean }> {
  const existing = await tx.db
    .select(mediaAssetColumns)
    .from(mediaAsset)
    .where(
      and(
        eq(mediaAsset.projectId, tx.projectId),
        eq(mediaAsset.sha256, input.sha256),
      ),
    )
    .limit(1);

  if (existing[0]) {
    return { asset: existing[0], deduplicated: true };
  }

  const rows = await tx.db
    .insert(mediaAsset)
    .values({
      organizationId: tx.organizationId,
      projectId: tx.projectId,
      namespace: input.namespace,
      objectKey: input.objectKey,
      mimeType: input.mimeType,
      sizeBytes: input.sizeBytes,
      width: input.width ?? null,
      height: input.height ?? null,
      sha256: input.sha256,
      title: input.title ?? null,
      caption: input.caption ?? null,
      visibility: input.visibility ?? "clan",
    })
    .returning(mediaAssetColumns);

  return { asset: rows[0], deduplicated: false };
}

async function assertMediaTargetExistsInTx(
  tx: MediaTx,
  targetType: MediaLinkTargetType,
  targetId: string,
): Promise<void> {
  let rows: Array<{ id: string }>;
  switch (targetType) {
    case "person":
      rows = await tx.db
        .select({ id: person.id })
        .from(person)
        .where(and(eq(person.projectId, tx.projectId), eq(person.id, targetId)))
        .limit(1);
      break;
    case "person_event":
      rows = await tx.db
        .select({ id: personEvent.id })
        .from(personEvent)
        .where(
          and(
            eq(personEvent.projectId, tx.projectId),
            eq(personEvent.id, targetId),
          ),
        )
        .limit(1);
      break;
    case "person_relation":
      rows = await tx.db
        .select({ id: personRelation.id })
        .from(personRelation)
        .where(
          and(
            eq(personRelation.projectId, tx.projectId),
            eq(personRelation.id, targetId),
          ),
        )
        .limit(1);
      break;
  }
  if (rows.length === 0) throw notFound();
}

/**
 * Attach a project-level image asset to a Person, PersonEvent, or PersonRelation.
 * When `targetType = 'person'` and `role = 'avatar'`, replaces any prior avatar link
 * and atomically synchronizes `person.avatar_asset_id` and `person.avatar_key`.
 */
export async function createMediaLinkInTx(
  tx: MediaTx,
  input: CreateMediaLinkInput,
): Promise<{ link: MediaLinkDto; avatar?: DerivedPersonAvatar }> {
  const assetRows = await tx.db
    .select({ id: mediaAsset.id, objectKey: mediaAsset.objectKey })
    .from(mediaAsset)
    .where(
      and(
        eq(mediaAsset.projectId, tx.projectId),
        eq(mediaAsset.id, input.assetId),
      ),
    )
    .limit(1);
  const asset = assetRows[0];
  if (!asset) throw notFound();

  await assertMediaTargetExistsInTx(tx, input.targetType, input.targetId);

  const role = input.role ?? "gallery";
  if (input.targetType === "person" && role === "avatar") {
    await tx.db
      .delete(mediaLink)
      .where(
        and(
          eq(mediaLink.projectId, tx.projectId),
          eq(mediaLink.targetType, "person"),
          eq(mediaLink.targetId, input.targetId),
          eq(mediaLink.role, "avatar"),
        ),
      );
  }

  const rows = await tx.db
    .insert(mediaLink)
    .values({
      organizationId: tx.organizationId,
      projectId: tx.projectId,
      assetId: input.assetId,
      targetType: input.targetType,
      targetId: input.targetId,
      role,
      cropRect: input.cropRect ?? null,
      sortOrder: input.sortOrder ?? 0,
    })
    .returning(mediaLinkColumns);

  let avatar: DerivedPersonAvatar | undefined;
  if (input.targetType === "person" && role === "avatar") {
    const fileName = asset.objectKey.split("/").pop() ?? asset.objectKey;
    const updatedPersons = await tx.db
      .update(person)
      .set({
        avatarAssetId: asset.id,
        avatarKey: fileName,
        updatedAt: sql`clock_timestamp()`,
      })
      .where(
        and(eq(person.projectId, tx.projectId), eq(person.id, input.targetId)),
      )
      .returning({
        avatarKey: person.avatarKey,
        avatarAssetId: person.avatarAssetId,
      });
    const updatedPerson = updatedPersons[0];
    if (!updatedPerson) throw notFound();
    avatar = updatedPerson;
  }

  return avatar ? { link: rows[0], avatar } : { link: rows[0] };
}

export async function listMediaLinksForTargetInTx(
  tx: MediaTx,
  targetType: MediaLinkTargetType,
  targetId: string,
): Promise<Array<{ link: MediaLinkDto; asset: MediaAssetDto }>> {
  const rows = await tx.db
    .select({
      link: mediaLinkColumns,
      asset: mediaAssetColumns,
    })
    .from(mediaLink)
    .innerJoin(
      mediaAsset,
      and(
        eq(mediaAsset.projectId, mediaLink.projectId),
        eq(mediaAsset.id, mediaLink.assetId),
      ),
    )
    .where(
      and(
        eq(mediaLink.projectId, tx.projectId),
        eq(mediaLink.targetType, targetType),
        eq(mediaLink.targetId, targetId),
      ),
    )
    .orderBy(asc(mediaLink.sortOrder), asc(mediaLink.createdAt));

  if (!tx.role) return rows;
  const visibleAssetIds = new Set(
    filterVisibleItems(
      rows.map((r) => r.asset),
      tx.role,
    ).map((a) => a.id),
  );
  return rows.filter((r) => visibleAssetIds.has(r.asset.id));
}

export async function deleteMediaLinkInTx(
  tx: MediaTx,
  linkId: string,
): Promise<{ avatar?: DerivedPersonAvatar }> {
  const rows = await tx.db
    .delete(mediaLink)
    .where(and(eq(mediaLink.projectId, tx.projectId), eq(mediaLink.id, linkId)))
    .returning({
      id: mediaLink.id,
      targetType: mediaLink.targetType,
      targetId: mediaLink.targetId,
      role: mediaLink.role,
    });
  const deleted = rows[0];
  if (!deleted) throw notFound();

  if (deleted.targetType === "person" && deleted.role === "avatar") {
    const updatedPersons = await tx.db
      .update(person)
      .set({
        avatarAssetId: null,
        avatarKey: null,
        updatedAt: sql`clock_timestamp()`,
      })
      .where(
        and(
          eq(person.projectId, tx.projectId),
          eq(person.id, deleted.targetId),
        ),
      )
      .returning({
        avatarKey: person.avatarKey,
        avatarAssetId: person.avatarAssetId,
      });
    const updatedPerson = updatedPersons[0];
    if (!updatedPerson) throw notFound();
    return {
      avatar: updatedPerson,
    };
  }
  return {};
}
