import type { FamilyCalendarEvent, GenealogyDateInput } from "@yunpu/shared";
import { LunarDay, LunarMonth, SolarDay, SolarTerm } from "tyme4ts";

export interface CalendarPersonVitalInput {
  personId: string;
  lineageId: string | null;
  displayName: string;
  isLiving: boolean;
  birthYear: number | null;
  deathYear: number | null;
  birthDate: GenealogyDateInput | null;
  deathDate: GenealogyDateInput | null;
}

interface ExtractedMonthDay {
  calendar: "gregorian" | "chinese_lunisolar";
  year: number | null;
  month: number;
  day: number;
  isLeapMonth: boolean;
}

const KIND_PRIORITY: Record<FamilyCalendarEvent["kind"], number> = {
  milestone_birthday: 0,
  death_anniversary: 1,
  birthday: 2,
  traditional_festival: 3,
};

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function formatIsoDate(y: number, m: number, d: number): string {
  return `${y}-${pad2(m)}-${pad2(d)}`;
}

/** 获取当前北京时间 YYYY-MM-DD（Asia/Shanghai）。 */
export function getShanghaiTodayIso(now: Date = new Date()): string {
  const shanghaiMs = now.getTime() + 8 * 60 * 60 * 1000;
  const d = new Date(shanghaiMs);
  return formatIsoDate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

function parseIsoDateParts(iso: string): [number, number, number] {
  const [y, m, d] = iso.split("-").map((part) => Number(part));
  return [y, m, d];
}

function diffDaysIso(fromIso: string, toIso: string): number {
  const [fy, fm, fd] = parseIsoDateParts(fromIso);
  const [ty, tm, td] = parseIsoDateParts(toIso);
  const fromUtc = Date.UTC(fy, fm - 1, fd);
  const toUtc = Date.UTC(ty, tm - 1, td);
  return Math.round((toUtc - fromUtc) / 86_400_000);
}

function isGregorianLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function formatLunarShortLabel(solarIso: string): string {
  try {
    const [y, m, d] = parseIsoDateParts(solarIso);
    const lunar = SolarDay.fromYmd(y, m, d).getLunarDay();
    const monthName = lunar.getLunarMonth().getName();
    const dayName = lunar.getName();
    return `农历${monthName}${dayName}`;
  } catch {
    return "";
  }
}

function extractMonthDay(
  raw: GenealogyDateInput | null | undefined,
): ExtractedMonthDay | null {
  if (!raw || typeof raw !== "object") return null;
  if (raw.kind !== "date") return null;
  if (raw.calendar === "gregorian") {
    const parts = raw.parts;
    const month = typeof parts.month === "number" ? parts.month : null;
    const day = typeof parts.day === "number" ? parts.day : null;
    if (!month || !day || month < 1 || month > 12 || day < 1 || day > 31) {
      return null;
    }
    return {
      calendar: "gregorian",
      year: typeof parts.year === "number" ? parts.year : null,
      month,
      day,
      isLeapMonth: false,
    };
  }
  if (raw.calendar === "chinese_lunisolar") {
    const parts = raw.parts;
    const month = typeof parts.month === "number" ? parts.month : null;
    const day = typeof parts.day === "number" ? parts.day : null;
    if (!month || !day || month < 1 || month > 12 || day < 1 || day > 30) {
      return null;
    }
    return {
      calendar: "chinese_lunisolar",
      year: typeof parts.year === "number" ? parts.year : null,
      month,
      day,
      isLeapMonth: Boolean(parts.isLeapMonth),
    };
  }
  return null;
}

/**
 * 将农历月日（含闰月与小月三十回退规则）映射为指定农历年的公历 YYYY-MM-DD。
 * - 闰月在非闰年按同月正日计算；
 * - 三十遇 29 天小月提前至廿九。
 */
function resolveLunarOccurrenceSolarIso(
  lunarYear: number,
  month: number,
  day: number,
  isLeapMonth: boolean,
): string | null {
  try {
    let targetMonth = month;
    if (isLeapMonth) {
      try {
        LunarMonth.fromYm(lunarYear, -month);
        targetMonth = -month;
      } catch {
        targetMonth = month;
      }
    }
    const lm = LunarMonth.fromYm(lunarYear, targetMonth);
    const maxDay = lm.getDayCount();
    const safeDay = Math.min(day, maxDay);
    const sd = LunarDay.fromYmd(lunarYear, targetMonth, safeDay).getSolarDay();
    return formatIsoDate(sd.getYear(), sd.getMonth(), sd.getDay());
  } catch {
    return null;
  }
}

function resolveGregorianOccurrenceSolarIso(
  year: number,
  month: number,
  day: number,
): string {
  const safeDay =
    month === 2 && day === 29 && !isGregorianLeapYear(year) ? 28 : day;
  return formatIsoDate(year, month, safeDay);
}

function findMatchingOccurrenceInWindow(
  extracted: ExtractedMonthDay,
  referenceIso: string,
  windowDays: number,
): { solarDate: string; daysUntil: number } | null {
  const [refYear] = parseIsoDateParts(referenceIso);
  const candidateYears = [refYear - 1, refYear, refYear + 1];

  for (const year of candidateYears) {
    const solarIso =
      extracted.calendar === "gregorian"
        ? resolveGregorianOccurrenceSolarIso(
            year,
            extracted.month,
            extracted.day,
          )
        : resolveLunarOccurrenceSolarIso(
            year,
            extracted.month,
            extracted.day,
            extracted.isLeapMonth,
          );
    if (!solarIso) continue;
    const daysUntil = diffDaysIso(referenceIso, solarIso);
    if (daysUntil >= 0 && daysUntil <= windowDays) {
      return { solarDate: solarIso, daysUntil };
    }
  }
  return null;
}

function computeTraditionalFestivals(
  referenceIso: string,
  windowDays: number,
): FamilyCalendarEvent[] {
  const [refYear] = parseIsoDateParts(referenceIso);
  const years = [refYear - 1, refYear, refYear + 1];
  const seen = new Set<string>();
  const events: FamilyCalendarEvent[] = [];

  const pushIfInWindow = (
    key: string,
    title: string,
    subtitle: string,
    solarIso: string | null,
  ) => {
    if (!solarIso) return;
    const daysUntil = diffDaysIso(referenceIso, solarIso);
    if (daysUntil < 0 || daysUntil > windowDays) return;
    const id = `festival:${key}:${solarIso}`;
    if (seen.has(id)) return;
    seen.add(id);
    events.push({
      id,
      kind: "traditional_festival",
      title,
      subtitle,
      solarDate: solarIso,
      lunarLabel: formatLunarShortLabel(solarIso),
      daysUntil,
      personId: null,
      personName: null,
      lineageId: null,
      isMilestone: false,
      age: null,
      xuSui: null,
      calendarOrigin: "festival",
    });
  };

  for (const year of years) {
    // 1. 春节（农历正月初一）
    pushIfInWindow(
      "spring_festival",
      "春节",
      "岁首新春 · 阖家团圆拜年祭祖",
      resolveLunarOccurrenceSolarIso(year, 1, 1, false),
    );
    // 2. 中元节（农历七月十五）
    pushIfInWindow(
      "zhongyuan",
      "中元节",
      "传统秋祭 · 追思先祖",
      resolveLunarOccurrenceSolarIso(year, 7, 15, false),
    );
    // 3. 清明（二十四节气）
    try {
      const qm = SolarTerm.fromName(year, "清明").getSolarDay();
      pushIfInWindow(
        "qingming",
        "清明节",
        "慎终追远 · 祭扫踏青",
        formatIsoDate(qm.getYear(), qm.getMonth(), qm.getDay()),
      );
    } catch {
      // ignore out-of-range
    }
    // 4. 冬至（二十四节气）
    try {
      const dz = SolarTerm.fromName(year, "冬至").getSolarDay();
      pushIfInWindow(
        "dongzhi",
        "冬至",
        "冬至大如年 · 祭祖团圆",
        formatIsoDate(dz.getYear(), dz.getMonth(), dz.getDay()),
      );
    } catch {
      // ignore out-of-range
    }
  }

  return events;
}

/**
 * 聚合未来 windowDays 天（含当天）内的家族日历节点：
 * - 四大传统节点（春节、清明、中元、冬至）
 * - 五服内亲属公历/农历生日、长辈整寿（满 60 岁起逢十周岁）与先祖忌日
 */
export function computeUpcomingCalendarEvents(options: {
  referenceDate: string;
  windowDays?: number;
  persons: CalendarPersonVitalInput[];
}): FamilyCalendarEvent[] {
  const windowDays = options.windowDays ?? 15;
  const referenceIso = options.referenceDate;
  const results: FamilyCalendarEvent[] = computeTraditionalFestivals(
    referenceIso,
    windowDays,
  );

  for (const person of options.persons) {
    const isDeceased = person.isLiving === false || person.deathYear !== null;

    if (!isDeceased) {
      const extracted = extractMonthDay(person.birthDate);
      if (!extracted) continue;
      const match = findMatchingOccurrenceInWindow(
        extracted,
        referenceIso,
        windowDays,
      );
      if (!match) continue;

      const [occYear] = parseIsoDateParts(match.solarDate);
      const birthYear = extracted.year ?? person.birthYear;
      const age =
        typeof birthYear === "number" && birthYear > 0 && occYear >= birthYear
          ? occYear - birthYear
          : null;
      const xuSui = age !== null ? age + 1 : null;
      const isMilestone = age !== null && age >= 60 && age % 10 === 0;
      const originLabel =
        extracted.calendar === "chinese_lunisolar" ? "农历生辰" : "公历生日";
      const subtitle = isMilestone
        ? `${age} 周岁整寿（虚岁 ${xuSui}）· ${originLabel}`
        : age !== null
          ? `${age} 周岁 · ${originLabel}`
          : originLabel;

      results.push({
        id: `birth:${person.personId}:${match.solarDate}`,
        kind: isMilestone ? "milestone_birthday" : "birthday",
        title: isMilestone
          ? `${person.displayName} ${age}岁整寿`
          : `${person.displayName} 生日`,
        subtitle,
        solarDate: match.solarDate,
        lunarLabel: formatLunarShortLabel(match.solarDate),
        daysUntil: match.daysUntil,
        personId: person.personId,
        personName: person.displayName,
        lineageId: person.lineageId,
        isMilestone,
        age,
        xuSui,
        calendarOrigin: extracted.calendar,
      });
    } else {
      const extracted = extractMonthDay(person.deathDate);
      if (!extracted) continue;
      const match = findMatchingOccurrenceInWindow(
        extracted,
        referenceIso,
        windowDays,
      );
      if (!match) continue;

      const [occYear] = parseIsoDateParts(match.solarDate);
      const deathYear = extracted.year ?? person.deathYear;
      const yearsAgo =
        typeof deathYear === "number" && deathYear > 0 && occYear > deathYear
          ? occYear - deathYear
          : null;
      const originLabel =
        extracted.calendar === "chinese_lunisolar" ? "农历忌日" : "公历忌日";
      const subtitle = yearsAgo
        ? `逝世 ${yearsAgo} 周年 · ${originLabel}`
        : originLabel;

      results.push({
        id: `death:${person.personId}:${match.solarDate}`,
        kind: "death_anniversary",
        title: `${person.displayName} 忌日`,
        subtitle,
        solarDate: match.solarDate,
        lunarLabel: formatLunarShortLabel(match.solarDate),
        daysUntil: match.daysUntil,
        personId: person.personId,
        personName: person.displayName,
        lineageId: person.lineageId,
        isMilestone: false,
        age: null,
        xuSui: null,
        calendarOrigin: extracted.calendar,
      });
    }
  }

  results.sort((a, b) => {
    if (a.daysUntil !== b.daysUntil) return a.daysUntil - b.daysUntil;
    const pa = KIND_PRIORITY[a.kind];
    const pb = KIND_PRIORITY[b.kind];
    if (pa !== pb) return pa - pb;
    return a.title.localeCompare(b.title, "zh-Hans-CN");
  });

  return results;
}
