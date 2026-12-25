import assert from 'node:assert/strict';
import { describe, test } from 'vitest';
import { finalizeGenealogyDate } from '../../date-input';
import type { PersonEventDto } from '../api';
import {
  computeUnifiedAge,
  formatBiographyVitalDate,
  formatBurialLocation,
  formatOrderedSpouseTitle,
  lookupImperialEraByGregorianYear,
} from './biographyChronology';

function makeEvent(
  overrides: Partial<PersonEventDto> & { type: PersonEventDto['type'] },
): PersonEventDto {
  return {
    id: 'ev-1',
    projectId: 'proj-1',
    personId: 'p-1',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    relationId: null,
    subType: null,
    structuredDate: null,
    structuredPlace: null,
    description: null,
    sortOrder: 0,
    ...overrides,
  };
}

describe('biographyChronology (ADR-0120)', () => {
  test('formats pre-1912 imperial era with dynasty, reign, regnal year, gregorian, ganzhi, lunar date and hour', () => {
    const found = lookupImperialEraByGregorianYear(1568);
    assert.ok(found);
    assert.equal(found.era.eraName, '隆庆');
    assert.equal(found.yearInEra, 2);

    const ev = makeEvent({
      type: 'birth',
      structuredDate: finalizeGenealogyDate({
        schemaVersion: 2,
        kind: 'date',
        calendar: 'lunar',
        qualifier: 'exact',
        precision: 'day',
        lunar: {
          year: 1568,
          month: 3,
          isLeapMonth: false,
          day: 22,
        },
        time: { type: 'traditional_hour', branch: 'si' },
      }),
    });

    const formatted = formatBiographyVitalDate(ev, null, 'birth', {
      isLiving: false,
      threeEraOverride: true,
    });
    assert.ok(formatted);
    assert.equal(formatted.phrase, '明隆庆二年（1568）戊辰三月廿二巳时生');
    assert.equal(formatted.missingSuffix, '');
  });

  test('formats 1912–1949-09-30 Republic era with 民国年次, gregorian, and ganzhi', () => {
    const ev = makeEvent({
      type: 'birth',
      structuredDate: finalizeGenealogyDate({
        schemaVersion: 2,
        kind: 'date',
        calendar: 'gregorian',
        qualifier: 'exact',
        precision: 'day',
        date: '1920-03-12',
      }),
    });

    const formatted = formatBiographyVitalDate(ev, null, 'birth', {
      isLiving: false,
      threeEraOverride: true,
    });
    assert.ok(formatted);
    assert.equal(formatted.phrase, '民国九年（1920）庚申正月廿二生');
    assert.equal(formatted.missingSuffix, '');
  });

  test('formats post-1949-10-01 dates in Gregorian with ganzhi and handles missing-level 失考 for deceased only', () => {
    const yearOnlyEv = makeEvent({
      type: 'birth',
      structuredDate: finalizeGenealogyDate({
        schemaVersion: 2,
        kind: 'date',
        calendar: 'gregorian',
        qualifier: 'exact',
        precision: 'year',
        date: '1950',
      }),
    });

    const deceasedYearOnly = formatBiographyVitalDate(yearOnlyEv, null, 'birth', {
      isLiving: false,
      threeEraOverride: true,
    });
    assert.equal(deceasedYearOnly?.phrase, '1950年生');

    const livingYearOnly = formatBiographyVitalDate(yearOnlyEv, null, 'birth', {
      isLiving: true,
      threeEraOverride: true,
    });
    assert.equal(livingYearOnly?.phrase, '1950年生');

    const monthOnlyEv = makeEvent({
      type: 'death',
      structuredDate: finalizeGenealogyDate({
        schemaVersion: 2,
        kind: 'date',
        calendar: 'gregorian',
        qualifier: 'exact',
        precision: 'month',
        date: '2010-08',
      }),
    });
    const deceasedMonthOnly = formatBiographyVitalDate(monthOnlyEv, null, 'death', {
      isLiving: false,
      threeEraOverride: true,
    });
    assert.equal(deceasedMonthOnly?.phrase, '2010年8月殁');

    const fullDayNoTimeEv = makeEvent({
      type: 'birth',
      structuredDate: finalizeGenealogyDate({
        schemaVersion: 2,
        kind: 'date',
        calendar: 'gregorian',
        qualifier: 'exact',
        precision: 'day',
        date: '1950-05-12',
      }),
    });
    const deceasedFullDay = formatBiographyVitalDate(fullDayNoTimeEv, null, 'birth', {
      isLiving: false,
      threeEraOverride: true,
    });
    assert.equal(deceasedFullDay?.phrase, '1950年5月12日生');
    assert.equal(deceasedFullDay?.missingSuffix, '');

    // 带钟点时间时日期与时间之间不留空格
    const clockBirthEv = makeEvent({
      type: 'birth',
      structuredDate: finalizeGenealogyDate({
        schemaVersion: 2,
        kind: 'date',
        calendar: 'gregorian',
        qualifier: 'exact',
        precision: 'day',
        date: '1985-06-18',
        time: { type: 'clock', hour: 14, minute: 30 },
      }),
    });
    const clockBirth = formatBiographyVitalDate(clockBirthEv, null, 'birth', {
      isLiving: false,
      threeEraOverride: true,
    });
    assert.equal(clockBirth?.phrase, '1985年6月18日14时30分生');

    const clockDeathEv = makeEvent({
      type: 'death',
      structuredDate: finalizeGenealogyDate({
        schemaVersion: 2,
        kind: 'date',
        calendar: 'gregorian',
        qualifier: 'exact',
        precision: 'day',
        date: '2026-01-01',
        time: { type: 'clock', hour: 15, minute: 0 },
      }),
    });
    const clockDeath = formatBiographyVitalDate(clockDeathEv, null, 'death', {
      isLiving: false,
      threeEraOverride: true,
    });
    assert.equal(clockDeath?.phrase, '2026年1月1日15时殁');
  });

  test('formats ordered spouse titles for wives (配/继配/三配/四配) and husbands (适/再适/三适/四适)', () => {
    assert.equal(formatOrderedSpouseTitle({ personSex: 'male', index: 0 }), '配');
    assert.equal(formatOrderedSpouseTitle({ personSex: 'male', index: 1 }), '继配');
    assert.equal(formatOrderedSpouseTitle({ personSex: 'male', index: 2 }), '三配');
    assert.equal(formatOrderedSpouseTitle({ personSex: 'male', index: 3 }), '四配');

    assert.equal(formatOrderedSpouseTitle({ personSex: 'female', index: 0 }), '适');
    assert.equal(formatOrderedSpouseTitle({ personSex: 'female', index: 1 }), '再适');
    assert.equal(formatOrderedSpouseTitle({ personSex: 'female', index: 2 }), '三适');
    assert.equal(formatOrderedSpouseTitle({ personSex: 'female', index: 3 }), '四适');

    // Manual custom label takes precedence
    assert.equal(
      formatOrderedSpouseTitle({ personSex: 'male', index: 1, manualLabel: '侧室' }),
      '侧室',
    );
  });

  test('formats burial location from description (说明) and falls back to structuredPlace region (区域)', () => {
    const withDesc = makeEvent({
      type: 'burial',
      structuredPlace: {
        schemaVersion: 1,
        kind: 'structured',
        country: '中国',
        province: '贵州省',
        city: '遵义市',
        district: '桐梓县',
      },
      description: '毛台村后山癸山丁向',
    });
    assert.equal(formatBurialLocation(withDesc), '毛台村后山癸山丁向');

    const regionOnly = makeEvent({
      type: 'burial',
      structuredPlace: {
        schemaVersion: 1,
        kind: 'structured',
        country: '中国',
        province: '贵州省',
        city: '遵义市',
        district: '桐梓县',
      },
      description: null,
    });
    assert.equal(formatBurialLocation(regionOnly), '贵州省遵义市桐梓县');
  });

  test('computes unified age by virtual (虚岁, default) and actual (周岁) conventions', () => {
    const birthEv = makeEvent({
      type: 'birth',
      structuredDate: finalizeGenealogyDate({
        schemaVersion: 2,
        kind: 'date',
        calendar: 'gregorian',
        qualifier: 'exact',
        precision: 'day',
        date: '1943-10-15',
      }),
    });
    const deathEv = makeEvent({
      type: 'death',
      structuredDate: finalizeGenealogyDate({
        schemaVersion: 2,
        kind: 'date',
        calendar: 'gregorian',
        qualifier: 'exact',
        precision: 'day',
        date: '2018-06-01',
      }),
    });

    assert.equal(computeUnifiedAge(birthEv, deathEv, null, null, 'virtual'), 76);
    assert.equal(computeUnifiedAge(birthEv, deathEv, null, null, 'actual'), 74);
    assert.equal(computeUnifiedAge(undefined, undefined, 1943, 2018), 76);
  });
});
