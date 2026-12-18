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
    metadata: null,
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
        schemaVersion: 1,
        kind: 'date',
        calendar: 'regnal',
        qualifier: 'exact',
        precision: 'day',
        parts: {
          eraId: 'ming_longqing',
          eraName: '隆庆',
          yearInEra: 2,
          month: 3,
          isLeapMonth: false,
          day: 22,
        },
        time: { type: 'traditional_hour', branch: 'si' },
      }),
    });

    const formatted = formatBiographyVitalDate(ev, null, 'birth', {
      isLiving: false,
    });
    assert.ok(formatted);
    assert.equal(formatted.phrase, '明隆庆二年（1568）戊辰三月廿二日巳时生');
    assert.equal(formatted.missingSuffix, '');
  });

  test('formats 1912–1949-09-30 Republic era with 民国年次, gregorian, and ganzhi', () => {
    const ev = makeEvent({
      type: 'birth',
      structuredDate: finalizeGenealogyDate({
        schemaVersion: 1,
        kind: 'date',
        calendar: 'gregorian',
        qualifier: 'exact',
        precision: 'day',
        parts: { year: 1920, month: 3, day: 12 },
      }),
    });

    const formatted = formatBiographyVitalDate(ev, null, 'birth', {
      isLiving: false,
    });
    assert.ok(formatted);
    assert.equal(formatted.phrase, '民国九年（1920）庚申3月12日生');
    assert.equal(formatted.missingSuffix, '');
  });

  test('formats post-1949-10-01 dates in Gregorian with ganzhi and handles missing-level 失考 for deceased only', () => {
    const yearOnlyEv = makeEvent({
      type: 'birth',
      structuredDate: finalizeGenealogyDate({
        schemaVersion: 1,
        kind: 'date',
        calendar: 'gregorian',
        qualifier: 'exact',
        precision: 'year',
        parts: { year: 1950 },
      }),
    });

    const deceasedYearOnly = formatBiographyVitalDate(yearOnlyEv, null, 'birth', {
      isLiving: false,
    });
    assert.equal(deceasedYearOnly?.phrase, '公元1950年（庚寅）生，月日时失考');

    const livingYearOnly = formatBiographyVitalDate(yearOnlyEv, null, 'birth', {
      isLiving: true,
    });
    assert.equal(livingYearOnly?.phrase, '公元1950年（庚寅）生');

    const monthOnlyEv = makeEvent({
      type: 'death',
      structuredDate: finalizeGenealogyDate({
        schemaVersion: 1,
        kind: 'date',
        calendar: 'gregorian',
        qualifier: 'exact',
        precision: 'month',
        parts: { year: 2010, month: 8 },
      }),
    });
    const deceasedMonthOnly = formatBiographyVitalDate(monthOnlyEv, null, 'death', {
      isLiving: false,
    });
    assert.equal(deceasedMonthOnly?.phrase, '公元2010年（庚寅）8月殁，日时失考');

    const fullDayNoTimeEv = makeEvent({
      type: 'birth',
      structuredDate: finalizeGenealogyDate({
        schemaVersion: 1,
        kind: 'date',
        calendar: 'gregorian',
        qualifier: 'exact',
        precision: 'day',
        parts: { year: 1950, month: 5, day: 12 },
      }),
    });
    const deceasedFullDay = formatBiographyVitalDate(fullDayNoTimeEv, null, 'birth', {
      isLiving: false,
    });
    assert.equal(deceasedFullDay?.phrase, '公元1950年（庚寅）5月12日生');
    assert.equal(deceasedFullDay?.missingSuffix, '');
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

  test('formats burial location prioritizing structuredPlace.detail (位置) without misreading description (说明)', () => {
    const withPosition = makeEvent({
      type: 'burial',
      structuredPlace: {
        schemaVersion: 1,
        kind: 'structured',
        country: '中国',
        province: '贵州省',
        city: '遵义市',
        district: '桐梓县',
        detail: '毛台村后山癸山丁向',
      },
      description: '后人重修墓碑',
    });
    assert.equal(formatBurialLocation(withPosition), '毛台村后山癸山丁向');

    const phrasePlusOrientation = makeEvent({
      type: 'burial',
      structuredPlace: {
        schemaVersion: 1,
        kind: 'phrase',
        originalText: '毛台老坟山',
        detail: '癸山丁向',
      },
      description: '迁葬说明',
    });
    assert.equal(formatBurialLocation(phrasePlusOrientation), '毛台老坟山癸山丁向');

    const regionOnlyWithNote = makeEvent({
      type: 'burial',
      structuredPlace: {
        schemaVersion: 1,
        kind: 'structured',
        country: '中国',
        province: '贵州省',
        city: '遵义市',
        district: '桐梓县',
      },
      description: '与妻合葬',
    });
    assert.equal(formatBurialLocation(regionOnlyWithNote), '贵州省遵义市桐梓县');
  });

  test('computes unified age by virtual (虚岁, default) and actual (周岁) conventions', () => {
    const birthEv = makeEvent({
      type: 'birth',
      structuredDate: finalizeGenealogyDate({
        schemaVersion: 1,
        kind: 'date',
        calendar: 'gregorian',
        qualifier: 'exact',
        precision: 'day',
        parts: { year: 1943, month: 10, day: 15 },
      }),
    });
    const deathEv = makeEvent({
      type: 'death',
      structuredDate: finalizeGenealogyDate({
        schemaVersion: 1,
        kind: 'date',
        calendar: 'gregorian',
        qualifier: 'exact',
        precision: 'day',
        parts: { year: 2018, month: 6, day: 1 },
      }),
    });

    assert.equal(computeUnifiedAge(birthEv, deathEv, null, null, 'virtual'), 76);
    assert.equal(computeUnifiedAge(birthEv, deathEv, null, null, 'actual'), 74);
    assert.equal(computeUnifiedAge(undefined, undefined, 1943, 2018), 76);
  });
});
