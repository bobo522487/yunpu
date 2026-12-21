import { describe, expect, it } from "vitest";
import {
  addDaysIso,
  buildCalendarDigestPayload,
  isInDailyDispatchWindow,
  truncateWechatThing,
} from "./reminder-dispatch-helpers";

describe("reminder-dispatch helpers", () => {
  it("truncates WeChat thing values safely to 20 characters", () => {
    expect(truncateWechatThing("明天冬至节")).toBe("明天冬至节");
    const longText =
      "这是一段超过二十个汉字长度限制的微信一次性订阅消息提醒标题内容";
    const truncated = truncateWechatThing(longText, 20);
    expect(Array.from(truncated).length).toBe(20);
    expect(truncated.endsWith("…")).toBe(true);
  });

  it("adds days across year boundaries accurately", () => {
    expect(addDaysIso("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDaysIso("2024-02-28", 1)).toBe("2024-02-29");
    expect(addDaysIso("2026-02-28", 1)).toBe("2026-03-01");
  });

  it("matches Beijing 08:30-08:59 dispatch window exclusively", () => {
    // 00:29 UTC = 08:29 Beijing -> false
    expect(isInDailyDispatchWindow(new Date("2026-12-20T00:29:00Z"))).toBe(
      false,
    );
    // 00:30 UTC = 08:30 Beijing -> true
    expect(isInDailyDispatchWindow(new Date("2026-12-20T00:30:00Z"))).toBe(
      true,
    );
    // 00:59 UTC = 08:59 Beijing -> true
    expect(isInDailyDispatchWindow(new Date("2026-12-20T00:59:00Z"))).toBe(
      true,
    );
    // 01:00 UTC = 09:00 Beijing -> false
    expect(isInDailyDispatchWindow(new Date("2026-12-20T01:00:00Z"))).toBe(
      false,
    );
  });

  it("consolidates multiple same-day events into a single digest payload", () => {
    const payload = buildCalendarDigestPayload(
      "桐梓毛台陈氏宗谱",
      "2026-12-22",
      [
        {
          id: "e1",
          kind: "milestone_birthday",
          title: "陈寿翁 80岁整寿",
          subtitle: "80 周岁整寿（虚岁 81）",
          solarDate: "2026-12-22",
          lunarLabel: "农历十一月十四",
          daysUntil: 1,
          personId: "00000000-0000-0000-0000-000000000001",
          personName: "陈寿翁",
          lineageId: null,
          isMilestone: true,
          age: 80,
          xuSui: 81,
          calendarOrigin: "gregorian",
        },
        {
          id: "e2",
          kind: "traditional_festival",
          title: "冬至",
          subtitle: "冬至大如年",
          solarDate: "2026-12-22",
          lunarLabel: "农历十一月十四",
          daysUntil: 1,
          personId: null,
          personName: null,
          lineageId: null,
          isMilestone: false,
          age: null,
          xuSui: null,
          calendarOrigin: "festival",
        },
      ],
    );
    expect(payload.thing1.value).toBe("明天陈寿翁 80岁整寿等2项");
    expect(payload.time2.value).toBe("2026-12-22 08:30");
    expect(Array.from(payload.thing3.value).length).toBeLessThanOrEqual(20);
  });
});
