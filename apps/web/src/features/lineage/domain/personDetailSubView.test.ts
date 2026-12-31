import { describe, expect, it } from 'vitest';
import type { PersonAttributeDto } from '../api';
import type { EventEditContext } from '../utils/personEvents';
import {
  INITIAL_PERSON_DETAIL_SUB_VIEW,
  personDetailSubViewReducer,
  resolvePersonDetailSubViewTitle,
} from './personDetailSubView';

const makeEventContext = (
  overrides: Partial<EventEditContext> = {},
): EventEditContext => ({
  mode: 'create',
  scope: 'personal',
  sourceKind: 'custom_event',
  targetPersonId: 'p1',
  canDelete: false,
  initialEvent: {
    type: '',
    structuredDate: null,
    place: null,
    structuredPlace: null,
    cause: null,
    agency: null,
    source: null,
    description: '',
  },
  ...overrides,
});

const makeAttribute = (
  overrides: Partial<PersonAttributeDto> = {},
): PersonAttributeDto => ({
  id: 'attr-1',
  projectId: 'proj-1',
  personId: 'p1',
  kind: 'custom',
  label: '职业',
  valuePlain: '教书先生',
  visibility: 'public',
  origin: 'asserted',
  validPeriod: null,
  metadata: null,
  sortOrder: 0,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
});

describe('personDetailSubViewReducer', () => {
  it('starts at none and switches between mutually exclusive sub-views without stale state', () => {
    const family = personDetailSubViewReducer(INITIAL_PERSON_DETAIL_SUB_VIEW, {
      type: 'OPEN_FAMILY',
    });
    expect(family).toEqual({ kind: 'family' });
    // Re-opening family keeps referential identity
    expect(personDetailSubViewReducer(family, { type: 'OPEN_FAMILY' })).toBe(
      family,
    );

    const eventCtx = makeEventContext();
    const eventState = personDetailSubViewReducer(family, {
      type: 'OPEN_EVENT',
      context: eventCtx,
    });
    expect(eventState).toEqual({ kind: 'event', context: eventCtx });

    const attrState = personDetailSubViewReducer(eventState, {
      type: 'OPEN_ATTRIBUTE',
      context: { mode: 'create' },
    });
    expect(attrState).toEqual({
      kind: 'attribute',
      context: { mode: 'create' },
    });

    const backToFamily = personDetailSubViewReducer(attrState, {
      type: 'OPEN_FAMILY',
    });
    expect(backToFamily).toEqual({ kind: 'family' });
  });

  it('resets to none on CLOSE and RESET_FOR_PERSON with stable identity when already none', () => {
    const open = personDetailSubViewReducer(INITIAL_PERSON_DETAIL_SUB_VIEW, {
      type: 'OPEN_ATTRIBUTE',
      context: { mode: 'create_alias' },
    });

    const closed = personDetailSubViewReducer(open, { type: 'CLOSE' });
    expect(closed).toBe(INITIAL_PERSON_DETAIL_SUB_VIEW);
    expect(personDetailSubViewReducer(closed, { type: 'CLOSE' })).toBe(
      INITIAL_PERSON_DETAIL_SUB_VIEW,
    );

    const eventState = personDetailSubViewReducer(closed, {
      type: 'OPEN_EVENT',
      context: makeEventContext(),
    });
    const reset = personDetailSubViewReducer(eventState, {
      type: 'RESET_FOR_PERSON',
    });
    expect(reset).toBe(INITIAL_PERSON_DETAIL_SUB_VIEW);
    expect(
      personDetailSubViewReducer(reset, { type: 'RESET_FOR_PERSON' }),
    ).toBe(INITIAL_PERSON_DETAIL_SUB_VIEW);
  });
});

describe('resolvePersonDetailSubViewTitle', () => {
  it('resolves null for none and fixed label for family', () => {
    expect(resolvePersonDetailSubViewTitle({ kind: 'none' })).toBeNull();
    expect(resolvePersonDetailSubViewTitle({ kind: 'family' })).toBe('家庭成员');
  });

  it('resolves vital, create, and edit titles for event sub-views', () => {
    expect(
      resolvePersonDetailSubViewTitle({
        kind: 'event',
        context: makeEventContext({
          initialEvent: {
            ...makeEventContext().initialEvent,
            type: 'birth',
          },
        }),
      }),
    ).toBe('出生信息');

    expect(
      resolvePersonDetailSubViewTitle({
        kind: 'event',
        context: makeEventContext({
          initialEvent: {
            ...makeEventContext().initialEvent,
            type: 'death',
          },
        }),
      }),
    ).toBe('去世信息');

    expect(
      resolvePersonDetailSubViewTitle({
        kind: 'event',
        context: makeEventContext({
          initialEvent: {
            ...makeEventContext().initialEvent,
            type: 'burial',
          },
        }),
      }),
    ).toBe('安葬信息');

    expect(
      resolvePersonDetailSubViewTitle({
        kind: 'event',
        context: makeEventContext({ mode: 'create' }),
      }),
    ).toBe('新增生平事件');

    expect(
      resolvePersonDetailSubViewTitle({
        kind: 'event',
        context: makeEventContext({
          mode: 'edit',
          initialEvent: {
            ...makeEventContext().initialEvent,
            type: 'marriage',
          },
        }),
      }),
    ).toBe('编辑结婚');
  });

  it('resolves create, alias, and attribute edit titles', () => {
    expect(
      resolvePersonDetailSubViewTitle({
        kind: 'attribute',
        context: { mode: 'create' },
      }),
    ).toBe('新增详细资料');

    expect(
      resolvePersonDetailSubViewTitle({
        kind: 'attribute',
        context: { mode: 'create_alias' },
      }),
    ).toBe('新增详细资料');

    expect(
      resolvePersonDetailSubViewTitle({
        kind: 'attribute',
        context: {
          mode: 'edit_alias',
          index: 0,
          alias: { id: 'alias-1', type: '字', name: '子敬' },
        },
      }),
    ).toBe('编辑称谓');

    expect(
      resolvePersonDetailSubViewTitle({
        kind: 'attribute',
        context: {
          mode: 'edit_attribute',
          attribute: makeAttribute({ kind: 'custom', label: '职业' }),
        },
      }),
    ).toBe('编辑职业');
  });
});
