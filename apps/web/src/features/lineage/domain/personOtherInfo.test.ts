import { describe, expect, it } from 'vitest';
import type { PersonAttributeDto } from '../api';
import type { PersonFamilyModel } from './personFamilyModel';
import { buildOtherInfoGroups } from './personOtherInfo';
import type { PersonalEventItem } from '../utils/personEvents';

function makeGregorianYear(year: number) {
  return {
    schemaVersion: 1 as const,
    kind: 'date' as const,
    calendar: 'gregorian' as const,
    precision: 'year' as const,
    qualifier: 'exact' as const,
    parts: { year },
  };
}

describe('buildOtherInfoGroups (ADR-0089)', () => {
  it('严格过滤 birth / death / burial，仅保留非生卒葬个人事件与夫妻事件并按时间排序', () => {
    const personalEvents: PersonalEventItem[] = [
      {
        id: 'ev-birth',
        sourceId: 'ev-birth',
        targetPersonId: 'p1',
        eventType: 'birth',
        title: '出生',
        yearLabel: '1900',
        dateText: '1900年',
        structuredDate: makeGregorianYear(1900),
        structuredPlace: null,
        sortOrder: 0,
      },
      {
        id: 'ev-death',
        sourceId: 'ev-death',
        targetPersonId: 'p1',
        eventType: 'death',
        title: '死亡',
        yearLabel: '1980',
        dateText: '1980年',
        structuredDate: makeGregorianYear(1980),
        structuredPlace: null,
        sortOrder: 1,
      },
      {
        id: 'ev-burial',
        sourceId: 'ev-burial',
        targetPersonId: 'p1',
        eventType: 'burial',
        title: '埋葬',
        yearLabel: '1980',
        dateText: '1980年',
        structuredDate: makeGregorianYear(1980),
        structuredPlace: null,
        sortOrder: 2,
      },
      {
        id: 'ev-edu',
        sourceId: 'ev-edu',
        targetPersonId: 'p1',
        eventType: 'education',
        title: '求学',
        subType: '进士',
        yearLabel: '1922',
        structuredDate: makeGregorianYear(1922),
        structuredPlace: null,
        dateText: '1922年',
        placeText: '桐梓',
        sortOrder: 3,
      },
      {
        id: 'ev-mig',
        sourceId: 'ev-mig',
        targetPersonId: 'p1',
        eventType: 'emigration',
        title: '迁出',
        yearLabel: '1935',
        structuredDate: makeGregorianYear(1935),
        structuredPlace: null,
        dateText: '1935年',
        placeText: '重庆',
        sortOrder: 4,
      },
    ];

    const familyModel = {
      spouses: [
        {
          displayName: '李氏',
          lifecycleEvents: {
            events: [
              {
                id: 'ev-marr',
                type: 'marriage',
                label: '结婚',
                structuredDate: makeGregorianYear(1925),
                dateText: '1925年',
                placeText: '毛台',
                description: '',
                relationId: 'rel-1',
              },
            ],
          },
        },
      ],
    } as unknown as PersonFamilyModel;

    const attributes: PersonAttributeDto[] = [
      {
        id: 'attr-1',
        projectId: 'proj-1',
        personId: 'p1',
        kind: 'occupation',
        label: '职业',
        valuePlain: '私塾先生',
        visibility: 'clan',
        origin: 'asserted',
        validPeriod: null,
        metadata: null,
        sortOrder: 0,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
    ];

    const result = buildOtherInfoGroups({
      aliases: [{ id: 'a1', type: '字', surname: '', name: '子明' }],
      personalEvents,
      familyModel,
      attributes,
      personBirthYear: 1900,
    });

    expect(result.aliases).toHaveLength(1);
    expect(result.aliases[0]?.typeLabel).toBe('字');
    expect(result.aliases[0]?.displayValue).toBe('子明');

    expect(result.events.map((e) => e.id)).toEqual([
      'ev-edu',
      'couple-ev-marr',
      'ev-mig',
    ]);
    expect(result.events[1]?.subLabel).toBe('李氏');
    expect(result.events[1]?.ageLabel).toBe('25岁');

    expect(result.attributes).toHaveLength(1);
    expect(result.attributes[0]?.value).toBe('私塾先生');
    expect(result.totalCount).toBe(5);
  });

  it('三组均为空时 totalCount 为 0', () => {
    const result = buildOtherInfoGroups({
      aliases: [],
      personalEvents: [],
      familyModel: null,
      attributes: [],
    });

    expect(result.aliases).toEqual([]);
    expect(result.events).toEqual([]);
    expect(result.attributes).toEqual([]);
    expect(result.totalCount).toBe(0);
  });
});
