import {
  lineageProjection,
  person,
  projectPersonBinding,
  reminderPersonSubscription,
  reminderPersonSubscriptionState,
  reminderSubscription,
} from "@yunpu/db";
import type {
  PersonSubscriptionsOverview,
  SubscribedPersonItem,
} from "@yunpu/shared";
import { and, desc, eq, sql } from "drizzle-orm";
import { withProjectAction } from "../../access";
import type { TxDatabase } from "../../db/with-tenant-transaction";
import { notFound } from "../../lib/errors";
import { isoTimestamp } from "../../lib/sql";
import { getConfiguredSubscribeTemplates } from "./reminder-dispatch";

/**
 * 利用 lineage_projection.primary_path（ltree）定位五服内血亲（上溯 4 世、下延 4 世）及其配偶。
 */
export async function resolveWufuPersonIds(
  db: TxDatabase,
  projectId: string,
  selfPersonId: string,
): Promise<string[]> {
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
  return (
    (rows as unknown as { rows: { person_id: string }[] }).rows ?? []
  ).map((r) => r.person_id);
}

/**
 * 一次性五服默认订阅初始化（ADR-0139）：
 * 仅在 (projectId, userId) 从未初始化过且已绑定本人节点时，将当时五服内亲属写入
 * reminder_person_subscription 并落盘标记；此后完全由用户自主增减，绝不暗中回填。
 */
export async function ensureInitialWufuSubscriptions(
  db: TxDatabase,
  projectId: string,
  userId: string,
  selfPersonId: string | null,
): Promise<void> {
  if (!selfPersonId) return;

  const [existingState] = await db
    .select({ projectId: reminderPersonSubscriptionState.projectId })
    .from(reminderPersonSubscriptionState)
    .where(
      and(
        eq(reminderPersonSubscriptionState.projectId, projectId),
        eq(reminderPersonSubscriptionState.userId, userId),
      ),
    )
    .limit(1);

  if (existingState) return;

  const wufuIds = await resolveWufuPersonIds(db, projectId, selfPersonId);
  if (wufuIds.length > 0) {
    await db
      .insert(reminderPersonSubscription)
      .values(
        wufuIds.map((pid) => ({
          projectId,
          userId,
          personId: pid,
        })),
      )
      .onConflictDoNothing();
  }

  await db
    .insert(reminderPersonSubscriptionState)
    .values({ projectId, userId })
    .onConflictDoNothing();
}

export async function listSubscribedPersonIdsInTx(
  db: TxDatabase,
  projectId: string,
  userId: string,
): Promise<string[]> {
  const rows = await db
    .select({ personId: reminderPersonSubscription.personId })
    .from(reminderPersonSubscription)
    .where(
      and(
        eq(reminderPersonSubscription.projectId, projectId),
        eq(reminderPersonSubscription.userId, userId),
      ),
    );
  return rows.map((r) => r.personId);
}

/**
 * 获取当前用户在指定家族的「已订阅人物列表」及微信授权轻提示状态（ADR-0139）。
 */
export async function listPersonSubscriptions(
  userId: string,
  projectId: string,
): Promise<PersonSubscriptionsOverview> {
  const templates = getConfiguredSubscribeTemplates();
  const wechatConfigured = Boolean(templates.calendar || templates.activity);

  return withProjectAction(userId, projectId, "read", async ({ db }) => {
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

    await ensureInitialWufuSubscriptions(
      db,
      projectId,
      userId,
      bindingRow?.personId ?? null,
    );

    const rows = await db
      .select({
        personId: reminderPersonSubscription.personId,
        lineageId: person.lineageId,
        displayName: person.displayName,
        generation: lineageProjection.generation,
        isLiving: person.isLiving,
        birthYear: person.birthYear,
        deathYear: person.deathYear,
        createdAt: isoTimestamp(reminderPersonSubscription.createdAt),
      })
      .from(reminderPersonSubscription)
      .innerJoin(
        person,
        and(
          eq(person.projectId, reminderPersonSubscription.projectId),
          eq(person.id, reminderPersonSubscription.personId),
        ),
      )
      .leftJoin(
        lineageProjection,
        and(
          eq(lineageProjection.projectId, person.projectId),
          eq(lineageProjection.personId, person.id),
        ),
      )
      .where(
        and(
          eq(reminderPersonSubscription.projectId, projectId),
          eq(reminderPersonSubscription.userId, userId),
        ),
      )
      .orderBy(desc(reminderPersonSubscription.createdAt));

    const items: SubscribedPersonItem[] = rows.map((r) => ({
      personId: r.personId,
      lineageId: r.lineageId,
      displayName: r.displayName,
      generation: r.generation,
      isLiving: r.isLiving,
      birthYear: r.birthYear,
      deathYear: r.deathYear,
      createdAt: r.createdAt,
    }));

    let calendarQuota = 0;
    if (wechatConfigured && items.length > 0) {
      const quotaRows = await db
        .select({ remainingQuota: reminderSubscription.remainingQuota })
        .from(reminderSubscription)
        .where(
          and(
            eq(reminderSubscription.projectId, projectId),
            eq(reminderSubscription.userId, userId),
            eq(reminderSubscription.channel, "calendar"),
          ),
        )
        .limit(1);
      calendarQuota = quotaRows[0]?.remainingQuota ?? 0;
    }

    return {
      items,
      wechatConfigured,
      wechatNeedsAuth:
        wechatConfigured && items.length > 0 && calendarQuota === 0,
      templates,
    };
  });
}

export async function subscribePerson(
  userId: string,
  projectId: string,
  personId: string,
): Promise<{ subscribed: true; personId: string }> {
  return withProjectAction(userId, projectId, "read", async ({ db }) => {
    const [target] = await db
      .select({ id: person.id })
      .from(person)
      .where(and(eq(person.projectId, projectId), eq(person.id, personId)))
      .limit(1);

    if (!target) {
      throw notFound();
    }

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

    await ensureInitialWufuSubscriptions(
      db,
      projectId,
      userId,
      bindingRow?.personId ?? null,
    );

    await db
      .insert(reminderPersonSubscription)
      .values({ projectId, userId, personId })
      .onConflictDoNothing();

    return { subscribed: true as const, personId };
  });
}

export async function unsubscribePerson(
  userId: string,
  projectId: string,
  personId: string,
): Promise<{ subscribed: false; personId: string }> {
  return withProjectAction(userId, projectId, "read", async ({ db }) => {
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

    await ensureInitialWufuSubscriptions(
      db,
      projectId,
      userId,
      bindingRow?.personId ?? null,
    );

    await db
      .delete(reminderPersonSubscription)
      .where(
        and(
          eq(reminderPersonSubscription.projectId, projectId),
          eq(reminderPersonSubscription.userId, userId),
          eq(reminderPersonSubscription.personId, personId),
        ),
      );

    return { subscribed: false as const, personId };
  });
}
