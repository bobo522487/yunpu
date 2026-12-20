import { dispatchActivityNotification } from "./reminder-dispatch";
import {
  familyActivity,
  lineageProjection,
  person,
  personEvent,
  projectPersonBinding,
} from "@yunpu/db";
import type {
  FamilyActivity,
  FamilyReminderHighlight,
  FamilyRemindersOverview,
  GenealogyDateInput,
} from "@yunpu/shared";
import { and, desc, eq, gte, inArray, or, sql } from "drizzle-orm";
import { withProjectAction } from "../../access";
import { logEvent } from "../../lib/logger";
import { isoTimestamp } from "../../lib/sql";
import type { TxDatabase } from "../../db/with-tenant-transaction";
import {
  type CalendarPersonVitalInput,
  computeUpcomingCalendarEvents,
  getShanghaiTodayIso,
} from "./family-calendar-engine";

const DEFAULT_WINDOW_DAYS = 15;
const ACTIVITY_LOOKBACK_DAYS = 30;
const ACTIVITY_LIMIT = 20;

/**
 * 写入「新版谱书发布」家族动态（在编委将谱书版本设为已发布时调用）。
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
 * 写入「同房头新生儿入谱」家族动态（新增在世且出生年份为当年或上一年时调用）。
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
  if (!input.isLiving || typeof input.birthYear !== "number") return;
  const currentYear = Number(getShanghaiTodayIso().slice(0, 4));
  if (input.birthYear < currentYear - 1 || input.birthYear > currentYear) {
    return;
  }
  try {
    const cleanName = input.displayName.trim() || "新成员";
    const title = `喜添新丁：${cleanName} 入谱`;
    const summary = `${input.birthYear} 年生，已录入本支谱系档案。`;
    const [inserted] = await db
      .insert(familyActivity)
      .values({
        projectId: input.projectId,
        type: "newborn_added",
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
    if (inserted?.id) {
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
      event: "family_activity.newborn_added_failed",
      projectId: input.projectId,
      personId: input.personId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

async function resolveWufuPersonIds(
  db: TxDatabase,
  projectId: string,
  selfPersonId: string,
): Promise<string[]> {
  // 利用 lineage_projection.primary_path（ltree）定位五服内血亲（上溯 4 世、下延 4 世）及其配偶
  const rows = await db.execute<{ person_id: string }>(sql`
    WITH self_proj AS (
      SELECT
        primary_path,
        nlevel(primary_path) AS self_depth,
        subpath(primary_path, 0, GREATEST(1, nlevel(primary_path) - 4)) AS wufu_root
      FROM public.lineage_projection
      WHERE project_id = ${projectId}::uuid
        AND person_id = ${selfPersonId}::uuid
      LIMIT 1
    ),
    blood_relatives AS (
      SELECT lp.person_id
      FROM public.lineage_projection lp
      JOIN self_proj sp
        ON lp.primary_path <@ sp.wufu_root
       AND nlevel(lp.primary_path) <= sp.self_depth + 4
      WHERE lp.project_id = ${projectId}::uuid
      UNION
      SELECT ${selfPersonId}::uuid AS person_id
    ),
    spouses AS (
      SELECT
        CASE
          WHEN pr.from_person_id = br.person_id THEN pr.to_person_id
          ELSE pr.from_person_id
        END AS person_id
      FROM public.person_relation pr
      JOIN blood_relatives br
        ON pr.from_person_id = br.person_id OR pr.to_person_id = br.person_id
      WHERE pr.project_id = ${projectId}::uuid
        AND pr.kind = 'spouse'
    )
    SELECT DISTINCT person_id
    FROM (
      SELECT person_id FROM blood_relatives
      UNION
      SELECT person_id FROM spouses
    ) all_ids
  `);
  return ((rows as unknown as { rows: { person_id: string }[] }).rows ?? []).map((r) => r.person_id);
}

function buildHighlight(
  calendarEvents: FamilyRemindersOverview["calendarEvents"],
  activities: FamilyActivity[],
): FamilyReminderHighlight | null {
  const totalCount = calendarEvents.length + activities.length;
  if (totalCount === 0) return null;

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

  const latest = activities[0];
  const suffix = totalCount > 1 ? ` · 共${totalCount}条` : "";
  return {
    kind: "activity",
    label: `${latest.title}${suffix}`,
    count: totalCount,
  };
}

/**
 * 获取家族未来 N 天日历提醒与近期家族动态（ADR-0137 Phase 1）。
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
      let calendarPersons: CalendarPersonVitalInput[] = [];

      if (selfPersonId) {
        const [selfPersonRow] = await db
          .select({ lineageId: person.lineageId })
          .from(person)
          .where(
            and(
              eq(person.projectId, projectId),
              eq(person.id, selfPersonId),
            ),
          )
          .limit(1);
        selfLineageId = selfPersonRow?.lineageId ?? null;

        const wufuIds = await resolveWufuPersonIds(db, projectId, selfPersonId);
        if (wufuIds.length > 0) {
          const [personRows, eventRows] = await Promise.all([
            db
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
                  inArray(person.id, wufuIds),
                    ),
              ),
            db
              .select({
                personId: personEvent.personId,
                type: personEvent.type,
                structuredDate: personEvent.structuredDate,
              })
              .from(personEvent)
              .where(
                and(
                  eq(personEvent.projectId, projectId),
                  inArray(personEvent.personId, wufuIds),
                  inArray(personEvent.type, ["birth", "death"]),
                ),
              ),
          ]);

          const birthMap = new Map<string, GenealogyDateInput | null>();
          const deathMap = new Map<string, GenealogyDateInput | null>();
          for (const ev of eventRows) {
            if (!ev.personId) continue;
            if (ev.type === "birth") birthMap.set(ev.personId, ev.structuredDate);
            if (ev.type === "death") deathMap.set(ev.personId, ev.structuredDate);
          }

          calendarPersons = personRows.map((p) => ({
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
        role !== "owner" && role !== "editor" && selfLineageId
          ? selfLineageId
          : null;

      const activityWhere = lineageFilter
        ? and(
            eq(familyActivity.projectId, projectId),
            gte(familyActivity.createdAt, cutoffDate),
            or(
              eq(familyActivity.type, "book_published"),
              eq(familyActivity.lineageId, lineageFilter),
            ),
          )
        : and(
            eq(familyActivity.projectId, projectId),
            gte(familyActivity.createdAt, cutoffDate),
          );

      const activityRows = await db
        .select({
          id: familyActivity.id,
          projectId: familyActivity.projectId,
          type: familyActivity.type,
          lineageId: familyActivity.lineageId,
          targetPersonId: familyActivity.targetPersonId,
          targetBookId: familyActivity.targetBookId,
          targetEditionId: familyActivity.targetEditionId,
          title: familyActivity.title,
          summary: familyActivity.summary,
          createdAt: isoTimestamp(familyActivity.createdAt),
        })
        .from(familyActivity)
        .where(activityWhere)
        .orderBy(desc(familyActivity.createdAt))
        .limit(ACTIVITY_LIMIT);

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

      // 保持与 lineageProjection 导入引用（避免未来扩展时漏引）
      void lineageProjection;

      return {
        windowDays,
        referenceDate,
        scope: selfPersonId ? "wufu" : "festival_only",
        calendarEvents,
        activities,
        highlight: buildHighlight(calendarEvents, activities),
      };
    },
  );
}
