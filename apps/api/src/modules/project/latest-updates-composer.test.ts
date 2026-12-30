import type {
  FamilyActivity,
  FamilyAnnouncement,
  FamilyCalendarEvent,
} from "@yunpu/shared";
import { describe, expect, it } from "vitest";
import {
  composeLatestUpdates,
  countUnreadLatestUpdates,
  type LatestUpdateActivityInput,
} from "./latest-updates-composer";

const PROJECT_ID = "00000000-0000-4000-8000-000000000001";
const USER_ID = "00000000-0000-4000-8000-000000000002";
const PERSON_ID = "00000000-0000-4000-8000-000000000003";
const LINEAGE_ID = "00000000-0000-4000-8000-000000000004";
const BOOK_ID = "00000000-0000-4000-8000-000000000005";

describe("composeLatestUpdates (ADR-0139)", () => {
  it("maps announcements, activities, and calendar events to the 6 fine-grained tags", () => {
    const announcements: FamilyAnnouncement[] = [
      {
        id: "00000000-0000-4000-8000-000000000010",
        projectId: PROJECT_ID,
        title: "清明祭祖通知",
        content: "定于四月五日上午九时在宗祠集合。",
        isPinned: false,
        createdBy: USER_ID,
        createdAt: "2026-12-20T02:00:00.000Z",
        updatedAt: "2026-12-20T02:00:00.000Z",
      },
    ];

    const calendarEvents: FamilyCalendarEvent[] = [
      {
        id: "cal-bday",
        kind: "milestone_birthday",
        title: "陈大伯 70 岁整寿",
        subtitle: "虚岁 71 岁",
        solarDate: "2026-12-23",
        lunarLabel: "冬月十四",
        daysUntil: 2,
        personId: PERSON_ID,
        personName: "陈大伯",
        lineageId: LINEAGE_ID,
        isMilestone: true,
        age: 70,
        xuSui: 71,
        calendarOrigin: "lunar",
      },
      {
        id: "cal-mem",
        kind: "death_anniversary",
        title: "祖父陈公忌日",
        subtitle: "先祖忌日",
        solarDate: "2026-12-25",
        lunarLabel: "冬月十六",
        daysUntil: 4,
        personId: PERSON_ID,
        personName: "陈公",
        lineageId: LINEAGE_ID,
        isMilestone: false,
        age: null,
        xuSui: null,
        calendarOrigin: "lunar",
      },
      {
        id: "cal-fest",
        kind: "traditional_festival",
        title: "冬至",
        subtitle: "传统祭祖节点",
        solarDate: "2026-12-22",
        lunarLabel: "冬月十三",
        daysUntil: 1,
        personId: null,
        personName: null,
        lineageId: null,
        isMilestone: false,
        age: null,
        xuSui: null,
        calendarOrigin: "festival",
      },
    ];

    const activities: LatestUpdateActivityInput[] = [
      {
        id: "00000000-0000-4000-8000-000000000020",
        projectId: PROJECT_ID,
        type: "book_published",
        lineageId: null,
        targetPersonId: null,
        targetBookId: BOOK_ID,
        targetEditionId: null,
        title: "新版《陈氏宗谱》已发布",
        summary: "编委已完成新版谱书编纂。",
        createdAt: "2026-12-21T00:00:00.000Z",
      },
      {
        id: "00000000-0000-4000-8000-000000000021",
        projectId: PROJECT_ID,
        type: "article_published",
        lineageId: null,
        targetPersonId: null,
        targetBookId: null,
        targetEditionId: null,
        targetArticleId: "00000000-0000-4000-8000-000000000099",
        title: "新发布谱文：《家训十则》",
        summary: "已录入家族谱文库。",
        createdAt: "2026-12-19T00:00:00.000Z",
      },
      {
        id: "00000000-0000-4000-8000-000000000022",
        projectId: PROJECT_ID,
        type: "gedcom_imported",
        lineageId: LINEAGE_ID,
        targetPersonId: null,
        targetBookId: null,
        targetEditionId: null,
        title: "批量导入 18 位族人",
        summary: "已导入文祥房世系。",
        createdAt: "2026-12-18T00:00:00.000Z",
      },
    ];

    const items = composeLatestUpdates({
      referenceDate: "2026-12-21",
      announcements,
      calendarEvents,
      activities,
    });

    const tagsById = Object.fromEntries(items.map((i) => [i.id, i.tag]));
    const labelsById = Object.fromEntries(items.map((i) => [i.id, i.tagLabel]));

    expect(tagsById["ann:00000000-0000-4000-8000-000000000010"]).toBe(
      "announcement",
    );
    expect(labelsById["ann:00000000-0000-4000-8000-000000000010"]).toBe("公告");
    expect(tagsById["cal:cal-bday"]).toBe("birthday");
    expect(labelsById["cal:cal-bday"]).toBe("生日");
    expect(tagsById["cal:cal-mem"]).toBe("memorial");
    expect(labelsById["cal:cal-mem"]).toBe("忌日");
    expect(tagsById["cal:cal-fest"]).toBe("festival");
    expect(labelsById["cal:cal-fest"]).toBe("节气");
    expect(tagsById["act:00000000-0000-4000-8000-000000000020"]).toBe(
      "updated",
    );
    expect(labelsById["act:00000000-0000-4000-8000-000000000020"]).toBe("更新");
    expect(tagsById["act:00000000-0000-4000-8000-000000000021"]).toBe(
      "updated",
    );
    const articleItem = items.find(
      (i) => i.id === "act:00000000-0000-4000-8000-000000000021",
    );
    expect(articleItem?.targetKind).toBe("article");
    expect(articleItem?.targetId).toBe("00000000-0000-4000-8000-000000000099");
    expect(tagsById["act:00000000-0000-4000-8000-000000000022"]).toBe("added");
    expect(labelsById["act:00000000-0000-4000-8000-000000000022"]).toBe("新增");
  });

  it("places pinned announcements first, then orders remaining items by time proximity to referenceDate", () => {
    const announcements: FamilyAnnouncement[] = [
      {
        id: "00000000-0000-4000-8000-000000000011",
        projectId: PROJECT_ID,
        title: "旧置顶公告",
        content: "长期有效的修谱公告。",
        isPinned: true,
        createdBy: USER_ID,
        createdAt: "2026-11-01T02:00:00.000Z",
        updatedAt: "2026-11-01T02:00:00.000Z",
      },
      {
        id: "00000000-0000-4000-8000-000000000012",
        projectId: PROJECT_ID,
        title: "新置顶公告",
        content: "冬至祭祖时间变更。",
        isPinned: true,
        createdBy: USER_ID,
        createdAt: "2026-12-01T02:00:00.000Z",
        updatedAt: "2026-12-01T02:00:00.000Z",
      },
    ];

    const calendarEvents: FamilyCalendarEvent[] = [
      {
        id: "cal-today",
        kind: "traditional_festival",
        title: "冬至",
        subtitle: "传统节气",
        solarDate: "2026-12-21",
        lunarLabel: "冬月十二",
        daysUntil: 0,
        personId: null,
        personName: null,
        lineageId: null,
        isMilestone: false,
        age: null,
        xuSui: null,
        calendarOrigin: "festival",
      },
      {
        id: "cal-5days",
        kind: "birthday",
        title: "陈小明生日",
        subtitle: "28 岁",
        solarDate: "2026-12-26",
        lunarLabel: "冬月十七",
        daysUntil: 5,
        personId: PERSON_ID,
        personName: "陈小明",
        lineageId: LINEAGE_ID,
        isMilestone: false,
        age: 28,
        xuSui: 29,
        calendarOrigin: "gregorian",
      },
    ];

    const activities: FamilyActivity[] = [
      {
        id: "00000000-0000-4000-8000-000000000030",
        projectId: PROJECT_ID,
        type: "person_added",
        lineageId: LINEAGE_ID,
        targetPersonId: PERSON_ID,
        targetBookId: null,
        targetEditionId: null,
        title: "新入谱族人：陈小花",
        summary: "已录入本支世系。",
        createdAt: "2026-12-19T04:00:00.000Z", // 2 days ago
      },
    ];

    const items = composeLatestUpdates({
      referenceDate: "2026-12-21",
      announcements,
      calendarEvents,
      activities,
    });

    expect(items.map((i) => i.title)).toEqual([
      "新置顶公告",
      "旧置顶公告",
      "冬至", // 0 days
      "新入谱族人：陈小花", // 2 days ago
      "陈小明生日", // 5 days away
    ]);
  });

  it("computes isUnread from lastReadAt cursor excluding calendar and self items (ADR-0221)", () => {
    const items = composeLatestUpdates({
      referenceDate: "2026-12-30",
      currentUserId: "user-self",
      lastReadAt: "2026-12-25T00:00:00.000Z",
      announcements: [
        {
          id: "ann-other-new",
          projectId: "p1",
          title: "他人新公告",
          content: "内容",
          isPinned: true,
          createdBy: "user-other",
          createdAt: "2026-12-26T00:00:00.000Z",
          updatedAt: "2026-12-26T00:00:00.000Z",
        },
        {
          id: "ann-self-new",
          projectId: "p1",
          title: "本人新公告",
          content: "内容",
          isPinned: false,
          createdBy: "user-self",
          createdAt: "2026-12-27T00:00:00.000Z",
          updatedAt: "2026-12-27T00:00:00.000Z",
        },
        {
          id: "ann-other-old",
          projectId: "p1",
          title: "旧公告",
          content: "内容",
          isPinned: false,
          createdBy: "user-other",
          createdAt: "2026-12-24T00:00:00.000Z",
          updatedAt: "2026-12-24T00:00:00.000Z",
        },
      ],
      calendarEvents: [
        {
          id: "cal-bday",
          kind: "birthday",
          solarDate: "2026-12-30",
          lunarLabel: "",
          daysUntil: 0,
          isMilestone: false,
          personId: "person-1",
          lineageId: null,
          personName: "张三",
          age: 40,
          xuSui: 41,
          calendarOrigin: "gregorian",
          title: "生辰提醒",
          subtitle: "",
        },
      ],
      activities: [
        {
          id: "act-other-new",
          projectId: "p1",
          type: "book_published",
          lineageId: null,
          targetPersonId: null,
          targetBookId: "book-1",
          targetEditionId: null,
          actorUserId: "user-other",
          title: "发布谱书",
          summary: "",
          createdAt: "2026-12-28T00:00:00.000Z",
        },
      ],
    });

    const byId = new Map(items.map((item) => [item.id, item]));
    expect(byId.get("ann:ann-other-new")?.isUnread).toBe(true);
    expect(byId.get("ann:ann-self-new")?.isUnread).toBe(false);
    expect(byId.get("ann:ann-other-old")?.isUnread).toBe(false);
    expect(byId.get("cal:cal-bday")?.isUnread).toBe(false);
    expect(byId.get("act:act-other-new")?.isUnread).toBe(true);
    expect(countUnreadLatestUpdates(items)).toBe(2);
  });
});
