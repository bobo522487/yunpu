import {
  familyActivity,
  familyAnnouncement,
  person,
  personEvent,
  projectPersonBinding,
  reminderReadState,
} from "@yunpu/db";
import type {
  FamilyActivity,
  FamilyAnnouncement,
  FamilyReminderHighlight,
  FamilyRemindersOverview,
  GenealogyDateInput,
} from "@yunpu/shared";
import { and, desc, eq, gte, inArray, or } from "drizzle-orm";
import { withProjectAction } from "../../access";
import type { TxDatabase } from "../../db/with-tenant-transaction";
import { logEvent } from "../../lib/logger";
import { isoTimestamp } from "../../lib/sql";
import {
  fetchBoundAccountPrivacyMap,
  shouldHidePersonBirthdayForViewer,
} from "../person/profile-privacy";
import {
  type CalendarPersonVitalInput,
  computeUpcomingCalendarEvents,
  getShanghaiTodayIso,
} from "./family-calendar-engine";
import {
  composeLatestUpdates,
  countUnreadLatestUpdates,
} from "./latest-updates-composer";
import {
  ensureInitialWufuSubscriptions,
  listSubscribedPersonIdsInTx,
} from "./person-subscriptions";
import { dispatchActivityNotification } from "./reminder-dispatch";

const DEFAULT_WINDOW_DAYS = 15;
const ACTIVITY_LOOKBACK_DAYS = 30;
const ACTIVITY_LIMIT = 30;
const ANNOUNCEMENT_LIMIT = 20;

/**
 * 写入「新版谱书发布」动态（在编委将谱书版本设为已发布时调用）。
 */
export async function recordBookPublishedActivity(
  db: TxDatabase,
  input: {
    projectId: string;
    bookId: string;
    bookName: string;
    editionId: string;
    actorUserId: string;
  },
): Promise<void> {
  try {
    const cleanName = input.bookName.trim() || "家族谱书";
    const title = `新版《${cleanName}》已发布`;
    const summary = "编委已完成新版谱书编纂并发布至移动端，可随时在线翻阅。";
    const [inserted] = await db
      .insert(familyActivity)
      .values({
        projectId: input.projectId,
        type: "book_published",
        lineageId: null,
        targetPersonId: null,
        targetBookId: input.bookId,
        targetEditionId: input.editionId,
        actorUserId: input.actorUserId,
        title,
        summary,
        metadata: { bookName: cleanName },
      })
      .returning({ id: familyActivity.id });
    if (inserted?.id) {
      void dispatchActivityNotification({
        activityId: inserted.id,
        projectId: input.projectId,
        type: "book_published",
        title,
        summary,
        actorUserId: input.actorUserId,
      }).catch(() => {});
    }
  } catch (err) {
    logEvent({
      level: "warn",
      event: "family_activity.book_published_failed",
      projectId: input.projectId,
      bookId: input.bookId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

/**
 * 写入「谱文发布」动态（编委新增谱文时调用，ADR-0139）。
 */
export async function recordArticlePublishedActivity(
  db: TxDatabase,
  input: {
    projectId: string;
    articleId: string;
    articleTitle: string;
    actorUserId: string;
  },
): Promise<void> {
  try {
    const cleanTitle = input.articleTitle.trim() || "未命名谱文";
    const title = `发布新谱文：《${cleanTitle}》`;
    const summary = "家族谱文库已收录新篇，可前往谱书查阅。";
    await db.insert(familyActivity).values({
      projectId: input.projectId,
      type: "article_published",
      lineageId: null,
      targetPersonId: null,
      targetBookId: null,
      targetEditionId: null,
      actorUserId: input.actorUserId,
      title,
      summary,
      metadata: { articleId: input.articleId, articleTitle: cleanTitle },
    });
  } catch (err) {
    logEvent({
      level: "warn",
      event: "family_activity.article_published_failed",
      projectId: input.projectId,
      articleId: input.articleId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

/**
 * 写入「新增族人入谱」动态（新生儿按 newborn_added，其余按 person_added；ADR-0139）。
 */
export async function recordNewbornAddedActivity(
  db: TxDatabase,
  input: {
    projectId: string;
    lineageId: string;
    personId: string;
    displayName: string;
    birthYear: number | null;
    isLiving: boolean;
    actorUserId?: string | null;
  },
): Promise<void> {
  const currentYear = Number(getShanghaiTodayIso().slice(0, 4));
  const isNewborn =
    input.isLiving &&
    typeof input.birthYear === "number" &&
    input.birthYear >= currentYear - 1 &&
    input.birthYear <= currentYear;

  try {
    const cleanName = input.displayName.trim() || "新成员";
    const type = isNewborn ? "newborn_added" : "person_added";
    const title = isNewborn
      ? `喜添新丁：${cleanName} 入谱`
      : `新增族人：${cleanName} 入谱`;
    const summary = isNewborn
      ? `${input.birthYear} 年生，已录入本支世系档案。`
      : "已录入本支世系档案。";

    const [inserted] = await db
      .insert(familyActivity)
      .values({
        projectId: input.projectId,
        type,
        lineageId: input.lineageId,
        targetPersonId: input.personId,
        targetBookId: null,
        targetEditionId: null,
        actorUserId: input.actorUserId ?? null,
        title,
        summary,
        metadata: { displayName: cleanName, birthYear: input.birthYear },
      })
      .returning({ id: familyActivity.id });

    if (isNewborn && inserted?.id) {
      void dispatchActivityNotification({
        activityId: inserted.id,
        projectId: input.projectId,
        type: "newborn_added",
        title,
        summary,
        actorUserId: input.actorUserId ?? null,
      }).catch(() => {});
    }
  } catch (err) {
    logEvent({
      level: "warn",
      event: "family_activity.person_added_failed",
      projectId: input.projectId,
      personId: input.personId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

/**
 * 写入「亲友入谱审批通过」动态（ADR-0139）。
 */
export async function recordMemberJoinedActivity(
  db: TxDatabase,
  input: {
    projectId: string;
    lineageId: string | null;
    personId: string | null;
    displayName: string;
    actorUserId?: string | null;
  },
): Promise<void> {
  try {
    const cleanName = input.displayName.trim() || "亲友";
    const title = `亲友入谱：${cleanName} 已加入家族`;
    const summary = "已通过入谱审批并完成身份认领。";
    await db.insert(familyActivity).values({
      projectId: input.projectId,
      type: "member_joined",
      lineageId: input.lineageId,
      targetPersonId: input.personId,
      targetBookId: null,
      targetEditionId: null,
      actorUserId: input.actorUserId ?? null,
      title,
      summary,
      metadata: { displayName: cleanName },
    });
  } catch (err) {
    logEvent({
      level: "warn",
      event: "family_activity.member_joined_failed",
      projectId: input.projectId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

/**
 * 写入「GEDCOM 批量导入汇总」动态（合并为 1 条，避免刷屏，ADR-0139）。
 */
export async function recordGedcomImportedActivity(
  db: TxDatabase,
  input: {
    projectId: string;
    lineageId: string;
    lineageName: string;
    personCount: number;
    actorUserId?: string | null;
  },
): Promise<void> {
  if (input.personCount <= 0) return;
  try {
    const cleanLineage = input.lineageName.trim() || "本支世系";
    const title = `批量导入 ${input.personCount} 位族人`;
    const summary = `已导入「${cleanLineage}」世系数据。`;
    await db.insert(familyActivity).values({
      projectId: input.projectId,
      type: "gedcom_imported",
      lineageId: input.lineageId,
      targetPersonId: null,
      targetBookId: null,
      targetEditionId: null,
      actorUserId: input.actorUserId ?? null,
      title,
      summary,
      metadata: {
        lineageName: cleanLineage,
        personCount: input.personCount,
      },
    });
  } catch (err) {
    logEvent({
      level: "warn",
      event: "family_activity.gedcom_imported_failed",
      projectId: input.projectId,
      lineageId: input.lineageId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

function buildHighlight(
  calendarEvents: FamilyRemindersOverview["calendarEvents"],
  activities: FamilyActivity[],
  announcements: FamilyAnnouncement[],
): FamilyReminderHighlight | null {
  const totalCount =
    calendarEvents.length + activities.length + announcements.length;
  if (totalCount === 0) return null;

  const pinned = announcements.find((a) => a.isPinned);
  if (pinned) {
    const suffix = totalCount > 1 ? ` · 共${totalCount}条` : "";
    return {
      kind: "activity",
      label: `公告：${pinned.title}${suffix}`,
      count: totalCount,
    };
  }

  if (calendarEvents.length > 0) {
    const first = calendarEvents[0];
    const when =
      first.daysUntil === 0
        ? "今天"
        : first.daysUntil === 1
          ? "明天"
          : `${first.daysUntil}天后`;
    const suffix = totalCount > 1 ? ` · 共${totalCount}条` : "";
    return {
      kind: "calendar",
      label: `${when} ${first.title}${suffix}`,
      count: totalCount,
    };
  }

  const latest = activities[0] ?? announcements[0];
  if (!latest) return null;
  const suffix = totalCount > 1 ? ` · 共${totalCount}条` : "";
  return {
    kind: "activity",
    label: `${latest.title}${suffix}`,
    count: totalCount,
  };
}

/**
 * 获取「我的日历」未来 N 天节点、家族公告与统一「最新动态」信息流（ADR-0139）。
 */
export async function getFamilyRemindersOverview(
  userId: string,
  projectId: string,
  options?: { windowDays?: number },
): Promise<FamilyRemindersOverview> {
  const windowDays = Math.min(
    Math.max(options?.windowDays ?? DEFAULT_WINDOW_DAYS, 1),
    60,
  );
  const referenceDate = getShanghaiTodayIso();

  return withProjectAction(
    userId,
    projectId,
    "read",
    async ({ db, role }) => {
      const [bindingRow] = await db
        .select({ personId: projectPersonBinding.personId })
        .from(projectPersonBinding)
        .where(
          and(
            eq(projectPersonBinding.projectId, projectId),
            eq(projectPersonBinding.userId, userId),
          ),
        )
        .limit(1);

      const selfPersonId = bindingRow?.personId ?? null;
      let selfLineageId: string | null = null;

      if (selfPersonId) {
        const [selfPersonRow] = await db
          .select({ lineageId: person.lineageId })
          .from(person)
          .where(
            and(eq(person.projectId, projectId), eq(person.id, selfPersonId)),
          )
          .limit(1);
        selfLineageId = selfPersonRow?.lineageId ?? null;

        // 首次绑定/迁移时一次性默认订阅五服内亲属；之后完全遵循用户显式订阅名单
        await ensureInitialWufuSubscriptions(
          db,
          projectId,
          userId,
          selfPersonId,
        );
      }

      const subscribedPersonIds = await listSubscribedPersonIdsInTx(
        db,
        projectId,
        userId,
      );

      let calendarPersons: CalendarPersonVitalInput[] = [];
      if (subscribedPersonIds.length > 0) {
        // 单 pg.Client 事务内按序执行，避免 Promise.all 伪并发引发 25P02 连环中断
        const personRows = await db
          .select({
            id: person.id,
            lineageId: person.lineageId,
            displayName: person.displayName,
            isLiving: person.isLiving,
            birthYear: person.birthYear,
            deathYear: person.deathYear,
          })
          .from(person)
          .where(
            and(
              eq(person.projectId, projectId),
              inArray(person.id, subscribedPersonIds),
            ),
          );
        const eventRows = await db
          .select({
            personId: personEvent.personId,
            type: personEvent.type,
            structuredDate: personEvent.structuredDate,
          })
          .from(personEvent)
          .where(
            and(
              eq(personEvent.projectId, projectId),
              inArray(personEvent.personId, subscribedPersonIds),
              inArray(personEvent.type, ["birth", "death"]),
            ),
          );

        const birthMap = new Map<string, GenealogyDateInput | null>();
        const deathMap = new Map<string, GenealogyDateInput | null>();
        for (const ev of eventRows) {
          if (!ev.personId) continue;
          if (ev.type === "birth") birthMap.set(ev.personId, ev.structuredDate);
          if (ev.type === "death") deathMap.set(ev.personId, ev.structuredDate);
        }

        const privacyMap = await fetchBoundAccountPrivacyMap(
          { db, projectId, role, userId },
          personRows.map((p) => p.id),
        );
        calendarPersons = personRows
          .filter((p) => {
            const entry = privacyMap.get(p.id);
            if (!entry) return true;
            return !shouldHidePersonBirthdayForViewer({
              profilePrivacy: entry.profilePrivacy,
              isSelf: entry.userId === userId,
              role,
            });
          })
          .map((p) => ({
            personId: p.id,
            lineageId: p.lineageId,
            displayName: p.displayName,
            isLiving: p.isLiving,
            birthYear: p.birthYear,
            deathYear: p.deathYear,
            birthDate: birthMap.get(p.id) ?? null,
            deathDate: deathMap.get(p.id) ?? null,
          }));
      }

      const calendarEvents = computeUpcomingCalendarEvents({
        referenceDate,
        windowDays,
        persons: calendarPersons,
      });

      const cutoffDate = new Date(
        Date.now() - ACTIVITY_LOOKBACK_DAYS * 86_400_000,
      );
      const lineageFilter =
        role !== "owner" &&
        role !== "admin" &&
        role !== "editor" &&
        selfLineageId
          ? selfLineageId
          : null;

      const lineageOrSubscribedConditions = [
        inArray(familyActivity.type, [
          "book_published",
          "article_published",
          "gedcom_imported",
        ]),
        ...(lineageFilter ? [eq(familyActivity.lineageId, lineageFilter)] : []),
        ...(subscribedPersonIds.length > 0
          ? [inArray(familyActivity.targetPersonId, subscribedPersonIds)]
          : []),
      ];
      const activityWhere = lineageFilter
        ? and(
            eq(familyActivity.projectId, projectId),
            gte(familyActivity.createdAt, cutoffDate),
            or(...lineageOrSubscribedConditions),
          )
        : and(
            eq(familyActivity.projectId, projectId),
            gte(familyActivity.createdAt, cutoffDate),
          );

      // 单 pg.Client 事务内按序执行，避免 Promise.all 伪并发引发 25P02 连环中断
      const activityRows = await db
        .select({
          id: familyActivity.id,
          projectId: familyActivity.projectId,
          type: familyActivity.type,
          lineageId: familyActivity.lineageId,
          targetPersonId: familyActivity.targetPersonId,
          targetBookId: familyActivity.targetBookId,
          targetEditionId: familyActivity.targetEditionId,
          actorUserId: familyActivity.actorUserId,
          title: familyActivity.title,
          summary: familyActivity.summary,
          metadata: familyActivity.metadata,
          createdAt: isoTimestamp(familyActivity.createdAt),
        })
        .from(familyActivity)
        .where(activityWhere)
        .orderBy(desc(familyActivity.createdAt))
        .limit(ACTIVITY_LIMIT);
      const announcementRows = await db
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
        .limit(ANNOUNCEMENT_LIMIT);

      const activities: FamilyActivity[] = activityRows.map((row) => ({
        id: row.id,
        projectId: row.projectId,
        type: row.type,
        lineageId: row.lineageId,
        targetPersonId: row.targetPersonId,
        targetBookId: row.targetBookId,
        targetEditionId: row.targetEditionId,
        title: row.title,
        summary: row.summary,
        createdAt: row.createdAt,
      }));

      const announcements: FamilyAnnouncement[] = announcementRows;

      const activitiesWithTargets = activityRows.map((row, idx) => {
        const meta =
          row.metadata && typeof row.metadata === "object"
            ? (row.metadata as Record<string, unknown>)
            : null;
        const rawArticleId = meta?.articleId;
        const targetArticleId =
          typeof rawArticleId === "string" && rawArticleId.trim()
            ? rawArticleId.trim()
            : null;
        return {
          ...activities[idx],
          targetArticleId,
          actorUserId: row.actorUserId,
        };
      });

      const readStateRows = await db
        .select({
          lastReadAt: isoTimestamp(reminderReadState.lastReadAt),
        })
        .from(reminderReadState)
        .where(
          and(
            eq(reminderReadState.projectId, projectId),
            eq(reminderReadState.userId, userId),
          ),
        )
        .limit(1);
      const lastReadAt = readStateRows[0]?.lastReadAt ?? null;

      const latestUpdates = composeLatestUpdates({
        referenceDate,
        announcements,
        calendarEvents,
        activities: activitiesWithTargets,
        lastReadAt,
        currentUserId: userId,
      });
      const unreadCount = countUnreadLatestUpdates(latestUpdates);

      return {
        windowDays,
        referenceDate,
        scope: subscribedPersonIds.length > 0 ? "subscribed" : "festival_only",
        calendarEvents,
        activities,
        announcements,
        latestUpdates,
        subscribedPersonIds,
        highlight: buildHighlight(calendarEvents, activities, announcements),
        unreadCount,
        lastReadAt,
      };
    },
    // 首次访问时需惰性写入五服默认订阅与初始化标记（ADR-0139），不可用只读事务
    { readOnly: false },
  );
}

/**
 * 推进当前用户在指定家族的「最新动态」已读游标（ADR-0221）。
 */
export async function markFamilyRemindersRead(
  userId: string,
  projectId: string,
): Promise<{ lastReadAt: string }> {
  return withProjectAction(
    userId,
    projectId,
    "read",
    async ({ db }) => {
      const now = new Date();
      const rows = await db
        .insert(reminderReadState)
        .values({
          projectId,
          userId,
          lastReadAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [reminderReadState.projectId, reminderReadState.userId],
          set: {
            lastReadAt: now,
            updatedAt: now,
          },
        })
        .returning({
          lastReadAt: isoTimestamp(reminderReadState.lastReadAt),
        });
      return { lastReadAt: rows[0]?.lastReadAt ?? now.toISOString() };
    },
    { readOnly: false },
  );
}
