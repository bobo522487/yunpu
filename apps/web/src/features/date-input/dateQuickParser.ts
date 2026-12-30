import {
  formatGregorianIsoDate,
  type CalendarDatePoint,
  type CalendarType,
  type DateQualifier,
  type DateTimeValue,
  type GenealogyDate,
  type GregorianDateParts,
  type LunarParts,
} from '@yunpu/shared';
import {
  computeRegnalGregorianYear,
  isValidGregorianDate,
  LUNAR_DAY_LABELS,
  LUNAR_MONTH_LABELS,
  resolveLunarGregorianCoordinate,
  TRADITIONAL_BRANCHES,
} from './calendar-adapter';
import {
  createDefaultPoint,
  derivePrecisionFromParts,
  finalizeGenealogyDate,
  validateGenealogyDate,
} from './date-core';
import { findEraById, findEraByName, REIGN_ERAS } from './era-data';

export interface QuickParseOptions {
  calendars?: CalendarType[];
  enableOriginal?: boolean;
  allowRange?: boolean;
  minYear?: number;
  maxYear?: number;
}

export type QuickParseResult =
  | { ok: true; value: GenealogyDate | null }
  | { ok: false; error: string };

const CHINESE_DIGIT_MAP: Record<string, number> = {
  '〇': 0,
  '零': 0,
  '一': 1,
  '壹': 1,
  '二': 2,
  '贰': 2,
  '两': 2,
  '三': 3,
  '叁': 3,
  '四': 4,
  '肆': 4,
  '五': 5,
  '伍': 5,
  '六': 6,
  '陆': 6,
  '七': 7,
  '柒': 7,
  '八': 8,
  '捌': 8,
  '九': 9,
  '玖': 9,
};

export function normalizeFullWidth(raw: string): string {
  return raw
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[－—–]/g, '-')
    .replace(/／/g, '/')
    .replace(/．/g, '.')
    .trim();
}

export function parseChineseOrArabicNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^\d+$/.test(trimmed)) {
    return parseInt(trimmed, 10);
  }
  if (trimmed === '元') return 1;

  // Handle year like 一九九〇 or 二〇一四 (digit-by-digit)
  if (/^[〇零一二三四五六七八九]{4}$/.test(trimmed)) {
    let val = 0;
    for (const ch of trimmed) {
      val = val * 10 + (CHINESE_DIGIT_MAP[ch] ?? 0);
    }
    return val;
  }

  // Handle Chinese numerals 1..199 (e.g. 十, 十一, 二十三, 三十, 一百零二)
  if (!/^[〇零一壹二贰两三叁四肆五伍六陆七柒八捌九玖十拾百佰]+$/.test(trimmed)) {
    return null;
  }

  let total = 0;
  let current = 0;
  for (const ch of trimmed) {
    if (ch === '百' || ch === '佰') {
      total += (current || 1) * 100;
      current = 0;
    } else if (ch === '十' || ch === '拾') {
      total += (current || 1) * 10;
      current = 0;
    } else {
      const d = CHINESE_DIGIT_MAP[ch];
      if (d === undefined) return null;
      current = current * 10 + d;
    }
  }
  return total + current;
}

function parseLunarMonthToken(raw: string): number | null {
  const t = raw.trim();
  if (!t) return null;
  if (/^\d{1,2}$/.test(t)) {
    const m = parseInt(t, 10);
    return m >= 1 && m <= 12 ? m : null;
  }
  if (t === '正' || t === '元') return 1;
  if (t === '冬') return 11;
  if (t === '腊') return 12;
  for (let m = 1; m <= 12; m++) {
    const label = LUNAR_MONTH_LABELS[m];
    if (label && (label === `${t}月` || label.replace(/月$/, '') === t)) {
      return m;
    }
  }
  const num = parseChineseOrArabicNumber(t);
  return num && num >= 1 && num <= 12 ? num : null;
}

function parseLunarDayToken(raw: string): number | null {
  const t = raw.trim().replace(/[日号]$/, '');
  if (!t) return null;
  if (/^\d{1,2}$/.test(t)) {
    const d = parseInt(t, 10);
    return d >= 1 && d <= 30 ? d : null;
  }
  const idx = LUNAR_DAY_LABELS.findIndex((label) => label === t);
  if (idx >= 0) return idx + 1;
  if (t.startsWith('廿')) {
    const tail = t.slice(1);
    if (!tail) return 20;
    const d = parseChineseOrArabicNumber(tail);
    return d && d >= 1 && d <= 9 ? 20 + d : null;
  }
  const parsed = parseChineseOrArabicNumber(t);
  return parsed && parsed >= 1 && parsed <= 30 ? parsed : null;
}

export function extractQualifier(text: string): { qualifier: DateQualifier; core: string } {
  let core = text.trim();
  let qualifier: DateQualifier = 'exact';

  if (/^(大约|约|[~≈])\s*/.test(core)) {
    qualifier = 'about';
    core = core.replace(/^(大约|约|[~≈])\s*/, '').trim();
  } else if (/(以前|之前)$/.test(core)) {
    qualifier = 'before';
    core = core.replace(/(以前|之前)$/, '').trim();
  } else if (/(以后|之后)$/.test(core)) {
    qualifier = 'after';
    core = core.replace(/(以后|之后)$/, '').trim();
  } else if (/^.+[年年月日号\d]\s*前$/.test(core) && !/^公元前/.test(core)) {
    qualifier = 'before';
    core = core.replace(/前$/, '').trim();
  } else if (/^.+[年年月日号\d]\s*后$/.test(core)) {
    qualifier = 'after';
    core = core.replace(/后$/, '').trim();
  }

  return { qualifier, core };
}

export function tryParseGregorian(
  core: string,
  minYear: number,
  maxYear: number
):
  | { matched: false }
  | { matched: true; ok: true; parts: GregorianDateParts }
  | { matched: true; ok: false; error: string } {
  // Compact 8-digit YYYYMMDD
  const compactMatch = core.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (compactMatch) {
    const year = parseInt(compactMatch[1], 10);
    const month = parseInt(compactMatch[2], 10);
    const day = parseInt(compactMatch[3], 10);
    if (year < minYear || year > maxYear) {
      return { matched: true, ok: false, error: `年份需在 ${minYear} 至 ${maxYear} 之间。` };
    }
    if (month < 1 || month > 12) {
      return { matched: true, ok: false, error: '月份需在 1 至 12 之间。' };
    }
    if (!isValidGregorianDate(year, month, day)) {
      return {
        matched: true,
        ok: false,
        error:
          year === 1582 && month === 10 && day >= 5 && day <= 14
            ? '1582年10月5日–14日因历法切换在历史上不存在。'
            : `公历 ${year}年${month}月${day}日 不是合法日期。`,
      };
    }
    return { matched: true, ok: true, parts: { year, month, day } };
  }

  // Separated YYYY-MM-DD / YYYY/M/D / YYYY.M.D or YYYY年M月D日
  const fullMatch = core.match(
    /^(?:公元)?(?:(前)\s*)?(-?\d{1,4})\s*(?:[-/.年])\s*(\d{1,2})\s*(?:[-/.月])\s*(\d{1,2})\s*日?$/
  );
  if (fullMatch) {
    const isBce = Boolean(fullMatch[1]);
    let year = parseInt(fullMatch[2], 10);
    if (isBce && year > 0) year = -year;
    const month = parseInt(fullMatch[3], 10);
    const day = parseInt(fullMatch[4], 10);
    if (year === 0 || year < minYear || year > maxYear) {
      return { matched: true, ok: false, error: `公历年份需在 ${minYear} 至 ${maxYear} 之间（非零）。` };
    }
    if (month < 1 || month > 12) {
      return { matched: true, ok: false, error: '月份需在 1 至 12 之间。' };
    }
    if (!isValidGregorianDate(year, month, day)) {
      return {
        matched: true,
        ok: false,
        error:
          year === 1582 && month === 10 && day >= 5 && day <= 14
            ? '1582年10月5日–14日因历法切换在历史上不存在。'
            : `公历 ${year}年${month}月${day}日 不是合法日期。`,
      };
    }
    return { matched: true, ok: true, parts: { year, month, day } };
  }

  // Year-Month: YYYY-MM / YYYY/M / YYYY年M月
  const ymMatch = core.match(
    /^(?:公元)?(?:(前)\s*)?(-?\d{1,4})\s*(?:[-/.年])\s*(\d{1,2})\s*月?$/
  );
  if (ymMatch) {
    const isBce = Boolean(ymMatch[1]);
    let year = parseInt(ymMatch[2], 10);
    if (isBce && year > 0) year = -year;
    const month = parseInt(ymMatch[3], 10);
    if (year === 0 || year < minYear || year > maxYear) {
      return { matched: true, ok: false, error: `公历年份需在 ${minYear} 至 ${maxYear} 之间（非零）。` };
    }
    if (month < 1 || month > 12) {
      return { matched: true, ok: false, error: '月份需在 1 至 12 之间。' };
    }
    return { matched: true, ok: true, parts: { year, month, day: null } };
  }

  // Year-only: YYYY / YYYY年 / 公元前221年
  const yMatch = core.match(/^(?:公元)?(?:(前)\s*)?(-?\d{1,4})\s*年?$/);
  if (yMatch) {
    const isBce = Boolean(yMatch[1]);
    let year = parseInt(yMatch[2], 10);
    if (isBce && year > 0) year = -year;
    if (year === 0 || year < minYear || year > maxYear) {
      return { matched: true, ok: false, error: `公历年份需在 ${minYear} 至 ${maxYear} 之间（非零）。` };
    }
    return { matched: true, ok: true, parts: { year, month: null, day: null } };
  }

  return { matched: false };
}

export function tryParseExplicitLunar(
  core: string,
  minYear: number,
  maxYear: number
):
  | { matched: false }
  | { matched: true; ok: true; parts: LunarParts }
  | { matched: true; ok: false; error: string } {
  const m =
    core.match(
      /^(?:农历|阴历|夏历)\s*(?:公元)?(?:(前)\s*)?([〇零一二三四五六七八九\d]{1,4})\s*(?:[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥])?\s*年(?:\s*(?:[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥]))?(?:\s*(闰)?\s*([正一二三四五六七八九十冬腊\d]{1,2})\s*月(?:\s*([初廿一二三四五六七八九十\d]{1,3})\s*[日号]?)?)?$/
    ) ||
    core.match(
      /^(?:公元)?(?:(前)\s*)?([〇零一二三四五六七八九]{4})\s*年(?:\s*(?:[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥]))?(?:\s*(闰)?\s*([正一二三四五六七八九十冬腊\d]{1,2})\s*月(?:\s*([初廿一二三四五六七八九十\d]{1,3})\s*[日号]?)?)?$/
    );
  if (!m) return { matched: false };

  let year = parseChineseOrArabicNumber(m[2]);
  if (!year) return { matched: false };
  if (m[1]) year = -year;
  if (year === 0 || year < minYear || year > maxYear) {
    return { matched: true, ok: false, error: `农历年份需在 ${minYear} 至 ${maxYear} 之间（非零）。` };
  }

  const isLeapMonth = Boolean(m[3]);
  const month = m[4] ? parseLunarMonthToken(m[4]) : null;
  if (m[4] && !month) {
    return { matched: true, ok: false, error: '无法识别该农历月份。' };
  }
  const day = m[5] ? parseLunarDayToken(m[5]) : null;
  if (m[5] && !day) {
    return { matched: true, ok: false, error: '无法识别该农历日期。' };
  }

  return {
    matched: true,
    ok: true,
    parts: { year, month, isLeapMonth: Boolean(month && isLeapMonth), day },
  };
}

export function tryParseRegnal(
  core: string
):
  | { matched: false }
  | { matched: true; ok: true; parts: { dynastyId?: string; eraId?: string; eraName: string; yearInEra: number; month?: number | null; isLeapMonth?: boolean; day?: number | null } }
  | { matched: true; ok: false; error: string } {
  // Sort eras by descending length so "民国" / "建文" / "后至元" match reliably
  const sorted = [...REIGN_ERAS].sort(
    (a, b) => b.eraName.length - a.eraName.length
  );

  for (const era of sorted) {
    const prefixes = [
      `${era.dynastyName}${era.eraName}`,
      `${era.dynastyName.replace(/朝$/, '')}${era.eraName}`,
      era.eraName,
    ];
    for (const prefix of prefixes) {
      if (!core.startsWith(prefix)) continue;
      const rest = core.slice(prefix.length).trim();
      const match = rest.match(
        /^([元一二三四五六七八九十百\d]{1,5})\s*年(?:\s*(闰)?\s*([正一二三四五六七八九十冬腊\d]{1,2})\s*月(?:\s*([初廿一二三四五六七八九十\d]{1,3})\s*[日号]?)?)?$/
      );
      if (!match) continue;
      const yearInEra = parseChineseOrArabicNumber(match[1]);
      if (!yearInEra || yearInEra < 1 || yearInEra > 200) {
        return { matched: true, ok: false, error: '年号年次需为 1–200 的正整数。' };
      }
      const isLeapMonth = Boolean(match[2]);
      const month = match[3] ? parseLunarMonthToken(match[3]) : null;
      if (match[3] && !month) {
        return { matched: true, ok: false, error: '无法识别历史月份。' };
      }
      const day = match[4] ? parseLunarDayToken(match[4]) : null;
      if (match[4] && !day) {
        return { matched: true, ok: false, error: '无法识别历史日期。' };
      }
      const found = findEraByName(era.eraName) || era;
      return {
        matched: true,
        ok: true,
        parts: {
          dynastyId: found.dynastyId,
          eraId: found.id,
          eraName: found.eraName,
          yearInEra,
          month,
          isLeapMonth: Boolean(month && isLeapMonth),
          day,
        },
      };
    }
  }

  return { matched: false };
}


/** 从三段纪年文本尾部提取时辰或钟点时刻，并去除括注年份/干支与行内干支以支持回写解析。 */
function extractTrailingTimeAndCleanThreeEra(core: string): {
  cleanedCore: string;
  time: DateTimeValue | null;
} {
  let text = core.trim();
  let time: DateTimeValue | null = null;

  // 1) 提取尾部传统时辰（如 巳时 / 辰时初 / 卯时正）
  const branchMatch = text.match(/([子丑寅卯辰巳午未申酉戌亥])时([初正])?$/);
  if (branchMatch) {
    const found = TRADITIONAL_BRANCHES.find(
      (b) => b.label === `${branchMatch[1]}时`,
    );
    if (found) {
      time = {
        type: 'traditional_hour',
        branch: found.branch,
        ...(branchMatch[2] === '初'
          ? { subPeriod: 'early' as const }
          : branchMatch[2] === '正'
            ? { subPeriod: 'late' as const }
            : {}),
      };
      text = text.slice(0, branchMatch.index).trim();
    }
  } else {
    // 2) 提取尾部钟点时刻（如 14时 / 14时30分）
    const clockMatch = text.match(/(\d{1,2})时(?:(\d{1,2})分)?$/);
    if (clockMatch) {
      const hour = Number(clockMatch[1]);
      const minute = clockMatch[2] ? Number(clockMatch[2]) : 0;
      if (hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
        time = { type: 'clock', hour, minute };
        text = text.slice(0, clockMatch.index).trim();
      }
    }
  }

  // 3) 剥离三段纪年括注年份/干支与年后的行内干支（如「年(1568)戊辰」「年(庚寅)」->「年」）
  const cleanedCore = text
    .replace(/年\s*[（(][^）)]+[）)]\s*(?:[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥])?/g, '年')
    .trim();

  return { cleanedCore, time };
}

function parseSingleCalendarPoint(
  core: string,
  options: { calendars: CalendarType[]; minYear: number; maxYear: number },
):
  | { matched: false }
  | { matched: true; ok: true; point: CalendarDatePoint }
  | { matched: true; ok: false; error: string } {
  const { calendars, minYear, maxYear } = options;
  const trimmed = core.trim();
  if (!trimmed) return { matched: false };

  if (calendars.includes('gregorian')) {
    const greg = tryParseGregorian(trimmed, minYear, maxYear);
    if (greg.matched) {
      if (!greg.ok) {
        return {
          matched: true,
          ok: false,
          error: 'error' in greg ? greg.error : '公历日期格式无效。',
        };
      }
      const precision = derivePrecisionFromParts(greg.parts.month, greg.parts.day);
      return {
        matched: true,
        ok: true,
        point: {
          calendar: 'gregorian',
          precision,
          date: formatGregorianIsoDate(greg.parts.year, greg.parts.month, greg.parts.day, precision),
        },
      };
    }
  }

  if (calendars.includes('lunar')) {
    const lunar = tryParseExplicitLunar(trimmed, minYear, maxYear);
    if (lunar.matched) {
      if (!lunar.ok) {
        return {
          matched: true,
          ok: false,
          error: 'error' in lunar ? lunar.error : '农历日期格式无效。',
        };
      }
      const precision = derivePrecisionFromParts(lunar.parts.month, lunar.parts.day);
      return {
        matched: true,
        ok: true,
        point: {
          calendar: 'lunar',
          precision,
          date: resolveLunarGregorianCoordinate(lunar.parts, precision),
          lunar: lunar.parts,
        },
      };
    }

    const regnal = tryParseRegnal(trimmed);
    if (regnal.matched) {
      if (!regnal.ok) {
        return {
          matched: true,
          ok: false,
          error: 'error' in regnal ? regnal.error : '年号日期格式无效。',
        };
      }
      const era = findEraById(regnal.parts.eraId) || findEraByName(regnal.parts.eraName);
      if (era) {
        const lunarYear = computeRegnalGregorianYear(era, regnal.parts.yearInEra);
        const precision = derivePrecisionFromParts(regnal.parts.month, regnal.parts.day);
        const lunarParts: LunarParts = {
          year: lunarYear,
          ...(regnal.parts.month != null ? { month: regnal.parts.month } : {}),
          ...(regnal.parts.isLeapMonth ? { isLeapMonth: true } : {}),
          ...(regnal.parts.day != null ? { day: regnal.parts.day } : {}),
        };
        return {
          matched: true,
          ok: true,
          point: {
            calendar: 'lunar',
            precision,
            date: resolveLunarGregorianCoordinate(lunarParts, precision),
            lunar: lunarParts,
          },
        };
      }
    }
  }

  return { matched: false };
}

function splitClosedRangeParts(text: string): [string, string] | null {
  // 1. Explicit range connectors: 至 / 到 / ~ / ～
  const explicitParts = text.split(/\s*(?:至|到|[~～])\s*/);
  if (explicitParts.length === 2 && explicitParts[0].trim() && explicitParts[1].trim()) {
    return [explicitParts[0].trim(), explicitParts[1].trim()];
  }

  // 2. Spaced dash or double dash: "2018-09 - 2022-06" / "2018-09--2022-06"
  const spacedDash = text.split(/\s+-\s+|\s*--\s*/);
  if (spacedDash.length === 2 && spacedDash[0].trim() && spacedDash[1].trim()) {
    return [spacedDash[0].trim(), spacedDash[1].trim()];
  }

  // 3. Two 4-digit years joined by dash: "2018-2022"
  const twoYears = text.match(/^(\d{4})-(\d{4})$/);
  if (twoYears) {
    return [twoYears[1], twoYears[2]];
  }

  // 4. Single dash between non-hyphen date expressions: "2018.9-2022.6" / "2018年9月-2022年6月"
  if (!text.startsWith('-')) {
    const dashParts = text.split('-');
    if (
      dashParts.length === 2 &&
      dashParts[0].trim() &&
      dashParts[1].trim() &&
      (/[./年月]/.test(dashParts[0]) || /[./年月]/.test(dashParts[1]))
    ) {
      return [dashParts[0].trim(), dashParts[1].trim()];
    }
  }

  return null;
}

export function tryParseRangeInput(
  normalized: string,
  options: { calendars: CalendarType[]; minYear: number; maxYear: number },
):
  | { matched: false }
  | { matched: true; ok: true; value: Extract<GenealogyDate, { kind: 'range' }> }
  | { matched: true; ok: false; error: string } {
  // Open-ended range ("2018年至今" / "2018.9至今" / "2018-至今" / "2018~至今")
  const openMatch = normalized.match(/^(.+?)\s*(?:[-~～]\s*)?(?:至今|至现在|到现在)$/);
  if (openMatch && openMatch[1]?.trim()) {
    const startRes = parseSingleCalendarPoint(openMatch[1].trim(), options);
    if (startRes.matched) {
      if (!startRes.ok) {
        return { matched: true, ok: false, error: startRes.error };
      }
      const draft: Extract<GenealogyDate, { kind: 'range' }> = {
        schemaVersion: 2,
        kind: 'range',
        start: startRes.point,
        end: null,
      };
      const check = validateGenealogyDate(draft);
      if (!check.valid) {
        return { matched: true, ok: false, error: check.errors[0] || '日期范围无效。' };
      }
      return {
        matched: true,
        ok: true,
        value: finalizeGenealogyDate(draft) as Extract<GenealogyDate, { kind: 'range' }>,
      };
    }
  }

  // Closed range ("2018-2022" / "2018.9~2022.6" / "2018年至2022年")
  const parts = splitClosedRangeParts(normalized);
  if (!parts) return { matched: false };

  const [startRaw, endRaw] = parts;
  const startRes = parseSingleCalendarPoint(startRaw, options);
  const endRes = parseSingleCalendarPoint(endRaw, options);
  if (!startRes.matched || !endRes.matched) {
    return { matched: false };
  }
  if (!startRes.ok) {
    return { matched: true, ok: false, error: `开始日期：${startRes.error}` };
  }
  if (!endRes.ok) {
    return { matched: true, ok: false, error: `结束日期：${endRes.error}` };
  }

  const draft: Extract<GenealogyDate, { kind: 'range' }> = {
    schemaVersion: 2,
    kind: 'range',
    start: startRes.point,
    end: endRes.point,
  };
  const check = validateGenealogyDate(draft);
  if (!check.valid) {
    return { matched: true, ok: false, error: check.errors[0] || '日期范围无效。' };
  }
  return {
    matched: true,
    ok: true,
    value: finalizeGenealogyDate(draft) as Extract<GenealogyDate, { kind: 'range' }>,
  };
}

export function parseQuickDateInput(
  raw: string,
  options: QuickParseOptions = {}
): QuickParseResult {
  const {
    calendars = ['gregorian', 'lunar'],
    enableOriginal = true,
    allowRange = true,
    minYear = -3000,
    maxYear = 9999,
  } = options;

  const normalized = normalizeFullWidth(raw);
  if (!normalized) {
    return { ok: true, value: null };
  }

  // 0. Date range fast path (e.g. 2018-2022 / 2018.9~2022.6 / 2018年至2022年 / 2018年至今)
  if (allowRange) {
    const rangeRes = tryParseRangeInput(normalized, { calendars, minYear, maxYear });
    if (rangeRes.matched) {
      if (!rangeRes.ok) {
        return { ok: false, error: rangeRes.error };
      }
      return { ok: true, value: rangeRes.value };
    }
  }

  const { qualifier, core: rawCore } = extractQualifier(normalized);
  const { cleanedCore: core, time: parsedTime } =
    extractTrailingTimeAndCleanThreeEra(rawCore);

  // 1. Gregorian fast path
  if (calendars.includes('gregorian')) {
    const greg = tryParseGregorian(core, minYear, maxYear);
    if (greg.matched) {
      if (!greg.ok) {
        return { ok: false, error: 'error' in greg ? greg.error : '公历日期格式无效。' };
      }
      const precision = derivePrecisionFromParts(greg.parts.month, greg.parts.day);
      const draft: GenealogyDate = {
        schemaVersion: 2,
        kind: 'date',
        calendar: 'gregorian',
        qualifier,
        precision,
        date: formatGregorianIsoDate(greg.parts.year, greg.parts.month, greg.parts.day, precision),
        time: parsedTime,
      };
      const check = validateGenealogyDate(draft);
      if (!check.valid) return { ok: false, error: check.errors[0] || '公历日期格式无效。' };
      return { ok: true, value: finalizeGenealogyDate(draft) };
    }
  }

  // 2. Explicit Lunar fast path (e.g. 农历2014年正月初一 / 一九八五年乙丑四月三十辰时)
  if (calendars.includes('lunar')) {
    const lunar = tryParseExplicitLunar(core, minYear, maxYear);
    if (lunar.matched) {
      if (!lunar.ok) {
        return { ok: false, error: 'error' in lunar ? lunar.error : '农历日期格式无效。' };
      }
      const precision = derivePrecisionFromParts(lunar.parts.month, lunar.parts.day);
      const draft: GenealogyDate = {
        schemaVersion: 2,
        kind: 'date',
        calendar: 'lunar',
        qualifier,
        precision,
        date: resolveLunarGregorianCoordinate(lunar.parts, precision),
        lunar: lunar.parts,
        time: parsedTime,
      };
      const check = validateGenealogyDate(draft);
      if (!check.valid) return { ok: false, error: check.errors[0] || '农历日期格式无效。' };
      return { ok: true, value: finalizeGenealogyDate(draft) };
    }

    // 3. Built-in Regnal / Republic era smart parse -> converted into v2 lunar record (ADR-0149)
    const regnal = tryParseRegnal(core);
    if (regnal.matched) {
      if (!regnal.ok) {
        return { ok: false, error: 'error' in regnal ? regnal.error : '年号日期格式无效。' };
      }
      const era = findEraById(regnal.parts.eraId) || findEraByName(regnal.parts.eraName);
      if (era) {
        const lunarYear = computeRegnalGregorianYear(era, regnal.parts.yearInEra);
        const precision = derivePrecisionFromParts(regnal.parts.month, regnal.parts.day);
        const lunarParts: LunarParts = {
          year: lunarYear,
          ...(regnal.parts.month != null ? { month: regnal.parts.month } : {}),
          ...(regnal.parts.isLeapMonth ? { isLeapMonth: true } : {}),
          ...(regnal.parts.day != null ? { day: regnal.parts.day } : {}),
        };
        const draft: GenealogyDate = {
          schemaVersion: 2,
          kind: 'date',
          calendar: 'lunar',
          qualifier,
          precision,
          date: resolveLunarGregorianCoordinate(lunarParts, precision),
          lunar: lunarParts,
          time: parsedTime,
        };
        const check = validateGenealogyDate(draft);
        if (!check.valid) return { ok: false, error: check.errors[0] || '年号日期格式无效。' };
        return { ok: true, value: finalizeGenealogyDate(draft) };
      }
    }
  }

  // Reject malformed purely numeric inputs (e.g. "1990-" or "1990123")
  if (/^[\d\-/.\s]+$/.test(core)) {
    return {
      ok: false,
      error: '请输入有效公历格式（如 1990-05-12、1990-05 或 1990）。',
    };
  }

  // Reject non-date junk text containing neither CJK characters nor digits (e.g. "abc")
  if (!/[\u4e00-\u9fff\d]/.test(core)) {
    return {
      ok: false,
      error: '请输入有效日期（如 1990-05-12、1990 或 乾隆五十年）。',
    };
  }

  // Reject markup/control symbols or trailing ASCII garbage (e.g. "北宋开宝五年十二月十三日<img src=x>" / "1990-05-12foo", #696)
  if (/[<>=`"{}\[\]\\|;$@%^&*a-zA-Z]/.test(core)) {
    return {
      ok: false,
      error: '请输入有效日期（如 1990-05-12、1990 或 乾隆五十年）。',
    };
  }

  // 4. Preserve unrecognized archival text safely as phrase when allowed
  if (enableOriginal) {
    if (normalized.length > 300) {
      return { ok: false, error: '日期记载文本不得超过 300 个字符。' };
    }
    return {
      ok: true,
      value: finalizeGenealogyDate({
        schemaVersion: 2,
        kind: 'phrase',
        phrase: normalized,
      }),
    };
  }

  return {
    ok: false,
    error: '请输入有效日期（如 1990-05-12、1990-05 或 1990）。',
  };
}

export function createQuickPointDraft(
  calendar: CalendarType,
  yearHint?: number
): ReturnType<typeof createDefaultPoint> {
  return createDefaultPoint(calendar, yearHint);
}
