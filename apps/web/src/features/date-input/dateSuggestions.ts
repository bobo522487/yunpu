import type {
  CalendarDatePoint,
  CalendarType,
  DatePrecision,
  DateQualifier,
  GenealogyDate,
} from '@yunpu/shared';
import { SIXTY_JIAZI } from './calendar-adapter';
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
  tryParseRegnal,
} from './dateQuickParser';
import {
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
  qualifier: DateQualifier
): GenealogyDate | null {
  const draft: GenealogyDate = {
    schemaVersion: 1,
    kind: 'date',
    ...point,
    qualifier,
    time: null,
    originalText: null,
    normalized: null,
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
  maxStructured = 7
): void {
  if (!value) return;
  if (
    kind === 'structured' &&
    list.filter((i) => i.kind === 'structured').length >= maxStructured
  ) {
    return;
  }
  const primaryLabel = formatGenealogyDate(value, { style: 'native' });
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
  seen: Set<string>
): void {
  const qPrefix = QUALIFIER_NOTE_MAP[qualifier];

  if (basePoint.calendar !== 'gregorian' && calendars.includes('gregorian')) {
    const conv = convertCalendarPoint(basePoint, 'gregorian');
    if (conv.carried) {
      addCandidate(
        list,
        seen,
        buildStructuredDate(conv.point, qualifier),
        `${qPrefix}公历 · 对应换算`
      );
    }
  }

  if (
    basePoint.calendar !== 'chinese_lunisolar' &&
    calendars.includes('chinese_lunisolar')
  ) {
    const conv = convertCalendarPoint(basePoint, 'chinese_lunisolar');
    if (conv.carried) {
      addCandidate(
        list,
        seen,
        buildStructuredDate(conv.point, qualifier),
        `${qPrefix}农历 · 对应换算`
      );
    }
  }

  if (basePoint.calendar !== 'regnal' && calendars.includes('regnal')) {
    const conv = convertCalendarPoint(basePoint, 'regnal');
    if (conv.carried) {
      addCandidate(
        list,
        seen,
        buildStructuredDate(conv.point, qualifier),
        `${qPrefix}历史年号 · 对应换算`
      );
    }
  }
}

export function generateDateSuggestions(
  raw: string,
  options: QuickParseOptions = {}
): DateSuggestionItem[] {
  const {
    calendars = ['gregorian', 'chinese_lunisolar', 'regnal', 'sexagenary'],
    enableOriginal = true,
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

  // 1. Gregorian exact & mid-typing prefix recognition
  if (calendars.includes('gregorian') && core) {
    // Handle trailing "0" in month/day while typing e.g. "1942-0" or "1942-01-0"
    const trailingZeroDay = core.match(
      /^(?:公元)?(?:(前)\s*)?(-?\d{1,4})\s*(?:[-/.年])\s*(\d{1,2})\s*(?:[-/.月])\s*0$/
    );
    const trailingZeroMonthOrSep = core.match(
      /^(?:公元)?(?:(前)\s*)?(-?\d{1,4})\s*(?:[-/.年])\s*(?:0)?$/
    );
    const trailingDaySep = core.match(
      /^(?:公元)?(?:(前)\s*)?(-?\d{1,4})\s*(?:[-/.年])\s*(\d{1,2})\s*[-/.]$/
    );

    if (trailingZeroDay) {
      let y = parseInt(trailingZeroDay[2], 10);
      if (trailingZeroDay[1] && y > 0) y = -y;
      const m = parseInt(trailingZeroDay[3], 10);
      if (y !== 0 && y >= minYear && y <= maxYear && m >= 1 && m <= 12) {
        const pt: CalendarDatePoint = {
          calendar: 'gregorian',
          precision: 'month',
          parts: { year: y, month: m, day: null },
        };
        addCandidate(
          suggestions,
          seen,
          buildStructuredDate(pt, qualifier),
          `${qPrefix}公历 · 年月`
        );
        appendCalendarConversions(pt, qualifier, calendars, suggestions, seen);
      }
    } else if (trailingDaySep) {
      let y = parseInt(trailingDaySep[2], 10);
      if (trailingDaySep[1] && y > 0) y = -y;
      const m = parseInt(trailingDaySep[3], 10);
      if (y !== 0 && y >= minYear && y <= maxYear && m >= 1 && m <= 12) {
        const pt: CalendarDatePoint = {
          calendar: 'gregorian',
          precision: 'month',
          parts: { year: y, month: m, day: null },
        };
        addCandidate(
          suggestions,
          seen,
          buildStructuredDate(pt, qualifier),
          `${qPrefix}公历 · 年月`
        );
        appendCalendarConversions(pt, qualifier, calendars, suggestions, seen);
      }
    } else if (trailingZeroMonthOrSep) {
      let y = parseInt(trailingZeroMonthOrSep[2], 10);
      if (trailingZeroMonthOrSep[1] && y > 0) y = -y;
      if (y !== 0 && y >= minYear && y <= maxYear) {
        const pt: CalendarDatePoint = {
          calendar: 'gregorian',
          precision: 'year',
          parts: { year: y, month: null, day: null },
        };
        addCandidate(
          suggestions,
          seen,
          buildStructuredDate(pt, qualifier),
          `${qPrefix}公历 · 仅年份`
        );
        appendCalendarConversions(pt, qualifier, calendars, suggestions, seen);
      }
    } else {
      const greg = tryParseGregorian(core, minYear, maxYear);
      if (greg.matched) {
        if (!greg.ok) {
          explicitInvalidCalendarDate = true;
        } else {
          const precision = derivePrecisionFromParts(
            greg.parts.month,
            greg.parts.day
          );
          const pt: CalendarDatePoint = {
            calendar: 'gregorian',
            precision,
            parts: greg.parts,
          };
          addCandidate(
            suggestions,
            seen,
            buildStructuredDate(pt, qualifier),
            `${qPrefix}公历 · ${PRECISION_LABEL_MAP[precision]}`
          );

          // If month is a single digit "1" (could become 10, 11, 12), offer month completions
          const partialMonthOnly = core.match(
            /^(?:公元)?(?:(前)\s*)?(-?\d{1,4})\s*(?:[-/.年])\s*1$/
          );
          if (partialMonthOnly && precision === 'month') {
            for (const m of [10, 11, 12]) {
              const compPt: CalendarDatePoint = {
                calendar: 'gregorian',
                precision: 'month',
                parts: { year: greg.parts.year, month: m, day: null },
              };
              addCandidate(
                suggestions,
                seen,
                buildStructuredDate(compPt, qualifier),
                `${qPrefix}公历 · 月份补全`
              );
            }
          }

          appendCalendarConversions(pt, qualifier, calendars, suggestions, seen);
        }
      }
    }
  }

  // 2. Explicit Lunar (including partial "农历2014")
  if (calendars.includes('chinese_lunisolar') && core && !explicitInvalidCalendarDate) {
    const lunarFull = tryParseExplicitLunar(core, minYear, maxYear);
    if (lunarFull.matched && lunarFull.ok) {
      const precision = derivePrecisionFromParts(
        lunarFull.parts.month,
        lunarFull.parts.day
      );
      const pt: CalendarDatePoint = {
        calendar: 'chinese_lunisolar',
        precision,
        parts: lunarFull.parts,
      };
      addCandidate(
        suggestions,
        seen,
        buildStructuredDate(pt, qualifier),
        `${qPrefix}农历 · ${PRECISION_LABEL_MAP[precision]}`
      );
      appendCalendarConversions(pt, qualifier, calendars, suggestions, seen);
    } else {
      const partialLunar = core.match(
        /^(?:农历|阴历|夏历)\s*(?:公元)?(?:(前)\s*)?(\d{1,4})$/
      );
      if (partialLunar) {
        let y = parseInt(partialLunar[2], 10);
        if (partialLunar[1] && y > 0) y = -y;
        if (y !== 0 && y >= minYear && y <= maxYear) {
          const pt: CalendarDatePoint = {
            calendar: 'chinese_lunisolar',
            precision: 'year',
            parts: { year: y, month: null, isLeapMonth: false, day: null },
          };
          addCandidate(
            suggestions,
            seen,
            buildStructuredDate(pt, qualifier),
            `${qPrefix}农历 · 仅年份`
          );
          appendCalendarConversions(pt, qualifier, calendars, suggestions, seen);
        }
      }
    }
  }

  // 3. Regnal era (full, partial without "年", or era-name prefix)
  if (calendars.includes('regnal') && core && !explicitInvalidCalendarDate) {
    const regnalFull = tryParseRegnal(core);
    if (regnalFull.matched && regnalFull.ok) {
      const precision = derivePrecisionFromParts(
        regnalFull.parts.month,
        regnalFull.parts.day
      );
      const pt: CalendarDatePoint = {
        calendar: 'regnal',
        precision,
        parts: regnalFull.parts,
      };
      addCandidate(
        suggestions,
        seen,
        buildStructuredDate(pt, qualifier),
        `${qPrefix}历史年号 · ${PRECISION_LABEL_MAP[precision]}`
      );
      appendCalendarConversions(pt, qualifier, calendars, suggestions, seen);
    } else {
      const sortedEras = [...REIGN_ERAS].sort(
        (a, b) => b.eraName.length - a.eraName.length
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
            const pt: CalendarDatePoint = {
              calendar: 'regnal',
              precision: 'year',
              parts: {
                dynastyId: era.dynastyId,
                eraId: era.id,
                eraName: era.eraName,
                yearInEra,
                month: null,
                isLeapMonth: false,
                day: null,
              },
            };
            const approxYear = era.startYear + yearInEra - 1;
            const approxText =
              approxYear < 0 ? `前${Math.abs(approxYear)}年` : `${approxYear}年`;
            addCandidate(
              suggestions,
              seen,
              buildStructuredDate(pt, qualifier),
              `${qPrefix}历史年号 · 约公元${approxText}`
            );
            appendCalendarConversions(pt, qualifier, calendars, suggestions, seen);
            break;
          }
        }
        if (matchedPartial) break;
      }

      // Era name prefix match (e.g. "光绪" / "洪武")
      if (!matchedPartial && /^[\u4e00-\u9fa5（）]+$/.test(core) && core.length >= 1) {
        const matchingEras = REIGN_ERAS.filter(
          (e) =>
            e.eraName.includes(core) ||
            `${e.dynastyName}${e.eraName}`.includes(core)
        ).slice(0, 4);
        for (const era of matchingEras) {
          const pt: CalendarDatePoint = {
            calendar: 'regnal',
            precision: 'year',
            parts: {
              dynastyId: era.dynastyId,
              eraId: era.id,
              eraName: era.eraName,
              yearInEra: 1,
              month: null,
              isLeapMonth: false,
              day: null,
            },
          };
          addCandidate(
            suggestions,
            seen,
            buildStructuredDate(pt, qualifier),
            `${era.dynastyName}${era.eraName}（${formatHistoricalYearSpan(era)}）`
          );
        }
      }
    }
  }

  // 4. Sexagenary cycle year (e.g. "甲午" or "甲午年")
  if (calendars.includes('sexagenary') && core && !explicitInvalidCalendarDate) {
    const cleanCycle = core.replace(/年$/, '');
    const cycleIndex = SIXTY_JIAZI.indexOf(cleanCycle);
    if (cycleIndex >= 0) {
      const pt: CalendarDatePoint = {
        calendar: 'sexagenary',
        precision: 'year',
        parts: {
          cycleYear: SIXTY_JIAZI[cycleIndex],
          cycleIndex,
          basis: 'lunar_new_year',
        },
      };
      addCandidate(
        suggestions,
        seen,
        buildStructuredDate(pt, qualifier),
        `${qPrefix}干支纪年 · 六十甲子`
      );
    }
  }

  // 5. Original archival text fallback (always last when enabled and not an explicit invalid calendar date)
  if (enableOriginal && !explicitInvalidCalendarDate && normalized.length <= 300) {
    const phraseDate = finalizeGenealogyDate({
      schemaVersion: 1,
      kind: 'phrase',
      originalText: normalized,
      time: null,
    });
    const isAlreadyPhraseOnly = suggestions.length === 0;
    addCandidate(
      suggestions,
      seen,
      phraseDate,
      isAlreadyPhraseOnly ? '原始记载 · 仅原文保存' : '按原始文本保存 · 不作标准化',
      'phrase'
    );
  }

  return suggestions;
}
