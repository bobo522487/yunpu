import assert from 'node:assert/strict';
import { describe, test } from 'vitest';
import type { GenealogyDate } from '@yunpu/shared';
import type { PersonDto, PersonEventDto } from '../api.ts';
import { normalizeEventType } from './personDisplay.ts';
import {
  buildEventDeleteMutation,
  buildEventSaveMutation,
  getEventFieldVisibility,
  buildEventTypeGroups,
  getExistingSingletonVitalTypes,
  hasDuplicateSingletonVitalEvent,
  PERSONAL_TYPE_RANK,
  sortUnifiedFacts,
  buildPersonalEvents,
  COUPLE_EVENT_TYPE_OPTIONS,
  EVENT_TYPE_LABELS,
  type EventEditContext,
  PERSONAL_EVENT_TYPE_OPTIONS,
  resolveEventDisplayTitle,
  type UnifiedEventSubmitPayload,
} from './personEvents.ts';

function gregorianYear(year: number): GenealogyDate {
  return {
    schemaVersion: 2,
    kind: 'date',
    calendar: 'gregorian',
    qualifier: 'exact',
    precision: 'year',
    date: String(year).padStart(4, '0'),
  };
}

function phraseDate(text: string): GenealogyDate {
  return {
    schemaVersion: 2,
    kind: 'phrase',
    phrase: text,
  };
}

function makePerson(
  id: string,
  displayName: string,
  overrides: Partial<PersonDto> = {},
): PersonDto {
  return {
    id,
    projectId: 'proj-1',
    lineageId: 'branch-1',
    displayName,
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
    ...overrides,
  };
}

function makeEventDto(
  partial: Partial<PersonEventDto> & Pick<PersonEventDto, 'id' | 'type'>,
): PersonEventDto {
  return {
    projectId: 'proj-1',
    personId: 'p-1',
    relationId: null,
    structuredDate: null,
    structuredPlace: null,
    description: null,
    sortOrder: 0,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...partial,
  };
}

describe('personEvents — 6 分组 2 字词表、个人事件投影、自定义类型与增删改（ADR-0035 / ADR-0038 / ADR-0052）', () => {
  test('三大分类（生命周期/个人经历/家庭事件）与纯 2 字事件词表对齐 ADR-0148，且支持兼容类型编辑回显', () => {
    const createGroups = buildEventTypeGroups({
      mode: 'create',
      isEditingCouple: false,
      hasSpouses: true,
    });
    assert.deepEqual(
      createGroups.map((g) => g.label),
      ['生命周期', '个人经历', '家庭事件']
    );
    assert.deepEqual(
      createGroups[0]!.options.map((o) => [o.value, o.label]),
      [
        ['burial', '安葬'],
        ['reburial', '迁葬'],
        ['cremation', '火葬'],
        ['adoption', '收养'],
      ]
    );
    assert.deepEqual(
      createGroups[1]!.options.map((o) => [o.value, o.label]),
      [
        ['education', '教育'],
        ['career', '职业'],
        ['retirement', '退休'],
        ['residence', '迁居'],
        ['other', '其他'],
      ]
    );
    assert.deepEqual(
      createGroups[2]!.options.map((o) => [o.value, o.label]),
      [
        ['engagement', '订婚'],
        ['marriage', '结婚'],
        ['divorce', '离婚'],
      ]
    );

    for (const group of createGroups) {
      for (const opt of group.options) {
        assert.equal(opt.label.length, 2, `类型名「${opt.label}」必须为 2 字`);
      }
    }

    for (const [key, label] of Object.entries(EVENT_TYPE_LABELS)) {
      assert.equal(label.length, 2, `EVENT_TYPE_LABELS.${key}「${label}」必须为 2 字`);
    }

    // 无配偶时家庭事件分组选项禁用
    const noSpouseGroups = buildEventTypeGroups({
      mode: 'create',
      isEditingCouple: false,
      hasSpouses: false,
    });
    const familyGroup = noSpouseGroups.find((g) => g.label === '家庭事件');
    assert.ok(familyGroup);
    assert.equal(
      familyGroup.options.every((opt) => opt.disabled === true),
      true
    );

    // 编辑家庭事件时仅呈现家庭事件分组
    const editCoupleGroups = buildEventTypeGroups({
      mode: 'edit',
      isEditingCouple: true,
      hasSpouses: true,
    });
    assert.deepEqual(
      editCoupleGroups.map((g) => g.label),
      ['家庭事件']
    );

    // 编辑非生卒个人事件时不呈现家庭事件分组，且支持存量兼容类型回显
    const editPersonalGroups = buildEventTypeGroups({
      mode: 'edit',
      isEditingCouple: false,
      hasSpouses: true,
      currentType: 'graduation',
    });
    assert.deepEqual(
      editPersonalGroups.map((g) => g.label),
      ['生命周期', '个人经历']
    );
    const editLifeValues = editPersonalGroups[0]!.options.map((o) => o.value);
    assert.equal(editLifeValues.includes('birth'), false);
    assert.equal(editLifeValues.includes('death'), false);
    assert.equal(editLifeValues.includes('burial'), true);
    assert.equal(
      editPersonalGroups[1]!.options.some((o) => o.value === 'graduation' && o.label === '毕业'),
      true
    );

    assert.deepEqual(
      PERSONAL_EVENT_TYPE_OPTIONS.map((o) => o.label),
      ['教育', '职业', '迁居', '其他']
    );
    assert.deepEqual(
      COUPLE_EVENT_TYPE_OPTIONS.map((o) => o.value),
      ['marriage', 'divorce']
    );
  });

  test('自定义类型（other）优先以 subType 作为前端展示标题，空白回退为「其他」', () => {
    assert.equal(resolveEventDisplayTitle('other', '受封'), '受封');
    assert.equal(resolveEventDisplayTitle('other', '  迁祠  '), '迁祠');
    assert.equal(resolveEventDisplayTitle('other', '   '), '其他');
    assert.equal(resolveEventDisplayTitle('other', null), '其他');
    assert.equal(resolveEventDisplayTitle('burial', null), '安葬');
    assert.equal(resolveEventDisplayTitle('degree', null), '学位');
    assert.equal(resolveEventDisplayTitle('military_service', null), '兵役');
  });

  test('无事件时返回空数组', () => {
    const emptyPerson = makePerson('p-empty', '无事');
    assert.deepEqual(buildPersonalEvents(emptyPerson), []);
    assert.deepEqual(buildPersonalEvents({ ...emptyPerson, events: [] }), []);
  });

  test('保留个人事件（含埋葬、洗礼、学位、兵役及自定义标题），过滤生卒与婚离并按有年升序排序', () => {
    const person = makePerson('p-pe', '陈文昭', {
      isLiving: false,
      birthYear: 1950,
      deathYear: 2020,
      events: [
        makeEventDto({ id: 'e-couple-m', type: 'marriage', relationId: 'rel-1', structuredDate: gregorianYear(1975), description: '结婚' }),
        makeEventDto({ id: 'e-couple-d', type: 'divorce', relationId: 'rel-1', structuredDate: gregorianYear(1985), description: '离婚' }),
        makeEventDto({ id: 'e-birth', type: 'birth', structuredDate: gregorianYear(1950), description: '出生' }),
        makeEventDto({ id: 'e-death', type: 'death', structuredDate: gregorianYear(2020), description: '去世' }),
        makeEventDto({ id: 'e-burial', type: 'burial', structuredDate: gregorianYear(2020), description: '安葬于南山' }),
        makeEventDto({ id: 'e-degree', type: 'degree', structuredDate: gregorianYear(1972), description: '工学学士' }),
        makeEventDto({ id: 'e-military', type: 'military_service', structuredDate: gregorianYear(1973), description: '入伍服役' }),
        makeEventDto({ id: 'e-custom', type: 'other', subType: '修谱', description: '主修三修族谱', sortOrder: 5 }),
        makeEventDto({ id: 'e-undated-1', type: 'residence', structuredDate: phraseDate('中年'), description: '迁居贵阳', sortOrder: 2 }),
        makeEventDto({ id: 'e-career', type: 'career', structuredDate: gregorianYear(1978), description: '任工程师', sortOrder: 1 }),
        makeEventDto({ id: 'e-edu', type: 'education', structuredDate: gregorianYear(1968), description: '毕业于贵州大学', sortOrder: 0 }),
      ],
    });

    const list = buildPersonalEvents(person);
    assert.deepEqual(
      list.map((e) => ({
        id: e.sourceId,
        type: e.eventType,
        title: e.title,
        ageLabel: e.ageLabel ?? null,
        desc: e.detailText ?? null,
      })),
      [
        { id: 'e-edu', type: 'education', title: '教育', ageLabel: '年龄 18', desc: '毕业于贵州大学' },
        { id: 'e-degree', type: 'degree', title: '学位', ageLabel: '年龄 22', desc: '工学学士' },
        { id: 'e-military', type: 'military_service', title: '兵役', ageLabel: '年龄 23', desc: '入伍服役' },
        { id: 'e-career', type: 'career', title: '职业', ageLabel: '年龄 28', desc: '任工程师' },
        { id: 'e-burial', type: 'burial', title: '安葬', ageLabel: '年龄 70', desc: '安葬于南山' },
        { id: 'e-undated-1', type: 'residence', title: '迁居', ageLabel: null, desc: '迁居贵阳' },
        { id: 'e-custom', type: 'other', title: '修谱', ageLabel: null, desc: '主修三修族谱' },
      ]
    );
  });

  test('同年事件按类型序（求学→职业→迁居→其他）排序，越界年龄不展示', () => {
    const person = makePerson('p-same-year', '陈子明', {
      birthYear: 1980,
      events: [
        makeEventDto({ id: 'e-birth', type: 'birth', structuredDate: gregorianYear(1980) }),
        makeEventDto({ id: 'e-other', type: 'other', structuredDate: gregorianYear(2005), description: '其他记事' }),
        makeEventDto({ id: 'e-res', type: 'residence', structuredDate: gregorianYear(2005), description: '迁居' }),
        makeEventDto({ id: 'e-career', type: 'career', structuredDate: gregorianYear(2005), description: '入职' }),
        makeEventDto({ id: 'e-edu', type: 'education', structuredDate: gregorianYear(2005), description: '毕业' }),
        makeEventDto({ id: 'e-before-birth', type: 'other', structuredDate: gregorianYear(1970), description: '早于出生年' }),
        makeEventDto({ id: 'e-over-130', type: 'other', structuredDate: gregorianYear(2120), description: '超过130岁' }),
      ],
    });

    const list = buildPersonalEvents(person);
    assert.deepEqual(
      list.map((e) => ({ id: e.sourceId, ageLabel: e.ageLabel ?? null })),
      [
        { id: 'e-before-birth', ageLabel: null },
        { id: 'e-edu', ageLabel: '年龄 25' },
        { id: 'e-career', ageLabel: '年龄 25' },
        { id: 'e-res', ageLabel: '年龄 25' },
        { id: 'e-other', ageLabel: '年龄 25' },
        { id: 'e-over-130', ageLabel: null },
      ]
    );
  });

  test('buildEventSaveMutation / buildEventDeleteMutation 保持显式意图且不覆盖未编辑字段', () => {
    assert.equal(normalizeEventType('honor'), 'career');

    const target = makePerson('p-1', '陈夫', {
      isLiving: false,
      deathYear: 2020,
      events: [
        makeEventDto({
          id: 'ev-existing',
          type: 'other',
          subType: '受封',
          sortDate: '1980-01-01',
          visibility: 'clan',
          origin: 'imported',
          extras: { rawCode: 'EVEN' },
          description: '旧记述',
        }),
        makeEventDto({
          id: 'ev-death',
          type: 'death',
          structuredDate: gregorianYear(2020),
        }),
      ],
    });

    const makePayload = (
      relationId: string | undefined,
      description: string,
      type: UnifiedEventSubmitPayload['type'],
      subType?: string | null,
    ): UnifiedEventSubmitPayload => ({
      type,
      subType: subType ?? null,
      structuredDate: null,
      structuredPlace: null,
      description,
      ...(relationId ? { relationId } : {}),
    });
    const makeCtx = (
      ctx: Omit<EventEditContext, 'initialEvent'>,
      initialEvent: UnifiedEventSubmitPayload,
    ): EventEditContext => ({ ...ctx, initialEvent });

    const createPayload = makePayload('rel-1', '初婚', 'marriage');
    const created = buildEventSaveMutation(
      target,
      createPayload,
      makeCtx(
        { mode: 'create', sourceKind: 'couple_event', scope: 'couple', targetPersonId: target.id },
        createPayload,
      ),
    );
    assert.equal(created.events?.create?.[0]?.relationId, 'rel-1');
    assert.equal(created.events?.create?.[0]?.type, 'marriage');

    const untouchedUpdate = buildEventSaveMutation(
      target,
      makePayload(undefined, '新记述', 'other', '受封'),
      makeCtx(
        {
          mode: 'edit',
          sourceKind: 'custom_event',
          scope: 'personal',
          sourceId: 'ev-existing',
          targetPersonId: target.id,
        },
        makePayload(undefined, '旧记述', 'other', '受封'),
      ),
    );
    const updatePatch = untouchedUpdate.events?.update?.[0];
    assert.ok(updatePatch);
    assert.equal(updatePatch.id, 'ev-existing');
    assert.equal(updatePatch.description, '新记述');
    assert.equal('subType' in updatePatch, false);
    assert.equal('sortDate' in updatePatch, false);
    assert.equal('metadata' in updatePatch, false);
    assert.equal('visibility' in updatePatch, false);
    assert.equal('origin' in updatePatch, false);
    assert.equal('extras' in updatePatch, false);

    const subTypeEdited = buildEventSaveMutation(
      target,
      makePayload(undefined, '新记述', 'other', '迁祠'),
      makeCtx(
        {
          mode: 'edit',
          sourceKind: 'custom_event',
          scope: 'personal',
          sourceId: 'ev-existing',
          targetPersonId: target.id,
        },
        makePayload(undefined, '旧记述', 'other', '受封'),
      ),
    );
    assert.equal(subTypeEdited.events?.update?.[0]?.subType, '迁祠');

    const coupleRemoved = buildEventDeleteMutation(
      target,
      makeCtx(
        {
          mode: 'edit',
          sourceKind: 'couple_event',
          scope: 'couple',
          sourceId: 'ev-m-1',
          targetPersonId: target.id,
          canDelete: true,
        },
        makePayload('rel-1', '初婚', 'marriage'),
      ),
    );
    assert.deepEqual(coupleRemoved, { events: { deleteIds: ['ev-m-1'] } });

    const deathRemoved = buildEventDeleteMutation(
      target,
      makeCtx(
        {
          mode: 'edit',
          sourceKind: 'custom_event',
          scope: 'personal',
          sourceId: 'ev-death',
          targetPersonId: target.id,
          canDelete: true,
        },
        makePayload(undefined, '', 'death'),
      ),
    );
    assert.deepEqual(deathRemoved, {
      person: { isLiving: true, deathYear: null },
      events: { deleteIds: ['ev-death'] },
    });

    const customPayload = makePayload(undefined, '', 'other', '受封');
    const customCreated = buildEventSaveMutation(
      target,
      customPayload,
      makeCtx(
        { mode: 'create', sourceKind: 'custom_event', scope: 'personal', targetPersonId: target.id },
        customPayload,
      ),
    );
    assert.equal(customCreated.events?.create?.[0]?.subType, '受封');
  });
});

describe('sortUnifiedFacts (ADR-0072)', () => {
  test('places burial and cremation strictly after death regardless of dated/undated combinations', () => {
    const sorted = sortUnifiedFacts([
      { id: 'pe-burial', eventType: 'burial', undatedRank: 0, sortDateKey: 19800402, typeRank: PERSONAL_TYPE_RANK.burial },
      { id: 'fact-death', eventType: 'death', undatedRank: 0, sortDateKey: 19800315, typeRank: PERSONAL_TYPE_RANK.death },
      { id: 'pe-cremation', eventType: 'cremation', undatedRank: 0, sortDateKey: 19800320, typeRank: PERSONAL_TYPE_RANK.cremation },
      { id: 'pe-career', eventType: 'career', undatedRank: 0, sortDateKey: 19550901, typeRank: PERSONAL_TYPE_RANK.career },
      { id: 'fact-birth', eventType: 'birth', undatedRank: 0, sortDateKey: 19200101, typeRank: PERSONAL_TYPE_RANK.birth },
    ]);

    assert.deepEqual(
      sorted.map((r) => r.id),
      ['fact-birth', 'pe-career', 'fact-death', 'pe-cremation', 'pe-burial'],
    );
  });

  test('keeps undated death before dated burial and orders same-year pre-death events by exact month/day', () => {
    const sorted = sortUnifiedFacts([
      { id: 'pe-burial', eventType: 'burial', undatedRank: 0, sortDateKey: 19800402, typeRank: PERSONAL_TYPE_RANK.burial },
      { id: 'fact-death', eventType: 'death', undatedRank: 1, sortDateKey: 999999999, typeRank: PERSONAL_TYPE_RANK.death },
      { id: 'pe-late', eventType: 'residence', undatedRank: 0, sortDateKey: 19601105, typeRank: PERSONAL_TYPE_RANK.residence },
      { id: 'pe-early', eventType: 'career', undatedRank: 0, sortDateKey: 19600210, typeRank: PERSONAL_TYPE_RANK.career },
      { id: 'fact-birth', eventType: 'birth', undatedRank: 1, sortDateKey: -99999999, typeRank: PERSONAL_TYPE_RANK.birth },
    ]);

    assert.deepEqual(
      sorted.map((r) => r.id),
      ['fact-birth', 'pe-early', 'pe-late', 'fact-death', 'pe-burial'],
    );
  });
});

describe('sortUnifiedFacts (ADR-0072)', () => {
  test('places burial and cremation strictly after death regardless of dated/undated combinations', () => {
    const sorted = sortUnifiedFacts([
      { id: 'pe-burial', eventType: 'burial', undatedRank: 0, sortDateKey: 19800402, typeRank: PERSONAL_TYPE_RANK.burial },
      { id: 'fact-death', eventType: 'death', undatedRank: 0, sortDateKey: 19800315, typeRank: PERSONAL_TYPE_RANK.death },
      { id: 'pe-cremation', eventType: 'cremation', undatedRank: 0, sortDateKey: 19800320, typeRank: PERSONAL_TYPE_RANK.cremation },
      { id: 'pe-career', eventType: 'career', undatedRank: 0, sortDateKey: 19550901, typeRank: PERSONAL_TYPE_RANK.career },
      { id: 'fact-birth', eventType: 'birth', undatedRank: 0, sortDateKey: 19200101, typeRank: PERSONAL_TYPE_RANK.birth },
    ]);

    assert.deepEqual(
      sorted.map((r) => r.id),
      ['fact-birth', 'pe-career', 'fact-death', 'pe-cremation', 'pe-burial'],
    );
  });

  test('keeps undated death before dated burial and orders same-year pre-death events by exact month/day', () => {
    const sorted = sortUnifiedFacts([
      { id: 'pe-burial', eventType: 'burial', undatedRank: 0, sortDateKey: 19800402, typeRank: PERSONAL_TYPE_RANK.burial },
      { id: 'fact-death', eventType: 'death', undatedRank: 1, sortDateKey: 999999999, typeRank: PERSONAL_TYPE_RANK.death },
      { id: 'pe-late', eventType: 'residence', undatedRank: 0, sortDateKey: 19601105, typeRank: PERSONAL_TYPE_RANK.residence },
      { id: 'pe-early', eventType: 'career', undatedRank: 0, sortDateKey: 19600210, typeRank: PERSONAL_TYPE_RANK.career },
      { id: 'fact-birth', eventType: 'birth', undatedRank: 1, sortDateKey: -99999999, typeRank: PERSONAL_TYPE_RANK.birth },
    ]);

    assert.deepEqual(
      sorted.map((r) => r.id),
      ['fact-birth', 'pe-early', 'pe-late', 'fact-death', 'pe-burial'],
    );
  });

  test('状态/去世弹窗切回在世时清除去世事件并置 isLiving=true；仅标记已故不创建空事件', () => {
    const deceasedWithEvent = makePerson('p-deceased', '陈德明', {
      isLiving: false,
      events: [
        makeEventDto({
          id: 'ev-death-1',
          type: 'death',
          personId: 'p-deceased',
          structuredDate: gregorianYear(1997),
        }),
      ],
    });
    const backToLiving = buildEventSaveMutation(
      deceasedWithEvent,
      {
        type: 'death',
        structuredDate: null,
        structuredPlace: null,
        description: '',
        isLiving: true,
      },
      {
        mode: 'edit',
        scope: 'personal',
        sourceKind: 'custom_event',
        sourceId: 'ev-death-1',
        targetPersonId: deceasedWithEvent.id,
        initialIsLiving: false,
        initialEvent: {
          type: 'death',
          structuredDate: null,
          structuredPlace: null,
          description: '',
        },
      },
    );
    assert.deepEqual(backToLiving, {
      person: { isLiving: true, deathYear: null },
      events: { deleteIds: ['ev-death-1'] },
    });

    const living = makePerson('p-living', '陈建国', { isLiving: true, events: [] });
    const markDeceasedOnly = buildEventSaveMutation(
      living,
      {
        type: 'death',
        structuredDate: null,
        structuredPlace: null,
        description: '',
        isLiving: false,
      },
      {
        mode: 'create',
        scope: 'personal',
        sourceKind: 'custom_event',
        targetPersonId: living.id,
        initialIsLiving: true,
        initialEvent: {
          type: 'death',
          structuredDate: null,
          structuredPlace: null,
          description: '',
        },
      },
    );
    assert.deepEqual(markDeceasedOnly, {
      person: { isLiving: false },
    });
  });
});

describe('ADR-0158: 13 类事件字段矩阵与 place/cause/agency 持久化', () => {
  test('按事件类型准确控制原因、机构与说明字段显隐', () => {
    assert.deepEqual(getEventFieldVisibility('birth'), {
      showCause: false,
      showAgency: false,
      showDescription: false,
    });
    assert.deepEqual(getEventFieldVisibility('death'), {
      showCause: true,
      showAgency: false,
      showDescription: false,
    });
    assert.deepEqual(getEventFieldVisibility('burial'), {
      showCause: false,
      showAgency: false,
      showDescription: true,
    });
    assert.deepEqual(getEventFieldVisibility('education'), {
      showCause: false,
      showAgency: true,
      showDescription: true,
    });
    assert.deepEqual(getEventFieldVisibility('career'), {
      showCause: false,
      showAgency: true,
      showDescription: true,
    });
    assert.deepEqual(getEventFieldVisibility('divorce'), {
      showCause: true,
      showAgency: false,
      showDescription: true,
    });
  });

  test('创建与展示事件时保留一等字段 place / cause / agency', () => {
    const person = makePerson('p-158', '陈明', { isLiving: true, events: [] });
    const mutation = buildEventSaveMutation(
      person,
      {
        type: 'career',
        structuredDate: null,
        place: '贵阳市',
        structuredPlace: null,
        cause: null,
        agency: '贵州移动公司',
        source: '民国二十四年老谱卷三',
        description: '任技术总监',
      },
      {
        mode: 'create',
        scope: 'personal',
        sourceKind: 'custom_event',
        targetPersonId: person.id,
        initialEvent: {
          type: '',
          structuredDate: null,
          place: null,
          structuredPlace: null,
          cause: null,
          agency: null,
          description: '',
        },
      },
    );
    assert.equal(mutation.events?.create?.[0]?.place, '贵阳市');
    assert.equal(mutation.events?.create?.[0]?.agency, '贵州移动公司');
    assert.equal(mutation.events?.create?.[0]?.source, '民国二十四年老谱卷三');
    assert.equal(mutation.events?.create?.[0]?.description, '任技术总监');
  });
});


describe('personEvents — ADR-0228 生卒葬单例去重与在世状态过滤', () => {
  test('在世人物仅允许添加出生，隐藏逝世与安葬；迁葬保持独立', () => {
    const groups = buildEventTypeGroups({
      mode: 'create',
      isEditingCouple: false,
      hasSpouses: true,
      includeVitals: true,
      isLiving: true,
      existingVitalTypes: new Set(),
    });
    const lifeValues = groups[0]!.options.map((o) => o.value);
    assert.deepEqual(lifeValues, ['birth', 'reburial', 'cremation', 'adoption']);

    const groupsWithBirth = buildEventTypeGroups({
      mode: 'create',
      isEditingCouple: false,
      hasSpouses: true,
      includeVitals: true,
      isLiving: true,
      existingVitalTypes: new Set(['birth']),
    });
    const lifeValuesWithBirth = groupsWithBirth[0]!.options.map((o) => o.value);
    assert.deepEqual(lifeValuesWithBirth, ['reburial', 'cremation', 'adoption']);
  });

  test('已故人物可添加未录入的出生/逝世/安葬，已存在项从选择器过滤；迁葬始终保留', () => {
    const emptyDeceased = buildEventTypeGroups({
      mode: 'create',
      isEditingCouple: false,
      hasSpouses: false,
      includeVitals: true,
      isLiving: false,
      existingVitalTypes: new Set(),
    });
    assert.deepEqual(
      emptyDeceased[0]!.options.map((o) => o.value),
      ['birth', 'death', 'burial', 'reburial', 'cremation', 'adoption'],
    );

    const partialDeceased = buildEventTypeGroups({
      mode: 'create',
      isEditingCouple: false,
      hasSpouses: false,
      includeVitals: true,
      isLiving: false,
      existingVitalTypes: new Set(['birth', 'burial']),
    });
    assert.deepEqual(
      partialDeceased[0]!.options.map((o) => o.value),
      ['death', 'reburial', 'cremation', 'adoption'],
    );
  });

  test('getExistingSingletonVitalTypes 与 hasDuplicateSingletonVitalEvent 仅拦截 birth/death/burial，不拦截 reburial', () => {
    const person = makePerson('p-1', '陈明', {
      isLiving: false,
      events: [
        makeEventDto({ id: 'ev-b', type: 'birth' }),
        makeEventDto({ id: 'ev-bu', type: 'burial' }),
        makeEventDto({ id: 'ev-rb', type: 'reburial' }),
      ],
    });
    const existing = getExistingSingletonVitalTypes(person);
    assert.deepEqual([...existing].sort(), ['birth', 'burial']);
    assert.equal(hasDuplicateSingletonVitalEvent(person, 'birth'), true);
    assert.equal(hasDuplicateSingletonVitalEvent(person, 'burial'), true);
    assert.equal(hasDuplicateSingletonVitalEvent(person, 'burial', 'ev-bu'), false);
    assert.equal(hasDuplicateSingletonVitalEvent(person, 'death'), false);
    assert.equal(hasDuplicateSingletonVitalEvent(person, 'reburial'), false);
  });

  test('buildEventSaveMutation 将已存在的 burial 视为单例更新而非重复创建', () => {
    const person = makePerson('p-1', '陈明', {
      isLiving: false,
      events: [makeEventDto({ id: 'ev-bu', type: 'burial', place: '旧山' })],
    });
    const mutation = buildEventSaveMutation(
      person,
      {
        type: 'burial',
        structuredDate: null,
        place: '新山',
        structuredPlace: null,
        description: '',
      },
      {
        mode: 'create',
        targetPersonId: 'p-1',
        initialEvent: {
          type: 'burial',
          structuredDate: null,
          place: null,
          structuredPlace: null,
          description: '',
        },
      },
    );
    assert.equal(mutation.events?.create, undefined);
    assert.equal(mutation.events?.update?.length, 1);
    assert.equal(mutation.events?.update?.[0]?.id, 'ev-bu');
    assert.equal(mutation.events?.update?.[0]?.place, '新山');
  });
});
