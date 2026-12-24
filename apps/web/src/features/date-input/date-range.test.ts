import assert from 'node:assert/strict';
import { test } from 'vitest';
import { coerceGenealogyDateToV2, type GenealogyDate } from '@yunpu/shared';
import {
  buildCalendarDatePointFromSelection,
  deriveInitialPointStep,
  extractPointSelectedFields,
} from './components/datePickerModel';
import { finalizeGenealogyDate, validateGenealogyDate } from './date-core';
import { formatGenealogyDate } from './date-format';
import { parseQuickDateInput } from './dateQuickParser';
import { generateDateSuggestions } from './dateSuggestions';

test('date range: quick parser parses closed gregorian ranges', () => {
  const cases: Array<[string, string, string, string]> = [
    ['2018-2022', '2018', '2022', '2018年-2022年'],
    ['2018.9~2022.6', '2018-09', '2022-06', '2018年9月-2022年6月'],
    ['2018年至2022年', '2018', '2022', '2018年-2022年'],
    ['2018年9月1日至2022年6月30日', '2018-09-01', '2022-06-30', '2018年9月1日-2022年6月30日'],
    ['2018-09 - 2022-06', '2018-09', '2022-06', '2018年9月-2022年6月'],
  ];

  for (const [input, startIso, endIso, expectedDisplay] of cases) {
    const res = parseQuickDateInput(input);
    assert.equal(res.ok, true, `Expected ok for ${input}`);
    if (!res.ok) continue;
    assert.ok(res.value && res.value.kind === 'range', `Expected range for ${input}`);
    assert.equal(res.value.start.calendar, 'gregorian');
    assert.equal(res.value.start.date, startIso);
    assert.ok(res.value.end && res.value.end.calendar === 'gregorian');
    assert.equal(res.value.end.date, endIso);
    assert.equal(formatGenealogyDate(res.value), expectedDisplay);
  }
});

test('date range: quick parser parses open-ended 至今 ranges', () => {
  for (const input of ['2018年至今', '2018年-至今', '2018至今', '2018-至今', '2018~至今']) {
    const res = parseQuickDateInput(input);
    assert.equal(res.ok, true, `Expected ok for ${input}`);
    if (!res.ok) continue;
    assert.ok(res.value && res.value.kind === 'range');
    assert.equal(res.value.start.calendar, 'gregorian');
    assert.equal(res.value.start.date, '2018');
    assert.equal(res.value.end, null);
    assert.equal(formatGenealogyDate(res.value), '2018年-至今');
  }

  const ymRes = parseQuickDateInput('2018.9至今');
  assert.equal(ymRes.ok, true);
  if (ymRes.ok && ymRes.value?.kind === 'range') {
    assert.equal(ymRes.value.start.date, '2018-09');
    assert.equal(ymRes.value.end, null);
    assert.equal(formatGenealogyDate(ymRes.value), '2018年9月-至今');
  }
});

test('date range: rejects reversed range start > end', () => {
  const res = parseQuickDateInput('2022-2018');
  assert.equal(res.ok, false);
  if (!res.ok) {
    assert.match(res.error, /不能晚于/);
  }
});

test('date range: allowRange=false disables range quick parsing and suggestions', () => {
  const res = parseQuickDateInput('2018-2022', { allowRange: false });
  assert.equal(res.ok, false);

  const sugs = generateDateSuggestions('2018年至今', {
    allowRange: false,
    enableOriginal: false,
  });
  assert.equal(sugs.length, 0);
});

test('date range: suggestions surface closed and ongoing ranges first', () => {
  const closedSugs = generateDateSuggestions('2018.9~2022.6');
  assert.ok(closedSugs.length >= 1);
  assert.equal(closedSugs[0]?.value.kind, 'range');
  assert.equal(closedSugs[0]?.primaryLabel, '2018年9月-2022年6月');

  const ongoingSugs = generateDateSuggestions('2018年至今');
  assert.ok(ongoingSugs.length >= 1);
  assert.equal(ongoingSugs[0]?.value.kind, 'range');
  assert.equal(ongoingSugs[0]?.primaryLabel, '2018年-至今');
  assert.equal(ongoingSugs[0]?.metaLabel, '日期范围 · 至今');
});

test('date range: supports mixed calendars and open-ended coercion/validation', () => {
  const start = buildCalendarDatePointFromSelection({
    targetMode: 'gregorian',
    year: 2018,
    month: 9,
    day: null,
  });
  const end = buildCalendarDatePointFromSelection({
    targetMode: 'lunar',
    year: 2022,
    month: 6,
    isLeapMonth: false,
    day: null,
  });
  assert.ok(start && end);
  assert.equal(deriveInitialPointStep(start), 'd');
  assert.deepEqual(extractPointSelectedFields(start), {
    year: 2018,
    month: 9,
    isLeap: false,
    day: null,
  });

  const mixedRange: GenealogyDate = finalizeGenealogyDate({
    schemaVersion: 2,
    kind: 'range',
    start,
    end,
  });
  assert.equal(validateGenealogyDate(mixedRange).valid, true);

  const openRange: GenealogyDate = finalizeGenealogyDate({
    schemaVersion: 2,
    kind: 'range',
    start,
    end: null,
  });
  assert.equal(validateGenealogyDate(openRange).valid, true);
  assert.equal(formatGenealogyDate(openRange), '2018年9月-至今');

  const coerced = coerceGenealogyDateToV2(openRange);
  assert.ok(coerced && coerced.kind === 'range');
  assert.equal(coerced.end, null);
});
