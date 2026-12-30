import type {
  FamilyActivity,
  FamilyAnnouncement,
  FamilyCalendarEvent,
  LatestUpdateItem,
  LatestUpdateTag,
} from "@yunpu/shared";

const TAG_LABELS: Record<LatestUpdateTag, string> = {
  announcement: "公告",
  added: "新增",
  updated: "更新",
  birthday: "生日",
  memorial: "忌日",
  festival: "节气",
};

function toShanghaiDateIso(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return "1970-01-01";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const year = parts.find((p) => p.type === "year")?.value ?? "1970";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

function diffDaysIso(aIso: string, bIso: string): number {
  const [ay, am, ad] = aIso.split("-").map(Number);
  const [by, bm, bd] = bIso.split("-").map(Number);
  const aUtc = Date.UTC(ay || 1970, (am || 1) - 1, ad || 1);
  const bUtc = Date.UTC(by || 1970, (bm || 1) - 1, bd || 1);
  return Math.round((aUtc - bUtc) / 86_400_000);
}

function mapCalendarTag(kind: FamilyCalendarEvent["kind"]): LatestUpdateTag {
  switch (kind) {
    case "birthday":
    case "milestone_birthday":
      return "birthday";
    case "death_anniversary":
      return "memorial";
    case "traditional_festival":
      return "festival";
  }
}

function mapActivityTag(type: FamilyActivity["type"]): LatestUpdateTag {
  switch (type) {
    case "book_published":
    case "article_published":
      return "updated";
    case "newborn_added":
    case "person_added":
    case "member_joined":
    case "gedcom_imported":
      return "added";
  }
}

export type LatestUpdateActivityInput = FamilyActivity & {
  targetArticleId?: string | null;
  actorUserId?: string | null;
};

function computeIsUnread(params: {
  occurredAt: string;
  actorUserId: string | null | undefined;
  currentUserId: string | null | undefined;
  lastReadAtMs: number | null;
}): boolean {
  if (
    params.actorUserId &&
    params.currentUserId &&
    params.actorUserId === params.currentUserId
  ) {
    return false;
  }
  if (params.lastReadAtMs === null) {
    return true;
  }
  const occurredMs = new Date(params.occurredAt).getTime();
  if (Number.isNaN(occurredMs)) {
    return false;
  }
  return occurredMs > params.lastReadAtMs;
}

export function countUnreadLatestUpdates(items: LatestUpdateItem[]): number {
  let count = 0;
  for (const item of items) {
    if (item.isUnread) count += 1;
  }
  return count;
}

function mapActivityTarget(act: LatestUpdateActivityInput): {
  targetKind: LatestUpdateItem["targetKind"];
  targetId: string | null;
} {
  if (act.type === "book_published") {
    return { targetKind: "book", targetId: act.targetBookId };
  }
  if (act.type === "article_published") {
    return { targetKind: "article", targetId: act.targetArticleId ?? null };
  }
  if (act.targetPersonId) {
    return { targetKind: "person", targetId: act.targetPersonId };
  }
  return { targetKind: "calendar", targetId: null };
}

type RankedUpdate = {
  item: LatestUpdateItem;
  distanceDays: number;
  isCalendar: boolean;
  sortTimeMs: number;
};

/**
 * 将家族公告、未来 15 天日历（生辰/忌日/传统节点）与近 30 天新增/更新事件
 * 合并为「最新动态」统一信息流（ADR-0139）。
 *
 * 排序规则：
 * 1. 置顶公告固定最前（按发布时间倒序）；
 * 2. 其余按与 referenceDate 的时间邻近度升序混排（同距日历优先，其次时间倒序）。
 */
export function composeLatestUpdates(input: {
  referenceDate: string;
  announcements: FamilyAnnouncement[];
  calendarEvents: FamilyCalendarEvent[];
  activities: LatestUpdateActivityInput[];
  lastReadAt?: string | null;
  currentUserId?: string | null;
}): LatestUpdateItem[] {
  const pinned: RankedUpdate[] = [];
  const regular: RankedUpdate[] = [];
  const shouldComputeUnread =
    input.lastReadAt !== undefined || input.currentUserId !== undefined;
  const parsedLastReadMs = input.lastReadAt
    ? new Date(input.lastReadAt).getTime()
    : NaN;
  const lastReadAtMs = Number.isNaN(parsedLastReadMs)
    ? null
    : parsedLastReadMs;

  for (const ann of input.announcements) {
    const trimmedContent = ann.content.trim();
    const summary =
      trimmedContent.length > 60
        ? `${trimmedContent.slice(0, 60)}…`
        : trimmedContent;
    const item: LatestUpdateItem = {
      id: `ann:${ann.id}`,
      tag: "announcement",
      tagLabel: TAG_LABELS.announcement,
      title: ann.title,
      summary,
      isPinned: ann.isPinned,
      occurredAt: ann.createdAt,
      daysUntil: null,
      isMilestone: false,
      targetKind: "announcement",
      targetId: ann.id,
      lineageId: null,
      announcementContent: ann.content,
      ...(shouldComputeUnread
        ? {
            isUnread: computeIsUnread({
              occurredAt: ann.createdAt,
              actorUserId: ann.createdBy,
              currentUserId: input.currentUserId,
              lastReadAtMs,
            }),
          }
        : {}),
    };
    const annDate = toShanghaiDateIso(ann.createdAt);
    const ranked: RankedUpdate = {
      item,
      distanceDays: Math.abs(diffDaysIso(input.referenceDate, annDate)),
      isCalendar: false,
      sortTimeMs: new Date(ann.createdAt).getTime() || 0,
    };
    if (ann.isPinned) {
      pinned.push(ranked);
    } else {
      regular.push(ranked);
    }
  }

  for (const ev of input.calendarEvents) {
    const tag = mapCalendarTag(ev.kind);
    const summaryParts = [
      ev.subtitle,
      ev.lunarLabel
        ? `${ev.solarDate.slice(5)} · ${ev.lunarLabel}`
        : ev.solarDate.slice(5),
    ].filter(Boolean);
    const item: LatestUpdateItem = {
      id: `cal:${ev.id}`,
      tag,
      tagLabel: TAG_LABELS[tag],
      title: ev.title,
      summary: summaryParts.join(" · "),
      isPinned: false,
      occurredAt: `${ev.solarDate}T00:00:00+08:00`,
      daysUntil: ev.daysUntil,
      isMilestone: ev.isMilestone,
      targetKind: ev.personId ? "person" : "calendar",
      targetId: ev.personId,
      lineageId: ev.lineageId,
      announcementContent: null,
      ...(shouldComputeUnread ? { isUnread: false } : {}),
    };
    regular.push({
      item,
      distanceDays: Math.max(0, ev.daysUntil),
      isCalendar: true,
      sortTimeMs: new Date(`${ev.solarDate}T00:00:00+08:00`).getTime() || 0,
    });
  }

  for (const act of input.activities) {
    const tag = mapActivityTag(act.type);
    const target = mapActivityTarget(act);
    const item: LatestUpdateItem = {
      id: `act:${act.id}`,
      tag,
      tagLabel: TAG_LABELS[tag],
      title: act.title,
      summary: act.summary,
      isPinned: false,
      occurredAt: act.createdAt,
      daysUntil: null,
      isMilestone: false,
      targetKind: target.targetKind,
      targetId: target.targetId,
      lineageId: act.lineageId,
      announcementContent: null,
      ...(shouldComputeUnread
        ? {
            isUnread: computeIsUnread({
              occurredAt: act.createdAt,
              actorUserId: act.actorUserId ?? null,
              currentUserId: input.currentUserId,
              lastReadAtMs,
            }),
          }
        : {}),
    };
    const actDate = toShanghaiDateIso(act.createdAt);
    regular.push({
      item,
      distanceDays: Math.abs(diffDaysIso(input.referenceDate, actDate)),
      isCalendar: false,
      sortTimeMs: new Date(act.createdAt).getTime() || 0,
    });
  }

  pinned.sort((a, b) => b.sortTimeMs - a.sortTimeMs);
  regular.sort((a, b) => {
    if (a.distanceDays !== b.distanceDays) {
      return a.distanceDays - b.distanceDays;
    }
    if (a.isCalendar !== b.isCalendar) {
      return a.isCalendar ? -1 : 1;
    }
    return b.sortTimeMs - a.sortTimeMs;
  });

  return [...pinned.map((r) => r.item), ...regular.map((r) => r.item)];
}
