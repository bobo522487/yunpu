import '@/styles/index.css';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { userEvent } from 'vitest/browser';
import type { PersonDto, PersonEventDto } from '../api';
import type { EventEditContext } from '../utils/personEvents';
import { PersonEventsSection } from './PersonEventsSection';
import { PersonEventSubView } from './PersonEventSubView';

function makePerson(overrides: Partial<PersonDto> = {}): PersonDto {
  return {
    id: 'p-1',
    projectId: 'proj-1',
    lineageId: 'branch-1',
    displayName: '陈伯温',
    surname: '陈',
    sex: 'male',
    isLiving: true,
    generationWord: null,
    relationTitle: null,
    birthYear: null,
    deathYear: null,
    biography: null,
    notes: null,
    avatarKey: null,
    version: 1,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    events: [],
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

describe('PersonEventsSection & PersonEventSubView (ADR-0233)', () => {
  it('分区标题为「生平事件」：在世仅展示未录入的出生占位，已故展示出生/去世/安葬占位并可点击触发', async () => {
    const onCreateLifecycle = vi.fn();
    const livingScreen = await render(
      <PersonEventsSection
        events={[]}
        isLiving={true}
        onCreateEvent={vi.fn()}
        onCreateLifecycleEvent={onCreateLifecycle}
        onEditPersonalEvent={vi.fn()}
        onEditCoupleEvent={vi.fn()}
      />,
    );

    await expect
      .element(livingScreen.getByTestId('section-events'))
      .toHaveTextContent('生平事件');
    await expect
      .element(livingScreen.getByTestId('event-slot-birth'))
      .toBeVisible();
    await expect
      .element(livingScreen.getByTestId('event-slot-death'))
      .not.toBeInTheDocument();
    await expect
      .element(livingScreen.getByTestId('event-slot-burial'))
      .not.toBeInTheDocument();

    await userEvent.click(livingScreen.getByTestId('event-slot-birth'));
    expect(onCreateLifecycle).toHaveBeenCalledWith('birth');

    const onCreateDeceased = vi.fn();
    const deceasedScreen = await render(
      <PersonEventsSection
        events={[]}
        isLiving={false}
        onCreateEvent={vi.fn()}
        onCreateLifecycleEvent={onCreateDeceased}
        onEditPersonalEvent={vi.fn()}
        onEditCoupleEvent={vi.fn()}
      />,
    );

    await expect
      .element(deceasedScreen.getByTestId('event-slot-birth'))
      .toBeVisible();
    await expect
      .element(deceasedScreen.getByTestId('event-slot-death'))
      .toBeVisible();
    await expect
      .element(deceasedScreen.getByTestId('event-slot-burial'))
      .toBeVisible();

    await userEvent.click(deceasedScreen.getByTestId('event-slot-burial'));
    expect(onCreateDeceased).toHaveBeenCalledWith('burial');
  });

  it('新增态在世隐藏去世/安葬，已故禁用已存在的生/卒/葬而保留迁葬可选', async () => {
    const createCtx: EventEditContext = {
      mode: 'create',
      scope: 'personal',
      sourceKind: 'custom_event',
      targetPersonId: 'p-1',
      canDelete: false,
      initialEvent: {
        type: '',
        structuredDate: null,
        place: null,
        structuredPlace: null,
        description: '',
      },
    };

    const livingPerson = makePerson({ isLiving: true, events: [] });
    const livingScreen = await render(
      <PersonEventSubView
        context={createCtx}
        personDisplayName="陈伯温"
        targetPerson={livingPerson}
        allPersons={[livingPerson]}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
      />,
    );

    const livingTiles = livingScreen.getByTestId('event-group-tiles');
    await expect
      .element(livingTiles.getByRole('radio', { name: '出生' }))
      .toBeEnabled();
    await expect
      .element(livingTiles.getByRole('radio', { name: '去世' }))
      .not.toBeInTheDocument();
    await expect
      .element(livingTiles.getByRole('radio', { name: '安葬' }))
      .not.toBeInTheDocument();

    const deceasedPerson = makePerson({
      isLiving: false,
      events: [
        makeEventDto({ id: 'ev-b', type: 'birth' }),
        makeEventDto({ id: 'ev-d', type: 'death' }),
        makeEventDto({ id: 'ev-bur', type: 'burial' }),
      ],
    });
    const deceasedScreen = await render(
      <PersonEventSubView
        context={createCtx}
        personDisplayName="陈伯温"
        targetPerson={deceasedPerson}
        allPersons={[deceasedPerson]}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
      />,
    );

    const deceasedTiles = deceasedScreen.getByTestId('event-group-tiles');
    await expect
      .element(deceasedTiles.getByRole('radio', { name: '出生' }))
      .toBeDisabled();
    await expect
      .element(deceasedTiles.getByRole('radio', { name: '去世' }))
      .toBeDisabled();
    await expect
      .element(deceasedTiles.getByRole('radio', { name: '安葬' }))
      .toBeDisabled();
    await expect
      .element(deceasedTiles.getByRole('radio', { name: '迁葬' }))
      .toBeEnabled();
  });

  it('编辑态隐藏其他事件类别选择区，仅保留顶部只读事件类型与表单字段', async () => {
    const person = makePerson({
      isLiving: false,
      events: [makeEventDto({ id: 'ev-edu', type: 'education' })],
    });
    const editCtx: EventEditContext = {
      mode: 'edit',
      scope: 'personal',
      sourceKind: 'custom_event',
      sourceId: 'ev-edu',
      targetPersonId: 'p-1',
      canDelete: true,
      initialEvent: {
        type: 'education',
        structuredDate: null,
        place: '贵阳市',
        structuredPlace: null,
        agency: '贵州大学',
        description: '求学',
      },
    };

    const screen = await render(
      <PersonEventSubView
        context={editCtx}
        personDisplayName="陈伯温"
        targetPerson={person}
        allPersons={[person]}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
      />,
    );

    await expect
      .element(screen.getByTestId('event-group-tiles'))
      .not.toBeInTheDocument();
    const readonlyHeader = screen.getByTestId('event-type-readonly');
    await expect.element(readonlyHeader).toBeVisible();
    await expect.element(readonlyHeader).toHaveTextContent('教育');
  });
});
