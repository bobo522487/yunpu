import { familyAnnouncement } from "@yunpu/db";
import type {
  CreateFamilyAnnouncementInput,
  FamilyAnnouncement,
  UpdateFamilyAnnouncementInput,
} from "@yunpu/shared";
import { and, desc, eq } from "drizzle-orm";
import { withProjectAction } from "../../access";
import { forbidden, notFound } from "../../lib/errors";
import { logEvent } from "../../lib/logger";
import { isoTimestamp } from "../../lib/sql";
import { dispatchActivityNotification } from "./reminder-dispatch";

const ANNOUNCEMENT_LIST_LIMIT = 50;

export async function listFamilyAnnouncements(
  userId: string,
  projectId: string,
): Promise<FamilyAnnouncement[]> {
  return withProjectAction(userId, projectId, "read", async ({ db }) => {
    const rows = await db
      .select({
        id: familyAnnouncement.id,
        projectId: familyAnnouncement.projectId,
        title: familyAnnouncement.title,
        content: familyAnnouncement.content,
        isPinned: familyAnnouncement.isPinned,
        createdBy: familyAnnouncement.createdBy,
        createdAt: isoTimestamp(familyAnnouncement.createdAt),
        updatedAt: isoTimestamp(familyAnnouncement.updatedAt),
      })
      .from(familyAnnouncement)
      .where(eq(familyAnnouncement.projectId, projectId))
      .orderBy(
        desc(familyAnnouncement.isPinned),
        desc(familyAnnouncement.createdAt),
      )
      .limit(ANNOUNCEMENT_LIST_LIMIT);

    return rows;
  });
}

export async function createFamilyAnnouncement(
  userId: string,
  projectId: string,
  input: CreateFamilyAnnouncementInput,
): Promise<FamilyAnnouncement> {
  const created = await withProjectAction(
    userId,
    projectId,
    "write",
    async ({ db, role }) => {
      if (role !== "owner") {
        throw forbidden("仅家族所有者可发布家族公告");
      }

      const [row] = await db
        .insert(familyAnnouncement)
        .values({
          projectId,
          title: input.title.trim(),
          content: input.content.trim(),
          isPinned: Boolean(input.isPinned),
          createdBy: userId,
        })
        .returning({
          id: familyAnnouncement.id,
          projectId: familyAnnouncement.projectId,
          title: familyAnnouncement.title,
          content: familyAnnouncement.content,
          isPinned: familyAnnouncement.isPinned,
          createdBy: familyAnnouncement.createdBy,
          createdAt: isoTimestamp(familyAnnouncement.createdAt),
          updatedAt: isoTimestamp(familyAnnouncement.updatedAt),
        });

      if (!row) {
        throw notFound();
      }
      return row;
    },
  );

  if (input.notifyWechat !== false) {
    const summary =
      created.content.length > 40
        ? `${created.content.slice(0, 40)}…`
        : created.content;
    void dispatchActivityNotification({
      activityId: created.id,
      projectId,
      type: "announcement",
      title: `家族公告：${created.title}`,
      summary,
      actorUserId: userId,
    }).catch((err) => {
      logEvent({
        level: "warn",
        event: "family_announcement.wechat_dispatch_failed",
        projectId,
        announcementId: created.id,
        error: err instanceof Error ? err.message : String(err),
      });
    });
  }

  return created;
}

export async function updateFamilyAnnouncement(
  userId: string,
  projectId: string,
  announcementId: string,
  input: UpdateFamilyAnnouncementInput,
): Promise<FamilyAnnouncement> {
  return withProjectAction(userId, projectId, "write", async ({ db, role }) => {
    if (role !== "owner") {
      throw forbidden("仅家族所有者可编辑家族公告");
    }

    const patch: Partial<typeof familyAnnouncement.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (typeof input.title === "string") patch.title = input.title.trim();
    if (typeof input.content === "string") patch.content = input.content.trim();
    if (typeof input.isPinned === "boolean") patch.isPinned = input.isPinned;

    const [row] = await db
      .update(familyAnnouncement)
      .set(patch)
      .where(
        and(
          eq(familyAnnouncement.projectId, projectId),
          eq(familyAnnouncement.id, announcementId),
        ),
      )
      .returning({
        id: familyAnnouncement.id,
        projectId: familyAnnouncement.projectId,
        title: familyAnnouncement.title,
        content: familyAnnouncement.content,
        isPinned: familyAnnouncement.isPinned,
        createdBy: familyAnnouncement.createdBy,
        createdAt: isoTimestamp(familyAnnouncement.createdAt),
        updatedAt: isoTimestamp(familyAnnouncement.updatedAt),
      });

    if (!row) {
      throw notFound();
    }
    return row;
  });
}

export async function deleteFamilyAnnouncement(
  userId: string,
  projectId: string,
  announcementId: string,
): Promise<void> {
  await withProjectAction(userId, projectId, "write", async ({ db, role }) => {
    if (role !== "owner") {
      throw forbidden("仅家族所有者可删除家族公告");
    }

    const [deleted] = await db
      .delete(familyAnnouncement)
      .where(
        and(
          eq(familyAnnouncement.projectId, projectId),
          eq(familyAnnouncement.id, announcementId),
        ),
      )
      .returning({ id: familyAnnouncement.id });

    if (!deleted) {
      throw notFound();
    }
  });
}
