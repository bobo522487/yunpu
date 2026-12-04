import assert from 'node:assert/strict';
import { describe, test } from 'vitest';
import type { GenealogyDate } from '../../date-input/date.types.ts';
import type { PersonRecord } from '../types.ts';
import {
  buildEventTypeGroups,
  PERSONAL_TYPE_RANK,
  sortUnifiedFacts,
  buildPersonalEvents,
  COUPLE_EVENT_TYPE_OPTIONS,
  EVENT_TYPE_LABELS,
  type EventEditContext,
  PERSONAL_EVENT_TYPE_OPTIONS,
  removePersonEvent,
  resolveEventDisplayTitle,
  type UnifiedEventSubmitPayload,
  upsertPersonEvent,
} from './personEvents.ts';
import { hydratePersonDraft, normalizePersonForSave } from './personNormalization.ts';

function gregorianYear(year: number): GenealogyDate {
  return {
    schemaVersion: 1,
    kind: 'date',
    calendar: 'gregorian',
    qualifier: 'exact',
    precision: 'year',
    parts: { year },
  };
}

function phraseDate(text: string): GenealogyDate {
  return {
    schemaVersion: 1,
    kind: 'phrase',
    originalText: text,
  };
}

function makePerson(
  id: string,
  name: string,
  overrides: Partial<PersonRecord> = {}
): PersonRecord {
  return {
    id,
    branchId: 'branch-1',
    name,
    surname: '陈',
    gender: 'male',
    status: 'living',
    generation: 1,
    ...overrides,
  };
}

describe('personEvents — 6 分组 2 字词表、个人事件投影、自定义类型与增删改（ADR-0035 / ADR-0038 / ADR-0052）', () => {
  test('6 分组名与全部 22 项类型标签严格为 2 字且无多余括注', () => {
    const createGroups = buildEventTypeGroups({
      mode: 'create',
      isEditingCouple: false,
      hasSpouses: true,
    });
    assert.deepEqual(
      createGroups.map((g) => g.label),
      ['人生', '家庭', '教育', '职业', '户籍', '其他']
    );

    for (const group of createGroups) {
      assert.equal(group.label.length, 2, `分组名「${group.label}」必须为 2 字`);
      for (const opt of group.options) {
        assert.equal(opt.label.length, 2, `类型名「${opt.label}」必须为 2 字`);
      }
    }

    for (const [key, label] of Object.entries(EVENT_TYPE_LABELS)) {
      assert.equal(label.length, 2, `EVENT_TYPE_LABELS.${key}「${label}」必须为 2 字`);
    }

    // 无配偶时家庭分组选项禁用，但分组标题仍保持纯 2 字「家庭」
    const noSpouseGroups = buildEventTypeGroups({
      mode: 'create',
      isEditingCouple: false,
      hasSpouses: false,
    });
    const familyGroup = noSpouseGroups.find((g) => g.label === '家庭');
    assert.ok(familyGroup);
    assert.equal(
      familyGroup.options.every((opt) => opt.disabled === true),
      true
    );

    // 编辑夫妻事件时仅呈现家庭分组
    const editCoupleGroups = buildEventTypeGroups({
      mode: 'edit',
      isEditingCouple: true,
      hasSpouses: true,
    });
    assert.deepEqual(
      editCoupleGroups.map((g) => g.label),
      ['家庭']
    );

    // 编辑非生卒个人事件时不呈现出生/去世与家庭分组
    const editPersonalGroups = buildEventTypeGroups({
      mode: 'edit',
      isEditingCouple: false,
      hasSpouses: true,
    });
    assert.deepEqual(
      editPersonalGroups.map((g) => g.label),
      ['人生', '教育', '职业', '户籍', '其他']
    );
    const editLifeValues = editPersonalGroups[0]!.options.map((o) => o.value);
    assert.equal(editLifeValues.includes('birth'), false);
    assert.equal(editLifeValues.includes('death'), false);
    assert.equal(editLifeValues.includes('burial'), true);
    assert.equal(editLifeValues.includes('baptism'), true);

    assert.deepEqual(
      PERSONAL_EVENT_TYPE_OPTIONS.map((o) => o.label),
      ['求学', '职业', '迁居', '其他']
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
    assert.equal(resolveEventDisplayTitle('baptism', '婴儿洗礼'), '洗礼');
    assert.equal(resolveEventDisplayTitle('degree', null), '学位');
    assert.equal(resolveEventDisplayTitle('military_service', null), '兵役');
  });

  test('无事件时返回空数组', () => {
    const emptyPerson = makePerson('p-empty', '无事');
    assert.deepEqual(buildPersonalEvents(emptyPerson), []);
    assert.deepEqual(buildPersonalEvents({ ...emptyPerson, events: [] }), []);
  });

  test('保留个人事件（含埋葬、洗礼、学位、兵役及自定义标题），过滤生卒与婚离并按有年升序排序', () => {
    const person = makePerson('p-pe', '文昭', {
      status: 'deceased',
      birth: { structuredDate: gregorianYear(1950) },
      death: { structuredDate: gregorianYear(2020) },
      events: [
        { id: 'e-couple-m', type: 'marriage', relationId: 'rel-1', structuredDate: gregorianYear(1975), description: '结婚' },
        { id: 'e-couple-d', type: 'divorce', relationId: 'rel-1', structuredDate: gregorianYear(1985), description: '离婚' },
        { id: 'e-birth', type: 'birth', structuredDate: gregorianYear(1950), description: '出生' },
        { id: 'e-death', type: 'death', structuredDate: gregorianYear(2020), description: '去世' },
        { id: 'e-burial', type: 'burial', structuredDate: gregorianYear(2020), description: '安葬于南山' },
        { id: 'e-baptism', type: 'baptism', structuredDate: gregorianYear(1951), description: '受洗' },
        { id: 'e-degree', type: 'degree', structuredDate: gregorianYear(1972), description: '工学学士' },
        { id: 'e-military', type: 'military_service', structuredDate: gregorianYear(1973), description: '入伍服役' },
        { id: 'e-custom', type: 'other', subType: '修谱', description: '主修三修族谱', sortOrder: 5 },
        { id: 'e-undated-1', type: 'residence', structuredDate: phraseDate('中年'), description: '迁居贵阳', sortOrder: 2 },
        { id: 'e-career', type: 'career', structuredDate: gregorianYear(1978), description: '任工程师', sortOrder: 1 },
        { id: 'e-edu', type: 'education', structuredDate: gregorianYear(1968), description: '毕业于贵州大学', sortOrder: 0 },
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
        { id: 'e-baptism', type: 'baptism', title: '洗礼', ageLabel: '年龄 1', desc: '受洗' },
        { id: 'e-edu', type: 'education', title: '求学', ageLabel: '年龄 18', desc: '毕业于贵州大学' },
        { id: 'e-degree', type: 'degree', title: '学位', ageLabel: '年龄 22', desc: '工学学士' },
        { id: 'e-military', type: 'military_service', title: '兵役', ageLabel: '年龄 23', desc: '入伍服役' },
        { id: 'e-career', type: 'career', title: '职业', ageLabel: '年龄 28', desc: '任工程师' },
        { id: 'e-burial', type: 'burial', title: '埋葬', ageLabel: '年龄 70', desc: '安葬于南山' },
        { id: 'e-undated-1', type: 'residence', title: '迁居', ageLabel: null, desc: '迁居贵阳' },
        { id: 'e-custom', type: 'other', title: '修谱', ageLabel: null, desc: '主修三修族谱' },
      ]
    );
  });

  test('同年事件按类型序（求学→职业→迁居→其他）排序，越界年龄不展示', () => {
    const person = makePerson('p-same-year', '子明', {
      birth: { structuredDate: gregorianYear(1980) },
      events: [
        { id: 'e-other', type: 'other', structuredDate: gregorianYear(2005), description: '其他记事' },
        { id: 'e-res', type: 'residence', structuredDate: gregorianYear(2005), description: '迁居' },
        { id: 'e-career', type: 'career', structuredDate: gregorianYear(2005), description: '入职' },
        { id: 'e-edu', type: 'education', structuredDate: gregorianYear(2005), description: '毕业' },
        { id: 'e-before-birth', type: 'other', structuredDate: gregorianYear(1970), description: '早于出生年' },
        { id: 'e-over-130', type: 'other', structuredDate: gregorianYear(2120), description: '超过130岁' },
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

  test('单份夫妻事件、个人事件与自定义 subType 在规范化/水合中完整保留', () => {
    const target = makePerson('p-1', '陈夫');
    const makePayload = (
      relationId: string | undefined,
      description: string,
      type: UnifiedEventSubmitPayload['type'],
      subType?: string | null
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
      initialEvent: UnifiedEventSubmitPayload
    ): EventEditContext => ({ ...ctx, initialEvent });

    const createPayload = makePayload('rel-1', '初婚', 'marriage');
    const created = upsertPersonEvent(
      target,
      [target],
      createPayload,
      makeCtx(
        { mode: 'create', sourceKind: 'couple_event', scope: 'couple', targetPersonId: target.id },
        createPayload
      )
    ).events?.[0];
    assert.equal(created?.relationId, 'rel-1');

    const withEvent = { ...target, events: [created!] };
    const editPayload = makePayload('rel-1', '补记成婚地点', 'marriage');
    const edited = upsertPersonEvent(
      withEvent,
      [withEvent],
      editPayload,
      makeCtx(
        { mode: 'edit', sourceKind: 'couple_event', scope: 'couple', sourceId: created!.id, targetPersonId: target.id },
        editPayload
      )
    ).events?.[0];
    assert.equal(edited?.id, created?.id);
    assert.equal(edited?.description, '补记成婚地点');

    const removed = removePersonEvent(
      { ...target, events: [edited!] },
      [target],
      makeCtx(
        { mode: 'edit', sourceKind: 'couple_event', scope: 'couple', sourceId: edited!.id, targetPersonId: target.id, canDelete: true },
        editPayload
      )
    );
    assert.deepEqual(removed?.events, []);

    // 仅填写自定义类型名称（无日期/地点/备注）时也必须保留且不被过滤
    const customPayload = makePayload(undefined, '', 'other', '受封');
    const customSaved = upsertPersonEvent(
      target,
      [target],
      customPayload,
      makeCtx(
        { mode: 'create', sourceKind: 'custom_event', scope: 'personal', targetPersonId: target.id },
        customPayload
      )
    );
    const normalized = normalizePersonForSave(
      { ...target, events: customSaved.events },
      [target]
    );
    assert.equal(normalized.events?.length, 1);
    assert.equal(normalized.events?.[0]?.subType, '受封');

    const hydrated = hydratePersonDraft(normalized);
    assert.equal(hydrated.events?.[0]?.subType, '受封');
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
