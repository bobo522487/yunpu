import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { userEvent } from 'vitest/browser';
import type { PersonDto } from '../api';
import { PersonEventSubView } from './PersonEventSubView';
import { PersonEventsSection } from './PersonEventsSection';
import { PersonVitalsSection } from './PersonVitalsSection';

function makePerson(overrides: Partial<PersonDto> = {}): PersonDto {
  return {
    id: 'p-1',
    projectId: 'proj-1',
    lineageId: 'lin-1',
    displayName: '陈明远',
    surname: '陈',
    sex: 'male',
    isLiving: true,
    birthYear: null,
    deathYear: null,
    generationWord: '文',
    version: 1,
    privacyLevel: 'clan',
    names: [
      {
        id: 'n-1',
        kind: 'formal',
        value: '陈明远',
        surname: '陈',
        isPrimary: true,
        sortOrder: 0,
      },
    ],
    events: [],
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  } as PersonDto;
}

describe('PersonVitalsSection (ADR-0228)', () => {
  it('shows merged 姓名 by default, hides 字辈, and only offers 男/女 gender options', async () => {
    const { container } = await render(
      <PersonVitalsSection
        person={makePerson({ sex: 'unknown' })}
        onSaveVitalMutation={vi.fn()}
      />,
    );

    expect(
      container.querySelector('[data-testid="vital-name-display"]')?.textContent,
    ).toBe('陈明远');
    expect(
      container.querySelector('[data-testid="vital-input-surname"]'),
    ).toBeNull();
    expect(
      container.querySelector('[data-testid="vital-input-name"]'),
    ).toBeNull();
    expect(
      container.querySelector('[data-testid="vital-input-generation-word"]'),
    ).toBeNull();
    expect(container.textContent).not.toContain('字辈');
    expect(
      container.querySelector('[data-testid="vital-cell-birth"]'),
    ).toBeNull();
    expect(
      container.querySelector('[data-testid="vital-cell-death"]'),
    ).toBeNull();
    expect(
      container.querySelector('[data-testid="vital-cell-burial"]'),
    ).toBeNull();

    const radios = Array.from(container.querySelectorAll('[role="radio"]'));
    expect(radios.map((r) => r.textContent)).toEqual([
      '男',
      '女',
      '在世',
      '已故',
    ]);
    expect(container.textContent).not.toContain('未知');
    expect(radios[0]?.getAttribute('aria-checked')).toBe('false');
    expect(radios[1]?.getAttribute('aria-checked')).toBe('false');
  });

  it('expands dual inputs on click, keeps open when moving focus between inputs, and saves on Enter', async () => {
    const onSave = vi.fn().mockResolvedValue(true);
    const { getByTestId, container } = await render(
      <PersonVitalsSection
        person={makePerson()}
        onSaveVitalMutation={onSave}
      />,
    );

    await userEvent.click(getByTestId('vital-name-display'));
    const surnameInput = getByTestId('vital-input-surname');
    const nameInput = getByTestId('vital-input-name');
    await expect.element(surnameInput).toBeVisible();
    await expect.element(nameInput).toBeVisible();

    await userEvent.fill(surnameInput, '林');
    await userEvent.click(nameInput);

    expect(
      container.querySelector('[data-testid="vital-name-editor"]'),
    ).not.toBeNull();
    expect(onSave).not.toHaveBeenCalled();

    await userEvent.fill(nameInput, '志远');
    await userEvent.keyboard('{Enter}');

    await expect.poll(() => onSave.mock.calls.length).toBe(1);
    const mutation = onSave.mock.calls[0]?.[0];
    expect(mutation?.person?.surname).toBe('林');
    expect(mutation?.person?.generationWord).toBeUndefined();
  });

  it('rolls back and collapses on Escape without saving', async () => {
    const onSave = vi.fn();
    const { getByTestId, container } = await render(
      <PersonVitalsSection
        person={makePerson()}
        onSaveVitalMutation={onSave}
      />,
    );

    await userEvent.click(getByTestId('vital-name-display'));
    const nameInput = getByTestId('vital-input-name');
    await expect.element(nameInput).toBeVisible();
    await userEvent.fill(nameInput, '改名');
    await userEvent.keyboard('{Escape}');

    expect(onSave).not.toHaveBeenCalled();
    expect(
      container.querySelector('[data-testid="vital-name-display"]')?.textContent,
    ).toBe('陈明远');
  });
});

describe('PersonEventsSection (ADR-0228)', () => {
  it('renders title 生平事件 and only shows 出生 slot when living', async () => {
    const { container } = await render(
      <PersonEventsSection
        person={makePerson({ isLiving: true })}
        events={[]}
        onEditBirth={vi.fn()}
        onEditDeath={vi.fn()}
        onEditBurial={vi.fn()}
        onCreateEvent={vi.fn()}
        onEditPersonalEvent={vi.fn()}
        onEditCoupleEvent={vi.fn()}
      />,
    );

    expect(container.textContent).toContain('生平事件');
    expect(
      container.querySelector('[data-testid="vital-cell-birth"]'),
    ).not.toBeNull();
    expect(
      container.querySelector('[data-testid="vital-cell-death"]'),
    ).toBeNull();
    expect(
      container.querySelector('[data-testid="vital-cell-burial"]'),
    ).toBeNull();
  });

  it('shows 出生, 逝世, and 安葬 slots when deceased', async () => {
    const { container } = await render(
      <PersonEventsSection
        person={makePerson({ isLiving: false })}
        events={[]}
        onEditBirth={vi.fn()}
        onEditDeath={vi.fn()}
        onEditBurial={vi.fn()}
        onCreateEvent={vi.fn()}
        onEditPersonalEvent={vi.fn()}
        onEditCoupleEvent={vi.fn()}
      />,
    );

    expect(
      container.querySelector('[data-testid="vital-cell-birth"]'),
    ).not.toBeNull();
    expect(
      container.querySelector('[data-testid="vital-cell-death"]'),
    ).not.toBeNull();
    expect(
      container.querySelector('[data-testid="vital-cell-burial"]'),
    ).not.toBeNull();
  });
});

describe('PersonEventSubView (ADR-0228)', () => {
  it('hides category picker and shows readonly type when editing an event', async () => {
    const { container } = await render(
      <PersonEventSubView
        person={makePerson({ isLiving: false })}
        personDisplayName="陈明远"
        allPersons={[]}
        context={{
          mode: 'edit',
          scope: 'personal',
          sourceKind: 'custom_event',
          sourceId: 'ev-1',
          targetPersonId: 'p-1',
          canDelete: true,
          initialEvent: {
            type: 'education',
            structuredDate: null,
            place: '北京',
            structuredPlace: null,
            description: '北京大学',
          },
        }}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
      />,
    );

    expect(
      container.querySelector('[data-testid="event-group-tiles"]'),
    ).toBeNull();
    expect(
      container.querySelector('[data-testid="event-readonly-type"]')?.textContent,
    ).toContain('教育');
  });

  it('filters out death/burial when living and existing birth in create mode', async () => {
    const { container } = await render(
      <PersonEventSubView
        person={makePerson({
          isLiving: true,
          events: [
            {
              id: 'ev-birth',
              projectId: 'proj-1',
              personId: 'p-1',
              relationId: null,
              type: 'birth',
              structuredDate: null,
              structuredPlace: null,
              description: null,
              visibility: 'clan',
              origin: 'asserted',
              sortOrder: 0,
              createdAt: '2026-01-01T00:00:00Z',
              updatedAt: '2026-01-01T00:00:00Z',
            },
          ],
        })}
        personDisplayName="陈明远"
        allPersons={[]}
        context={{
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
        }}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
      />,
    );

    const groupText =
      container.querySelector('[data-testid="event-group-tiles"]')?.textContent ??
      '';
    expect(groupText).not.toContain('出生');
    expect(groupText).not.toContain('去世');
    expect(groupText).not.toContain('安葬');
    expect(groupText).toContain('迁葬');
  });
});
