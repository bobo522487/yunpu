import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { PersonDto } from '../api';
import { buildLineageGraphIndex, type IndexRelation } from './lineageGraphIndex';
import { resolvePersonDisplayName } from '../utils/personDisplay';
import {
  diffTreeCollapseState,
  diffTreeDirectoryMoves,
} from '../../../components/common/Tree/treePersistence';
import {
  UNKNOWN_MOTHER_KEY,
  buildAddParentContext,
  buildAddRelativeSubmitPayload,
  buildMotherOptionsForFather,
  getChildRelationSelectOptions,
  initAddRelativeDraft,
  resolveChildRelationValue,
} from './addRelativeForm.ts';

function person(partial: Partial<PersonDto> & Pick<PersonDto, 'id'>): PersonDto {
  return {
    projectId: 'proj-1',
    lineageId: 'chart-1',
    displayName: partial.displayName ?? partial.id,
    sex: 'male',
    surname: null,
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

function spouseRelation(
  fromPersonId: string,
  toPersonId: string,
  id = `r-sp-${fromPersonId}-${toPersonId}`
): IndexRelation {
  return {
    id,
    fromPersonId,
    toPersonId,
    kind: 'spouse',
    isPrimary: false,
    fromRoleLabel: '夫',
    toRoleLabel: '妻',
    sortOrder: 0,
  };
}

function makeIndex(
  persons: PersonDto[],
  relations: IndexRelation[] = []
) {
  return buildLineageGraphIndex({
    persons: persons.map(({ id }) => ({ id })),
    relations,
  });
}

test('resolveChildRelationValue 按类别与性别映射关系称谓', () => {
  assert.equal(resolveChildRelationValue('biological', 'male'), '生子');
  assert.equal(resolveChildRelationValue('biological', 'female'), '生女');
  assert.equal(resolveChildRelationValue('foster', 'male'), '养子');
  assert.equal(resolveChildRelationValue('foster', 'female'), '养女');
  assert.equal(resolveChildRelationValue('step', 'male'), '继子');
  assert.equal(resolveChildRelationValue('step', 'female'), '继女');
  assert.equal(resolveChildRelationValue('adoptive_heir', 'male'), '过继');
  assert.equal(resolveChildRelationValue('adoptive_heir', 'female'), '过继');
});

test('getChildRelationSelectOptions 按性别返回选项文案', () => {
  const male = getChildRelationSelectOptions('male');
  assert.equal(male[0]?.label, '生子');
  assert.equal(male.find((o) => o.value === 'foster')?.label, '养子');

  const female = getChildRelationSelectOptions('female');
  assert.equal(female[0]?.label, '生女');
  assert.equal(female.find((o) => o.value === 'step')?.label, '继女');

  const unknown = getChildRelationSelectOptions('unknown');
  assert.equal(unknown[0]?.label, '生子女');
});

test('resolvePersonFullName 本宗与配偶姓氏规则', () => {
  const p1 = person({ id: 'a', surname: '陈', displayName: '陈伯温' });
  const p2 = person({ id: 'b', displayName: '王氏', sex: 'female' });
  const graphIndex = makeIndex([p1, p2], [spouseRelation('a', 'b')]);

  assert.equal(resolvePersonDisplayName(p1, '陈', graphIndex), '陈伯温');
  assert.equal(resolvePersonDisplayName(p2, '陈', graphIndex), '王氏');
});

test('buildMotherOptionsForFather 保留已有配偶并在末尾提供暂不指定项（不再自动创建不详母亲）', () => {
  const father = person({ id: 'f1', surname: '陈', displayName: '太祖' });
  const noSpouse = buildMotherOptionsForFather(
    father,
    [father],
    '陈',
    makeIndex([father]),
  );
  assert.equal(noSpouse.length, 1);
  assert.equal(noSpouse[0]?.key, UNKNOWN_MOTHER_KEY);
  assert.equal(noSpouse[0]?.id, undefined);
  assert.equal(noSpouse[0]?.isUnspecified, true);

  const knownSpouse = person({
    id: 's1',
    displayName: '李氏',
    sex: 'female',
  });
  const withKnownIndex = makeIndex(
    [father, knownSpouse],
    [spouseRelation('f1', 's1')],
  );
  const withKnown = buildMotherOptionsForFather(
    father,
    [father, knownSpouse],
    '陈',
    withKnownIndex,
  );
  assert.equal(withKnown.length, 2);
  assert.equal(withKnown[0]?.id, 's1');
  assert.equal(withKnown[1]?.key, UNKNOWN_MOTHER_KEY);
  assert.equal(withKnown[1]?.id, undefined);
  assert.equal(withKnown[1]?.isUnspecified, true);

  // Submitting with unspecified mother links only to father and never sets shouldAutoCreateMother
  const submitted = buildAddRelativeSubmitPayload({
    context: { relation: 'child', targetPerson: father },
    surname: '陈',
    givenName: '元英',
    surnamePinyin: 'Chen',
    givenNamePinyin: 'Yuanying',
    gender: 'male',
    status: 'living',
    fatherRelationCategory: 'biological',
    motherRelationCategory: 'biological',
    selectedMotherOption: withKnown[1],
    birthDate: null,
    birthPlace: null,
    deathDate: null,
    deathPlace: null,
    marriageDate: null,
    marriagePlace: null,
  });
  assert.equal(submitted.ok, true);
  if (submitted.ok) {
    assert.equal(submitted.payload.motherId, undefined);
    assert.equal(submitted.payload.shouldAutoCreateMother, false);
    assert.equal(submitted.payload.fatherRelationType, '生子');
    assert.equal(submitted.payload.motherRelationType, undefined);
  }
});

test('initAddRelativeDraft 与 buildAddRelativeSubmitPayload 封装添加亲属规则', () => {
  const father = person({ id: 'f1', surname: '苏', displayName: '苏洵', sex: 'male' });
  const graphIndex = makeIndex([father]);
  const ctx = buildAddParentContext({
    target: father,
    allPersons: [father],
    graphIndex,
  });
  assert.equal(ctx.defaultGender, 'male');

  const draft = initAddRelativeDraft(ctx, [father], '苏', graphIndex);
  assert.equal(draft.surname, '苏');
  assert.equal(draft.status, 'deceased');

  const bad = buildAddRelativeSubmitPayload({
    context: ctx,
    surname: ' ',
    givenName: '',
    surnamePinyin: '',
    givenNamePinyin: '',
    gender: 'male',
    status: 'deceased',
    fatherRelationCategory: 'biological',
    motherRelationCategory: 'biological',
    birthDate: null,
    birthPlace: null,
    deathDate: null,
    deathPlace: null,
    marriageDate: null,
    marriagePlace: null,
  });
  assert.equal(bad.ok, false);

  const ok = buildAddRelativeSubmitPayload({
    context: ctx,
    surname: '苏',
    givenName: '苏序',
    surnamePinyin: 'Su',
    givenNamePinyin: 'Xu',
    gender: 'male',
    status: 'deceased',
    fatherRelationCategory: 'biological',
    motherRelationCategory: 'biological',
    birthDate: null,
    birthPlace: null,
    deathDate: null,
    deathPlace: null,
    marriageDate: null,
    marriagePlace: null,
  });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.payload.name, '序');
    assert.equal(ok.payload.surname, '苏');
  }
});

test('diffTreeCollapseState 与 diffTreeDirectoryMoves 计算目录树折叠与移动差异', () => {
  const nextItems = [
    {
      id: 'folder-1',
      type: 'folder' as const,
      collapsed: true,
      children: [{ id: 'leaf-1', type: 'chart' as const, children: [] }],
    },
    { id: 'leaf-2', type: 'chart' as const, children: [] },
  ];
  const collapse = diffTreeCollapseState(nextItems, { 'folder-1': false });
  assert.equal(collapse.changed, true);
  assert.deepEqual(collapse.nextCollapsed, { 'folder-1': true });

  const moves = diffTreeDirectoryMoves(
    nextItems,
    new Map([['folder-1', { id: 'folder-1', seq: 1 }]]),
    new Map([
      ['leaf-1', { folderId: null, seq: 0, version: 2 }],
      ['leaf-2', { folderId: 'folder-1', seq: 0, version: 3 }],
    ]),
  );
  assert.deepEqual(moves.folderSeqUpdates, [{ id: 'folder-1', seq: 0 }]);
  assert.deepEqual(moves.leafMoveUpdates, [
    { id: 'leaf-1', folderId: 'folder-1', seq: 0, version: 2 },
    { id: 'leaf-2', folderId: null, seq: 1, version: 3 },
  ]);
});
