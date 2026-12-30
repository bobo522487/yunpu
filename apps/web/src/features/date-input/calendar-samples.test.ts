import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { GenealogyDate } from '@yunpu/shared';
import {
  getGanzhiForLunarYear,
  getLunarYearInfo,
  gregorianToLunarParts,
  lunarToGregorianParts,
} from './calendar-adapter';
import {
  convertCalendarPoint,
  finalizeGenealogyDate,
  validateGenealogyDate,
} from './date-core';
import { formatCanonicalLunarPhrase, formatGenealogyDate } from './date-format';
import { generateDateSuggestions, parseQuickDateInput } from './date-parser';
import {
  buildGenealogyDateFromSelection,
  buildYearGridOptions,
  CALENDAR_TABS,
  deriveInitialMode,
} from './components/datePickerModel';

test('tyme4ts: 2014 leap 9th month & 2020 leap 4th month conversion', () => {
  const info2014 = getLunarYearInfo(2014);
  assert.equal(info2014.leapMonth, 9);
  assert.deepEqual(
    lunarToGregorianParts({ year: 2014, month: 1, isLeapMonth: false, day: 1 }),
    { year: 2014, month: 1, day: 31 },
  );
  assert.deepEqual(
    lunarToGregorianParts({ year: 2014, month: 9, isLeapMonth: true, day: 1 }),
    { year: 2014, month: 10, day: 24 },
  );
  assert.deepEqual(gregorianToLunarParts({ year: 2014, month: 10, day: 24 }), {
    year: 2014,
    month: 9,
    isLeapMonth: true,
    day: 1,
  });

  const info2020 = getLunarYearInfo(2020);
  assert.equal(info2020.leapMonth, 4);
  assert.deepEqual(
    lunarToGregorianParts({ year: 2020, month: 4, isLeapMonth: true, day: 1 }),
    { year: 2020, month: 5, day: 23 },
  );
});

test('ADR-0149: Gregorian display strictly uses Arabic numerals with no parenthetical lunar across all eras', () => {
  const d1985Day = finalizeGenealogyDate({
    schemaVersion: 2,
    kind: 'date',
    calendar: 'gregorian',
    qualifier: 'exact',
    precision: 'day',
    date: '1985-06-18',
  });
  assert.equal(formatGenealogyDate(d1985Day), '1985年6月18日');

  const d1985Clock = finalizeGenealogyDate({
    schemaVersion: 2,
    kind: 'date',
    calendar: 'gregorian',
    qualifier: 'exact',
    precision: 'day',
    date: '1985-06-18',
    time: { type: 'clock', hour: 14, minute: 30 },
  });
  assert.equal(formatGenealogyDate(d1985Clock), '1985年6月18日14时30分');
  assert.equal(formatGenealogyDate(d1985Clock, { includeTime: false }), '1985年6月18日');

  const d2026Hour = finalizeGenealogyDate({
    schemaVersion: 2,
    kind: 'date',
    calendar: 'gregorian',
    qualifier: 'exact',
    precision: 'day',
    date: '2026-01-01',
    time: { type: 'clock', hour: 15, minute: 0 },
  });
  assert.equal(formatGenealogyDate(d2026Hour), '2026年1月1日15时');

  const d2026Midnight = finalizeGenealogyDate({
    schemaVersion: 2,
    kind: 'date',
    calendar: 'gregorian',
    qualifier: 'exact',
    precision: 'day',
    date: '2026-01-01',
    time: { type: 'clock', hour: 0, minute: 0 },
  });
  assert.equal(formatGenealogyDate(d2026Midnight), '2026年1月1日0时');

  const d1985Month = finalizeGenealogyDate({
    schemaVersion: 2,
    kind: 'date',
    calendar: 'gregorian',
    qualifier: 'exact',
    precision: 'month',
    date: '1985-06',
  });
  assert.equal(formatGenealogyDate(d1985Month), '1985年6月');

  const d1985Year = finalizeGenealogyDate({
    schemaVersion: 2,
    kind: 'date',
    calendar: 'gregorian',
    qualifier: 'exact',
    precision: 'year',
    date: '1985',
  });
  assert.equal(formatGenealogyDate(d1985Year), '1985年');

  // Pre-1949 Gregorian must also remain pure Arabic Gregorian
  const d1943 = finalizeGenealogyDate({
    schemaVersion: 2,
    kind: 'date',
    calendar: 'gregorian',
    qualifier: 'exact',
    precision: 'day',
    date: '1943-06-04',
  });
  assert.equal(formatGenealogyDate(d1943), '1943年6月4日');
});

test('ADR-0149: Lunar display covers imperial, Republic (1912-1948), and modern (>=1949) without Oct 1 cutoff', () => {
  // Imperial <= 1911: 清乾隆十年（1745）乙丑八月十五辰时
  const qianlong = finalizeGenealogyDate({
    schemaVersion: 2,
    kind: 'date',
    calendar: 'lunar',
    qualifier: 'exact',
    precision: 'day',
    lunar: { year: 1745, month: 8, day: 15, isLeapMonth: false },
    time: { type: 'traditional_hour', branch: 'chen' },
  });
  assert.equal(qianlong.kind, 'date');
  if (qianlong.kind === 'date' && qianlong.calendar === 'lunar') {
    assert.equal(qianlong.phrase, '清乾隆十年（1745）乙丑八月十五辰时');
  }
  assert.equal(formatGenealogyDate(qianlong), '清乾隆十年（1745）乙丑八月十五辰时');
  assert.equal(
    formatGenealogyDate(qianlong, { includeTime: false }),
    '清乾隆十年（1745）乙丑八月十五',
  );

  // Republic 1912-1948: 民国三十二年（1943）癸未五月初二子时
  const minguo = finalizeGenealogyDate({
    schemaVersion: 2,
    kind: 'date',
    calendar: 'lunar',
    qualifier: 'exact',
    precision: 'day',
    date: '1943-06-04',
    lunar: { year: 1943, month: 5, day: 2, isLeapMonth: false },
    time: { type: 'traditional_hour', branch: 'zi' },
  });
  assert.equal(formatGenealogyDate(minguo), '民国三十二年（1943）癸未五月初二子时');
  assert.equal(
    formatCanonicalLunarPhrase({ year: 1943, month: 5 }, 'month'),
    '民国三十二年（1943）癸未五月',
  );

  // Modern >= 1949: 一九八五年乙丑四月三十辰时 / 一九八五年乙丑闰四月初五 / 一九八五年乙丑
  const modern1985 = finalizeGenealogyDate({
    schemaVersion: 2,
    kind: 'date',
    calendar: 'lunar',
    qualifier: 'exact',
    precision: 'day',
    date: '1985-06-18',
    lunar: { year: 1985, month: 5, day: 1, isLeapMonth: false },
    time: { type: 'traditional_hour', branch: 'chen' },
  });
  assert.equal(formatGenealogyDate(modern1985), '一九八五年乙丑五月初一辰时');
  assert.equal(
    formatCanonicalLunarPhrase({ year: 1985, month: 4, day: 30, isLeapMonth: false }, 'day', {
      type: 'traditional_hour',
      branch: 'chen',
    }),
    '一九八五年乙丑四月三十辰时',
  );
  assert.equal(
    formatCanonicalLunarPhrase({ year: 1985, month: 4, day: 5, isLeapMonth: true }, 'day'),
    '一九八五年乙丑闰四月初五',
  );
  assert.equal(
    formatCanonicalLunarPhrase({ year: 1985 }, 'year'),
    '一九八五年乙丑',
  );

  // 1949 unified as modern (no Oct 1 split)
  assert.equal(
    formatCanonicalLunarPhrase({ year: 1949, month: 1, day: 1 }, 'day'),
    '一九四九年己丑正月初一',
  );
});

test('ADR-0149: Qualifiers, custom phrase precedence, and unparseable phrases', () => {
  const aboutLunar = finalizeGenealogyDate({
    schemaVersion: 2,
    kind: 'date',
    calendar: 'lunar',
    qualifier: 'about',
    precision: 'year',
    lunar: { year: 1985 },
  });
  assert.equal(formatGenealogyDate(aboutLunar), '约一九八五年乙丑');

  const beforeGreg = finalizeGenealogyDate({
    schemaVersion: 2,
    kind: 'date',
    calendar: 'gregorian',
    qualifier: 'before',
    precision: 'year',
    date: '1920',
  });
  assert.equal(formatGenealogyDate(beforeGreg), '1920年以前');

  const phraseOnly: GenealogyDate = {
    schemaVersion: 2,
    kind: 'phrase',
    phrase: '清末民初',
  };
  assert.equal(formatGenealogyDate(phraseOnly), '清末民初');
  assert.equal(validateGenealogyDate(phraseOnly).valid, true);
});

test('ADR-0149: Quick parser smart-parses Gregorian, historical eras, and modern Chinese-digit lunar into v2', () => {
  const gRes = parseQuickDateInput('1985-06-18');
  assert.equal(gRes.ok, true);
  assert.ok(gRes.ok && gRes.value && gRes.value.kind === 'date');
  assert.equal(gRes.value.calendar, 'gregorian');
  assert.equal(gRes.value.date, '1985-06-18');
  assert.equal(formatGenealogyDate(gRes.value), '1985年6月18日');

  const qianlongRes = parseQuickDateInput('清乾隆十年八月十五辰时');
  assert.equal(qianlongRes.ok, true);
  assert.ok(qianlongRes.ok && qianlongRes.value && qianlongRes.value.kind === 'date');
  assert.equal(qianlongRes.value.calendar, 'lunar');
  assert.equal(qianlongRes.value.lunar.year, 1745);
  assert.equal(qianlongRes.value.lunar.month, 8);
  assert.equal(qianlongRes.value.lunar.day, 15);
  assert.equal(formatGenealogyDate(qianlongRes.value), '清乾隆十年（1745）乙丑八月十五辰时');

  const minguoRes = parseQuickDateInput('民国三十二年五月初二子时');
  assert.equal(minguoRes.ok, true);
  assert.ok(minguoRes.ok && minguoRes.value && minguoRes.value.kind === 'date');
  assert.equal(minguoRes.value.calendar, 'lunar');
  assert.equal(minguoRes.value.lunar.year, 1943);
  assert.equal(minguoRes.value.date, '1943-06-04');
  assert.equal(formatGenealogyDate(minguoRes.value), '民国三十二年（1943）癸未五月初二子时');

  // 1985-06-18 is lunar 1985年乙丑五月初一 (1985 lunar 4th month has 29 days)
  const modernLunarRes = parseQuickDateInput('一九八五年乙丑五月初一辰时');
  assert.equal(modernLunarRes.ok, true);
  assert.ok(modernLunarRes.ok && modernLunarRes.value && modernLunarRes.value.kind === 'date');
  assert.equal(modernLunarRes.value.calendar, 'lunar');
  assert.equal(modernLunarRes.value.lunar.year, 1985);
  assert.equal(modernLunarRes.value.lunar.month, 5);
  assert.equal(modernLunarRes.value.lunar.day, 1);
  assert.equal(modernLunarRes.value.date, '1985-06-18');
  assert.equal(formatGenealogyDate(modernLunarRes.value), '一九八五年乙丑五月初一辰时');

  const phraseRes = parseQuickDateInput('清末');
  assert.equal(phraseRes.ok, true);
  assert.ok(phraseRes.ok && phraseRes.value && phraseRes.value.kind === 'phrase');
  assert.equal(phraseRes.value.phrase, '清末');

  // #696: reject valid-looking date with trailing HTML/XSS or ASCII garbage
  const xssRes = parseQuickDateInput('北宋开宝五年十二月十三日<img src=x onerror=window.__xss=1>');
  assert.equal(xssRes.ok, false);

  const trailingAsciiRes = parseQuickDateInput('1990-05-12foo');
  assert.equal(trailingAsciiRes.ok, false);
});

test('ADR-0149: Calendar conversion between gregorian and lunar', () => {
  const gToL = convertCalendarPoint(
    { calendar: 'gregorian', precision: 'day', date: '1985-06-18' },
    'lunar',
  );
  assert.equal(gToL.carried, true);
  assert.equal(gToL.point.calendar, 'lunar');
  if (gToL.point.calendar === 'lunar') {
    assert.deepEqual(gToL.point.lunar, {
      year: 1985,
      month: 5,
      day: 1,
      isLeapMonth: false,
    });
  }

  const lToG = convertCalendarPoint(
    {
      calendar: 'lunar',
      precision: 'day',
      date: '1943-06-04',
      lunar: { year: 1943, month: 5, day: 2, isLeapMonth: false },
    },
    'gregorian',
  );
  assert.equal(lToG.carried, true);
  assert.equal(lToG.point.calendar, 'gregorian');
  assert.equal(lToG.point.date, '1943-06-04');
});

test('ADR-0149: Dual-calendar picker model has only 2 tabs and ganzhi hints for lunar', () => {
  assert.deepEqual(
    CALENDAR_TABS.map((t) => t.id),
    ['gregorian', 'lunar'],
  );

  const builtLunar = buildGenealogyDateFromSelection({
    targetMode: 'lunar',
    year: 1943,
    month: 5,
    isLeapMonth: false,
    day: 2,
    branch: 'zi',
  });
  assert.ok(builtLunar && builtLunar.kind === 'date' && builtLunar.calendar === 'lunar');
  assert.equal(builtLunar.date, '1943-06-04');
  assert.equal(builtLunar.phrase, '民国三十二年（1943）癸未五月初二子时');
  assert.equal(deriveInitialMode(builtLunar), 'lunar');

  const lunarYears = buildYearGridOptions({
    mode: 'lunar',
    selectedYear: 1943,
    minYear: 1940,
    maxYear: 1945,
  });
  const y1943 = lunarYears.find((o) => o.key === '1943');
  assert.ok(y1943);
  assert.equal(y1943.hint, getGanzhiForLunarYear(1943)?.cycleYear);

  const gregYears = buildYearGridOptions({
    mode: 'gregorian',
    selectedYear: 1943,
    minYear: 1940,
    maxYear: 1945,
  });
  const g1943 = gregYears.find((o) => o.key === '1943');
  assert.ok(g1943);
  assert.equal(g1943.hint, undefined);

  const suggestions = generateDateSuggestions('1985');
  assert.ok(suggestions.length >= 2);
});
