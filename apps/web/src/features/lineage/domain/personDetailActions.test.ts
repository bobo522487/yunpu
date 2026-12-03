import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { PersonDto } from '../api';
import type { PersonAliasRecord } from '../types';
import {
  aliasTypeToPersonNameKind,
  buildAliasDeleteMutation,
  buildAliasSaveMutation,
  formatPersonAliases,
  getPersonAliasItems,
  personNameKindToAliasType,
} from '../utils/personAliases.ts';
import { formatVitalGenderText } from '../utils/personDisplay.ts';
import {
  buildVitalBirthMutation,
  buildVitalDeathMutation,
  buildVitalNameMutation,
} from './personVitalMutations.ts';

function personDto(partial: Partial<PersonDto> = {}): PersonDto {
  return {
    id: '00000000-0000-7000-8000-000000000001',
    projectId: '00000000-0000-7000-8000-000000000002',
    lineageId: '00000000-0000-7000-8000-000000000003',
    displayName: '陈伯温',
    sex: 'male',
    surname: '陈',
    birthYear: null,
    deathYear: null,
    isLiving: true,
    generationWord: null,
    relationTitle: null,
    biography: null,
    notes: null,
    avatarKey: null,
    version: 1,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...partial,
  };
}

test('formatVitalGenderText 映射性别文案', () => {
  assert.equal(formatVitalGenderText('male'), '男');
  assert.equal(formatVitalGenderText('female'), '女');
  assert.equal(formatVitalGenderText('unknown'), '未知');
});

test('buildAliasSaveMutation / buildAliasDeleteMutation 与 曾用名<->former 及 romanizedSuffix 双向一致', () => {
  assert.equal(aliasTypeToPersonNameKind('曾用名'), 'former');
  assert.equal(personNameKindToAliasType('former', null), '曾用名');

  const created = buildAliasSaveMutation(
    { mode: 'create', initialAlias: { id: 'a1', type: '', surname: '', name: '' } },
    {
      id: 'a1',
      type: '曾用名',
      surname: '陈',
      name: '文正',
      romanizedName: { surname: 'Chen', name: 'Wenzheng', suffix: 'gong' },
    },
  );
  assert.deepEqual(created, {
    names: {
      create: [
        {
          kind: 'former',
          value: '文正',
          label: '曾用名',
          surname: '陈',
          romanizedSurname: 'Chen',
          romanizedName: 'Wenzheng',
          romanizedSuffix: 'gong',
          isPrimary: false,
        },
      ],
    },
  });

  const edited = buildAliasSaveMutation(
    {
      mode: 'edit',
      index: 0,
      initialAlias: { id: 'name-uuid-1', type: '字', surname: '陈', name: '文正' },
    },
    {
      id: 'name-uuid-1',
      type: '号',
      surname: '陈',
      name: '青田',
      romanizedName: { surname: 'Chen', name: 'Qingtian', suffix: 'jushi' },
    },
  );
  assert.deepEqual(edited, {
    names: {
      update: [
        {
          id: 'name-uuid-1',
          kind: 'art',
          value: '青田',
          label: '号',
          surname: '陈',
          romanizedSurname: 'Chen',
          romanizedName: 'Qingtian',
          romanizedSuffix: 'jushi',
        },
      ],
    },
  });

  const hydratedPerson = personDto({
    names: [
      {
        id: 'name-uuid-1',
        projectId: '00000000-0000-7000-8000-000000000002',
        personId: '00000000-0000-7000-8000-000000000001',
        kind: 'former',
        value: '文正',
        surname: '陈',
        romanizedSurname: 'Chen',
        romanizedName: 'Wenzheng',
        romanizedSuffix: 'gong',
        label: null,
        isPrimary: false,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
    ],
  });
  const aliasItems = getPersonAliasItems(hydratedPerson);
  assert.equal(aliasItems[0]?.type, '曾用名');
  assert.equal(aliasItems[0]?.romanizedName?.suffix, 'gong');
  assert.equal(formatPersonAliases(hydratedPerson), '陈文正');

  const del = buildAliasDeleteMutation({
    mode: 'edit',
    index: 0,
    initialAlias: { id: 'name-uuid-1', type: '曾用名', surname: '陈', name: '文正' } satisfies PersonAliasRecord,
  });
  assert.deepEqual(del, { names: { deleteIds: ['name-uuid-1'] } });
});

test('buildVitalNameMutation 校验空姓名并保留或更新 romanizedSuffix', () => {
  const empty = buildVitalNameMutation(
    { names: [] },
    {
      surname: ' ',
      name: '',
      romSurname: '',
      romName: '',
    },
  );
  assert.equal(empty.ok, false);

  const createdPrimary = buildVitalNameMutation(
    { names: [] },
    {
      surname: '苏',
      name: '轼',
      romSurname: 'Su',
      romName: 'Shi',
      existingSuffix: 'gong',
    },
  );
  assert.deepEqual(createdPrimary, {
    ok: true,
    mutation: {
      person: { surname: '苏' },
      names: {
        create: [
          {
            kind: 'formal',
            value: '苏轼',
            surname: '苏',
            romanizedSurname: 'Su',
            romanizedName: 'Shi',
            romanizedSuffix: 'gong',
            isPrimary: true,
          },
        ],
      },
    },
  });

  const updatedPrimary = buildVitalNameMutation(
    {
      names: [
        {
          id: 'pn-1',
          projectId: 'proj-1',
          personId: 'p1',
          kind: 'formal',
          value: '苏轼',
          surname: '苏',
          romanizedSurname: 'Su',
          romanizedName: 'Shi',
          romanizedSuffix: 'old',
          label: null,
          isPrimary: true,
          createdAt: '2026-01-01T00:00:00Z',
          updatedAt: '2026-01-01T00:00:00Z',
        },
      ],
    },
    {
      surname: '苏',
      name: '子瞻',
      romSurname: 'Su',
      romName: 'Zizhan',
      romSuffix: 'xiansheng',
    },
  );
  assert.deepEqual(updatedPrimary, {
    ok: true,
    mutation: {
      person: { surname: '苏' },
      names: {
        update: [
          {
            id: 'pn-1',
            value: '苏子瞻',
            surname: '苏',
            romanizedSurname: 'Su',
            romanizedName: 'Zizhan',
            romanizedSuffix: 'xiansheng',
          },
        ],
      },
    },
  });
});

test('buildVitalBirthMutation 与 buildVitalDeathMutation 保持在世/已故契约', () => {
  assert.deepEqual(
    buildVitalBirthMutation(
      { events: [] },
      {
        structuredDate: null,
        structuredPlace: null,
        summary: '  眉州生  ',
      },
    ),
    {
      events: {
        create: [
          {
            type: 'birth',
            structuredDate: null,
            structuredPlace: null,
            description: '眉州生',
          },
        ],
      },
    },
  );
  assert.deepEqual(
    buildVitalDeathMutation(
      {
        isLiving: false,
        events: [
          {
            id: 'ev-death-1',
            projectId: 'proj-1',
            personId: 'p1',
            relationId: null,
            type: 'death',
            structuredDate: null,
            structuredPlace: null,
            description: null,
            metadata: null,
            sortOrder: 0,
            createdAt: '2026-01-01T00:00:00Z',
            updatedAt: '2026-01-01T00:00:00Z',
          },
        ],
      },
      {
        status: 'living',
        structuredDate: null,
        structuredPlace: null,
      },
    ),
    {
      person: { isLiving: true, deathYear: null },
      events: { deleteIds: ['ev-death-1'] },
    },
  );
  assert.deepEqual(
    buildVitalDeathMutation(
      { isLiving: true, events: [] },
      {
        status: 'deceased',
        structuredDate: {
          schemaVersion: 1,
          kind: 'date',
          calendar: 'gregorian',
          qualifier: 'exact',
          precision: 'year',
          parts: { year: 1101 },
        },
        structuredPlace: null,
      },
    ),
    {
      person: { isLiving: false },
      events: {
        create: [
          {
            type: 'death',
            structuredDate: {
              schemaVersion: 1,
              kind: 'date',
              calendar: 'gregorian',
              qualifier: 'exact',
              precision: 'year',
              parts: { year: 1101 },
            },
            structuredPlace: null,
          },
        ],
      },
    },
  );
});
