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
  buildAttributeCreateMutation,
  buildAttributeDeleteMutation,
  buildAttributeUpdateMutation,
} from '../utils/personAttributes.ts';
import {
  buildBiographySaveMutation,
  buildVitalGenderMutation,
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

test('buildAliasSaveMutation / buildAliasDeleteMutation 与 曾用名<->former 双向一致', () => {
  assert.equal(aliasTypeToPersonNameKind('曾用名'), 'former');
  assert.equal(personNameKindToAliasType('former', null), '曾用名');

  const created = buildAliasSaveMutation(
    { mode: 'create', initialAlias: { id: 'a1', type: '', surname: '', name: '' } },
    {
      id: 'a1',
      type: '曾用名',
      surname: '陈',
      name: '文正',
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
        label: null,
        isPrimary: false,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
    ],
  });
  const aliasItems = getPersonAliasItems(hydratedPerson);
  assert.equal(aliasItems[0]?.type, '曾用名');
  assert.equal(formatPersonAliases(hydratedPerson), '陈文正');

  const del = buildAliasDeleteMutation({
    mode: 'edit',
    index: 0,
    initialAlias: { id: 'name-uuid-1', type: '曾用名', surname: '陈', name: '文正' } satisfies PersonAliasRecord,
  });
  assert.deepEqual(del, { names: { deleteIds: ['name-uuid-1'] } });
});

test('buildVitalNameMutation 校验空姓名并生成主名变更', () => {
  const empty = buildVitalNameMutation(
    { names: [] },
    {
      surname: ' ',
      name: '',
    },
  );
  assert.equal(empty.ok, false);

  const createdPrimary = buildVitalNameMutation(
    { names: [] },
    {
      surname: '苏',
      name: '轼',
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
          },
        ],
      },
    },
  });
});

test('buildVitalGenderMutation 生成规范性别聚合写入', () => {
  assert.deepEqual(buildVitalGenderMutation('female'), {
    person: { sex: 'female' },
  });
  assert.deepEqual(buildVitalGenderMutation('unknown'), {
    person: { sex: 'unknown' },
  });
});

test('buildVitalNameMutation 支持在姓名快捷弹窗中同步提交 sex（#118）', () => {
  const withSex = buildVitalNameMutation(
    { names: [] },
    {
      surname: '林',
      name: '徽因',
      sex: 'female',
    },
  );
  assert.equal(withSex.ok, true);
  if (withSex.ok) {
    assert.deepEqual(withSex.mutation.person, {
      surname: '林',
      sex: 'female',
    });
  }
});

test('buildAttribute*Mutation 构造规范的属性聚合写入', () => {
  assert.deepEqual(
    buildAttributeCreateMutation({
      kind: 'phone',
      value: '13800001111',
    }),
    {
      attributes: {
        create: [{ kind: 'phone', value: '13800001111' }],
      },
    },
  );

  assert.equal(buildAttributeUpdateMutation('attr-1', {}), null);
  assert.deepEqual(
    buildAttributeUpdateMutation('attr-1', {
      label: '工作手机',
      value: '13900009999',
    }),
    {
      attributes: {
        update: [
          {
            id: 'attr-1',
            label: '工作手机',
            value: '13900009999',
          },
        ],
      },
    },
  );

  assert.deepEqual(buildAttributeDeleteMutation('attr-1'), {
    attributes: {
      deleteIds: ['attr-1'],
    },
  });
});

test('buildBiographySaveMutation 正确判定无变化、手工修订与恢复自动传记', () => {
  const autoText = '生于清嘉庆年间，配林氏。';

  // 内容与标记均未变化 -> 返回 null
  assert.equal(
    buildBiographySaveMutation(
      { biography: autoText, biographyManual: false },
      `  ${autoText}  `,
      autoText,
    ),
    null,
  );

  // 手工改写 -> biographyManual: true
  assert.deepEqual(
    buildBiographySaveMutation(
      { biography: autoText, biographyManual: false },
      '耕读传家，享年八十。',
      autoText,
    ),
    {
      person: {
        biography: '耕读传家，享年八十。',
        biographyManual: true,
      },
    },
  );

  // 恢复与自动传记一致 -> biographyManual: false
  assert.deepEqual(
    buildBiographySaveMutation(
      { biography: '耕读传家', biographyManual: true },
      autoText,
      autoText,
    ),
    {
      person: {
        biography: autoText,
        biographyManual: false,
      },
    },
  );

  // 清空传记 -> biography: null, biographyManual: false
  assert.deepEqual(
    buildBiographySaveMutation(
      { biography: '耕读传家', biographyManual: true },
      '   ',
      autoText,
    ),
    {
      person: {
        biography: null,
        biographyManual: false,
      },
    },
  );
});
