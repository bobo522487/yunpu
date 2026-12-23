import { createHash } from "node:crypto";
import {
  folder,
  mediaAsset,
  mediaLink,
  person,
  personEvent,
  personRelation,
} from "@yunpu/db";
import type {
  CreateMediaLinkInput,
  DerivedPersonAvatar,
  FolderDto,
  MediaAssetDto,
  MediaImageMimeType,
  MediaLinkDto,
  MediaLinkTargetType,
  MediaNamespaceKind,
  MemberRole,
  VisibilityLevel,
} from "@yunpu/shared";
import { and, asc, desc, eq, inArray, or, sql } from "drizzle-orm";
import type { TxDatabase } from "../../db/with-tenant-transaction";
import { notFound, validationError } from "../../lib/errors";
import { isoTimestamp as timestamp } from "../../lib/sql";
import { folderExistsInTx } from "../folder/service";
import { filterVisibleItems } from "../person/pii";

export interface MediaTx {
  db: TxDatabase;
  projectId: string;
  role?: MemberRole;
}

const mediaAssetColumns = {
  id: mediaAsset.id,
  projectId: mediaAsset.projectId,
  namespace: mediaAsset.namespace,
  folderId: mediaAsset.folderId,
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
    folderId?: string | null;
    title?: string | null;
    caption?: string | null;
    visibility?: VisibilityLevel;
  },
): Promise<{ asset: MediaAssetDto; deduplicated: boolean }> {
  if (input.folderId) {
    const exists = await folderExistsInTx(
      tx.db,
      tx.projectId,
      input.folderId,
      "media",
    );
    if (!exists) throw notFound();
  }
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
    if (
      input.folderId !== undefined &&
      existing[0].namespace === input.namespace &&
      existing[0].folderId !== input.folderId
    ) {
      const updated = await tx.db
        .update(mediaAsset)
        .set({ folderId: input.folderId, updatedAt: sql`now()` })
        .where(
          and(
            eq(mediaAsset.projectId, tx.projectId),
            eq(mediaAsset.id, existing[0].id),
          ),
        )
        .returning(mediaAssetColumns);
      if (updated[0]) {
        return { asset: updated[0], deduplicated: true };
      }
    }
    return { asset: existing[0], deduplicated: true };
  }

  const rows = await tx.db
    .insert(mediaAsset)
    .values({
      projectId: tx.projectId,
      namespace: input.namespace,
      folderId: input.folderId ?? null,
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

async function resolveEventOwnerPersonIdsInTx(
  tx: MediaTx,
  eventId: string,
): Promise<string[]> {
  const evRows = await tx.db
    .select({
      personId: personEvent.personId,
      relationId: personEvent.relationId,
    })
    .from(personEvent)
    .where(
      and(eq(personEvent.projectId, tx.projectId), eq(personEvent.id, eventId)),
    )
    .limit(1);
  const ev = evRows[0];
  if (!ev) return [];
  if (ev.personId) return [ev.personId];
  if (!ev.relationId) return [];

  const relRows = await tx.db
    .select({
      fromPersonId: personRelation.fromPersonId,
      toPersonId: personRelation.toPersonId,
    })
    .from(personRelation)
    .where(
      and(
        eq(personRelation.projectId, tx.projectId),
        eq(personRelation.id, ev.relationId),
      ),
    )
    .limit(1);
  const rel = relRows[0];
  if (!rel) return [];
  return Array.from(new Set([rel.fromPersonId, rel.toPersonId]));
}

async function listPersonOwnedEventIdsInTx(
  tx: MediaTx,
  personId: string,
): Promise<string[]> {
  const relRows = await tx.db
    .select({ id: personRelation.id })
    .from(personRelation)
    .where(
      and(
        eq(personRelation.projectId, tx.projectId),
        or(
          eq(personRelation.fromPersonId, personId),
          eq(personRelation.toPersonId, personId),
        ),
      ),
    );
  const relationIds = relRows.map((r) => r.id);

  const condition =
    relationIds.length > 0
      ? or(
          eq(personEvent.personId, personId),
          inArray(personEvent.relationId, relationIds),
        )
      : eq(personEvent.personId, personId);

  const evRows = await tx.db
    .select({ id: personEvent.id })
    .from(personEvent)
    .where(and(eq(personEvent.projectId, tx.projectId), condition));
  return evRows.map((r) => r.id);
}

async function ensurePersonGalleryLinksForEventInTx(
  tx: MediaTx,
  assetId: string,
  eventId: string,
): Promise<void> {
  const ownerIds = await resolveEventOwnerPersonIdsInTx(tx, eventId);
  if (ownerIds.length === 0) return;

  const existingRows = await tx.db
    .select({ targetId: mediaLink.targetId })
    .from(mediaLink)
    .where(
      and(
        eq(mediaLink.projectId, tx.projectId),
        eq(mediaLink.assetId, assetId),
        eq(mediaLink.targetType, "person"),
        inArray(mediaLink.targetId, ownerIds),
      ),
    );
  const existingSet = new Set(existingRows.map((r) => r.targetId));
  const missingOwnerIds = ownerIds.filter((id) => !existingSet.has(id));
  if (missingOwnerIds.length === 0) return;

  await tx.db.insert(mediaLink).values(
    missingOwnerIds.map((ownerId) => ({
      projectId: tx.projectId,
      assetId,
      targetType: "person" as const,
      targetId: ownerId,
      role: "gallery" as const,
      cropRect: null,
      sortOrder: 0,
    })),
  );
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
 * When `targetType = 'person'` and `role = 'avatar'`, enforces `namespace = 'projects'`,
 * replaces any prior avatar link, and atomically synchronizes `person.avatar_asset_id`.
 */
export async function createMediaLinkInTx(
  tx: MediaTx,
  input: CreateMediaLinkInput,
): Promise<{ link: MediaLinkDto; avatar?: DerivedPersonAvatar }> {
  const assetRows = await tx.db
    .select({
      id: mediaAsset.id,
      namespace: mediaAsset.namespace,
      objectKey: mediaAsset.objectKey,
    })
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

  const role = input.role ?? "gallery";
  if (
    input.targetType === "person" &&
    role === "avatar" &&
    asset.namespace !== "projects"
  ) {
    throw validationError({
      assetId: "人物头像仅支持项目媒体库图片",
    });
  }

  await assertMediaTargetExistsInTx(tx, input.targetType, input.targetId);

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

  if (input.targetType === "person_event") {
    const existingEventLinks = await tx.db
      .select(mediaLinkColumns)
      .from(mediaLink)
      .where(
        and(
          eq(mediaLink.projectId, tx.projectId),
          eq(mediaLink.assetId, input.assetId),
          eq(mediaLink.targetType, "person_event"),
          eq(mediaLink.targetId, input.targetId),
        ),
      )
      .limit(1);
    if (existingEventLinks[0]) {
      await ensurePersonGalleryLinksForEventInTx(
        tx,
        input.assetId,
        input.targetId,
      );
      return { link: existingEventLinks[0] };
    }
  }

  const rows = await tx.db
    .insert(mediaLink)
    .values({
      projectId: tx.projectId,
      assetId: input.assetId,
      targetType: input.targetType,
      targetId: input.targetId,
      role,
      cropRect: input.cropRect ?? null,
      sortOrder: input.sortOrder ?? 0,
    })
    .returning(mediaLinkColumns);

  if (input.targetType === "person_event") {
    await ensurePersonGalleryLinksForEventInTx(
      tx,
      input.assetId,
      input.targetId,
    );
  }

  let avatar: DerivedPersonAvatar | undefined;
  if (input.targetType === "person" && role === "avatar") {
    const fileName = asset.objectKey.split("/").pop() ?? asset.objectKey;
    const updatedPersons = await tx.db
      .update(person)
      .set({
        avatarAssetId: asset.id,
        updatedAt: sql`clock_timestamp()`,
      })
      .where(
        and(eq(person.projectId, tx.projectId), eq(person.id, input.targetId)),
      )
      .returning({
        avatarAssetId: person.avatarAssetId,
      });
    const updatedPerson = updatedPersons[0];
    if (!updatedPerson) throw notFound();
    avatar = {
      avatarKey: fileName,
      avatarAssetId: updatedPerson.avatarAssetId,
    };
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

export async function listPersonMediaLinksWithEventsInTx(
  tx: MediaTx,
  personId: string,
): Promise<
  Array<{ link: MediaLinkDto; asset: MediaAssetDto; linkedEventIds?: string[] }>
> {
  const items = await listMediaLinksForTargetInTx(tx, "person", personId);
  if (items.length === 0) return [];

  const ownedEventIds = await listPersonOwnedEventIdsInTx(tx, personId);
  if (ownedEventIds.length === 0) return items;

  const assetIds = Array.from(new Set(items.map((item) => item.asset.id)));
  const eventLinkRows = await tx.db
    .select({
      assetId: mediaLink.assetId,
      targetId: mediaLink.targetId,
    })
    .from(mediaLink)
    .where(
      and(
        eq(mediaLink.projectId, tx.projectId),
        eq(mediaLink.targetType, "person_event"),
        inArray(mediaLink.targetId, ownedEventIds),
        inArray(mediaLink.assetId, assetIds),
      ),
    );

  const eventIdsByAsset = new Map<string, string[]>();
  for (const row of eventLinkRows) {
    const list = eventIdsByAsset.get(row.assetId) ?? [];
    if (!list.includes(row.targetId)) {
      list.push(row.targetId);
      eventIdsByAsset.set(row.assetId, list);
    }
  }

  return items.map((item) => {
    const linkedEventIds = eventIdsByAsset.get(item.asset.id);
    return linkedEventIds && linkedEventIds.length > 0
      ? { ...item, linkedEventIds }
      : item;
  });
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
      assetId: mediaLink.assetId,
      targetType: mediaLink.targetType,
      targetId: mediaLink.targetId,
      role: mediaLink.role,
    });
  const deleted = rows[0];
  if (!deleted) throw notFound();

  if (deleted.targetType === "person") {
    const remainingPersonLinks = await tx.db
      .select({ id: mediaLink.id })
      .from(mediaLink)
      .where(
        and(
          eq(mediaLink.projectId, tx.projectId),
          eq(mediaLink.assetId, deleted.assetId),
          eq(mediaLink.targetType, "person"),
          eq(mediaLink.targetId, deleted.targetId),
        ),
      )
      .limit(1);
    if (remainingPersonLinks.length === 0) {
      const ownedEventIds = await listPersonOwnedEventIdsInTx(
        tx,
        deleted.targetId,
      );
      if (ownedEventIds.length > 0) {
        await tx.db
          .delete(mediaLink)
          .where(
            and(
              eq(mediaLink.projectId, tx.projectId),
              eq(mediaLink.assetId, deleted.assetId),
              eq(mediaLink.targetType, "person_event"),
              inArray(mediaLink.targetId, ownedEventIds),
            ),
          );
      }
    }
  }

  if (deleted.targetType === "person" && deleted.role === "avatar") {
    const updatedPersons = await tx.db
      .update(person)
      .set({
        avatarAssetId: null,
        updatedAt: sql`clock_timestamp()`,
      })
      .where(
        and(
          eq(person.projectId, tx.projectId),
          eq(person.id, deleted.targetId),
        ),
      )
      .returning({
        avatarAssetId: person.avatarAssetId,
      });
    const updatedPerson = updatedPersons[0];
    if (!updatedPerson) throw notFound();
    return {
      avatar: {
        avatarKey: null,
        avatarAssetId: updatedPerson.avatarAssetId,
      },
    };
  }
  return {};
}

const mediaFolderColumns = {
  id: folder.id,
  projectId: folder.projectId,
  kind: folder.kind,
  name: folder.name,
  seq: folder.seq,
  createdAt: timestamp(folder.createdAt),
  updatedAt: timestamp(folder.updatedAt),
};

export async function listProjectMediaLibraryInTx(
  tx: MediaTx,
  namespace: MediaNamespaceKind,
): Promise<{ folders: FolderDto[]; assets: MediaAssetDto[] }> {
  const folders = await tx.db
    .select(mediaFolderColumns)
    .from(folder)
    .where(and(eq(folder.projectId, tx.projectId), eq(folder.kind, "media")))
    .orderBy(asc(folder.seq), asc(folder.createdAt));
  const assets = await tx.db
    .select(mediaAssetColumns)
    .from(mediaAsset)
    .where(
      and(
        eq(mediaAsset.projectId, tx.projectId),
        eq(mediaAsset.namespace, namespace),
      ),
    )
    .orderBy(desc(mediaAsset.createdAt));

  return { folders, assets };
}

export async function updateProjectMediaAssetInTx(
  tx: MediaTx,
  assetId: string,
  patch: { folderId?: string | null; title?: string | null },
): Promise<MediaAssetDto> {
  if (patch.folderId) {
    const exists = await folderExistsInTx(
      tx.db,
      tx.projectId,
      patch.folderId,
      "media",
    );
    if (!exists) throw notFound();
  }
  const set: Record<string, unknown> = { updatedAt: sql`now()` };
  if (patch.folderId !== undefined) set.folderId = patch.folderId;
  if (patch.title !== undefined) set.title = patch.title;

  const rows = await tx.db
    .update(mediaAsset)
    .set(set)
    .where(
      and(eq(mediaAsset.projectId, tx.projectId), eq(mediaAsset.id, assetId)),
    )
    .returning(mediaAssetColumns);

  if (!rows[0]) {
    throw notFound();
  }
  return rows[0];
}

export async function deleteProjectMediaAssetInTx(
  tx: MediaTx,
  assetId: string,
  namespace: MediaNamespaceKind,
): Promise<string> {
  const rows = await tx.db
    .delete(mediaAsset)
    .where(
      and(
        eq(mediaAsset.projectId, tx.projectId),
        eq(mediaAsset.id, assetId),
        eq(mediaAsset.namespace, namespace),
      ),
    )
    .returning({ id: mediaAsset.id });

  if (!rows[0]) {
    throw notFound();
  }
  return rows[0].id;
}
