import assert from 'node:assert/strict';
import { test } from 'vitest';
import { PERSON_EVENT_TYPES, type PersonEventType } from '@yunpu/shared';
import type { TreeItem } from '../../components/common/Tree/types';
import {
  collectTreeNodesByType,
  duplicateTreeNode,
  findFirstTreeNodeByType,
  findTreeNode,
  insertTreeNode,
  removeTreeNode,
} from '../../lib/treeOps';
import { parseQuickDateInput } from '../date-input';
import { parsePlaceText } from '../place-input';
import { createSeedLineageDataForChart } from './__fixtures__/lineageData';
import type { PersonDto, PersonEventDto, PersonNameDto } from './api';
import {
  buildLineageGraphIndex,
  getChildren,
  getParents,
  getSpouses,
  type IndexRelation,
} from './domain/lineageGraphIndex';
import { createLineageReadModel } from './domain/lineageReadModel';
import {
  aliasTypeToPersonNameKind,
  buildAliasSaveMutation,
  formatPersonAliases,
  getPersonAliasItems,
} from './utils/personAliases';
import {
  getPersonDateDisplay,
  getPersonPlaceDisplay,
  getPersonPrimaryTitle,
  resolvePersonRelationshipHeader,
} from './utils/personDisplay';
import {
  buildEventDeleteMutation,
  buildEventSaveMutation,
  buildPersonalEvents,
} from './utils/personEvents';
import { computeLineageStats } from './utils/lineageStats';

const VALID_UNIFIED_EVENT_TYPES = new Set<PersonEventType>(PERSON_EVENT_TYPES);
const TS = '2026-01-01T00:00:00Z';

function makePerson(
  partial: Partial<PersonDto> & Pick<PersonDto, 'id' | 'displayName'>,
): PersonDto {
  return {
    projectId: 'proj-1',
    lineageId: 'chart-1',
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
    createdAt: TS,
    updatedAt: TS,
    ...partial,
  };
}

function makeName(
  partial: Partial<PersonNameDto> & Pick<PersonNameDto, 'id' | 'personId' | 'kind' | 'value'>,
): PersonNameDto {
  return {
    projectId: 'proj-1',
    surname: null,
    romanizedSurname: null,
    romanizedName: null,
    romanizedSuffix: null,
    label: null,
    isPrimary: false,
    createdAt: TS,
    updatedAt: TS,
    ...partial,
  };
}

function makeEvent(
  partial: Partial<PersonEventDto> & Pick<PersonEventDto, 'id' | 'personId' | 'type'>,
): PersonEventDto {
  return {
    projectId: 'proj-1',
    relationId: null,
    structuredDate: null,
    structuredPlace: null,
    description: null,
    metadata: null,
    sortOrder: 0,
    createdAt: TS,
    updatedAt: TS,
    ...partial,
  };
}

function relation(
  id: string,
  from: string,
  to: string,
  kind: IndexRelation['kind'],
  isPrimary: boolean,
  fromRoleLabel: string,
  toRoleLabel: string,
  sortOrder = 0
): IndexRelation {
  return {
    id,
    fromPersonId: from,
    toPersonId: to,
    kind,
    isPrimary,
    fromRoleLabel,
    toRoleLabel,
    sortOrder,
  };
}

function assertNoShadowKeys(person: PersonDto) {
  const obj = person as unknown as Record<string, unknown>;
  const forbiddenTopKeys = [
    'givenName',
    'birthInfo',
    'deathInfo',
    'romanizedSurname',
    'romanizedName',
    'romanizedSuffix',
    'siblingOrder',
    'avatarOriginalUrl',
    'avatarPhotos',
    'avatarCropRect',
    'fatherId',
    'motherId',
    'spouseOfId',
    'relationType',
    'fatherRelationType',
    'motherRelationType',
    'spouses',
    'courtesyName',
    'rank',
    'fatherName',
    'motherName',
    'spouseRelationLabel',
    'birthDate',
    'deathDate',
    'burialPlace',
    'age',
    'officialTitle',
    'biographyPage',
    'career',
    'aliasItems',
    'aliases',
  ];
  for (const key of forbiddenTopKeys) {
    assert.equal(key in obj, false, `Unexpected legacy key "${key}" on ${person.id}`);
  }
  if (person.events) {
    const forbiddenEventKeys = [
      'customTypeLabel',
      'organization',
      'position',
      'educationLevel',
      'deathCause',
      'relatedPersonId',
      'relatedPersonName',
      'date',
      'place',
    ];
    for (const ev of person.events) {
      assert.ok(
        VALID_UNIFIED_EVENT_TYPES.has(ev.type),
        `Invalid unified event type "${String(ev.type)}" on ${person.id}`
      );
      const evObj = ev as unknown as Record<string, unknown>;
      for (const ek of forbiddenEventKeys) {
        assert.equal(
          ek in evObj,
          false,
          `Unexpected legacy event key "${ek}" on ${person.id}#${ev.id}`
        );
      }
    }
  }
}

function runLineageSsotTests() {
  // 1. Canonical SSOT fixtures
  const date1900 = parseQuickDateInput('1900-05-12');
  const date1978 = parseQuickDateInput('1978-11-03');
  const date1902 = parseQuickDateInput('1902-03-01');
  const deanPlace = parsePlaceText('江西省/九江市/德安县');

  const anc = makePerson({
    id: 'anc-1',
    displayName: '陈伯康',
    surname: '陈',
    sex: 'male',
    isLiving: false,
    birthYear: 1900,
    deathYear: 1978,
    names: [
      makeName({ id: 'pn-anc', personId: 'anc-1', kind: 'formal', value: '陈伯康', surname: '陈', isPrimary: true }),
      makeName({ id: 'al-z', personId: 'anc-1', kind: 'courtesy', value: '子安', label: '字' }),
      makeName({ id: 'al-h', personId: 'anc-1', kind: 'art', value: '竹溪', label: '号' }),
    ],
    events: [
      makeEvent({ id: 'ev-b-1', personId: 'anc-1', type: 'birth', structuredDate: date1900.ok ? date1900.value : null }),
      makeEvent({ id: 'ev-d-1', personId: 'anc-1', type: 'death', structuredDate: date1978.ok ? date1978.value : null }),
      makeEvent({ id: 'ev-bu-1', personId: 'anc-1', type: 'burial', structuredPlace: deanPlace }),
      makeEvent({ id: 'ev-title-1', personId: 'anc-1', type: 'career', description: '乡贤' }),
    ],
  });

  const promotedSpouse = makePerson({
    id: 'spouse-1',
    displayName: '王氏',
    surname: '王',
    sex: 'female',
    isLiving: false,
    birthYear: 1902,
    notes: '太原王氏',
    events: [
      makeEvent({ id: 'ev-b-sp', personId: 'spouse-1', type: 'birth', structuredDate: date1902.ok ? date1902.value : null }),
      makeEvent({ id: 'ev-bu-sp', personId: 'spouse-1', type: 'burial', structuredPlace: deanPlace }),
    ],
  });

  const child = makePerson({
    id: 'child-1',
    displayName: '陈仲文',
    surname: '陈',
    sex: 'male',
    isLiving: true,
  });

  const basePersons: PersonDto[] = [anc, promotedSpouse, child];
  for (const p of basePersons) {
    assertNoShadowKeys(p);
  }
  const baseIndex = buildLineageGraphIndex({
    persons: basePersons.map(({ id }) => ({ id })),
    projections: [
      { personId: anc.id, primaryPath: '0', generation: 0 },
      { personId: child.id, primaryPath: '0.0', generation: 1 },
    ],
    relations: [
      relation('rel-anc-spouse', anc.id, promotedSpouse.id, 'spouse', false, '夫', '妻'),
      relation('rel-anc-child', anc.id, child.id, 'biological_parent', true, '父', '子'),
      relation('rel-spouse-child', promotedSpouse.id, child.id, 'biological_parent', false, '母', '子'),
    ],
  });
  assert.equal(getPersonPrimaryTitle(anc), '乡贤');
  assert.equal(getPersonDateDisplay(anc, 'birth'), '1900年5月12日');
  assert.equal(getPersonPlaceDisplay(anc, 'burial'), '江西省九江市德安县');
  assert.equal(
    getParentsForAssert(baseIndex, child.id).some(
      (edge) => edge.parentId === promotedSpouse.id
    ),
    true
  );

  // 2. Unified event mutation & timeline building
  const testPerson = makePerson({
    id: 'u-1',
    lineageId: 'c-1',
    displayName: '测试人物',
    isLiving: true,
  });
  const parsed2022 = parseQuickDateInput('2022');
  const date2022 = parsed2022.ok ? parsed2022.value : null;
  const placeBj = parsePlaceText('北京市');

  const careerPayload = {
    type: 'career' as const,
    structuredDate: date2022,
    structuredPlace: placeBj,
    description: '翰林院编修',
  };
  const createMutation = buildEventSaveMutation(testPerson, careerPayload, {
    mode: 'create',
    targetPersonId: testPerson.id,
    initialEvent: careerPayload,
  });
  const createdSpec = createMutation.events?.create?.[0];
  assert.ok(createdSpec);
  const withCareer: PersonDto = {
    ...testPerson,
    events: [
      makeEvent({
        id: 'ev-career-1',
        personId: testPerson.id,
        type: createdSpec.type,
        structuredDate: createdSpec.structuredDate ?? null,
        structuredPlace: createdSpec.structuredPlace ?? null,
        description: createdSpec.description ?? null,
      }),
    ],
  };
  assertNoShadowKeys(withCareer);
  assert.equal(withCareer.events?.length, 1);
  assert.equal(withCareer.events?.[0]?.type, 'career');
  assert.equal(withCareer.events?.[0]?.description, '翰林院编修');

  const timeline = buildPersonalEvents(withCareer);
  assert.ok(timeline.some((ev) => ev.eventType === 'career' && ev.title === '职业'));

  const careerTimelineItem = timeline.find((ev) => ev.eventType === 'career')!;
  const deleteMutation = buildEventDeleteMutation(withCareer, {
    mode: 'edit',
    sourceKind: 'custom_event',
    sourceId: careerTimelineItem.sourceId,
    targetPersonId: withCareer.id,
    initialEvent: {
      type: careerTimelineItem.eventType,
      structuredDate: careerTimelineItem.structuredDate ?? null,
      structuredPlace: careerTimelineItem.structuredPlace ?? null,
      description: careerTimelineItem.description ?? '',
    },
  });
  assert.deepEqual(deleteMutation, { events: { deleteIds: ['ev-career-1'] } });

  // 3. O(N) Graph index, rank derivation & independent spouse statistics
  const childWife = makePerson({
    id: 'child-1-wife',
    displayName: '李氏',
    surname: '李',
    sex: 'female',
  });
  const child2 = makePerson({
    id: 'child-2',
    displayName: '陈季芳',
    surname: '陈',
    sex: 'female',
  });
  const child2Husband = makePerson({
    id: 'child-2-husband',
    displayName: '张明',
    surname: '张',
    sex: 'male',
  });

  const graphPersons: PersonDto[] = [
    ...basePersons,
    childWife,
    child2,
    child2Husband,
  ];
  const index = buildLineageGraphIndex({
    persons: graphPersons.map(({ id }) => ({ id })),
    projections: [
      { personId: anc.id, primaryPath: '0', generation: 0 },
      { personId: child.id, primaryPath: '0.0', generation: 1 },
      { personId: child2.id, primaryPath: '0.1', generation: 1 },
    ],
    relations: [
      relation('rel-anc-spouse', anc.id, promotedSpouse.id, 'spouse', false, '夫', '妻'),
      relation('rel-anc-child-1', anc.id, child.id, 'biological_parent', true, '父', '子', 0),
      relation('rel-spouse-child-1', promotedSpouse.id, child.id, 'biological_parent', false, '母', '子', 0),
      relation('rel-child-wife', child.id, childWife.id, 'spouse', false, '夫', '妻'),
      relation('rel-anc-child-2', anc.id, child2.id, 'biological_parent', true, '父', '女', 1),
      relation('rel-child2-husband', child2.id, child2Husband.id, 'spouse', false, '妻', '夫'),
    ],
  });
  assert.equal(index.personById.has('anc-1'), true);
  assert.equal(getChildren(index, 'anc-1').length, 2);
  assert.equal(getSpouses(index, 'anc-1').length, 1);

  assert.equal(createLineageReadModel(graphPersons, index).getSpouses(anc.id).length, 1);
  assert.equal(createLineageReadModel(graphPersons, index).getSpouseOrderIndex(promotedSpouse.id), 1);
  assert.equal(createLineageReadModel(graphPersons, index).getRankLabel(promotedSpouse.id), '');
  assert.equal(
    resolvePersonRelationshipHeader(promotedSpouse, graphPersons, index),
    '第 1 世 · 妻子'
  );
  assert.equal(createLineageReadModel(graphPersons, index).getRankLabel(child.id), '之男');
  assert.equal(createLineageReadModel(graphPersons, index).getRankLabel(child2.id), '之女');

  // 3b. Chronological child rank computation (长子 / 次子 derived from birth dates)
  const birth1988 = parseQuickDateInput('1988-03-10');
  const birth1992 = parseQuickDateInput('1992-05-01');
  const sonLater = makePerson({
    id: 'son-1992',
    lineageId: 'c-rank',
    displayName: '次子测试',
    birthYear: 1992,
    events: [makeEvent({ id: 'ev-b-1992', personId: 'son-1992', type: 'birth', structuredDate: birth1992.ok ? birth1992.value : null })],
  });
  const sonOlder = makePerson({
    id: 'son-1988',
    lineageId: 'c-rank',
    displayName: '长子测试',
    birthYear: 1988,
    events: [makeEvent({ id: 'ev-b-1988', personId: 'son-1988', type: 'birth', structuredDate: birth1988.ok ? birth1988.value : null })],
  });
  const rankTestPersons: PersonDto[] = [anc, sonLater, sonOlder];
  const rankIndex = buildLineageGraphIndex({
    persons: rankTestPersons.map(({ id }) => ({ id })),
    projections: [
      { personId: anc.id, primaryPath: '0', generation: 0 },
      { personId: sonLater.id, primaryPath: '0.0', generation: 1 },
      { personId: sonOlder.id, primaryPath: '0.1', generation: 1 },
    ],
    relations: [
      relation('rel-rank-later', anc.id, sonLater.id, 'biological_parent', true, '父', '子', 0),
      relation('rel-rank-older', anc.id, sonOlder.id, 'biological_parent', true, '父', '子', 1),
    ],
  });
  const orderedKids = createLineageReadModel(rankTestPersons, rankIndex).getChildren(anc.id);
  assert.equal(orderedKids[0]?.id, 'son-1988');
  assert.equal(orderedKids[1]?.id, 'son-1992');
  assert.equal(createLineageReadModel(rankTestPersons, rankIndex).getRankLabel(sonOlder.id), '长子');
  assert.equal(createLineageReadModel(rankTestPersons, rankIndex).getRankLabel(sonLater.id), '次子');

  const stats = computeLineageStats(graphPersons, 1, index);
  assert.equal(stats.totalPersons, 6);
  assert.equal(stats.maleCount, 2);
  assert.equal(stats.femaleCount, 1);
  assert.equal(stats.maleLivingMarried, 1);
  assert.equal(stats.femaleLivingMarried, 1);
  assert.equal(stats.daughterInLawCount, 2);
  assert.equal(stats.daughterInLawLiving, 1);
  assert.equal(stats.daughterInLawDeceased, 1);
  assert.equal(stats.sonInLawCount, 1);
  assert.equal(stats.sonInLawLiving, 1);

  // 4. Built-in seed data must strictly conform to SSOT with no legacy keys
  for (const chartId of ['lineage-royal-1', 'lineage-other-1', 'custom-chart']) {
    const seed = createSeedLineageDataForChart(chartId, '测试世系', '刘');
    assert.ok(seed.persons.length > 0);
    for (const p of seed.persons) {
      assertNoShadowKeys(p);
    }
    assert.equal(seed.graphIndex.personById.size, seed.persons.length);
  }

  // 5. Structured aliases via PersonNameDto ('曾用名' <-> 'former' & romanizedSuffix)
  const legacyAliasItems = getPersonAliasItems(anc);
  assert.equal(legacyAliasItems.length, 2);
  assert.equal(legacyAliasItems[0]?.type, '字');
  assert.equal(legacyAliasItems[0]?.name, '子安');
  assert.equal(legacyAliasItems[1]?.type, '号');
  assert.equal(legacyAliasItems[1]?.name, '竹溪');
  assert.equal(formatPersonAliases(anc), '字子安、号竹溪');

  assert.equal(aliasTypeToPersonNameKind('曾用名'), 'former');
  const aliasMutation = buildAliasSaveMutation(
    { mode: 'create', initialAlias: { id: 'al-2', type: '曾用名', name: '' } },
    {
      id: 'al-2',
      type: '曾用名',
      surname: '陈',
      name: '明远',
      romanizedName: { surname: 'Chen', name: 'Mingyuan', suffix: 'gong' },
    },
  );
  assert.equal(aliasMutation.names?.create?.[0]?.kind, 'former');
  assert.equal(aliasMutation.names?.create?.[0]?.romanizedSuffix, 'gong');

  // 6. Generic treeOps utilities
  const sampleTree: TreeItem[] = [
    {
      id: 'folder-1',
      type: 'folder',
      collapsed: true,
      children: [
        { id: 'chart-a', type: 'chart', children: [], data: { name: '宗图甲' } },
      ],
      data: { name: '卷一' },
    },
  ];
  assert.equal(findTreeNode(sampleTree, 'chart-a')?.data?.name, '宗图甲');
  assert.equal(findFirstTreeNodeByType(sampleTree, 'chart')?.id, 'chart-a');
  assert.equal(collectTreeNodesByType(sampleTree, 'chart').length, 1);

  const inserted = insertTreeNode(
    sampleTree,
    { id: 'chart-b', type: 'chart', children: [], data: { name: '宗图乙' } },
    'folder-1'
  );
  assert.equal(inserted[0].collapsed, false);
  assert.equal(collectTreeNodesByType(inserted, 'chart').length, 2);

  const clonedIds: Array<[string, string]> = [];
  const duplicated = duplicateTreeNode(inserted, 'chart-a', (src, dst) => {
    clonedIds.push([src, dst]);
  });
  assert.equal(clonedIds.length, 1);
  assert.equal(collectTreeNodesByType(duplicated, 'chart').length, 3);
  const removed = removeTreeNode(duplicated, clonedIds[0][1]);
  assert.equal(collectTreeNodesByType(removed, 'chart').length, 2);

  console.log('All lineage SSOT, graph index, treeOps & stats tests PASSED.');
}

function getParentsForAssert(
  index: ReturnType<typeof buildLineageGraphIndex>,
  personId: string
) {
  return getParents(index, personId);
}

test('lineage SSOT, graph index, treeOps & stats', () => {
  runLineageSsotTests();
});
