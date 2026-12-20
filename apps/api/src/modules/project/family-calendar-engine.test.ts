import { describe, expect, it } from "vitest";
import { computeUpcomingCalendarEvents } from "./family-calendar-engine";

describe("family-calendar-engine", () => {
  it("computes Dongzhi festival across late-December window", () => {
    const events = computeUpcomingCalendarEvents({
      referenceDate: "2026-12-20",
      windowDays: 15,
      persons: [],
    });
    const dz = events.find((e) => e.title === "冬至");
    expect(dz).toBeDefined();
    expect(dz?.solarDate).toBe("2026-12-22");
    expect(dz?.daysUntil).toBe(2);
    expect(dz?.kind).toBe("traditional_festival");
  });

  it("computes Qingming, Zhongyuan, and Spring Festival accurately", () => {
    const qm = computeUpcomingCalendarEvents({
      referenceDate: "2026-04-01",
      windowDays: 15,
      persons: [],
    }).find((e) => e.title === "清明节");
    expect(qm?.solarDate).toBe("2026-04-05");

    const zy = computeUpcomingCalendarEvents({
      referenceDate: "2026-08-20",
      windowDays: 15,
      persons: [],
    }).find((e) => e.title === "中元节");
    expect(zy?.solarDate).toBe("2026-08-27");

    const sf = computeUpcomingCalendarEvents({
      referenceDate: "2027-01-25",
      windowDays: 15,
      persons: [],
    }).find((e) => e.title === "春节");
    expect(sf?.solarDate).toBe("2027-02-06");
  });

  it("detects milestone birthday (>= 60 & multiple of 10), lunar birthday, death anniversary, and skips year-only records", () => {
    const events = computeUpcomingCalendarEvents({
      referenceDate: "2026-12-20",
      windowDays: 15,
      persons: [
        {
          personId: "00000000-0000-0000-0000-000000000001",
          lineageId: "00000000-0000-0000-0000-000000000010",
          displayName: "陈寿翁",
          isLiving: true,
          birthYear: 1946,
          deathYear: null,
          birthDate: {
            schemaVersion: 1,
            kind: "date",
            calendar: "gregorian",
            qualifier: "exact",
            precision: "day",
            parts: { year: 1946, month: 12, day: 25 },
          },
          deathDate: null,
        },
        {
          personId: "00000000-0000-0000-0000-000000000002",
          lineageId: "00000000-0000-0000-0000-000000000010",
          displayName: "陈先祖",
          isLiving: false,
          birthYear: 1920,
          deathYear: 2010,
          birthDate: null,
          deathDate: {
            schemaVersion: 1,
            kind: "date",
            calendar: "chinese_lunisolar",
            qualifier: "exact",
            precision: "day",
            // 2026-12-22 is 农历十一月十四
            parts: { year: 2010, month: 11, day: 14, isLeapMonth: false },
          },
        },
        {
          personId: "00000000-0000-0000-0000-000000000003",
          lineageId: "00000000-0000-0000-0000-000000000010",
          displayName: "缺月日族人",
          isLiving: true,
          birthYear: 1990,
          deathYear: null,
          birthDate: {
            schemaVersion: 1,
            kind: "date",
            calendar: "gregorian",
            qualifier: "exact",
            precision: "year",
            parts: { year: 1990 },
          },
          deathDate: null,
        },
      ],
    });

    const milestone = events.find((e) => e.personName === "陈寿翁");
    expect(milestone).toBeDefined();
    expect(milestone?.kind).toBe("milestone_birthday");
    expect(milestone?.isMilestone).toBe(true);
    expect(milestone?.age).toBe(80);
    expect(milestone?.xuSui).toBe(81);
    expect(milestone?.daysUntil).toBe(5);

    const deathAnn = events.find((e) => e.personName === "陈先祖");
    expect(deathAnn).toBeDefined();
    expect(deathAnn?.kind).toBe("death_anniversary");
    expect(deathAnn?.solarDate).toBe("2026-12-22");
    expect(deathAnn?.daysUntil).toBe(2);
    expect(deathAnn?.subtitle).toContain("16 周年");

    expect(events.some((e) => e.personName === "缺月日族人")).toBe(false);
  });
});
