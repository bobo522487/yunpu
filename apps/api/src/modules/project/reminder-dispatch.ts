import { reminderSubscription } from "@yunpu/db";
import type {
  GrantReminderSubscriptionInput,
  ReminderSubscriptionStatus,
} from "@yunpu/shared";
import { and, eq, sql } from "drizzle-orm";
import { withProjectAction } from "../../access";
import { config } from "../../config";
import { withAnonymousDefinerTx } from "../../db/with-tenant-transaction";
import { logEvent } from "../../lib/logger";
import {
  defaultWechatMpGateway,
  type WechatMpGateway,
} from "../../lib/wechat-mp-gateway";
import { getShanghaiTodayIso } from "./family-calendar-engine";
import { getFamilyRemindersOverview } from "./family-reminders";
import {
  addDaysIso,
  buildCalendarDigestPayload,
  isInDailyDispatchWindow,
  truncateWechatThing,
} from "./reminder-dispatch-helpers";

export {
  addDaysIso,
  buildCalendarDigestPayload,
  isInDailyDispatchWindow,
  truncateWechatThing,
};

type ActiveSubRow = {
  project_id: string;
  project_name: string;
  user_id: string;
  template_id: string;
  wechat_openid: string;
  remaining_quota: number;
};

export function getConfiguredSubscribeTemplates(): {
  calendar: string | null;
  activity: string | null;
} {
  const env = config();
  return {
    calendar: env.WECHAT_SUBSCRIBE_TPL_CALENDAR?.trim() || null,
    activity: env.WECHAT_SUBSCRIBE_TPL_ACTIVITY?.trim() || null,
  };
}

/**
 * 查询当前成员在指定家族内的订阅模板配置与剩余可推送次数。
 */
export async function getReminderSubscriptionStatus(
  userId: string,
  projectId: string,
): Promise<ReminderSubscriptionStatus> {
  const templates = getConfiguredSubscribeTemplates();
  const configured = Boolean(templates.calendar || templates.activity);

  const quotas = await withProjectAction(
    userId,
    projectId,
    "read",
    async ({ db }) => {
      const rows = await db
        .select({
          channel: reminderSubscription.channel,
          remainingQuota: reminderSubscription.remainingQuota,
        })
        .from(reminderSubscription)
        .where(
          and(
            eq(reminderSubscription.projectId, projectId),
            eq(reminderSubscription.userId, userId),
          ),
        );

      let calendar = 0;
      let activity = 0;
      for (const r of rows) {
        if (r.channel === "calendar") calendar = r.remainingQuota;
        if (r.channel === "activity") activity = r.remainingQuota;
      }
      return { calendar, activity };
    },
  );

  return {
    configured,
    templates,
    quotas,
  };
}

/**
 * 记录用户在小程序端完成 `wx.requestSubscribeMessage` 授权后的配额累加。
 */
export async function recordReminderSubscriptionGrants(
  userId: string,
  projectId: string,
  input: GrantReminderSubscriptionInput,
  gateway: WechatMpGateway = defaultWechatMpGateway,
): Promise<ReminderSubscriptionStatus> {
  const templates = getConfiguredSubscribeTemplates();

  // 解析用户的小程序 openid（优先通过 jsCode 换取精确 openid）
  let resolvedOpenid: string | null = null;
  if (input.jsCode) {
    try {
      const session = await gateway.exchangeCode2Session(input.jsCode, {
        allowDevFallback: true,
        logEventName: "wechat.subscribe.code2session",
      });
      resolvedOpenid = session.openid;
    } catch (err) {
      logEvent({
        level: "warn",
        event: "wechat.subscribe.openid_exchange_failed",
        userId,
        projectId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  await withProjectAction(
    userId,
    projectId,
    "read",
    async ({ db }) => {
      if (!resolvedOpenid) {
        const existing = await db
          .select({ wechatOpenid: reminderSubscription.wechatOpenid })
          .from(reminderSubscription)
          .where(
            and(
              eq(reminderSubscription.projectId, projectId),
              eq(reminderSubscription.userId, userId),
            ),
          )
          .limit(1);
        resolvedOpenid = existing[0]?.wechatOpenid ?? `dev:${userId}`;
      }

      for (const grant of input.grants) {
        if (!grant.accepted) continue;
        const expectedTpl = templates[grant.channel];
        if (!expectedTpl || expectedTpl !== grant.templateId) continue;

        await db.execute(sql`
        INSERT INTO public.reminder_subscription (
          project_id, user_id, channel, template_id, wechat_openid, remaining_quota
        )
        VALUES (
          ${projectId}::uuid,
          ${userId}::uuid,
          ${grant.channel},
          ${grant.templateId},
          ${resolvedOpenid},
          1
        )
        ON CONFLICT (project_id, user_id, channel)
        DO UPDATE SET
          template_id = EXCLUDED.template_id,
          wechat_openid = EXCLUDED.wechat_openid,
          remaining_quota = public.reminder_subscription.remaining_quota + 1,
          updated_at = now()
      `);
      }
    },
    { readOnly: false },
  );

  return getReminderSubscriptionStatus(userId, projectId);
}

async function claimDispatch(
  projectId: string,
  userId: string,
  channel: "calendar" | "activity",
  dedupeKey: string,
  payload: Record<string, unknown>,
): Promise<boolean> {
  return withAnonymousDefinerTx({ readOnly: false }, async (tx) => {
    const res = await tx.execute<{ claimed: boolean }>(sql`
      SELECT app.claim_reminder_dispatch(
        ${projectId}::uuid,
        ${userId}::uuid,
        ${channel},
        ${dedupeKey},
        ${JSON.stringify(payload)}::jsonb
      ) AS claimed
    `);
    const rows = (res as unknown as { rows: { claimed: boolean }[] }).rows;
    return Boolean(rows?.[0]?.claimed);
  });
}

async function finalizeDispatch(input: {
  projectId: string;
  userId: string;
  channel: "calendar" | "activity";
  dedupeKey: string;
  status: "sent" | "skipped" | "failed";
  wechatErrcode?: number | null;
  errorMessage?: string | null;
  consumeQuota?: boolean;
  zeroQuota?: boolean;
}): Promise<void> {
  await withAnonymousDefinerTx({ readOnly: false }, async (tx) => {
    await tx.execute(sql`
      SELECT app.finalize_reminder_dispatch(
        ${input.projectId}::uuid,
        ${input.userId}::uuid,
        ${input.channel},
        ${input.dedupeKey},
        ${input.status},
        ${input.wechatErrcode ?? null},
        ${input.errorMessage ?? null},
        ${Boolean(input.consumeQuota)},
        ${Boolean(input.zeroQuota)}
      )
    `);
  });
}

/**
 * 实时推送家族动态（新版谱书发布 / 同房头新生儿入谱）给有额度的订阅族人。
 */
export async function dispatchActivityNotification(
  input: {
    activityId: string;
    projectId: string;
    type:
      | "announcement"
      | "book_published"
      | "article_published"
      | "newborn_added"
      | "person_added"
      | "member_joined"
      | "gedcom_imported";
    title: string;
    summary: string;
    actorUserId?: string | null;
  },
  gateway: WechatMpGateway = defaultWechatMpGateway,
): Promise<{ sent: number; skipped: number; failed: number }> {
  const templates = getConfiguredSubscribeTemplates();
  if (!templates.activity) {
    return { sent: 0, skipped: 0, failed: 0 };
  }

  const subs = await withAnonymousDefinerTx({ readOnly: true }, async (tx) => {
    const res = await tx.execute<ActiveSubRow>(sql`
      SELECT * FROM app.list_active_reminder_subscriptions('activity', ${input.projectId}::uuid)
    `);
    return (res as unknown as { rows: ActiveSubRow[] }).rows ?? [];
  });

  let sent = 0;
  let skipped = 0;
  let failed = 0;
  const dedupeKey = `activity:${input.activityId}`;
  const targetPage =
    input.type === "book_published"
      ? "pages/book/index"
      : input.type === "announcement"
        ? "pages/family/index"
        : `pages/family/calendar?projectId=${encodeURIComponent(input.projectId)}`;

  for (const sub of subs) {
    if (input.actorUserId && sub.user_id === input.actorUserId) {
      skipped++;
      continue;
    }
    const payload = {
      thing1: { value: truncateWechatThing(input.title, 20) },
      thing2: {
        value: truncateWechatThing(
          sub.project_name || input.summary || "家族动态更新",
          20,
        ),
      },
      time3: { value: `${getShanghaiTodayIso()} 实时` },
    };

    const claimed = await claimDispatch(
      sub.project_id,
      sub.user_id,
      "activity",
      dedupeKey,
      payload,
    );
    if (!claimed) {
      skipped++;
      continue;
    }

    try {
      const result = await gateway.sendSubscribeMessage({
        touser: sub.wechat_openid,
        templateId: sub.template_id,
        page: targetPage,
        data: payload,
      });
      if (result.ok) {
        await finalizeDispatch({
          projectId: sub.project_id,
          userId: sub.user_id,
          channel: "activity",
          dedupeKey,
          status: "sent",
          wechatErrcode: 0,
          consumeQuota: true,
        });
        sent++;
      } else {
        await finalizeDispatch({
          projectId: sub.project_id,
          userId: sub.user_id,
          channel: "activity",
          dedupeKey,
          status: "failed",
          wechatErrcode: result.errcode,
          errorMessage: result.errmsg,
          zeroQuota: Boolean(result.quotaExhausted),
        });
        failed++;
      }
    } catch (err) {
      await finalizeDispatch({
        projectId: sub.project_id,
        userId: sub.user_id,
        channel: "activity",
        dedupeKey,
        status: "failed",
        errorMessage: err instanceof Error ? err.message : String(err),
      });
      failed++;
    }
  }

  return { sent, skipped, failed };
}

/**
 * 每日定时推送（北京时间 08:30）：提前 1 天推送明天到期的家族大事提醒（同日多条合并 1 条）。
 */
export async function dispatchDailyCalendarReminders(options?: {
  referenceDate?: string;
  gateway?: WechatMpGateway;
}): Promise<{
  targetDate: string;
  sent: number;
  skipped: number;
  failed: number;
}> {
  const gateway = options?.gateway ?? defaultWechatMpGateway;
  const referenceDate = options?.referenceDate ?? getShanghaiTodayIso();
  const targetDate = addDaysIso(referenceDate, 1);

  const templates = getConfiguredSubscribeTemplates();
  if (!templates.calendar) {
    return { targetDate, sent: 0, skipped: 0, failed: 0 };
  }

  const subs = await withAnonymousDefinerTx({ readOnly: true }, async (tx) => {
    const res = await tx.execute<ActiveSubRow>(sql`
      SELECT * FROM app.list_active_reminder_subscriptions('calendar', NULL)
    `);
    return (res as unknown as { rows: ActiveSubRow[] }).rows ?? [];
  });

  let sent = 0;
  let skipped = 0;
  let failed = 0;
  const dedupeKey = `calendar:${targetDate}`;

  for (const sub of subs) {
    try {
      const overview = await getFamilyRemindersOverview(
        sub.user_id,
        sub.project_id,
        { windowDays: 2 },
      );
      const tomorrowEvents = overview.calendarEvents.filter(
        (ev) => ev.solarDate === targetDate,
      );
      if (tomorrowEvents.length === 0) {
        skipped++;
        continue;
      }

      const payload = buildCalendarDigestPayload(
        sub.project_name,
        targetDate,
        tomorrowEvents,
      );

      const claimed = await claimDispatch(
        sub.project_id,
        sub.user_id,
        "calendar",
        dedupeKey,
        payload,
      );
      if (!claimed) {
        skipped++;
        continue;
      }

      const result = await gateway.sendSubscribeMessage({
        touser: sub.wechat_openid,
        templateId: sub.template_id,
        page: `pages/family/calendar?projectId=${encodeURIComponent(sub.project_id)}`,
        data: payload,
      });

      if (result.ok) {
        await finalizeDispatch({
          projectId: sub.project_id,
          userId: sub.user_id,
          channel: "calendar",
          dedupeKey,
          status: "sent",
          wechatErrcode: 0,
          consumeQuota: true,
        });
        sent++;
      } else {
        await finalizeDispatch({
          projectId: sub.project_id,
          userId: sub.user_id,
          channel: "calendar",
          dedupeKey,
          status: "failed",
          wechatErrcode: result.errcode,
          errorMessage: result.errmsg,
          zeroQuota: Boolean(result.quotaExhausted),
        });
        failed++;
      }
    } catch (err) {
      logEvent({
        level: "warn",
        event: "reminder.daily_dispatch_user_failed",
        projectId: sub.project_id,
        userId: sub.user_id,
        error: err instanceof Error ? err.message : String(err),
      });
      failed++;
    }
  }

  return { targetDate, sent, skipped, failed };
}

/**
 * 在单机 2C1G API 进程内启动极轻量定时轮询器（每 15 分钟检查一次北京时间 08:30 窗口）。
 * 数据库 `reminder_dispatch_log` 唯一键保证同一天同一用户绝不重复推送。
 */
export function startReminderScheduler(): () => void {
  const INTERVAL_MS = 15 * 60 * 1000;
  let running = false;

  const tick = async () => {
    if (running) return;
    if (!isInDailyDispatchWindow()) return;
    running = true;
    try {
      const summary = await dispatchDailyCalendarReminders();
      if (summary.sent > 0 || summary.failed > 0) {
        logEvent({
          event: "reminder.daily_dispatch_complete",
          ...summary,
        });
      }
    } catch (err) {
      logEvent({
        level: "warn",
        event: "reminder.daily_dispatch_tick_error",
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      running = false;
    }
  };

  const timer = setInterval(() => {
    void tick();
  }, INTERVAL_MS);
  timer.unref();

  return () => {
    clearInterval(timer);
  };
}
