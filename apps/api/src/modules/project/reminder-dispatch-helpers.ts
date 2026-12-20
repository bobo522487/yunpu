import type { FamilyCalendarEvent } from "@yunpu/shared";
import { formatIsoDate } from "./family-calendar-engine";

/** 截断微信订阅消息 thing 字段（微信限制最多 20 个字符）。 */
export function truncateWechatThing(text: string, maxLen = 20): string {
  const chars = Array.from(text.trim());
  if (chars.length <= maxLen) return chars.join("");
  return `${chars.slice(0, Math.max(1, maxLen - 1)).join("")}…`;
}

/** 计算指定北京时间 YYYY-MM-DD 的后 N 天。 */
export function addDaysIso(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map((n) => Number(n));
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return formatIsoDate(
    dt.getUTCFullYear(),
    dt.getUTCMonth() + 1,
    dt.getUTCDate(),
  );
}

/**
 * 判断给定 UTC 时间是否落于北京时间 08:30–08:59 每日提醒窗口。
 */
export function isInDailyDispatchWindow(now: Date = new Date()): boolean {
  const shanghaiMs = now.getTime() + 8 * 60 * 60 * 1000;
  const d = new Date(shanghaiMs);
  const hour = d.getUTCHours();
  const minute = d.getUTCMinutes();
  return hour === 8 && minute >= 30 && minute <= 59;
}

/**
 * 将同一天多条家族日历节点合并为 1 条微信订阅消息载荷（节省一次性配额）。
 */
export function buildCalendarDigestPayload(
  projectName: string,
  targetDateIso: string,
  events: FamilyCalendarEvent[],
): Record<string, { value: string }> {
  const first = events[0];
  const suffix = events.length > 1 ? `等${events.length}项` : "";
  const titleSummary = truncateWechatThing(
    `明天${first.title}${suffix}`,
    20,
  );
  const remark = truncateWechatThing(
    `${projectName || "家族"} · ${first.lunarLabel || targetDateIso}`,
    20,
  );
  return {
    thing1: { value: titleSummary },
    time2: { value: `${targetDateIso} 08:30` },
    thing3: { value: remark },
  };
}
