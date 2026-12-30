import {
  formatGregorianIsoDate,
  type CalendarDatePoint,
  type CalendarType,
  type DatePrecision,
  type DateQualifier,
  type GenealogyDate,
  type LunarParts,
} from '@yunpu/shared';
import {
  computeRegnalGregorianYear,
  resolveLunarGregorianCoordinate,
} from './calendar-adapter';
import {
  convertCalendarPoint,
  derivePrecisionFromParts,
  finalizeGenealogyDate,
  validateGenealogyDate,
} from './date-core';
import { formatGenealogyDate } from './date-format';
import {
  extractQualifier,
  normalizeFullWidth,
  parseChineseOrArabicNumber,
  type QuickParseOptions,
  tryParseExplicitLunar,
  tryParseGregorian,
  tryParseRangeInput,
  tryParseRegnal,
} from './dateQuickParser';
import {
  findEraById,
  findEraByName,
  formatHistoricalYearSpan,
  REIGN_ERAS,
} from './era-data';

export interface DateSuggestionItem {
  id: string;
  kind: 'structured' | 'phrase';
  primaryLabel: string;
  metaLabel: string;
  value: GenealogyDate;
}

const PRECISION_LABEL_MAP: Record<DatePrecision, string> = {
  year: '仅年份',
  month: '年月',
  day: '年月日',
};

const QUALIFIER_NOTE_MAP: Record<DateQualifier, string> = {
  exact: '',
  about: '约 · ',
  before: '之前 · ',
  after: '之后 · ',
};

function buildStructuredDate(
  point: CalendarDatePoint,
  qualifier: DateQualifier,
): GenealogyDate | null {
  const draft: GenealogyDate = {
    schemaVersion: 2,
    kind: 'date',
    ...point,
    qualifier,
  };
  const check = validateGenealogyDate(draft);
  if (!check.valid) return null;
  return finalizeGenealogyDate(draft);
}

function addCandidate(
  list: DateSuggestionItem[],
  seen: Set<string>,
  value: GenealogyDate | null,
  metaLabel: string,
  kind: 'structured' | 'phrase' = 'structured',
  maxStructured = 7,
): void {
  if (!value) return;
  if (
    kind === 'structured' &&
    list.filter((i) => i.kind === 'structured').length >= maxStructured
  ) {
    return;
  }
  const primaryLabel = formatGenealogyDate(value);
  if (!primaryLabel) return;
  const calKey =
    value.kind === 'date' ? value.calendar : value.kind === 'phrase' ? 'phrase' : 'range';
  const dedupeKey = `${kind}:${calKey}:${primaryLabel}`;
  if (seen.has(dedupeKey)) return;
  seen.add(dedupeKey);
  list.push({
    id: `date-opt-${list.length}`,
    kind,
    primaryLabel,
    metaLabel,
    value,
  });
}

function appendCalendarConversions(
  basePoint: CalendarDatePoint,
  qualifier: DateQualifier,
  calendars: CalendarType[],
  list: DateSuggestionItem[],
  seen: Set<string>,
): void {
  const qPrefix = QUALIFIER_NOTE_MAP[qualifier];

  if (basePoint.calendar !== 'gregorian' && calendars.includes('gregorian')) {
    const conv = convertCalendarPoint(basePoint, 'gregorian');
    if (conv.carried) {
      addCandidate(
        list,
        seen,
        buildStructuredDate(conv.point, qualifier),
        `${qPrefix}公历 · 对应换算`,
      );
    }
  }

  if (basePoint.calendar !== 'lunar' && calendars.includes('lunar')) {
    const conv = convertCalendarPoint(basePoint, 'lunar');
    if (conv.carried) {
      addCandidate(
        list,
        seen,
        buildStructuredDate(conv.point, qualifier),
        `${qPrefix}农历 · 对应换算`,
      );
    }
  }
}

export function generateDateSuggestions(
  raw: string,
  options: QuickParseOptions = {},
): DateSuggestionItem[] {
  const {
    calendars = ['gregorian', 'lunar'],
    enableOriginal = true,
    allowRange = true,
    minYear = -3000,
    maxYear = 9999,
  } = options;

  const normalized = normalizeFullWidth(raw);
  if (!normalized) return [];

  const { qualifier, core } = extractQualifier(normalized);
  const qPrefix = QUALIFIER_NOTE_MAP[qualifier];
  const suggestions: DateSuggestionItem[] = [];
  const seen = new Set<string>();
  let explicitInvalidCalendarDate = false;

  // 0. Date range suggestion (e.g. 2018-2022 / 2018.9~2022.6 / 2018年至2022年 / 2018年至今)
  if (allowRange) {
    const rangeRes = tryParseRangeInput(normalized, { calendars, minYear, maxYear });
    if (rangeRes.matched && rangeRes.ok) {
      const meta = rangeRes.value.end ? '日期范围' : '日期范围 · 至今';
      addCandidate(suggestions, seen, rangeRes.value, meta);
      return suggestions;
    }
  }

  // 1. Gregorian exact & mid-typing prefix recognition
  if (calendars.includes('gregorian') && core) {
    const gregFull = tryParseGregorian(core, minYear, maxYear);
    if (gregFull.matched && gregFull.ok) {
      const precision = derivePrecisionFromParts(
        gregFull.parts.month,
        gregFull.parts.day,
      );
      const pt: CalendarDatePoint = {
        calendar: 'gregorian',
        precision,
        date: formatGregorianIsoDate(
          gregFull.parts.year,
          gregFull.parts.month,
          gregFull.parts.day,
          precision,
        ),
      };
      addCandidate(
        suggestions,
        seen,
        buildStructuredDate(pt, qualifier),
        `${qPrefix}公历 · ${PRECISION_LABEL_MAP[precision]}`,
      );
      appendCalendarConversions(pt, qualifier, calendars, suggestions, seen);
    } else if (gregFull.matched && !gregFull.ok) {
      explicitInvalidCalendarDate = true;
    } else {
      const ymIncomplete = core.match(/^(\d{4})[-/.年](\d{1,2})[-/.月]?$/);
      if (ymIncomplete) {
        const y = parseInt(ymIncomplete[1], 10);
        const m = parseInt(ymIncomplete[2], 10);
        if (y >= minYear && y <= maxYear && m >= 1 && m <= 12) {
          const pt: CalendarDatePoint = {
            calendar: 'gregorian',
            precision: 'month',
            date: formatGregorianIsoDate(y, m, null, 'month'),
          };
          addCandidate(
            suggestions,
            seen,
            buildStructuredDate(pt, qualifier),
            `${qPrefix}公历 · 年月`,
          );
          appendCalendarConversions(pt, qualifier, calendars, suggestions, seen);
        }
      } else {
        const yearTrailingSep = core.match(/^(\d{4})[-/.年]$/);
        if (yearTrailingSep) {
          const y = parseInt(yearTrailingSep[1], 10);
          if (y >= minYear && y <= maxYear) {
            const pt: CalendarDatePoint = {
              calendar: 'gregorian',
              precision: 'year',
              date: formatGregorianIsoDate(y, null, null, 'year'),
            };
            addCandidate(
              suggestions,
              seen,
              buildStructuredDate(pt, qualifier),
              `${qPrefix}公历 · 仅年份`,
            );
            appendCalendarConversions(pt, qualifier, calendars, suggestions, seen);
          }
        }
      }
    }
  }

  // 2. Explicit Lunar (including partial "农历2014" and Chinese-digit lunar years)
  if (calendars.includes('lunar') && core && !explicitInvalidCalendarDate) {
    const lunarFull = tryParseExplicitLunar(core, minYear, maxYear);
    if (lunarFull.matched && lunarFull.ok) {
      const precision = derivePrecisionFromParts(
        lunarFull.parts.month,
        lunarFull.parts.day,
      );
      const pt: CalendarDatePoint = {
        calendar: 'lunar',
        precision,
        date: resolveLunarGregorianCoordinate(lunarFull.parts, precision),
        lunar: lunarFull.parts,
      };
      addCandidate(
        suggestions,
        seen,
        buildStructuredDate(pt, qualifier),
        `${qPrefix}农历 · ${PRECISION_LABEL_MAP[precision]}`,
      );
      appendCalendarConversions(pt, qualifier, calendars, suggestions, seen);
    } else {
      const partialLunar = core.match(
        /^(?:农历|阴历|夏历)\s*(?:公元)?(?:(前)\s*)?(\d{1,4})$/,
      );
      if (partialLunar) {
        let y = parseInt(partialLunar[2], 10);
        if (partialLunar[1] && y > 0) y = -y;
        if (y !== 0 && y >= minYear && y <= maxYear) {
          const lunar: LunarParts = { year: y };
          const pt: CalendarDatePoint = {
            calendar: 'lunar',
            precision: 'year',
            date: resolveLunarGregorianCoordinate(lunar, 'year'),
            lunar,
          };
          addCandidate(
            suggestions,
            seen,
            buildStructuredDate(pt, qualifier),
            `${qPrefix}农历 · 仅年份`,
          );
          appendCalendarConversions(pt, qualifier, calendars, suggestions, seen);
        }
      }
    }

    // 3. Smart historical reign era / Republic era recognition -> v2 lunar suggestions
    const regnalFull = tryParseRegnal(core);
    if (regnalFull.matched && regnalFull.ok) {
      const era = findEraById(regnalFull.parts.eraId) || findEraByName(regnalFull.parts.eraName);
      if (era) {
        const lunarYear = computeRegnalGregorianYear(era, regnalFull.parts.yearInEra);
        const precision = derivePrecisionFromParts(
          regnalFull.parts.month,
          regnalFull.parts.day,
        );
        const lunar: LunarParts = {
          year: lunarYear,
          ...(regnalFull.parts.month != null ? { month: regnalFull.parts.month } : {}),
          ...(regnalFull.parts.isLeapMonth ? { isLeapMonth: true } : {}),
          ...(regnalFull.parts.day != null ? { day: regnalFull.parts.day } : {}),
        };
        const pt: CalendarDatePoint = {
          calendar: 'lunar',
          precision,
          date: resolveLunarGregorianCoordinate(lunar, precision),
          lunar,
        };
        addCandidate(
          suggestions,
          seen,
          buildStructuredDate(pt, qualifier),
          `${qPrefix}农历 · ${PRECISION_LABEL_MAP[precision]}`,
        );
        appendCalendarConversions(pt, qualifier, calendars, suggestions, seen);
      }
    } else {
      const sortedEras = [...REIGN_ERAS].sort(
        (a, b) => b.eraName.length - a.eraName.length,
      );
      let matchedPartial = false;
      for (const era of sortedEras) {
        const prefixes = [
          `${era.dynastyName}${era.eraName}`,
          `${era.dynastyName.replace(/朝$/, '')}${era.eraName}`,
          era.eraName,
        ];
        for (const prefix of prefixes) {
          if (!core.startsWith(prefix)) continue;
          const rest = core.slice(prefix.length).trim();
          if (!rest) continue;
          const numMatch = rest.match(/^([元一二三四五六七八九十百\d]{1,5})$/);
          if (!numMatch) continue;
          const yearInEra = parseChineseOrArabicNumber(numMatch[1]);
          if (yearInEra && yearInEra >= 1 && yearInEra <= 200) {
            matchedPartial = true;
            const lunarYear = computeRegnalGregorianYear(era, yearInEra);
            const lunar: LunarParts = { year: lunarYear };
            const pt: CalendarDatePoint = {
              calendar: 'lunar',
              precision: 'year',
              date: resolveLunarGregorianCoordinate(lunar, 'year'),
              lunar,
            };
            const approxText =
              lunarYear < 0 ? `前${Math.abs(lunarYear)}年` : `${lunarYear}年`;
            addCandidate(
              suggestions,
              seen,
              buildStructuredDate(pt, qualifier),
              `${qPrefix}农历 · 公元${approxText}`,
            );
            appendCalendarConversions(pt, qualifier, calendars, suggestions, seen);
            break;
          }
        }
        if (matchedPartial) break;
      }

      if (!matchedPartial && /^[\u4e00-\u9fa5（）]+$/.test(core) && core.length >= 1) {
        const matchingEras = REIGN_ERAS.filter(
          (e) =>
            e.eraName.includes(core) ||
            `${e.dynastyName}${e.eraName}`.includes(core),
        ).slice(0, 4);
        for (const era of matchingEras) {
          const lunar: LunarParts = { year: era.startYear };
          const pt: CalendarDatePoint = {
            calendar: 'lunar',
            precision: 'year',
            date: resolveLunarGregorianCoordinate(lunar, 'year'),
            lunar,
          };
          addCandidate(
            suggestions,
            seen,
            buildStructuredDate(pt, qualifier),
            `${era.dynastyName}${era.eraName}（${formatHistoricalYearSpan(era)}）`,
          );
        }
      }
    }
  }

  // 4. Original archival text fallback
  if (enableOriginal && !explicitInvalidCalendarDate && !/[<>=`"{}\[\]\\|;$@%^&*a-zA-Z]/.test(normalized) && normalized.length <= 300) {
    const phraseDate = finalizeGenealogyDate({
      schemaVersion: 2,
      kind: 'phrase',
      phrase: normalized,
    });
    const isAlreadyPhraseOnly = suggestions.length === 0;
    addCandidate(
      suggestions,
      seen,
      phraseDate,
      isAlreadyPhraseOnly ? '原始记载 · 仅原文保存' : '按原始文本保存 · 不作标准化',
      'phrase',
    );
  }

  return suggestions;
}
