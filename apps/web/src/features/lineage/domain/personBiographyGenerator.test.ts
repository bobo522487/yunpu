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
import { getPresetBiographyTemplate } from './biographyTemplate';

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
    ...overrides,
  };
}

describe('personBiographyGenerator', () => {
  test('generates canonical ADR-0120 order: 父 → 名 → 字/号 → 生 → 卒 → 葬 → 配 → 子女 → 特殊情形', () => {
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
            schemaVersion: 2,
            kind: 'date',
            calendar: 'gregorian',
            qualifier: 'exact',
            precision: 'day',
            date: '1943-03-15',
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
            schemaVersion: 2,
            kind: 'date',
            calendar: 'gregorian',
            qualifier: 'exact',
            precision: 'year',
            date: '1965',
          }),
          structuredPlace: null,
          description: '毕业于贵阳师院',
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
            schemaVersion: 2,
            kind: 'date',
            calendar: 'gregorian',
            qualifier: 'exact',
            precision: 'year',
            date: '1980',
          }),
          structuredPlace: null,
          description: '任教于桐梓中学',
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
            schemaVersion: 2,
            kind: 'date',
            calendar: 'lunar',
            qualifier: 'exact',
            precision: 'day',
            date: '2018-06-01',
            lunar: { year: 2018, month: 4, isLeapMonth: false, day: 18 },
          }),
          structuredPlace: null,
          description: null,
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
            kind: 'structured',
            country: '中国',
            province: '贵州省',
            city: '遵义市',
            district: '桐梓县',
          },
          description: '毛台老坟山癸山丁向',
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
            kind: 'structured',
            country: '中国',
            province: '贵州省',
            city: '遵义市',
            district: '桐梓县',
          },
          description: '毛台老坟山癸山丁向',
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

    assert.ok(bio.includes('第十五世 德明之子 贵文，字子敬，'), bio);
    assert.ok(
      bio.includes('1943年3月15日辰时生，出生地贵州省遵义市桐梓县，'),
      bio,
    );
    assert.ok(bio.includes('二〇一八年戊戌四月十八殁，享年76岁，葬毛台老坟山癸山丁向。'), bio);
    assert.ok(bio.includes('配王氏，葬毛台老坟山癸山丁向。继配李秀英，1952年生。'), bio);
    assert.ok(bio.includes('二子明礼、明义，一女明兰。'), bio);
    assert.ok(!bio.includes('生二子'), bio);
    assert.ok(bio.includes('1965年毕业于贵阳师院'), bio);
    assert.ok(bio.includes('1980年任教于桐梓中学'), bio);
    assert.ok(!bio.includes('（）'), 'must never emit empty parens');

    // 验证固定要素主序：父 → 名 → 字 → 生 → 学历/职业/居地 → 卒 → 葬 → 配 → 子女
    const positions = [
      bio.indexOf('德明之子 贵文'),
      bio.indexOf('字子敬'),
      bio.indexOf('1943年3月15日辰时生'),
      bio.indexOf('1965年毕业于贵阳师院'),
      bio.indexOf('二〇一八年戊戌四月十八殁'),
      bio.indexOf('葬毛台老坟山癸山丁向'),
      bio.indexOf('配王氏'),
      bio.indexOf('二子明礼、明义'),
    ];
    for (let i = 1; i < positions.length; i += 1) {
      assert.ok(
        positions[i] > positions[i - 1],
        `expected element ${i} to follow ${i - 1}: ${bio}`,
      );
    }
  });

  test('redacts living minors (<18 years old) to header + birth year only without 失考', () => {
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
            schemaVersion: 2,
            kind: 'date',
            calendar: 'gregorian',
            qualifier: 'exact',
            precision: 'day',
            date: '2015-06-18',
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
    assert.equal(bio, '第一世 开基始祖 小安，2015年生。');
    assert.ok(!bio.includes('6月18日'));
    assert.ok(!bio.includes('实验小学'));
    assert.ok(!bio.includes('失考'));
  });

  test('keeps all life facts in chronological order without 80-char truncation', () => {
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
            schemaVersion: 2,
            kind: 'date',
            calendar: 'gregorian',
            qualifier: 'exact',
            precision: 'year',
            date: '1978',
          }),
          structuredPlace: null,
          description: '迁居贵阳市云岩区并在当地长期工作生活二十余载',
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
            schemaVersion: 2,
            kind: 'date',
            calendar: 'gregorian',
            qualifier: 'exact',
            precision: 'year',
            date: '1982',
          }),
          structuredPlace: null,
          description: '毕业于贵州大学机械工程系并获工学学士学位',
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
            schemaVersion: 2,
            kind: 'date',
            calendar: 'gregorian',
            qualifier: 'exact',
            precision: 'year',
            date: '1995',
          }),
          structuredPlace: null,
          description: '任贵州省机械设计研究院总工程师并主持多项省部级重点项目',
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
    assert.ok(bio.includes('1982年毕业于贵州大学机械工程系并获工学学士学位'), bio);
    assert.ok(bio.includes('1995年任贵州省机械设计研究院总工程师并主持多项省部级重点项目'), bio);
    assert.ok(bio.includes('迁居贵阳市'), 'all life facts must be retained without 80-char truncation');
    assert.ok(
      bio.indexOf('迁居贵阳市') < bio.indexOf('1982年毕业于贵州大学机械工程系并获工学学士学位') &&
        bio.indexOf('1982年毕业于贵州大学机械工程系并获工学学士学位') <
          bio.indexOf('1995年任贵州省机械设计研究院总工程师并主持多项省部级重点项目'),
      bio,
    );
    assert.ok(!bio.includes('失考'), 'living adult must never emit 失考');
  });

  test('marks deceased missing vitals with 失考 matrix, collapses dataless spouses, and emits 三配 / 适·再适·三适', () => {
    const ancestor = makePerson({
      id: 'p-anc',
      displayName: '陈兴隆',
      isLiving: false,
    });
    const sp1 = makePerson({ id: 'p-s1', surname: '张', displayName: '张氏', sex: 'female', isLiving: false });
    const sp2 = makePerson({ id: 'p-s2', surname: '刘', displayName: '刘氏', sex: 'female', isLiving: false });
    const sp3 = makePerson({ id: 'p-s3', surname: '周', displayName: '周氏', sex: 'female', isLiving: false });
    const all = [ancestor, sp1, sp2, sp3];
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
          fromRoleLabel: null,
          toRoleLabel: null,
          sortOrder: 0,
        },
        {
          id: 'r2',
          fromPersonId: ancestor.id,
          toPersonId: sp2.id,
          kind: 'spouse',
          isPrimary: false,
          fromRoleLabel: null,
          toRoleLabel: null,
          sortOrder: 1,
        },
        {
          id: 'r3',
          fromPersonId: ancestor.id,
          toPersonId: sp3.id,
          kind: 'spouse',
          isPrimary: false,
          fromRoleLabel: null,
          toRoleLabel: null,
          sortOrder: 2,
        },
      ],
    });

    const bio = generatePersonBiography(ancestor, all, graphIndex, { clanSurname: '陈' });
    assert.equal(bio, '第一世 开基始祖 兴隆，生卒失考，葬所失考。配张氏、继配刘氏、三配周氏。');
    assert.ok(!bio.includes('无嗣'));

    // 女方成员配三婿：适 / 再适 / 三适；且有生无卒无葬 -> 卒葬失考
    const femaleMember = makePerson({
      id: 'p-f',
      displayName: '陈秀莲',
      sex: 'female',
      isLiving: false,
      birthYear: 1920,
    });
    const h1 = makePerson({ id: 'p-h1', surname: '赵', displayName: '赵明', sex: 'male', isLiving: false });
    const h2 = makePerson({ id: 'p-h2', surname: '钱', displayName: '钱华', sex: 'male', isLiving: false });
    const h3 = makePerson({ id: 'p-h3', surname: '孙', displayName: '孙强', sex: 'male', isLiving: false });
    const fAll = [femaleMember, h1, h2, h3];
    const fGraph = buildLineageGraphIndex({
      persons: fAll,
      projections: [{ personId: femaleMember.id, primaryPath: '0', generation: 0 }],
      relations: [
        { id: 'rf1', fromPersonId: femaleMember.id, toPersonId: h1.id, kind: 'spouse', isPrimary: false, fromRoleLabel: null, toRoleLabel: null, sortOrder: 0 },
        { id: 'rf2', fromPersonId: femaleMember.id, toPersonId: h2.id, kind: 'spouse', isPrimary: false, fromRoleLabel: null, toRoleLabel: null, sortOrder: 1 },
        { id: 'rf3', fromPersonId: femaleMember.id, toPersonId: h3.id, kind: 'spouse', isPrimary: false, fromRoleLabel: null, toRoleLabel: null, sortOrder: 2 },
      ],
    });
    const fBio = generatePersonBiography(femaleMember, fAll, fGraph, { clanSurname: '陈' });
    assert.ok(fBio.includes('1920年生，卒葬失考。'), fBio);
    assert.ok(!fBio.includes('月日时失考'), fBio);
    assert.ok(fBio.includes('适赵明、再适钱华、三适孙强。'), fBio);
  });

  test('cremation and reburial events suppress 葬所失考 in default biography generation', () => {
    const cremated = makePerson({
      id: 'p-cremated',
      displayName: '陈明义',
      sex: 'male',
      isLiving: false,
      birthYear: 1930,
      deathYear: 2010,
      events: [
        {
          id: 'ev-c1',
          projectId: 'proj-1',
          personId: 'p-cremated',
          relationId: null,
          type: 'cremation',
          subType: null,
          structuredDate: null,
          structuredPlace: null,
          place: '县殡仪馆',
          description: null,
          sortOrder: 0,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
    });
    const reburied = makePerson({
      id: 'p-reburied',
      displayName: '陈明信',
      sex: 'male',
      isLiving: false,
      birthYear: 1925,
      deathYear: 1998,
      events: [
        {
          id: 'ev-r1',
          projectId: 'proj-1',
          personId: 'p-reburied',
          relationId: null,
          type: 'reburial',
          subType: null,
          structuredDate: null,
          structuredPlace: null,
          place: '新陵园',
          description: null,
          sortOrder: 0,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
    });
    const g = buildLineageGraphIndex({ persons: [cremated, reburied], relations: [] });
    const cBio = generatePersonBiography(cremated, [cremated, reburied], g, { clanSurname: '陈' });
    const rBio = generatePersonBiography(reburied, [cremated, reburied], g, { clanSurname: '陈' });
    assert.ok(cBio.includes('火葬于县殡仪馆'), cBio);
    assert.ok(!cBio.includes('葬所失考'), cBio);
    assert.ok(rBio.includes('迁葬于新陵园'), rBio);
    assert.ok(!rBio.includes('葬所失考'), rBio);

    // 非模板兜底路径同样遵守 biographyPunctuation: 'none'
    const noneBio = generatePersonBiography(cremated, [cremated, reburied], g, {
      clanSurname: '陈',
      format: { biographyPunctuation: 'none' },
    });
    assert.ok(!noneBio.includes('，'), noneBio);
    assert.ok(!noneBio.includes('。'), noneBio);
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
          biography: '自动生成的传记',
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
          biography: '手工修改后的传记',
          extras: { [BIOGRAPHY_MANUAL_KEY]: true },
        }),
      ),
      true,
    );
  });

  test('renders living adult birth time, place, attributes, full >80-char life events, and omits header identity in book table mode', () => {
    const father = makePerson({
      id: 'p-dz',
      surname: '陈',
      displayName: '陈德钟',
      isLiving: false,
    });
    const longServiceDesc =
      '参军，服役于中共陆军49师通信营通信连，历任电话员、班长、文书、代理通信营书记等职务，服役期间1963年12月至1970年并荣立集体三等功及多次通令嘉奖记录';
    const xingshu = makePerson({
      id: 'p-xs',
      surname: '陈',
      displayName: '陈兴恕',
      isLiving: true,
      birthYear: 1943,
      names: [
        {
          id: 'n-xs-common',
          projectId: 'proj-1',
          personId: 'p-xs',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
          kind: 'common',
          value: '新树',
          label: '常用名',
          surname: null,
          isPrimary: false,
          sortOrder: 0,
        },
      ],
      attributes: [],
      events: [
        {
          id: 'ev-xs-edu',
          projectId: 'proj-1',
          personId: 'p-xs',
          relationId: null,
          type: 'education',
          subType: null,
          structuredDate: null,
          structuredPlace: null,
          description: '高中',
          sortOrder: 0,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
        {
          id: 'ev-xs-career',
          projectId: 'proj-1',
          personId: 'p-xs',
          relationId: null,
          type: 'career',
          subType: null,
          structuredDate: null,
          structuredPlace: null,
          description: '贵州移动公司 退休',
          sortOrder: 0,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
        {
          id: 'ev-xs-birth',
          projectId: 'proj-1',
          personId: 'p-xs',
          relationId: null,
          type: 'birth',
          subType: null,
          structuredDate: finalizeGenealogyDate({
            schemaVersion: 2,
            kind: 'date',
            calendar: 'lunar',
            qualifier: 'exact',
            precision: 'day',
            date: '1943-03-15',
            lunar: { year: 1943, month: 2, day: 10, isLeapMonth: false },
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
          description: '东里七甲大岩村九坝沟祖传老宅',
          sortOrder: 0,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
        {
          id: 'ev-xs-mil',
          projectId: 'proj-1',
          personId: 'p-xs',
          relationId: null,
          type: 'military_service',
          subType: null,
          structuredDate: finalizeGenealogyDate({
            schemaVersion: 2,
            kind: 'date',
            calendar: 'gregorian',
            qualifier: 'exact',
            precision: 'month',
            date: '1963-12',
          }),
          structuredPlace: null,
          description: longServiceDesc,
          sortOrder: 1,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
    });
    const all = [father, xingshu];
    const graphIndex = buildLineageGraphIndex({
      persons: all,
      startGeneration: 14,
      projections: [
        { personId: father.id, primaryPath: '0', generation: 0 },
        { personId: xingshu.id, primaryPath: '0.1', generation: 1 },
      ],
      relations: [
        {
          id: 'rel-xs',
          fromPersonId: father.id,
          toPersonId: xingshu.id,
          kind: 'biological_parent',
          isPrimary: true,
          fromRoleLabel: '父',
          toRoleLabel: '长子',
          sortOrder: 0,
        },
      ],
    });

    const tpl = getPresetBiographyTemplate('classical');
    const bookBio = generatePersonBiography(xingshu, all, graphIndex, {
      clanSurname: '陈',
      referenceYear: 2026,
      format: {
        template: tpl,
        lineageStyle: 'modern_double',
        omitHeaderIdentity: true,
      },
    });
    assert.ok(bookBio.startsWith('德钟之子，又名新树'), bookBio);
    assert.ok(!bookBio.includes('第十五世'), bookBio);
    assert.ok(!bookBio.includes('兴恕'), bookBio);
    assert.ok(bookBio.includes('民国三十二年（1943）癸未二月初十辰时生'), bookBio);
    assert.ok(bookBio.includes('生于贵州省遵义市桐梓县东里七甲大岩村九坝沟祖传老宅'), bookBio);
    assert.ok(bookBio.includes('高中'), bookBio);
    assert.ok(bookBio.includes('贵州移动公司 退休'), bookBio);
    assert.ok(bookBio.includes(longServiceDesc), bookBio);
    assert.ok(!bookBio.includes('失考'), bookBio);

    // 在世成年人取消「含时辰」时剥离辰时但保留二月初十
    const noTimeTpl = getPresetBiographyTemplate('classical');
    const noTimeItems = noTimeTpl.maleMember.map((item) =>
      item.key === 'birth_date'
        ? { ...item, format: { ...item.format, includeTime: false } }
        : item,
    );
    noTimeTpl.member = noTimeItems;
    noTimeTpl.maleMember = noTimeItems;
    const noTimeBio = generatePersonBiography(xingshu, all, graphIndex, {
      clanSurname: '陈',
      referenceYear: 2026,
      format: {
        template: noTimeTpl,
        lineageStyle: 'modern_double',
        omitHeaderIdentity: true,
      },
    });
    assert.ok(noTimeBio.includes('民国三十二年（1943）癸未二月初十生'), noTimeBio);
    assert.ok(!noTimeBio.includes('辰时'), noTimeBio);
  });
});
