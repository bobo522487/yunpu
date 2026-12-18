import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  getCalendarBasisForGregorian,
  getGanzhiForSolarDate,
  getGregorianDayOptions,
  getLunarYearInfo,
  gregorianToLunarParts,
  isValidGregorianDate,
  lunarToGregorianParts,
  normalizeDatePoint,
} from './calendar-adapter';
import {
  convertCalendarPoint,
  derivePrecisionFromParts,
  finalizeGenealogyDate,
  validateGenealogyDate,
} from './date-core';
import { formatGenealogyDate, resolveThreeEraBand } from './date-format';
import {
  CalendarDatePointSchema,
  GenealogyDateSchema,
} from '@yunpu/shared';
import {
  generateDateSuggestions,
  parseQuickDateInput,
} from './date-parser';

function runAllTests() {
  // 1. 2014 Spring Festival & Leap 9th month
  const y2014 = getLunarYearInfo(2014);
  assert.equal(y2014.supported, true);
  assert.equal(y2014.ganzhiLunarYear, '甲午');
  assert.equal(y2014.leapMonth, 9);
  assert.deepEqual(
    lunarToGregorianParts({ year: 2014, month: 1, isLeapMonth: false, day: 1 }),
    { year: 2014, month: 1, day: 31 }
  );
  assert.deepEqual(
    lunarToGregorianParts({ year: 2014, month: 9, isLeapMonth: true, day: 1 }),
    { year: 2014, month: 10, day: 24 }
  );

  // 2. 2020 Leap 4th month (29 days) & 2023 Leap 2nd month
  const y2020 = getLunarYearInfo(2020);
  assert.equal(y2020.leapMonth, 4);
  const leap4 = y2020.months.find((m) => m.month === 4 && m.isLeapMonth);
  assert.ok(leap4);
  assert.equal(leap4.days, 29);
  assert.deepEqual(
    lunarToGregorianParts({ year: 2020, month: 4, isLeapMonth: true, day: 1 }),
    { year: 2020, month: 5, day: 23 }
  );
  assert.deepEqual(
    gregorianToLunarParts({ year: 2023, month: 3, day: 22 }),
    { year: 2023, month: 2, isLeapMonth: true, day: 1 }
  );

  // 3. Reject non-existent leap month & day 30 in 29-day month
  const invalidLeap = validateGenealogyDate({
    schemaVersion: 1,
    kind: 'date',
    calendar: 'chinese_lunisolar',
    qualifier: 'exact',
    precision: 'day',
    parts: { year: 2020, month: 5, isLeapMonth: true, day: 1 },
  });
  assert.equal(invalidLeap.valid, false);

  const invalid30 = validateGenealogyDate({
    schemaVersion: 1,
    kind: 'date',
    calendar: 'chinese_lunisolar',
    qualifier: 'exact',
    precision: 'day',
    parts: { year: 2020, month: 4, isLeapMonth: true, day: 30 },
  });
  assert.equal(invalid30.valid, false);

  // 4. 1900 Gregorian non-leap & 1900 Lunar leap 8th month
  assert.equal(isValidGregorianDate(1900, 2, 29), false);
  assert.equal(isValidGregorianDate(2000, 2, 29), true);
  assert.equal(getLunarYearInfo(1900).leapMonth, 8);

  // 5. 1582 Julian -> Gregorian transition
  assert.equal(isValidGregorianDate(1582, 10, 4), true);
  assert.equal(isValidGregorianDate(1582, 10, 5), false);
  assert.equal(isValidGregorianDate(1582, 10, 14), false);
  assert.equal(isValidGregorianDate(1582, 10, 15), true);
  assert.equal(getGregorianDayOptions(1582, 10).length, 21);
  assert.equal(getCalendarBasisForGregorian(1582, 10, 4), 'julian');
  assert.equal(getCalendarBasisForGregorian(1582, 10, 15), 'gregorian');

  // 6. Ming Hongwu 18 (1385) & Qing Xuantong 3rd year 12th month 25th day (1912-02-12)
  const hongwuNorm = normalizeDatePoint({
    calendar: 'regnal',
    precision: 'day',
    parts: {
      dynastyId: 'ming',
      eraId: 'hongwu',
      eraName: '洪武',
      yearInEra: 18,
      month: 3,
      isLeapMonth: false,
      day: 6,
    },
  });
  assert.equal(hongwuNorm.status, 'exact');
  assert.equal(hongwuNorm.start, '1385-04-15');
  assert.equal(hongwuNorm.calendarBasis, 'julian');

  const xuantongAbdication = normalizeDatePoint({
    calendar: 'regnal',
    precision: 'day',
    parts: {
      dynastyId: 'qing',
      eraId: 'xuantong',
      eraName: '宣统',
      yearInEra: 3,
      month: 12,
      isLeapMonth: false,
      day: 25,
    },
  });
  assert.equal(xuantongAbdication.status, 'exact');
  assert.equal(xuantongAbdication.start, '1912-02-12');
  assert.equal(xuantongAbdication.calendarBasis, 'gregorian');

  // 7. Ganzhi split between Lichun (Feb 4, 2024) and Spring Festival (Feb 10, 2024)
  const cnyBasis = getGanzhiForSolarDate(2024, 2, 5, 'lunar_new_year');
  const lichunBasis = getGanzhiForSolarDate(2024, 2, 5, 'lichun');
  assert.equal(cnyBasis?.cycleYear, '癸卯');
  assert.equal(lichunBasis?.cycleYear, '甲辰');

  // 8. Sexagenary year alone never infers Gregorian year
  const jiawu = normalizeDatePoint({
    calendar: 'sexagenary',
    precision: 'year',
    parts: { cycleYear: '甲午', cycleIndex: 30, basis: 'lunar_new_year' },
  });
  assert.equal(jiawu.status, 'ambiguous');
  assert.equal(jiawu.start ?? null, null);

  // 9. Zi-hour preservation & format
  const ziLunar = finalizeGenealogyDate({
    schemaVersion: 1,
    kind: 'date',
    calendar: 'chinese_lunisolar',
    qualifier: 'exact',
    precision: 'day',
    parts: { year: 2014, month: 1, isLeapMonth: false, day: 1 },
    time: { type: 'traditional_hour', branch: 'zi' },
    originalText: '二〇一四年甲午正月初一日子时',
  });
  assert.equal(formatGenealogyDate(ziLunar), '2014年1月31日子时');
  assert.equal(formatGenealogyDate(ziLunar, { style: 'native' }), '二〇一四甲午年正月初一日子时');
  assert.equal(formatGenealogyDate(ziLunar, { includeTime: false }), '2014年1月31日');
  assert.equal(ziLunar.kind === 'date' && ziLunar.originalText, '二〇一四年甲午正月初一日子时');

  // 10. Canonical GenealogyDate shape
  assert.equal(ziLunar.kind, 'date');
  assert.equal(
    formatGenealogyDate({
      schemaVersion: 1,
      kind: 'phrase',
      originalText: '明洪武十八年乙丑三月初六日亥时',
    }),
    '明洪武十八年乙丑三月初六日亥时'
  );

  // 11. Precision derivation from optional month/day
  assert.equal(derivePrecisionFromParts(null, null), 'year');
  assert.equal(derivePrecisionFromParts(5, null), 'month');
  assert.equal(derivePrecisionFromParts(5, 12), 'day');

  // 12. Quick inline parser: Gregorian day / month / year / compact 8-digit
  const gDay = parseQuickDateInput('1990-05-12');
  assert.equal(gDay.ok, true);
  assert.equal(gDay.ok && formatGenealogyDate(gDay.value), '1990年5月12日');

  const gCompact = parseQuickDateInput('19900512');
  assert.equal(gCompact.ok, true);
  assert.equal(gCompact.ok && formatGenealogyDate(gCompact.value), '1990年5月12日');

  const gMonth = parseQuickDateInput('1990/5');
  assert.equal(gMonth.ok, true);
  assert.equal(gMonth.ok && gMonth.value?.kind === 'date' && gMonth.value.precision, 'month');
  assert.equal(gMonth.ok && formatGenealogyDate(gMonth.value), '1990年5月');

  const gYear = parseQuickDateInput('1988');
  assert.equal(gYear.ok, true);
  assert.equal(gYear.ok && gYear.value?.kind === 'date' && gYear.value.precision, 'year');

  // 13. Quick inline parser: Qualifiers & BCE
  const aboutYM = parseQuickDateInput('约1920年3月');
  assert.equal(aboutYM.ok, true);
  assert.equal(aboutYM.ok && formatGenealogyDate(aboutYM.value), '约1920年3月');

  const beforeY = parseQuickDateInput('1988年前');
  assert.equal(beforeY.ok, true);
  assert.equal(beforeY.ok && formatGenealogyDate(beforeY.value), '1988年以前');

  const bceY = parseQuickDateInput('公元前221年');
  assert.equal(bceY.ok, true);
  assert.equal(bceY.ok && formatGenealogyDate(bceY.value), '公元前221年');

  // 14. Quick inline parser: Explicit Lunar & Regnal shorthand
  const qLunar = parseQuickDateInput('农历2014年闰九月初一');
  assert.equal(qLunar.ok, true);
  assert.equal(qLunar.ok && formatGenealogyDate(qLunar.value), '2014年10月24日');
  assert.equal(qLunar.ok && formatGenealogyDate(qLunar.value, { style: 'native' }), '二〇一四年闰九月初一日');

  const qRegnal = parseQuickDateInput('光绪二十三年三月初六日');
  assert.equal(qRegnal.ok, true);
  assert.equal(qRegnal.ok && formatGenealogyDate(qRegnal.value), '1897年4月7日（光绪二十三年三月初六）');
  assert.equal(qRegnal.ok && formatGenealogyDate(qRegnal.value, { style: 'native' }), '光绪二十三年三月初六日');

  // 15. Quick inline parser: Rejects invalid calendar dates & malformed numbers
  assert.equal(parseQuickDateInput('1990-02-30').ok, false);
  assert.equal(parseQuickDateInput('1582-10-10').ok, false);
  assert.equal(parseQuickDateInput('1990-').ok, false);

  // 16. Quick inline parser: Preserves archival phrase text cleanly
  const qPhrase = parseQuickDateInput('清末避乱某春');
  assert.equal(qPhrase.ok, true);
  assert.equal(qPhrase.ok && qPhrase.value?.kind, 'phrase');
  assert.equal(qPhrase.ok && formatGenealogyDate(qPhrase.value), '清末避乱某春');

  // 17. Calendar switching carry-over via convertCalendarPoint
  const gToLunar = convertCalendarPoint(
    {
      calendar: 'gregorian',
      precision: 'day',
      parts: { year: 1990, month: 5, day: 12 },
    },
    'chinese_lunisolar'
  );
  assert.equal(gToLunar.carried, true);
  assert.deepEqual(gToLunar.point, {
    calendar: 'chinese_lunisolar',
    precision: 'day',
    parts: { year: 1990, month: 4, isLeapMonth: false, day: 18 },
  });

  const lunarLeapToGreg = convertCalendarPoint(
    {
      calendar: 'chinese_lunisolar',
      precision: 'day',
      parts: { year: 2014, month: 9, isLeapMonth: true, day: 1 },
    },
    'gregorian'
  );
  assert.equal(lunarLeapToGreg.carried, true);
  assert.deepEqual(lunarLeapToGreg.point, {
    calendar: 'gregorian',
    precision: 'day',
    parts: { year: 2014, month: 10, day: 24 },
  });

  const yearOnlyGToLunar = convertCalendarPoint(
    {
      calendar: 'gregorian',
      precision: 'year',
      parts: { year: 1990, month: null, day: null },
    },
    'chinese_lunisolar'
  );
  assert.equal(yearOnlyGToLunar.carried, true);
  assert.deepEqual(yearOnlyGToLunar.point, {
    calendar: 'chinese_lunisolar',
    precision: 'year',
    parts: { year: 1990, month: null, isLeapMonth: false, day: null },
  });

  const gToRegnal = convertCalendarPoint(
    {
      calendar: 'gregorian',
      precision: 'day',
      parts: { year: 1897, month: 4, day: 7 },
    },
    'regnal'
  );
  assert.equal(gToRegnal.carried, true);
  assert.deepEqual(gToRegnal.point, {
    calendar: 'regnal',
    precision: 'day',
    parts: {
      dynastyId: 'qing',
      eraId: 'guangxu',
      eraName: '光绪',
      yearInEra: 23,
      month: 3,
      isLeapMonth: false,
      day: 6,
    },
  });

  const regnalToGreg = convertCalendarPoint(
    {
      calendar: 'regnal',
      precision: 'day',
      parts: {
        dynastyId: 'ming',
        eraId: 'hongwu',
        eraName: '洪武',
        yearInEra: 18,
        month: 3,
        isLeapMonth: false,
        day: 6,
      },
    },
    'gregorian'
  );
  assert.equal(regnalToGreg.carried, true);
  assert.deepEqual(regnalToGreg.point, {
    calendar: 'gregorian',
    precision: 'day',
    parts: { year: 1385, month: 4, day: 15 },
  });

  const gToSexagenary = convertCalendarPoint(
    {
      calendar: 'gregorian',
      precision: 'day',
      parts: { year: 1990, month: 5, day: 12 },
    },
    'sexagenary'
  );
  assert.equal(gToSexagenary.carried, true);
  assert.equal(gToSexagenary.point.calendar, 'sexagenary');
  assert.equal(gToSexagenary.point.parts.cycleYear, '庚午');

  const gUnmatchedRegnal = convertCalendarPoint(
    {
      calendar: 'gregorian',
      precision: 'day',
      parts: { year: 1990, month: 5, day: 12 },
    },
    'regnal'
  );
  assert.equal(gUnmatchedRegnal.carried, false);

  // 18. Live combobox suggestions (FamilySearch-style mid-typing & multi-calendar)
  const s1942 = generateDateSuggestions('1942-01-2');
  assert.equal(s1942[0]?.primaryLabel, '1942年1月2日');
  assert.ok(s1942.some((s) => s.primaryLabel === '一九四一年冬月十六日'));
  assert.ok(s1942.some((s) => s.primaryLabel === '民国三十一年1月2日'));
  assert.equal(s1942[s1942.length - 1]?.kind, 'phrase');

  const sMonth1 = generateDateSuggestions('1942-1');
  assert.equal(sMonth1[0]?.primaryLabel, '1942年1月');
  assert.ok(sMonth1.some((s) => s.primaryLabel === '1942年10月'));
  assert.ok(sMonth1.some((s) => s.primaryLabel === '1942年12月'));

  const sTrailingDash = generateDateSuggestions('1942-');
  assert.equal(sTrailingDash[0]?.primaryLabel, '1942年');
  assert.ok(sTrailingDash.some((s) => s.primaryLabel === '一九四二年'));
  assert.ok(sTrailingDash.some((s) => s.primaryLabel === '民国三十一年'));

  const sTrailingZero = generateDateSuggestions('约1942-01-0');
  assert.equal(sTrailingZero[0]?.primaryLabel, '约1942年1月');

  const sPartialRegnal = generateDateSuggestions('光绪23');
  assert.equal(sPartialRegnal[0]?.primaryLabel, '光绪二十三年');
  assert.ok(sPartialRegnal.some((s) => s.primaryLabel === '1897年'));
  assert.ok(sPartialRegnal.some((s) => s.primaryLabel === '一八九七年'));

  const sInvalid = generateDateSuggestions('1990-02-30');
  assert.equal(sInvalid.length, 0);

  // 19. Canonical Gregorian numeric + hour & Lunar Chinese + optional ganzhi formats
  const gWithHour = finalizeGenealogyDate({
    schemaVersion: 1,
    kind: 'date',
    calendar: 'gregorian',
    qualifier: 'exact',
    precision: 'day',
    parts: { year: 2000, month: 1, day: 2 },
    time: { type: 'clock', hour: 21, minute: 0 },
  });
  assert.equal(formatGenealogyDate(gWithHour), '2000年1月2日21时');

  const gWithHourMin = finalizeGenealogyDate({
    schemaVersion: 1,
    kind: 'date',
    calendar: 'gregorian',
    qualifier: 'exact',
    precision: 'day',
    parts: { year: 2000, month: 1, day: 2 },
    time: { type: 'clock', hour: 21, minute: 30 },
  });
  assert.equal(formatGenealogyDate(gWithHourMin), '2000年1月2日21时30分');

  const lunarPlain = finalizeGenealogyDate({
    schemaVersion: 1,
    kind: 'date',
    calendar: 'chinese_lunisolar',
    qualifier: 'exact',
    precision: 'day',
    parts: { year: 2021, month: 11, isLeapMonth: false, day: 13 },
    time: { type: 'traditional_hour', branch: 'mao' },
  });
  assert.equal(formatGenealogyDate(lunarPlain), '2021年12月16日卯时');
  assert.equal(formatGenealogyDate(lunarPlain, { style: 'native' }), '二〇二一年冬月十三日卯时');

  const lunarWithGanzhi = finalizeGenealogyDate({
    schemaVersion: 1,
    kind: 'date',
    calendar: 'chinese_lunisolar',
    qualifier: 'exact',
    precision: 'day',
    parts: { year: 2021, month: 11, isLeapMonth: false, day: 13 },
    time: { type: 'traditional_hour', branch: 'mao' },
    originalText: 'ganzhi',
  });
  assert.equal(formatGenealogyDate(lunarWithGanzhi), '2021年12月16日卯时');
  assert.equal(formatGenealogyDate(lunarWithGanzhi, { style: 'native' }), '二〇二一辛丑年冬月十三日卯时');

  console.log('All 19 calendar, quick-parser, combobox & conversion tests PASSED.');
}

test('calendar, quick-parser, combobox & conversion samples', () => {
  runAllTests();
});

test('CalendarDatePointSchema & GenealogyDateSchema enforce discriminated calendar invariants', () => {
  const gregorianWithLeap = CalendarDatePointSchema.safeParse({
    calendar: 'gregorian',
    precision: 'day',
    parts: { year: 2020, month: 4, day: 1, isLeapMonth: true },
  });
  assert.equal(gregorianWithLeap.success, false);

  const sexagenaryMonth = CalendarDatePointSchema.safeParse({
    calendar: 'sexagenary',
    precision: 'month',
    parts: { cycleYear: '甲子', cycleIndex: 0, basis: 'lichun' },
  });
  assert.equal(sexagenaryMonth.success, false);

  const genealogyDateWithGregorianLeap = GenealogyDateSchema.safeParse({
    schemaVersion: 1,
    kind: 'date',
    calendar: 'gregorian',
    qualifier: 'exact',
    precision: 'month',
    parts: { year: 2020, month: 4, isLeapMonth: false },
  });
  assert.equal(genealogyDateWithGregorianLeap.success, false);

  const validSexagenary = GenealogyDateSchema.safeParse({
    schemaVersion: 1,
    kind: 'date',
    calendar: 'sexagenary',
    qualifier: 'exact',
    precision: 'year',
    parts: { cycleYear: '甲子', cycleIndex: 0, basis: 'lichun' },
  });
  assert.equal(validSexagenary.success, true);
});

test('ADR-0080: 1949-10-01 cutoff standard date display & precision rules', () => {
  // 1949-10-01 及之后：无论录入公历还是农历，一律只显示公历，且原始历法不被覆盖
  const lunar1977 = finalizeGenealogyDate({
    schemaVersion: 1,
    kind: 'date',
    calendar: 'chinese_lunisolar',
    qualifier: 'exact',
    precision: 'day',
    parts: { year: 1977, month: 1, isLeapMonth: false, day: 4 },
  });
  assert.equal(lunar1977.kind === 'date' && lunar1977.calendar, 'chinese_lunisolar');
  assert.equal(formatGenealogyDate(lunar1977), '1977年2月21日');

  const lunar1974La = finalizeGenealogyDate({
    schemaVersion: 1,
    kind: 'date',
    calendar: 'chinese_lunisolar',
    qualifier: 'exact',
    precision: 'day',
    parts: { year: 1974, month: 12, isLeapMonth: false, day: 16 },
  });
  assert.equal(formatGenealogyDate(lunar1974La), '1975年1月27日');

  // 1949-10-01 边界：当天公历/农历仅显示公历；前一日（1949-09-30）附括号干支农历
  const boundaryOn = finalizeGenealogyDate({
    schemaVersion: 1,
    kind: 'date',
    calendar: 'chinese_lunisolar',
    qualifier: 'exact',
    precision: 'day',
    parts: { year: 1949, month: 8, isLeapMonth: false, day: 10 },
  });
  assert.equal(formatGenealogyDate(boundaryOn), '1949年10月1日');

  const boundaryBefore = finalizeGenealogyDate({
    schemaVersion: 1,
    kind: 'date',
    calendar: 'chinese_lunisolar',
    qualifier: 'exact',
    precision: 'day',
    parts: { year: 1949, month: 8, isLeapMonth: false, day: 9 },
  });
  assert.equal(formatGenealogyDate(boundaryBefore), '1949年9月30日（己丑年八月初九）');

  const gregBoundaryBefore = finalizeGenealogyDate({
    schemaVersion: 1,
    kind: 'date',
    calendar: 'gregorian',
    qualifier: 'exact',
    precision: 'day',
    parts: { year: 1943, month: 3, day: 15 },
  });
  assert.equal(formatGenealogyDate(gregBoundaryBefore), '1943年3月15日（癸未年二月初十）');

  // 年号（康熙二十八年八月十三）-> 公历主轴 + 括号年号（无尾“日”）
  const kangxi = finalizeGenealogyDate({
    schemaVersion: 1,
    kind: 'date',
    calendar: 'regnal',
    qualifier: 'exact',
    precision: 'day',
    parts: {
      dynastyId: 'qing',
      eraId: 'kangxi',
      eraName: '康熙',
      yearInEra: 28,
      month: 8,
      isLeapMonth: false,
      day: 13,
    },
  });
  assert.equal(kangxi.kind === 'date' && kangxi.calendar, 'regnal');
  assert.equal(formatGenealogyDate(kangxi), '1689年9月25日（康熙二十八年八月十三）');

  // 精度保护：仅年 / 仅年月不虚构月日
  const qianlongYear = finalizeGenealogyDate({
    schemaVersion: 1,
    kind: 'date',
    calendar: 'regnal',
    qualifier: 'exact',
    precision: 'year',
    parts: {
      dynastyId: 'qing',
      eraId: 'qianlong',
      eraName: '乾隆',
      yearInEra: 37,
    },
  });
  assert.equal(formatGenealogyDate(qianlongYear), '1772年（乾隆三十七年）');

  const lunar1943Month = finalizeGenealogyDate({
    schemaVersion: 1,
    kind: 'date',
    calendar: 'chinese_lunisolar',
    qualifier: 'exact',
    precision: 'month',
    parts: { year: 1943, month: 2, isLeapMonth: false },
  });
  assert.equal(formatGenealogyDate(lunar1943Month), '1943年（癸未年二月）');

  // 时辰脱敏：includeTime: false 剥离 clock / traditional_hour
  const withTime = finalizeGenealogyDate({
    schemaVersion: 1,
    kind: 'date',
    calendar: 'gregorian',
    qualifier: 'exact',
    precision: 'day',
    parts: { year: 1943, month: 3, day: 15 },
    time: { type: 'traditional_hour', branch: 'chen' },
  });
  assert.equal(formatGenealogyDate(withTime), '1943年3月15日（癸未年二月初十）辰时');
  assert.equal(formatGenealogyDate(withTime, { includeTime: false }), '1943年3月15日（癸未年二月初十）');
});

test('ADR-0120: three_era band resolution, formatting, and quick-parser round-trip', () => {
  // 三段边界判定
  assert.equal(resolveThreeEraBand(1911, 12, 31), 'imperial');
  assert.equal(resolveThreeEraBand(1912, 1, 1), 'republic');
  assert.equal(resolveThreeEraBand(1949, 9, 30), 'republic');
  assert.equal(resolveThreeEraBand(1949, 10, 1), 'modern');
  assert.equal(resolveThreeEraBand(1950, 5, 12), 'modern');

  // 1. 清及以前：朝代简称 + 帝号 + 年次（公元年份）干支 + 农历月日 + 时辰
  const mingLongqing = finalizeGenealogyDate({
    schemaVersion: 1,
    kind: 'date',
    calendar: 'regnal',
    qualifier: 'exact',
    precision: 'day',
    parts: {
      dynastyId: 'ming',
      eraId: 'longqing',
      eraName: '隆庆',
      yearInEra: 2,
      month: 3,
      isLeapMonth: false,
      day: 22,
    },
    time: { type: 'traditional_hour', branch: 'si' },
  });
  const mingStr = formatGenealogyDate(mingLongqing, { style: 'three_era' });
  assert.equal(mingStr, '明隆庆二年（1568）戊辰三月廿二日巳时');

  // 2. 民国：民国X年（公元年份）干支 + 月日
  const minguo9 = finalizeGenealogyDate({
    schemaVersion: 1,
    kind: 'date',
    calendar: 'regnal',
    qualifier: 'exact',
    precision: 'day',
    parts: {
      dynastyId: 'republic',
      eraId: 'minguo',
      eraName: '民国',
      yearInEra: 9,
      month: 3,
      isLeapMonth: false,
      day: 12,
    },
  });
  const minguoStr = formatGenealogyDate(minguo9, { style: 'three_era' });
  assert.equal(minguoStr, '民国九年（1920）庚申3月12日');

  // 3. 建国后：公元YYYY年（干支）M月D日
  const modern1950 = finalizeGenealogyDate({
    schemaVersion: 1,
    kind: 'date',
    calendar: 'gregorian',
    qualifier: 'exact',
    precision: 'day',
    parts: { year: 1950, month: 5, day: 12 },
  });
  const modernStr = formatGenealogyDate(modern1950, { style: 'three_era' });
  assert.equal(modernStr, '公元1950年（庚寅）5月12日');

  // 4. 三段纪年字符串回写解析（round-trip）
  const parsedMing = parseQuickDateInput(mingStr);
  assert.equal(parsedMing.ok, true);
  assert.equal(parsedMing.ok && parsedMing.value?.kind, 'date');
  assert.equal(parsedMing.ok && formatGenealogyDate(parsedMing.value, { style: 'three_era' }), mingStr);

  const parsedMinguo = parseQuickDateInput(minguoStr);
  assert.equal(parsedMinguo.ok, true);
  assert.equal(parsedMinguo.ok && parsedMinguo.value?.kind, 'date');
  assert.equal(parsedMinguo.ok && formatGenealogyDate(parsedMinguo.value, { style: 'three_era' }), minguoStr);

  const parsedModern = parseQuickDateInput(modernStr);
  assert.equal(parsedModern.ok, true);
  assert.equal(parsedModern.ok && parsedModern.value?.kind, 'date');
  assert.equal(parsedModern.ok && formatGenealogyDate(parsedModern.value, { style: 'three_era' }), modernStr);
});
