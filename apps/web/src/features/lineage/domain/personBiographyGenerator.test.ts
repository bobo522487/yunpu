import assert from 'node:assert/strict';
import { describe, test } from 'vitest';
import { finalizeGenealogyDate } from '../../date-input';
import type { PersonDto } from '../api';
import { buildLineageGraphIndex } from './lineageGraphIndex';
import {
  BIOGRAPHY_MANUAL_KEY,
  generatePersonBiography,
  isBiographyManuallyEdited,
  withBiographyManualFlag,
} from './personBiographyGenerator';

function makePerson(overrides: Partial<PersonDto> & { id: string; displayName: string }): PersonDto {
  return {
    projectId: 'proj-1',
    lineageId: 'lin-1',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    surname: '陈',
    sex: 'male',
    isLiving: true,
    birthYear: null,
    deathYear: null,
    avatarKey: null,
    avatarAssetId: null,
    generationWord: null,
    biography: null,
    notes: null,
    relationTitle: null,
    extras: null,
    version: 1,
    names: [],
    events: [],
    attributes: [],
    addresses: [],
    ...overrides,
  };
}

describe('personBiographyGenerator', () => {
  test('generates full 7-section biography with 1949-10-01 cutoff, hard-separated spouses, and children', () => {
    const father = makePerson({ id: 'p-father', displayName: '陈德明', isLiving: false });
    const person = makePerson({
      id: 'p-self',
      displayName: '陈贵文',
      isLiving: false,
      names: [
        {
          id: 'n-1',
          projectId: 'proj-1',
          personId: 'p-self',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
          kind: 'courtesy',
          value: '子敬',
          label: '字',
          surname: null,
          romanizedSurname: null,
          romanizedName: null,
          romanizedSuffix: null,
          isPrimary: false,
          sortOrder: 0,
        },
      ],
      events: [
        {
          id: 'ev-birth',
          projectId: 'proj-1',
          personId: 'p-self',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
          relationId: null,
          type: 'birth',
          subType: null,
          structuredDate: finalizeGenealogyDate({
            schemaVersion: 1,
            kind: 'date',
            calendar: 'gregorian',
            qualifier: 'exact',
            precision: 'day',
            parts: { year: 1943, month: 3, day: 15 },
            time: { type: 'traditional_hour', branch: 'chen' },
          }),
          structuredPlace: {
            schemaVersion: 1,
            kind: 'structured',
            country: '中国',
            province: '贵州省',
            city: '遵义市',
            district: '桐梓县',
          },
          description: null,
          metadata: null,
          sortOrder: 0,
        },
        {
          id: 'ev-edu',
          projectId: 'proj-1',
          personId: 'p-self',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
          relationId: null,
          type: 'graduation',
          subType: null,
          structuredDate: finalizeGenealogyDate({
            schemaVersion: 1,
            kind: 'date',
            calendar: 'gregorian',
            qualifier: 'exact',
            precision: 'year',
            parts: { year: 1965 },
          }),
          structuredPlace: null,
          description: '毕业于贵阳师院',
          metadata: null,
          sortOrder: 1,
        },
        {
          id: 'ev-career',
          projectId: 'proj-1',
          personId: 'p-self',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
          relationId: null,
          type: 'career',
          subType: null,
          structuredDate: finalizeGenealogyDate({
            schemaVersion: 1,
            kind: 'date',
            calendar: 'gregorian',
            qualifier: 'exact',
            precision: 'year',
            parts: { year: 1980 },
          }),
          structuredPlace: null,
          description: '任教于桐梓中学',
          metadata: null,
          sortOrder: 2,
        },
        {
          id: 'ev-death',
          projectId: 'proj-1',
          personId: 'p-self',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
          relationId: null,
          type: 'death',
          subType: null,
          structuredDate: finalizeGenealogyDate({
            schemaVersion: 1,
            kind: 'date',
            calendar: 'chinese_lunisolar',
            qualifier: 'exact',
            precision: 'day',
            parts: { year: 2018, month: 4, isLeapMonth: false, day: 18 },
          }),
          structuredPlace: null,
          description: null,
          metadata: null,
          sortOrder: 3,
        },
        {
          id: 'ev-burial',
          projectId: 'proj-1',
          personId: 'p-self',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
          relationId: null,
          type: 'burial',
          subType: null,
          structuredDate: null,
          structuredPlace: {
            schemaVersion: 1,
            kind: 'phrase',
            originalText: '毛台老坟山',
          },
          description: null,
          metadata: null,
          sortOrder: 4,
        },
      ],
    });
    const spouse1 = makePerson({
      id: 'p-sp1',
      surname: '王',
      displayName: '王氏',
      sex: 'female',
      isLiving: false,
      events: [
        {
          id: 'ev-sp1-burial',
          projectId: 'proj-1',
          personId: 'p-sp1',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
          relationId: null,
          type: 'burial',
          subType: null,
          structuredDate: null,
          structuredPlace: {
            schemaVersion: 1,
            kind: 'phrase',
            originalText: '毛台老坟山',
          },
          description: null,
          metadata: null,
          sortOrder: 0,
        },
      ],
    });
    const spouse2 = makePerson({
      id: 'p-sp2',
      surname: '李',
      displayName: '李秀英',
      sex: 'female',
      isLiving: true,
      birthYear: 1952,
    });
    const son1 = makePerson({ id: 'p-s1', displayName: '陈明礼', sex: 'male' });
    const son2 = makePerson({ id: 'p-s2', displayName: '陈明义', sex: 'male' });
    const daughter1 = makePerson({ id: 'p-d1', displayName: '陈明兰', sex: 'female' });

    const allPersons = [father, person, spouse1, spouse2, son1, son2, daughter1];
    const graphIndex = buildLineageGraphIndex({
      persons: allPersons,
      startGeneration: 14,
      projections: [
        { personId: father.id, primaryPath: '0', generation: 0 },
        { personId: person.id, primaryPath: '0.0', generation: 1 },
        { personId: son1.id, primaryPath: '0.0.0', generation: 2 },
        { personId: son2.id, primaryPath: '0.0.1', generation: 2 },
        { personId: daughter1.id, primaryPath: '0.0.2', generation: 2 },
      ],
      relations: [
        {
          id: 'r-1',
          fromPersonId: father.id,
          toPersonId: person.id,
          kind: 'biological_parent',
          isPrimary: true,
          fromRoleLabel: null,
          toRoleLabel: null,
          sortOrder: 0,
        },
        {
          id: 'r-sp1',
          fromPersonId: person.id,
          toPersonId: spouse1.id,
          kind: 'spouse',
          isPrimary: false,
          fromRoleLabel: '夫',
          toRoleLabel: '配',
          sortOrder: 0,
        },
        {
          id: 'r-sp2',
          fromPersonId: person.id,
          toPersonId: spouse2.id,
          kind: 'spouse',
          isPrimary: false,
          fromRoleLabel: '夫',
          toRoleLabel: '继配',
          sortOrder: 1,
        },
        {
          id: 'r-c1',
          fromPersonId: person.id,
          toPersonId: son1.id,
          kind: 'biological_parent',
          isPrimary: true,
          fromRoleLabel: null,
          toRoleLabel: null,
          sortOrder: 0,
        },
        {
          id: 'r-c2',
          fromPersonId: person.id,
          toPersonId: son2.id,
          kind: 'biological_parent',
          isPrimary: true,
          fromRoleLabel: null,
          toRoleLabel: null,
          sortOrder: 1,
        },
        {
          id: 'r-c3',
          fromPersonId: person.id,
          toPersonId: daughter1.id,
          kind: 'biological_parent',
          isPrimary: true,
          fromRoleLabel: null,
          toRoleLabel: null,
          sortOrder: 2,
        },
      ],
    });

    const bio = generatePersonBiography(person, allPersons, graphIndex, {
      clanSurname: '陈',
      referenceYear: 2026,
    });

    // ① 身份头 + ② 出生（去时辰、1949前附干支农历）+ ③ 履历 + ④ 卒葬（1949后纯公历）+ ⑤ 配偶硬句号+与夫合葬 + ⑥ 子嗣
    assert.ok(bio.includes('第十五世 贵文，字子敬，德明之男。'), bio);
    assert.ok(bio.includes('生于1943年3月15日（癸未年二月初十），出生地贵州省遵义市桐梓县。'), bio);
    assert.ok(!bio.includes('辰时'), 'should strip traditional hour for redaction');
    assert.ok(bio.includes('1965年毕业于贵阳师院；1980年任教于桐梓中学。'), bio);
    assert.ok(bio.includes('卒于2018年6月1日，享年75岁，葬毛台老坟山。'), bio);
    assert.ok(bio.includes('配王氏，与夫合葬。继配李秀英，生于1952年。'), bio);
    assert.ok(bio.includes('生二子：明礼、明义；一女：明兰。'), bio);
    assert.ok(!bio.includes('（）'), 'must never emit empty parens');
  });

  test('redacts living minors (<18 years old) to header + birth year only', () => {
    const child = makePerson({
      id: 'p-minor',
      displayName: '陈小安',
      isLiving: true,
      events: [
        {
          id: 'ev-b',
          projectId: 'proj-1',
          personId: 'p-minor',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
          relationId: null,
          type: 'birth',
          subType: null,
          structuredDate: finalizeGenealogyDate({
            schemaVersion: 1,
            kind: 'date',
            calendar: 'gregorian',
            qualifier: 'exact',
            precision: 'day',
            parts: { year: 2015, month: 6, day: 18 },
          }),
          structuredPlace: {
            schemaVersion: 1,
            kind: 'structured',
            country: '中国',
            province: '贵州省',
            city: '贵阳市',
            district: '南明区',
          },
          description: null,
          metadata: null,
          sortOrder: 0,
        },
        {
          id: 'ev-edu',
          projectId: 'proj-1',
          personId: 'p-minor',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
          relationId: null,
          type: 'education',
          subType: null,
          structuredDate: null,
          structuredPlace: null,
          description: '就读于某实验小学',
          metadata: null,
          sortOrder: 1,
        },
      ],
    });
    const graphIndex = buildLineageGraphIndex({
      persons: [child],
      projections: [{ personId: child.id, primaryPath: '0', generation: 0 }],
      relations: [],
    });

    const bio = generatePersonBiography(child, [child], graphIndex, {
      clanSurname: '陈',
      referenceYear: 2026,
    });
    assert.equal(bio, '第一世 小安，开基始祖，生于2015年。');
    assert.ok(!bio.includes('6月18日'));
    assert.ok(!bio.includes('实验小学'));
  });

  test('packs life facts within 80-char whole-fact budget and restores chronological order', () => {
    const person = makePerson({
      id: 'p-budget',
      displayName: '陈建国',
      isLiving: true,
      birthYear: 1960,
      events: [
        {
          id: 'e1',
          projectId: 'proj-1',
          personId: 'p-budget',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
          relationId: null,
          type: 'residence',
          subType: null,
          structuredDate: finalizeGenealogyDate({
            schemaVersion: 1,
            kind: 'date',
            calendar: 'gregorian',
            qualifier: 'exact',
            precision: 'year',
            parts: { year: 1978 },
          }),
          structuredPlace: null,
          description: '迁居贵阳市云岩区并在当地长期工作生活二十余载',
          metadata: null,
          sortOrder: 0,
        },
        {
          id: 'e2',
          projectId: 'proj-1',
          personId: 'p-budget',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
          relationId: null,
          type: 'graduation',
          subType: null,
          structuredDate: finalizeGenealogyDate({
            schemaVersion: 1,
            kind: 'date',
            calendar: 'gregorian',
            qualifier: 'exact',
            precision: 'year',
            parts: { year: 1982 },
          }),
          structuredPlace: null,
          description: '毕业于贵州大学机械工程系并获工学学士学位',
          metadata: null,
          sortOrder: 1,
        },
        {
          id: 'e3',
          projectId: 'proj-1',
          personId: 'p-budget',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
          relationId: null,
          type: 'career',
          subType: null,
          structuredDate: finalizeGenealogyDate({
            schemaVersion: 1,
            kind: 'date',
            calendar: 'gregorian',
            qualifier: 'exact',
            precision: 'year',
            parts: { year: 1995 },
          }),
          structuredPlace: null,
          description: '任贵州省机械设计研究院总工程师并主持多项省部级重点项目',
          metadata: null,
          sortOrder: 2,
        },
      ],
    });
    const graphIndex = buildLineageGraphIndex({
      persons: [person],
      projections: [{ personId: person.id, primaryPath: '0', generation: 0 }],
      relations: [],
    });

    const bio = generatePersonBiography(person, [person], graphIndex, {
      clanSurname: '陈',
      referenceYear: 2026,
    });
    // e2 (25 chars) + e3 (33 chars) + '；' (1 char) = 59 chars <= 80; e1 (27 chars) would exceed 80 so excluded
    assert.ok(bio.includes('1982年毕业于贵州大学机械工程系并获工学学士学位；1995年任贵州省机械设计研究院总工程师并主持多项省部级重点项目。'), bio);
    assert.ok(!bio.includes('迁居贵阳市'), 'low-priority event exceeding 80-char budget must be omitted whole');
  });

  test('handles missing vital info and never auto-infers 无嗣, collapses dataless spouses', () => {
    const ancestor = makePerson({
      id: 'p-anc',
      displayName: '陈兴隆',
      isLiving: false,
    });
    const sp1 = makePerson({ id: 'p-s1', surname: '张', displayName: '张氏', sex: 'female', isLiving: false });
    const sp2 = makePerson({ id: 'p-s2', surname: '刘', displayName: '刘氏', sex: 'female', isLiving: false });
    const all = [ancestor, sp1, sp2];
    const graphIndex = buildLineageGraphIndex({
      persons: all,
      projections: [{ personId: ancestor.id, primaryPath: '0', generation: 0 }],
      relations: [
        {
          id: 'r1',
          fromPersonId: ancestor.id,
          toPersonId: sp1.id,
          kind: 'spouse',
          isPrimary: false,
          fromRoleLabel: '夫',
          toRoleLabel: '配',
          sortOrder: 0,
        },
        {
          id: 'r2',
          fromPersonId: ancestor.id,
          toPersonId: sp2.id,
          kind: 'spouse',
          isPrimary: false,
          fromRoleLabel: '夫',
          toRoleLabel: '继配',
          sortOrder: 1,
        },
      ],
    });

    const bio = generatePersonBiography(ancestor, all, graphIndex, { clanSurname: '陈' });
    assert.equal(bio, '第一世 兴隆，开基始祖。生卒葬不详。配张氏、继配刘氏。');
    assert.ok(!bio.includes('无嗣'));
  });

  test('isBiographyManuallyEdited respects explicit flag and protects legacy non-empty biographies', () => {
    assert.equal(isBiographyManuallyEdited(makePerson({ id: '1', displayName: '甲' })), false);
    assert.equal(
      isBiographyManuallyEdited(
        makePerson({ id: '2', displayName: '乙', biography: '旧版人工传记', extras: null }),
      ),
      true,
    );
    assert.equal(
      isBiographyManuallyEdited(
        makePerson({
          id: '3',
          displayName: '丙',
          biography: '自动生成的行传',
          extras: withBiographyManualFlag(null, false),
        }),
      ),
      false,
    );
    assert.equal(
      isBiographyManuallyEdited(
        makePerson({
          id: '4',
          displayName: '丁',
          biography: '手工修改后的行传',
          extras: { [BIOGRAPHY_MANUAL_KEY]: true },
        }),
      ),
      true,
    );
  });
});
